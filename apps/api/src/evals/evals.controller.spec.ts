import { deepStrictEqual, throws } from "node:assert";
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
