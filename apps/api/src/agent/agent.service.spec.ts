import { deepStrictEqual, equal } from "node:assert";
import { test, type TestContext } from "node:test";
import { prisma } from "@rewire/db";
import { AgentService } from "./agent.service";
import { MemoryService } from "../memory/memory.service";

function installPrisma(context: TestContext, overrides: Record<string, unknown>) {
  const client = prisma as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  for (const [model, methods] of Object.entries(overrides)) {
    originals.set(model, client[model]);
    client[model] = methods;
  }
  context.after(() => {
    for (const [model, original] of originals) client[model] = original;
  });
}

test("agent runtime persists task, result, trace, and the selected memory timeline", async (context) => {
  let runData: Record<string, unknown> | undefined;
  let retrieved: unknown[] | undefined;
  installPrisma(context, {
    conversation: { create: async () => ({ id: "conversation-1" }) },
    message: {
      create: async () => undefined,
      findMany: async () => [{ role: "user", content: "Use the forked memory" }],
    },
    agentRun: {
      create: async (input: { data: Record<string, unknown> }) => {
        runData = input.data;
        return { id: "run-1" };
      },
    },
  });
  const memoryService = {
    getContextMemories: async (...args: unknown[]) => {
      retrieved = args;
      return [{ content: "Fork-only context", type: "fact", pinned: true }];
    },
  } as unknown as MemoryService;
  const service = new AgentService(
    { get: (_key: string, fallback?: string) => fallback } as never,
    memoryService,
  );
  (service as unknown as { getGroqClient: () => unknown }).getGroqClient = () => ({
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: "Answer from the fork" } }],
          model: "test-model",
          usage: { total_tokens: 8 },
        }),
      },
    },
  });

  const response = await service.generateResponse(
    "Use the forked memory",
    undefined,
    "agent-1",
    "timeline-fork",
    "rerun-1",
  );

  equal(response.runId, "run-1");
  equal(response.content, "Answer from the fork");
  deepStrictEqual(retrieved, ["agent-1", "timeline-fork"]);
  equal(runData?.task, "Use the forked memory");
  equal(runData?.agentId, "agent-1");
  equal(runData?.timelineId, "timeline-fork");
  equal(runData?.counterfactualRerunId, "rerun-1");
  deepStrictEqual(runData?.result, {
    content: "Answer from the fork",
    model: "test-model",
    usage: { total_tokens: 8 },
  });
  const trace = runData?.trace as Array<{ tool: string; operation: string; status: string; arguments: unknown; result: { count: number; memories: Array<{ type: string; pinned: boolean }> } }>;
  equal(trace.length, 1);
  equal(trace[0].tool, "memory_read");
  equal(trace[0].operation, "retrieve_context");
  equal(trace[0].status, "success");
  deepStrictEqual(trace[0].arguments, { agentId: "agent-1", timelineId: "timeline-fork" });
  equal(trace[0].result.count, 1);
  deepStrictEqual(trace[0].result.memories, [{ type: "fact", pinned: true }]);
});
