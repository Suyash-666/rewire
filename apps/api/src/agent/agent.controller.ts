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
  async chat(@Body() body: { prompt?: string }) {
    const prompt = body?.prompt?.trim();

    if (!prompt || prompt.length > 10000) {
      throw new BadRequestException("A valid prompt is required");
    }

    return this.agentService.generateResponse(prompt);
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
