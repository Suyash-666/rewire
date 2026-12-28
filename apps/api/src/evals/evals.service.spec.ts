import { deepStrictEqual, equal, rejects } from "node:assert";
import { test, type TestContext } from "node:test";
import { prisma } from "@rewire/db";
import { EVAL_FIXTURES } from "./fixtures";
import { EvalsService } from "./evals.service";

function installPrisma(context: TestContext, run: unknown | null) {
  const client = prisma as unknown as Record<string, unknown>;
  const originalRun = client.agentRun;
  const originalEval = client.evalResult;
  let createData: Record<string, unknown> | undefined;
  client.agentRun = { findUnique: async () => run };
  client.evalResult = {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      createData = data;
      return { id: "eval-1", createdAt: new Date("2026-12-28T00:00:00.000Z") };
    },
  };
  context.after(() => { client.agentRun = originalRun; client.evalResult = originalEval; });
  return { getCreateData: () => createData };
}

test("persists and returns baseline evaluation details", async (context) => {
  const fixture = EVAL_FIXTURES[0];
  const fake = installPrisma(context, { id: "baseline", task: fixture.prompt, result: { content: "Under $900, lodging is included." } });
  const response = await new EvalsService().evaluate("baseline", fixture.id);
  equal(response.runId, "baseline");
  equal(response.fixtureId, fixture.id);
  equal(response.scores.consistency, 100);
  deepStrictEqual(fake.getCreateData(), { runId: "baseline", fixtureId: fixture.id, scores: response.scores });
});

test("evaluates a counterfactual run against the same associated fixture", async (context) => {
  const fixture = EVAL_FIXTURES[6];
  installPrisma(context, {
    id: "counterfactual", task: fixture.prompt, counterfactualRerunId: "rerun-1",
    timelineId: "fork", result: { content: "The fork now has a $1,200 budget." },
  });
  const response = await new EvalsService().evaluate("counterfactual", fixture.id);
  equal(response.runId, "counterfactual");
  equal(response.scores.consistency, 100);
});

test("rejects invalid fixtures, missing runs, and incompatible run/fixture tasks", async (context) => {
  const service = new EvalsService();
  await rejects(service.evaluate("run", "not-a-fixture"), { message: "Evaluation fixture not found" });
  installPrisma(context, null);
  await rejects(service.evaluate("missing", EVAL_FIXTURES[0].id), { message: "Run not found" });
  installPrisma(context, { id: "other", task: "unrelated task", result: { content: "irrelevant" } });
  await rejects(service.evaluate("other", EVAL_FIXTURES[0].id), { message: "Run task does not match the selected evaluation fixture" });
});
