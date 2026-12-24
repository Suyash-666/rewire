import {
  BadRequestException,
  Body,
  Controller,
  Post,
} from "@nestjs/common";
import { AgentService } from "./agent.service";

@Controller("agent")
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

@Post("chat")
async chat(
  @Body() body: {
    prompt?: string;
    conversationId?: string;
    agentId?: string;
    timelineId?: string;
  }
) {
  const prompt = body?.prompt?.trim();

  if (!prompt || prompt.length > 10000) {
    throw new BadRequestException("A valid prompt is required");
  }

  if (
    body?.conversationId !== undefined &&
    (typeof body.conversationId !== "string" ||
      !body.conversationId.trim() ||
      body.conversationId.length > 100)
  ) {
    throw new BadRequestException("A valid conversationId is required");
  }

  for (const [field, value] of [["agentId", body?.agentId], ["timelineId", body?.timelineId]] as const) {
    if (value !== undefined && (typeof value !== "string" || !value.trim() || value.length > 100)) {
      throw new BadRequestException(`A valid ${field} is required`);
    }
  }

  if (body?.timelineId && !body.agentId) {
    throw new BadRequestException("agentId is required when timelineId is provided");
  }

  return this.agentService.generateResponse(
    prompt,
    body.conversationId?.trim(),
    body.agentId?.trim(),
    body.timelineId?.trim(),
  );
}

  @Post("travel/chat")
  async travelChat(@Body() body: { prompt?: string }) {
    const prompt = body?.prompt?.trim();

    if (!prompt || prompt.length > 10000) {
      throw new BadRequestException("A valid prompt is required");
    }

    return this.agentService.generateTravelResponse(prompt);
  }
}
