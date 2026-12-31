import { deepStrictEqual, equal, rejects } from "node:assert";
import { test, type TestContext } from "node:test";
import {
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { prisma } from "@rewire/db";
import { TimelineService } from "./timeline.service";

function stubPrisma(context: TestContext, overrides: Record<string, unknown>) {
  const client = prisma as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  for (const [key, value] of Object.entries(overrides)) {
    originals.set(key, client[key]);
    client[key] = value;
  }
  context.after(() => {
    for (const [key, value] of originals) {
      client[key] = value;
    }
  });
}

test("forkTimeline copies active memories atomically, records SurgeryOp note, and reads result outside transaction", async (context) => {
  const createdMemories: Array<Record<string, unknown>> = [];
  let txOptions: unknown;
  let findUniqueOutsideTx = false;
  let insideTx = false;

  const tx = {
    timeline: {
      findUnique: async () => ({
        id: "main-tl",
        agentId: "agent-1",
        name: "Main",
        memories: [
          {
            id: "mem-1",
            agentId: "agent-1",
            content: "Prefers boutique beach stays in South Goa.",
            type: "preference",
            pinned: true,
          },
        ],
      }),
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: "fork-tl",
        ...data,
      }),
    },
    memory: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        createdMemories.push(data);
        return { id: "mem-copy-1", ...data };
      },
    },
  };

  stubPrisma(context, {
    $transaction: async (
      callback: (client: typeof tx) => Promise<unknown>,
      options?: unknown,
    ) => {
      txOptions = options;
      insideTx = true;
      try {
        return await callback(tx);
      } finally {
        insideTx = false;
      }
    },
    timeline: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        findUniqueOutsideTx = !insideTx;
        return {
          id: where.id,
          name: "Goa Counterfactual",
          parentTimelineId: "main-tl",
          parentTimeline: { id: "main-tl", name: "Main" },
          memories: createdMemories,
        };
      },
    },
  });

  const service = new TimelineService();
  const result = (await service.forkTimeline("main-tl", {
    name: "Goa Counterfactual",
    actor: "user",
    note: "Create an isolated counterfactual timeline.",
  })) as { id: string; parentTimelineId: string; memories: Array<Record<string, unknown>> };

  equal(result.id, "fork-tl");
  equal(result.parentTimelineId, "main-tl");
  equal(findUniqueOutsideTx, true);
  deepStrictEqual(txOptions, { maxWait: 10_000, timeout: 15_000 });
  equal(createdMemories.length, 1);
  equal(createdMemories[0].timelineId, "fork-tl");
  equal(createdMemories[0].pinned, true);
  equal(
    (createdMemories[0].surgeryOps as { create: { details: { note: string } } }).create.details.note,
    "Create an isolated counterfactual timeline.",
  );
  equal(
    (
      createdMemories[0].versions as {
        create: { provenance: { create: { source: string; metadata: { sourceTimelineId: string; sourceMemoryId: string } } } };
      }
    ).create.provenance.create.source,
    "timeline_fork",
  );
});

test("forkTimeline preserves NotFoundException when source timeline does not exist", async (context) => {
  stubPrisma(context, {
    $transaction: async (callback: (client: unknown) => Promise<unknown>) =>
      callback({
        timeline: { findUnique: async () => null },
      }),
  });

  const service = new TimelineService();
  await rejects(
    service.forkTimeline("missing-tl", { name: "Fork", actor: "user", note: "test" }),
    NotFoundException,
  );
});

test("forkTimeline maps Prisma P2028 timeout to ServiceUnavailableException with clear message", async (context) => {
  stubPrisma(context, {
    $transaction: async () => {
      throw Object.assign(new Error("Unable to start a transaction in the given time."), {
        code: "P2028",
      });
    },
  });

  const service = new TimelineService();
  await rejects(
    service.forkTimeline("main-tl", { name: "Fork", actor: "user", note: "test" }),
    (error: unknown) =>
      error instanceof ServiceUnavailableException &&
      /Could not start the timeline fork transaction in time/.test(error.message),
  );
});

test("forkTimeline maps unexpected database errors to InternalServerErrorException", async (context) => {
  stubPrisma(context, {
    $transaction: async () => {
      throw new Error("connection reset");
    },
  });

  const service = new TimelineService();
  await rejects(
    service.forkTimeline("main-tl", { name: "Fork", actor: "user", note: "test" }),
    InternalServerErrorException,
  );
});
