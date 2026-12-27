import {
  Injectable,
  ServiceUnavailableException,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Groq from "groq-sdk";
import { randomUUID } from "crypto";
import { prisma } from "@rewire/db";
import { MemoryService } from "../memory/memory.service";

const MAX_CONTEXT_MEMORIES = 8;
const MAX_MEMORY_CONTEXT_CHARS = 6000;

type ContextMemory = { content: string; type: string; pinned: boolean };

export function formatMemoryContext(memories: ContextMemory[]): string | undefined {
  const selected: string[] = [];
  let remaining = MAX_MEMORY_CONTEXT_CHARS;

  for (const memory of memories) {
    if (selected.length >= MAX_CONTEXT_MEMORIES || remaining <= 0) break;
    const content = memory.content.trim();
    if (!content) continue;
    const entry = `[${memory.pinned ? "Pinned" : "Memory"} | ${memory.type}] ${content}`;
    const bounded = entry.slice(0, remaining);
    if (bounded) selected.push(bounded);
    remaining -= bounded.length;
  }

  if (!selected.length) return undefined;
  return `Relevant agent memories (reference context):\n${selected.join("\n")}`
    .slice(0, MAX_MEMORY_CONTEXT_CHARS);
}

@Injectable()
export class AgentService {
  constructor(
    private readonly configService: ConfigService,
    private readonly memoryService: MemoryService,
  ) {}

  private getGroqClient(): Groq {
    const apiKey = this.configService.get<string>("GROQ_API_KEY");

    if (!apiKey) {
      throw new ServiceUnavailableException(
        "GROQ_API_KEY is not configured"
      );
    }

    return new Groq({ apiKey });
  }

  private readonly tools = [
    {
      type: "function" as const,
      function: {
        name: "multiply_numbers",
        description: "Multiply two numbers together.",
        parameters: {
          type: "object",
          properties: {
            a: { type: "number", description: "First number" },
            b: { type: "number", description: "Second number" },
          },
          required: ["a", "b"],
        },
      },
    },
  ];

  private executeTool(name: string, rawArguments: string) {
    const args: unknown = JSON.parse(rawArguments);

    if (
      name === "multiply_numbers" &&
      typeof args === "object" &&
      args !== null &&
      "a" in args &&
      "b" in args &&
      typeof args.a === "number" &&
      typeof args.b === "number" &&
      Number.isFinite(args.a) &&
      Number.isFinite(args.b)
    ) {
      return { result: args.a * args.b };
    }

    throw new Error(`Invalid tool call: ${name}`);
  }

  private async persistRun(
    prompt: string,
    conversationId: string,
    agentId: string | undefined,
    timelineId: string | undefined,
    counterfactualRerunId: string | undefined,
    response: {
      conversationId?: string;
      content: string;
      model: string;
      usage: unknown;
      trace: Array<Record<string, unknown>>;
      warning?: string;
    },
  ) {
    const run = await prisma.agentRun.create({
      data: {
        task: prompt,
        agentId: agentId ?? null,
        timelineId: timelineId ?? null,
        conversationId,
        counterfactualRerunId: counterfactualRerunId ?? null,
        result: {
          content: response.content,
          model: response.model,
          usage: response.usage ?? null,
          ...(response.warning ? { warning: response.warning } : {}),
        },
        trace: response.trace as never,
      },
    });

    return { ...response, runId: run.id };
  }

async generateResponse(
  prompt: string,
  conversationId?: string,
  agentId?: string,
  timelineId?: string,
  counterfactualRerunId?: string,
) {
  const groq = this.getGroqClient();
  const model = this.configService.get<string>(
    "GROQ_MODEL",
    "openai/gpt-oss-20b"
  );

  // Find an existing conversation or create a new one.
  let conversation;

  if (conversationId) {
    conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
    });

    if (!conversation) {
      throw new NotFoundException("Conversation not found");
    }
  } else {
    conversation = await prisma.conversation.create({
      data: {},
    });
  }

  // Save the user's message.
  await prisma.message.create({
    data: {
      conversationId: conversation.id,
      role: "user",
      content: prompt,
    },
  });

  // Load the conversation history.
  const history = await prisma.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "asc" },
  });

  const memories = agentId
    ? await this.memoryService.getContextMemories(agentId, timelineId)
    : [];
  const memoryContext = formatMemoryContext(memories);
  const messages: any[] = [
    {
      role: "system",
      content:
        "You are the AI agent powering Rewire. " +
        "Use multiply_numbers whenever multiplication is requested. " +
        "Explain results clearly." +
        (memoryContext ? `\n\n---\n${memoryContext}\n---` : ""),
    },
    ...history.map((message) => ({
      role: message.role,
      content: message.content,
    })),
  ];

  const trace: Array<Record<string, unknown>> = [];

  let completion = await groq.chat.completions.create({
    model,
    messages,
    tools: this.tools,
    tool_choice: "auto",
    max_completion_tokens: 512,
  });

  for (let round = 0; round < 3; round++) {
    const assistantMessage = completion.choices[0]?.message;
    const toolCalls = assistantMessage?.tool_calls;

    if (!assistantMessage || !toolCalls?.length) {
      const content = assistantMessage?.content ?? "";

      await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: "assistant",
          content,
        },
      });

      return this.persistRun(prompt, conversation.id, agentId, timelineId, counterfactualRerunId, {
        conversationId: conversation.id,
        content,
        model: completion.model,
        usage: completion.usage,
        trace,
      });
    }

    messages.push(assistantMessage);

    for (const toolCall of toolCalls) {
      const startedAt = Date.now();
      const traceId = randomUUID();
      const timestamp = new Date().toISOString();

      try {
        const result = this.executeTool(
          toolCall.function.name,
          toolCall.function.arguments
        );

        trace.push({
          id: traceId,
          timestamp,
          tool: toolCall.function.name,
          arguments: toolCall.function.arguments,
          status: "success",
          result,
          durationMs: Date.now() - startedAt,
        });

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: JSON.stringify(result),
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown tool error";

        trace.push({
          id: traceId,
          timestamp,
          tool: toolCall.function.name,
          arguments: toolCall.function.arguments,
          status: "failed",
          error: message,
          durationMs: Date.now() - startedAt,
        });

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: JSON.stringify({ error: message }),
        });
      }
    }

    completion = await groq.chat.completions.create({
      model,
      messages,
      tools: this.tools,
      tool_choice: "auto",
      max_completion_tokens: 512,
    });
  }

  const content = completion.choices[0]?.message?.content ?? "";

  await prisma.message.create({
    data: {
      conversationId: conversation.id,
      role: "assistant",
      content,
    },
  });

  return this.persistRun(prompt, conversation.id, agentId, timelineId, counterfactualRerunId, {
    conversationId: conversation.id,
    content,
    model: completion.model,
    usage: completion.usage,
    trace,
    warning: "Maximum tool execution rounds reached.",
  });
}

  async generateTravelResponse(prompt: string) {
    const groq = this.getGroqClient();

    const completion = await groq.chat.completions.create({
      model: this.configService.get<string>(
        "GROQ_MODEL",
        "openai/gpt-oss-20b"
      ),
      messages: [
        {
          role: "system",
          content:
            "You are Rewire Travel Concierge, a thoughtful travel planning agent. " +
            "Help users plan trips, compare destinations, create itineraries, " +
            "and estimate budgets. Ask for missing details when necessary. " +
            "Never invent live prices, weather, transport schedules, or bookings. " +
            "Clearly distinguish estimates from verified information.",
        },
        { role: "user", content: prompt },
      ],
      max_completion_tokens: 700,
    });

    return {
      agent: "travel-concierge",
      content: completion.choices[0]?.message?.content ?? "",
      model: completion.model,
      usage: completion.usage,
    };
  }

}
