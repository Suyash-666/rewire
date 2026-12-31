import { deepStrictEqual, equal, rejects } from "node:assert";
import { test, type TestContext } from "node:test";
import { prisma } from "@rewire/db";
import { RunDiffService } from "./run-diff.service";

function installPrisma(context: TestContext, overrides: Record<string, unknown>) {
  const client = prisma as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  for (const [model, methods] of Object.entries(overrides)) { originals.set(model, client[model]); client[model] = methods; }
  context.after(() => { for (const [model, original] of originals) client[model] = original; });
}

const baseRun = { id: "base", agentId: "agent", timelineId: "main", result: { content: "Before" }, trace: [] };
const forkRun = { id: "fork-run", agentId: "agent", timelineId: "fork", counterfactualRerunId: "rerun", result: { content: "After" }, trace: [] };

function install(
  context: TestContext,
  status = "completed",
  runs: Array<{ id: string; agentId: string; timelineId: string | null; result: unknown; trace: unknown; counterfactualRerunId?: string | null }> = [baseRun, forkRun],
) {
  installPrisma(context, {
    agentRun: { findUnique: async ({ where }: { where: { id: string } }) => runs.find((run) => run.id === where.id) ?? null },
    timeline: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, agentId: "agent", parentTimelineId: where.id === "fork" ? "main" : null }) },
    counterfactualRerun: { findUnique: async () => ({ id: "rerun", baselineRunId: "base", resultRunId: status === "completed" ? "fork-run" : null, timelineId: "fork", status }) },
  });
}

test("service returns validated comparison IDs, timelines, answers and counts", async (context) => {
  install(context);
  const result = await new RunDiffService().compare("base", "fork-run");
  equal(result.baselineRunId, "base");
  equal(result.counterfactualTimelineId, "fork");
  deepStrictEqual(result.answerDiff.map((part) => part.kind), ["removed", "added"]);
  deepStrictEqual(result.answerSummary, { added: 1, removed: 1, unchanged: 0 });
});

test("service accepts a counterfactual timeline whose parent is the baseline timeline", async (context) => {
  install(context);
  const result = await new RunDiffService().compare("base", "fork-run");
  equal(result.counterfactualTimelineId, "fork");
});

test("service rejects a counterfactual timeline with a different parent", async (context) => {
  install(context);
  const timeline = prisma.timeline as unknown as { findUnique: (args: unknown) => Promise<unknown> };
  timeline.findUnique = async ({ where }: { where: { id: string } }) => ({ id: where.id, agentId: "agent", parentTimelineId: where.id === "fork" ? "other-parent" : null });
  await rejects(new RunDiffService().compare("base", "fork-run"), { message: "Run and timeline relationships do not match the counterfactual rerun" });
});

test("service preserves nullable baseline timeline comparisons without assigning null a parent meaning", async (context) => {
  const noTimelineBaseline = { ...baseRun, timelineId: null };
  install(context, "completed", [noTimelineBaseline, forkRun]);
  const timeline = prisma.timeline as unknown as { findUnique: (args: unknown) => Promise<unknown> };
  timeline.findUnique = async ({ where }: { where: { id: string } }) => ({ id: where.id, agentId: "agent", parentTimelineId: "some-existing-parent" });
  const result = await new RunDiffService().compare("base", "fork-run");
  equal(result.baselineTimelineId, null);
  equal(result.counterfactualTimelineId, "fork");
});

test("service rejects same, unknown, unrelated and incomplete runs", async (context) => {
  const service = new RunDiffService();
  await rejects(service.compare("base", "base"));
  install(context, "completed", [baseRun]);
  await rejects(service.compare("base", "missing"));
  install(context, "completed");
  const client = prisma as unknown as Record<string, Record<string, unknown>>;
  const original = client.counterfactualRerun.findUnique;
  client.counterfactualRerun.findUnique = async () => null;
  await rejects(service.compare("base", "fork-run"));
  client.counterfactualRerun.findUnique = original;
  install(context, "active");
  await rejects(service.compare("base", "fork-run"), { message: "Counterfactual rerun has not completed" });
});
