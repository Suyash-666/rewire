import { deepStrictEqual, equal, rejects, strictEqual } from "node:assert";
import { test, type TestContext } from "node:test";
import type { Job } from "bullmq";
import { prisma } from "@rewire/db";
import { AgentService } from "../agent/agent.service";
import { CounterfactualRerunJobData } from "./counterfactual-rerun.constants";
import { CounterfactualRerunProcessor } from "./counterfactual-rerun.processor";

function installPrisma(context: TestContext, overrides: Record<string, unknown>) {
  const client = prisma as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  for (const [model, methods] of Object.entries(overrides)) {
    originals.set(model, client[model]);
    client[model] = methods;
  }
  context.after(() => {
    for (const [model, original] of originals) client[model] = original;
  });
}

function makeJob(attemptsMade = 0, attempts = 3) {
  return {
    data: { rerunId: "rerun-1" },
    attemptsMade,
    opts: { attempts },
  } as Job<CounterfactualRerunJobData>;
}

const rerun = {
  id: "rerun-1",
  baselineRunId: "baseline-1",
  timelineId: "fork-1",
  status: "queued",
  resultRunId: null,
  baselineRun: { id: "baseline-1", agentId: "agent-1", task: "Repeat this task" },
  timeline: { id: "fork-1", agentId: "agent-1" },
};

test("worker runs the baseline task with the forked timeline and persists result link", async (context) => {
  const updates: Array<{ data: Record<string, unknown> }> = [];
  installPrisma(context, {
    agentRun: { findUnique: async () => null },
    counterfactualRerun: {
      findUnique: async () => rerun,
      update: async (input: { data: Record<string, unknown> }) => { updates.push(input); },
    },
  });
  const calls: unknown[][] = [];
  const agent = {
    generateResponse: async (...args: unknown[]) => {
      calls.push(args);
      return { runId: "result-run-1", content: "Fork result", trace: [] };
    },
  } as unknown as AgentService;
  const processor = new CounterfactualRerunProcessor(agent);

  await processor.process(makeJob());

  deepStrictEqual(calls, [["Repeat this task", undefined, "agent-1", "fork-1", "rerun-1"]]);
  equal(updates[0].data.status, "active");
  equal(updates[1].data.status, "completed");
  equal(updates[1].data.resultRunId, "result-run-1");
  strictEqual(updates[1].data.completedAt instanceof Date, true);
});

test("worker stores failed status and error after the final attempt", async (context) => {
  const updates: Array<{ data: Record<string, unknown> }> = [];
  installPrisma(context, {
    agentRun: { findUnique: async () => null },
    counterfactualRerun: {
      findUnique: async () => rerun,
      update: async (input: { data: Record<string, unknown> }) => { updates.push(input); },
    },
  });
  const agent = {
    generateResponse: async () => { throw new Error("Groq unavailable"); },
  } as unknown as AgentService;
  const processor = new CounterfactualRerunProcessor(agent);

  await rejects(processor.process(makeJob(2, 3)), { message: "Groq unavailable" });

  equal(updates[1].data.status, "failed");
  equal(updates[1].data.errorInfo, "Groq unavailable");
  strictEqual(updates[1].data.completedAt instanceof Date, true);
});

test("worker leaves transient failures active for BullMQ retry", async (context) => {
  const updates: Array<{ data: Record<string, unknown> }> = [];
  installPrisma(context, {
    agentRun: { findUnique: async () => null },
    counterfactualRerun: {
      findUnique: async () => rerun,
      update: async (input: { data: Record<string, unknown> }) => { updates.push(input); },
    },
  });
  const agent = {
    generateResponse: async () => { throw new Error("Temporary failure"); },
  } as unknown as AgentService;
  const processor = new CounterfactualRerunProcessor(agent);

  await rejects(processor.process(makeJob(0, 3)), { message: "Temporary failure" });

  equal(updates.length, 1);
  equal(updates[0].data.status, "active");
});

test("retry recovers a persisted result run after completed status save fails", async (context) => {
  let persistedRun: { id: string } | null = null;
  let completionSaveFailures = 1;
  let successfulLinks = 0;
  let agentCalls = 0;
  installPrisma(context, {
    agentRun: {
      findUnique: async () => persistedRun,
    },
    counterfactualRerun: {
      findUnique: async () => rerun,
      update: async (input: { data: Record<string, unknown> }) => {
        if (input.data.status === "completed" && completionSaveFailures > 0) {
          completionSaveFailures -= 1;
          throw new Error("temporary completed-status write failure");
        }
        if (input.data.status === "completed") successfulLinks += 1;
      },
    },
  });
  const agent = {
    generateResponse: async () => {
      agentCalls += 1;
      persistedRun = { id: "result-run-1" };
      return { runId: "result-run-1", content: "Fork result", trace: [] };
    },
  } as unknown as AgentService;
  const processor = new CounterfactualRerunProcessor(agent);

  await rejects(processor.process(makeJob(0, 3)), {
    message: "temporary completed-status write failure",
  });
  await processor.process(makeJob(1, 3));

  equal(agentCalls, 1);
  equal(successfulLinks, 1);
});
