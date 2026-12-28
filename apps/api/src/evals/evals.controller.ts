import { BadRequestException, Body, Controller, Post } from "@nestjs/common";
import { EvalsService } from "./evals.service";

@Controller("evals")
export class EvalsController {
  constructor(private readonly evals: EvalsService) {}

  @Post("run")
  evaluate(@Body() body: { runId?: string; fixtureId?: string }) {
    const runId = typeof body?.runId === "string" ? body.runId.trim() : undefined;
    const fixtureId = typeof body?.fixtureId === "string" ? body.fixtureId.trim() : undefined;
    if (!runId || runId.length > 100) throw new BadRequestException("A valid runId is required");
    if (!fixtureId || fixtureId.length > 100) throw new BadRequestException("A valid fixtureId is required");
    return this.evals.evaluate(runId, fixtureId);
  }
}
