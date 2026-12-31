import { deepStrictEqual, equal, rejects } from "node:assert";
import { test, type TestContext } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { prisma } from "@rewire/db";
import { EVAL_FIXTURES } from "./fixtures";
import { EvalsService } from "./evals.service";

function install(context: TestContext, models: Record<string, unknown>) {
  const client = prisma as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  for (const [name, value] of Object.entries(models)) { originals.set(name, client[name]); client[name] = value; }
  context.after(() => { for (const [name, value] of originals) client[name] = value; });
}

test("suite executes all ten fixture prompts and persists evaluations per fixture", async (context) => {
  const runTasks = new Map<string, string>();
  const itemStatuses = new Map<string, string>();
  const evals: Array<{ runId: string; fixtureId: string }> = [];
  let calls = 0;
  install(context, {
    evalSuite: {
      create: async () => ({ id: "suite-1" }),
      update: async ({ data }: { data: { status: string } }) => ({ status: data.status }),
      findUnique: async () => ({ id: "suite-1", status: "completed", baselineSuiteId: null, timelineId: null, createdAt: new Date(), completedAt: new Date(), items: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, status: itemStatuses.get(fixture.id) ?? "passed", runId: `run-${fixture.id}`, errorInfo: null, evalResult: { scores: { consistency: 100, instructionFollowing: 100, criteria: [] } } })) }),
    },
    evalSuiteItem: {
      findUnique: async ({ where }: { where: { suiteId_fixtureId: { fixtureId: string } } }) => ({ id: where.suiteId_fixtureId.fixtureId }),
      update: async ({ where, data }: { where: { id: string }; data: { status: string } }) => { itemStatuses.set(where.id, data.status); return {}; },
    },
    agentRun: {
      findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, task: runTasks.get(where.id), result: { content: "" } }),
    },
    evalResult: { create: async ({ data }: { data: { runId: string; fixtureId: string } }) => { evals.push(data); return { id: `eval-${data.fixtureId}`, createdAt: new Date() }; } },
  });
  const agent = { generateResponse: async (prompt: string) => { calls++; const fixture = EVAL_FIXTURES.find((candidate) => candidate.prompt === prompt); if (!fixture) throw new Error("unexpected prompt"); const runId = `run-${fixture.id}`; runTasks.set(runId, prompt); return { runId, content: "" }; } };
  const result = await new EvalsService(agent as never).runSuite({});
  equal(calls, 10);
  deepStrictEqual(evals.map((evaluation) => evaluation.fixtureId), EVAL_FIXTURES.map((fixture) => fixture.id));
  equal(result.fixtures.length, 10);
  equal(result.summary.total, 10);
});

test("suite records individual execution errors and does not count them as passes", async (context) => {
  const statuses = new Map<string, string>();
  const tasks = new Map<string, string>();
  let calls = 0;
  install(context, {
    evalSuite: { create: async () => ({ id: "suite-error" }), update: async () => ({}), findUnique: async () => ({ id: "suite-error", status: "failed", items: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, status: statuses.get(fixture.id) ?? "pending", runId: null, errorInfo: statuses.get(fixture.id) === "error" ? "provider unavailable" : null, evalResult: null })) }) },
    evalSuiteItem: { findUnique: async ({ where }: { where: { suiteId_fixtureId: { fixtureId: string } } }) => ({ id: where.suiteId_fixtureId.fixtureId }), update: async ({ where, data }: { where: { id: string }; data: { status: string } }) => { statuses.set(where.id, data.status); return {}; } },
    agentRun: { findUnique: async ({ where }: { where: { id: string } }) => ({ id: where.id, task: tasks.get(where.id), result: { content: "" } }) },
    evalResult: { create: async () => ({ id: "eval", createdAt: new Date() }) },
  });
  const agent = { generateResponse: async (prompt: string) => { calls++; if (calls === 1) throw new Error("provider unavailable"); const runId = `run-${calls}`; tasks.set(runId, prompt); return { runId, content: "" }; } };
  const result = await new EvalsService(agent as never).runSuite({});
  equal(calls, 10);
  equal(result.summary.errors, 1);
  equal(result.summary.failed, 9);
  equal(result.summary.passed, 0);
  equal(result.fixtures[0].status, "error");
});

test("counterfactual suite requires a timeline and rejects an unrelated comparison", async (context) => {
  const service = new EvalsService({ generateResponse: async () => ({ runId: "run" }) } as never);
  install(context, { evalSuite: { findUnique: async () => ({ id: "baseline", items: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, runId: `run-${fixture.id}`, evalResultId: `eval-${fixture.id}`, status: "passed" })) }) } });
  await rejects(service.runSuite({ baselineSuiteId: "baseline" }), BadRequestException);
});

test("counterfactual suite delegates every rerun to the queue-backed rerun service", async (context) => {
  const statuses = new Map<string, string>();
  const evalScores = new Map<string, unknown>();
  const enqueued: string[] = [];
  const baselineItems = EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, status: "passed", runId: `base-${fixture.id}`, evalResultId: `base-eval-${fixture.id}`, evalResult: { fixtureId: fixture.id } }));
  install(context, {
    agent: { findUnique: async () => ({ id: "agent" }) },
    timeline: { findUnique: async () => ({ id: "timeline", agentId: "agent" }) },
    evalSuite: {
      create: async () => ({ id: "cf-suite" }),
      update: async () => ({}),
      findUnique: async ({ where }: { where: { id: string } }) => where.id === "baseline" ? { id: "baseline", status: "completed", items: baselineItems } : ({ id: "cf-suite", status: "completed", baselineSuiteId: "baseline", timelineId: "timeline", items: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, status: statuses.get(fixture.id) ?? "pending", runId: `cf-${fixture.id}`, errorInfo: null, evalResult: { fixtureId: fixture.id, scores: evalScores.get(fixture.id) ?? null } })) }),
    },
    evalSuiteItem: {
      findUnique: async ({ where }: { where: { suiteId_fixtureId: { fixtureId: string } } }) => ({ id: where.suiteId_fixtureId.fixtureId }),
      update: async ({ where, data }: { where: { id: string }; data: { status: string; evalResultId?: string } }) => { statuses.set(where.id, data.status); return {}; },
    },
    agentRun: { findUnique: async ({ where }: { where: { id?: string } }) => { const id = where.id ?? ""; const fixture = EVAL_FIXTURES.find((candidate) => id.endsWith(candidate.id)); return fixture ? { id, task: fixture.prompt, agentId: "agent", result: { content: "" } } : null; } },
    evalResult: { create: async ({ data }: { data: { runId: string; fixtureId: string; scores: unknown } }) => { evalScores.set(data.fixtureId, data.scores); return { id: `eval-${data.fixtureId}`, createdAt: new Date() }; } },
  });
  const reruns = {
    enqueue: async (baselineRunId: string, timelineId: string) => { equal(timelineId, "timeline"); enqueued.push(baselineRunId); return { id: `rerun-${baselineRunId}`, baselineRunId, timelineId, status: "queued", createdAt: new Date() }; },
    getById: async (id: string) => { const fixture = EVAL_FIXTURES.find((candidate) => id.endsWith(candidate.id)); return { id, status: "completed", resultRunId: `cf-${fixture?.id}`, errorInfo: null }; },
  };
  const agent = { generateResponse: async () => { throw new Error("suite must use the rerun queue"); } };
  const result = await new EvalsService(agent as never, reruns as never).runSuite({ agentId: "agent", timelineId: "timeline", baselineSuiteId: "baseline" });
  equal(enqueued.length, 10);
  equal(result.fixtures.length, 10);
});

test("counterfactual suite rejects a baseline that is failed or missing an evaluation", async (context) => {
  let baselineStatus = "running";
  let firstStatus = "failed";
  let firstEvalId: string | null = `eval-${EVAL_FIXTURES[0].id}`;
  install(context, {
    agent: { findUnique: async () => ({ id: "agent" }) },
    timeline: { findUnique: async () => ({ id: "timeline", agentId: "agent" }) },
    evalSuite: { findUnique: async () => ({ id: "baseline", status: baselineStatus, items: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, status: fixture.id === EVAL_FIXTURES[0].id ? firstStatus : "passed", runId: `run-${fixture.id}`, evalResultId: fixture.id === EVAL_FIXTURES[0].id ? firstEvalId : `eval-${fixture.id}`, evalResult: { fixtureId: fixture.id } })) }) },
  });
  const service = new EvalsService({ generateResponse: async () => ({ runId: "run" }) } as never);
  await rejects(service.runSuite({ agentId: "agent", timelineId: "timeline", baselineSuiteId: "baseline" }), /completed successfully/);
  baselineStatus = "completed";
  firstStatus = "passed";
  firstEvalId = null;
  await rejects(service.runSuite({ agentId: "agent", timelineId: "timeline", baselineSuiteId: "baseline" }), /not fully successful/);
});

test("counterfactual suite allows a completed baseline with an individual failed fixture when run and evaluation are valid", async (context) => {
  const statuses = new Map<string, string>();
  const evalScores = new Map<string, unknown>();
  const enqueued: string[] = [];
  const baselineItems = EVAL_FIXTURES.map((fixture, index) => ({
    fixtureId: fixture.id,
    status: index === 0 ? "failed" : "passed",
    runId: `base-${fixture.id}`,
    evalResultId: `base-eval-${fixture.id}`,
    evalResult: { fixtureId: fixture.id },
  }));
  install(context, {
    agent: { findUnique: async () => ({ id: "agent" }) },
    timeline: { findUnique: async () => ({ id: "timeline", agentId: "agent" }) },
    evalSuite: {
      create: async () => ({ id: "cf-suite" }),
      update: async () => ({}),
      findUnique: async ({ where }: { where: { id: string } }) => where.id === "baseline"
        ? { id: "baseline", status: "completed", items: baselineItems }
        : ({ id: "cf-suite", status: "completed", baselineSuiteId: "baseline", timelineId: "timeline", items: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id, status: statuses.get(fixture.id) ?? "pending", runId: `cf-${fixture.id}`, errorInfo: null, evalResult: { fixtureId: fixture.id, scores: evalScores.get(fixture.id) ?? null } })) }),
    },
    evalSuiteItem: {
      findUnique: async ({ where }: { where: { suiteId_fixtureId: { fixtureId: string } } }) => ({ id: where.suiteId_fixtureId.fixtureId }),
      update: async ({ where, data }: { where: { id: string }; data: { status: string; evalResultId?: string } }) => { statuses.set(where.id, data.status); return {}; },
    },
    agentRun: { findUnique: async ({ where }: { where: { id?: string } }) => { const id = where.id ?? ""; const fixture = EVAL_FIXTURES.find((candidate) => id.endsWith(candidate.id)); return fixture ? { id, task: fixture.prompt, agentId: "agent", result: { content: "" } } : null; } },
    evalResult: { create: async ({ data }: { data: { runId: string; fixtureId: string; scores: unknown } }) => { evalScores.set(data.fixtureId, data.scores); return { id: `eval-${data.fixtureId}`, createdAt: new Date() }; } },
  });
  const reruns = {
    enqueue: async (baselineRunId: string, timelineId: string) => { equal(timelineId, "timeline"); enqueued.push(baselineRunId); return { id: `rerun-${baselineRunId}`, baselineRunId, timelineId, status: "queued", createdAt: new Date() }; },
    getById: async (id: string) => { const fixture = EVAL_FIXTURES.find((candidate) => id.endsWith(candidate.id)); return { id, status: "completed", resultRunId: `cf-${fixture?.id}`, errorInfo: null }; },
  };
  const agent = { generateResponse: async () => { throw new Error("suite must use the rerun queue"); } };
  const result = await new EvalsService(agent as never, reruns as never).runSuite({ agentId: "agent", timelineId: "timeline", baselineSuiteId: "baseline" });
  equal(enqueued.length, 10);
  equal(result.fixtures.length, 10);
});

test("compares fixture scores only through persisted counterfactual lineage", async (context) => {
  const fixture = EVAL_FIXTURES[0];
  const baseItems = EVAL_FIXTURES.map((item) => ({ fixtureId: item.id, runId: `base-${item.id}`, evalResultId: `base-eval-${item.id}`, run: { id: `base-${item.id}`, task: item.prompt }, evalResult: { fixtureId: item.id, scores: item.id === fixture.id ? { consistency: 60, instructionFollowing: 50 } : { consistency: 0, instructionFollowing: 0 } } }));
  const cfItems = EVAL_FIXTURES.map((item) => ({ fixtureId: item.id, runId: `cf-${item.id}`, evalResultId: `cf-eval-${item.id}`, evalResult: { fixtureId: item.id, scores: item.id === fixture.id ? { consistency: 90, instructionFollowing: 40 } : { consistency: 0, instructionFollowing: 0 } }, run: { id: `cf-${item.id}`, task: item.prompt, counterfactualRerun: { baselineRunId: `base-${item.id}` } } }));
  install(context, { evalSuite: { findUnique: async ({ where }: { where: { id: string } }) => where.id === "base-suite" ? { id: "base-suite", status: "completed", items: baseItems } : { id: "cf-suite", status: "failed", baselineSuiteId: "base-suite", items: cfItems } } });
  const result = await new EvalsService().compareSuites("base-suite", "cf-suite");
  deepStrictEqual(result.fixtures[0].delta, { consistency: 30, instructionFollowing: -10, overall: 10 });
  equal(result.summary.overallDelta, 1);
  equal(result.summary.comparedFixtures, 10);
});

test("rejects counterfactual suites whose run points at a different baseline run", async (context) => {
  const fixture = EVAL_FIXTURES[0];
  const baseItems = EVAL_FIXTURES.map((item) => ({ fixtureId: item.id, runId: `base-${item.id}`, evalResultId: `base-eval-${item.id}`, run: { id: `base-${item.id}`, task: item.prompt }, evalResult: { fixtureId: item.id, scores: { consistency: 0, instructionFollowing: 0 } } }));
  const cfItems = EVAL_FIXTURES.map((item) => ({ fixtureId: item.id, runId: `cf-${item.id}`, evalResultId: `cf-eval-${item.id}`, evalResult: { fixtureId: item.id, scores: { consistency: 0, instructionFollowing: 0 } }, run: { id: `cf-${item.id}`, task: item.prompt, counterfactualRerun: { baselineRunId: item.id === fixture.id ? "other-run" : `base-${item.id}` } } }));
  install(context, { evalSuite: { findUnique: async ({ where }: { where: { id: string } }) => where.id === "base-suite" ? { id: "base-suite", status: "completed", items: baseItems } : { id: "cf-suite", status: "completed", baselineSuiteId: "base-suite", items: cfItems } } });
  await rejects(new EvalsService().compareSuites("base-suite", "cf-suite"), /lineage mismatch/);
});

test("comparison rejects missing run or evaluation records before lineage checks", async (context) => {
  const baseItems = EVAL_FIXTURES.map((item) => ({ fixtureId: item.id, runId: `base-${item.id}`, evalResultId: `base-eval-${item.id}`, run: { id: `base-${item.id}`, task: item.prompt }, evalResult: { fixtureId: item.id, scores: { consistency: 40, instructionFollowing: 40 } } }));
  const cfItems = EVAL_FIXTURES.map((item) => ({ fixtureId: item.id, runId: `cf-${item.id}`, evalResultId: `cf-eval-${item.id}`, evalResult: { fixtureId: item.id, scores: { consistency: 40, instructionFollowing: 40 } }, run: { id: `cf-${item.id}`, task: item.prompt, counterfactualRerun: { baselineRunId: `base-${item.id}` } } }));
  cfItems[0].evalResult = null as never;
  install(context, { evalSuite: { findUnique: async ({ where }: { where: { id: string } }) => where.id === "base-suite" ? { id: "base-suite", status: "completed", items: baseItems } : { id: "cf-suite", status: "completed", baselineSuiteId: "base-suite", items: cfItems } } });
  await rejects(new EvalsService().compareSuites("base-suite", "cf-suite"), /Counterfactual run or evaluation is missing/);
});
