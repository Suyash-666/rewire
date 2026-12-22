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
  @Body() body: { prompt?: string; conversationId?: string }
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

  return this.agentService.generateResponse(
    prompt,
    body.conversationId?.trim()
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
