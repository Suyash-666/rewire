import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
} from "@nestjs/common";
import {
  CounterfactualRerunEnqueued,
  CounterfactualRerunService,
  CounterfactualRerunView,
} from "./counterfactual-rerun.service";

@Controller("counterfactual-reruns")
export class CounterfactualRerunController {
  constructor(private readonly reruns: CounterfactualRerunService) {}

  @Post()
  @HttpCode(202)
  enqueue(
    @Body() body: { baselineRunId?: string; timelineId?: string },
  ): Promise<CounterfactualRerunEnqueued> {
    const baselineRunId = body?.baselineRunId?.trim();
    const timelineId = body?.timelineId?.trim();
    if (!baselineRunId || baselineRunId.length > 100) {
      throw new BadRequestException("A valid baselineRunId is required");
    }
    if (!timelineId || timelineId.length > 100) {
      throw new BadRequestException("A valid timelineId is required");
    }
    return this.reruns.enqueue(baselineRunId, timelineId);
  }

  @Get(":id")
  getById(@Param("id") id: string): Promise<CounterfactualRerunView> {
    if (!id?.trim() || id.length > 100) {
      throw new BadRequestException("A valid rerun ID is required");
    }
    return this.reruns.getById(id.trim());
  }
}
