import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { TimelineService } from "./timeline.service";

@Controller("timelines")
export class TimelineController {
  constructor(private readonly timelineService: TimelineService) {}

  @Get()
  getTimelines(@Query("agentId") agentId?: string) {
    return this.timelineService.getTimelines(agentId);
  }

  @Post()
  createTimeline(@Body() body: any) {
    return this.timelineService.createTimeline(body);
  }

  @Post(":id/fork")
  forkTimeline(@Param("id") id: string, @Body() body: { name?: string; actor?: string; note?: string }) {
    return this.timelineService.forkTimeline(id, body);
  }
}
