import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { MemoryService } from "./memory.service";

@Controller("memories")
export class MemoryController {
  constructor(private readonly memoryService: MemoryService) {}

  @Post()
  async createMemory(
    @Body()
    body: {
      agentId?: string;
      content?: string;
      type?: string;
      timelineId?: string;
      source?: string;
      actor?: string;
    },
  ): Promise<unknown> {
    if (!body || typeof body !== "object") {
      throw new BadRequestException("A valid request body is required");
    }

    return this.memoryService.createMemory(body);
  }

  @Get()
  async getMemories(
    @Query("agentId") agentId?: string,
    @Query("timelineId") timelineId?: string,
  ): Promise<unknown> {
    return this.memoryService.getMemories(agentId, timelineId);
  }

  @Get(":id")
  async getMemoryById(@Param("id") id: string): Promise<unknown> {
    return this.memoryService.getMemoryById(id);
  }

  @Patch(":id")
  async updateMemory(
    @Param("id") id: string,
    @Body()
    body: {
      content?: string;
      type?: string;
      source?: string;
      actor?: string;
      note?: string;
    },
  ): Promise<unknown> {
    if (!body || typeof body !== "object") {
      throw new BadRequestException("A valid request body is required");
    }
    return this.memoryService.updateMemory(id, body);
  }

  @Patch(":id/pin")
  async setPinned(
    @Param("id") id: string,
    @Body() body: { pinned?: boolean; actor?: string; note?: string },
  ): Promise<unknown> {
    if (!body || typeof body !== "object") {
      throw new BadRequestException("A valid request body is required");
    }
    return this.memoryService.setPinned(id, body);
  }

  @Delete(":id")
  async forgetMemory(
    @Param("id") id: string,
    @Body() body: { actor?: string; note?: string },
  ): Promise<unknown> {
    return this.memoryService.forgetMemory(id, body ?? {});
  }
}
