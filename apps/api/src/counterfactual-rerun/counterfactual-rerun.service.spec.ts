import { deepStrictEqual, equal, rejects } from "node:assert";
import { test, type TestContext } from "node:test";
import { prisma } from "@rewire/db";
import { CounterfactualRerunService } from "./counterfactual-rerun.service";

type PrismaOverrides = {
  agentRun?: Record<string, unknown>;
  timeline?: Record<string, unknown>;
  counterfactualRerun?: Record<string, unknown>;
};

function installPrisma(context: TestContext, overrides: PrismaOverrides) {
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

function makeService(add: (...args: unknown[]) => Promise<unknown>) {
  const queue = { add, close: async () => undefined };
  return new CounterfactualRerunService(queue as never);
}

const baseline = { id: "run-1", agentId: "agent-1", task: "What is remembered?" };
const timeline = { id: "timeline-fork", agentId: "agent-1" };

test("enqueue creates a queued job for a valid baseline and fork", async (context) => {
  let added: unknown[] | undefined;
  installPrisma(context, {
    agentRun: { findUnique: async () => baseline },
    timeline: { findUnique: async () => timeline },
    counterfactualRerun: {
      upsert: async () => ({
        id: "rerun-1",
        baselineRunId: "run-1",
        timelineId: "timeline-fork",
        status: "queued",
        createdAt: new Date("2026-12-27T00:00:00Z"),
      }),
    },
  });
  const service = makeService(async (...args) => { added = args; return {}; });

  const result = await service.enqueue("run-1", "timeline-fork");

  equal(result.id, "rerun-1");
  equal(result.status, "queued");
  deepStrictEqual(added?.[2], {
    jobId: "rerun-1",
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: false,
    removeOnFail: false,
  });
});

test("duplicate enqueue returns and queues the same logical rerun ID", async (context) => {
  let upserts = 0;
  const jobIds: unknown[] = [];
  installPrisma(context, {
    agentRun: { findUnique: async () => baseline },
    timeline: { findUnique: async () => timeline },
    counterfactualRerun: {
      upsert: async () => {
        upserts += 1;
        return {
          id: "rerun-existing",
          baselineRunId: "run-1",
          timelineId: "timeline-fork",
          status: "active",
          createdAt: new Date("2026-12-27T00:00:00Z"),
        };
      },
    },
  });
  const service = makeService(async (_name, _data, options) => {
    jobIds.push((options as { jobId: string }).jobId);
    return {};
  });

  const first = await service.enqueue("run-1", "timeline-fork");
  const second = await service.enqueue("run-1", "timeline-fork");

  equal(upserts, 2);
  equal(first.id, second.id);
  deepStrictEqual(jobIds, ["rerun-existing", "rerun-existing"]);
});

test("repeated enqueue does not queue completed or permanently failed reruns", async (context) => {
  let status = "completed";
  let queueAdds = 0;
  installPrisma(context, {
    agentRun: { findUnique: async () => baseline },
    timeline: { findUnique: async () => timeline },
    counterfactualRerun: {
      upsert: async () => ({
        id: "rerun-terminal",
        baselineRunId: "run-1",
        timelineId: "timeline-fork",
        status,
        createdAt: new Date("2026-12-27T00:00:00Z"),
      }),
    },
  });
  const service = makeService(async () => { queueAdds += 1; return {}; });

  const completed = await service.enqueue("run-1", "timeline-fork");
  status = "failed";
  const failed = await service.enqueue("run-1", "timeline-fork");

  equal(completed.status, "completed");
  equal(failed.status, "failed");
  equal(queueAdds, 0);
});

test("enqueue rejects a missing baseline run", async (context) => {
  installPrisma(context, { agentRun: { findUnique: async () => null } });
  const service = makeService(async () => ({}));
  await rejects(service.enqueue("missing", "timeline-fork"), { message: "Baseline run not found" });
});

test("enqueue rejects a timeline owned by another agent", async (context) => {
  installPrisma(context, {
    agentRun: { findUnique: async () => baseline },
    timeline: { findUnique: async () => ({ ...timeline, agentId: "agent-other" }) },
  });
  const service = makeService(async () => ({}));
  await rejects(service.enqueue("run-1", "timeline-other"), {
    message: "Timeline does not belong to the baseline run agent",
  });
});

test("enqueue rejects an unknown target timeline", async (context) => {
  installPrisma(context, {
    agentRun: { findUnique: async () => baseline },
    timeline: { findUnique: async () => null },
  });
  const service = makeService(async () => ({}));
  await rejects(service.enqueue("run-1", "missing-timeline"), {
    message: "Timeline not found",
  });
});

test("status endpoint returns the persisted result and trace run data", async (context) => {
  installPrisma(context, {
    counterfactualRerun: {
      findUnique: async () => ({
        id: "rerun-1",
        baselineRunId: "run-1",
        timelineId: "timeline-fork",
        status: "completed",
        errorInfo: null,
        createdAt: new Date("2026-12-27T00:00:00Z"),
        completedAt: new Date("2026-12-27T00:01:00Z"),
        resultRun: {
          result: { content: "Fork result", model: "test-model" },
          trace: [{ id: "trace-1", status: "success" }],
        },
      }),
    },
  });
  const service = makeService(async () => ({}));

  const result = await service.getById("rerun-1");

  equal(result.status, "completed");
  deepStrictEqual(result.result, { content: "Fork result", model: "test-model" });
  deepStrictEqual(result.trace, [{ id: "trace-1", status: "success" }]);
});
