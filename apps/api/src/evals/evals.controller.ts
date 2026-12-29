import { BadRequestException, Body, Controller, Get, Param, Post } from "@nestjs/common";
import { EvalsService } from "./evals.service";
import { EVAL_FIXTURES } from "./fixtures";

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

  @Get("fixtures")
  fixtures() { return EVAL_FIXTURES; }

  @Post("suites")
  runSuite(@Body() body: { agentId?: string; timelineId?: string; baselineSuiteId?: string }): Promise<any> {
    for (const [key, value] of Object.entries(body ?? {})) {
      if (value !== undefined && (typeof value !== "string" || !value.trim() || value.length > 100)) throw new BadRequestException(`${key} must be a non-empty string of at most 100 characters`);
    }
    return this.evals.runSuite({ agentId: body?.agentId?.trim(), timelineId: body?.timelineId?.trim(), baselineSuiteId: body?.baselineSuiteId?.trim() });
  }

  @Get("suites/:id")
  getSuite(@Param("id") id: string): Promise<any> {
    if (!id?.trim() || id.length > 100) throw new BadRequestException("A valid suite ID is required");
    return this.evals.getSuite(id.trim());
  }

  @Get("suites/:baselineSuiteId/compare/:counterfactualSuiteId")
  compareSuites(@Param("baselineSuiteId") baselineSuiteId: string, @Param("counterfactualSuiteId") counterfactualSuiteId: string): Promise<any> {
    if (!baselineSuiteId?.trim() || baselineSuiteId.length > 100 || !counterfactualSuiteId?.trim() || counterfactualSuiteId.length > 100) throw new BadRequestException("Valid baseline and counterfactual suite IDs are required");
    return this.evals.compareSuites(baselineSuiteId.trim(), counterfactualSuiteId.trim());
  }
}
