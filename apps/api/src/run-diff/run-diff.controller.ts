import { BadRequestException, Controller, Get, Param } from "@nestjs/common";
import { RunDiffResponse, RunDiffService } from "./run-diff.service";

@Controller("runs")
export class RunDiffController {
  constructor(private readonly diffs: RunDiffService) {}

  @Get(":id/diff/:otherId")
  compare(@Param("id") id: string, @Param("otherId") otherId: string): Promise<RunDiffResponse> {
    if (!id?.trim() || !otherId?.trim() || id.length > 100 || otherId.length > 100) {
      throw new BadRequestException("Valid baseline and counterfactual run IDs are required");
    }
    return this.diffs.compare(id.trim(), otherId.trim());
  }
}
