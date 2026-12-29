import { deepStrictEqual, equal, throws } from "node:assert";
import { test } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { EvalsController } from "./evals.controller";

test("validates request IDs and returns the evaluation service response", async () => {
  const expected = { evaluationId: "eval-1", runId: "run-1", fixtureId: "travel-budget-01", scores: { consistency: 100 } };
  let args: string[] = [];
  const controller = new EvalsController({ evaluate: async (runId, fixtureId) => { args = [runId, fixtureId]; return expected; } } as never);
  throws(() => controller.evaluate({ runId: " ", fixtureId: "travel-budget-01" }), BadRequestException);
  throws(() => controller.evaluate({ runId: "run-1", fixtureId: " " }), BadRequestException);
  throws(() => controller.evaluate({ runId: 42 as never, fixtureId: "travel-budget-01" }), BadRequestException);
  const response = await controller.evaluate({ runId: " run-1 ", fixtureId: " travel-budget-01 " });
  deepStrictEqual(args, ["run-1", "travel-budget-01"]);
  deepStrictEqual(response, expected);
});

test("suite endpoints validate inputs and forward suite operations", async () => {
  let args: unknown[] = [];
  const controller = new EvalsController({
    runSuite: async (input) => { args = [input]; return { id: "suite" }; },
    getSuite: async (id) => { args = [id]; return { id }; },
    compareSuites: async (a, b) => { args = [a, b]; return { fixtures: [] }; },
  } as never);
  throws(() => controller.runSuite({ timelineId: " " }), BadRequestException);
  deepStrictEqual(await controller.runSuite({ agentId: " agent-1 " }), { id: "suite" });
  deepStrictEqual(args, [{ agentId: "agent-1", timelineId: undefined, baselineSuiteId: undefined }]);
  await controller.getSuite(" suite-1 ");
  deepStrictEqual(args, ["suite-1"]);
  throws(() => controller.compareSuites(" ", "suite-2"), BadRequestException);
  await controller.compareSuites("base", "other");
  deepStrictEqual(args, ["base", "other"]);
});
