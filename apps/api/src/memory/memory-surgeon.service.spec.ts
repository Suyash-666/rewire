import { deepStrictEqual, equal, ok, rejects } from "node:assert";
import { test, type TestContext } from "node:test";
import { prisma } from "@rewire/db";
import { MemoryService } from "./memory.service";
import { TimelineService } from "../timeline/timeline.service";

const service = new MemoryService();
const timelineService = new TimelineService();
const noteError = { message: "A non-empty surgery note is required" };

function installTransaction(context: TestContext, transaction: object) {
  const client = prisma as unknown as {
    $transaction: (callback: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
  };
  const original = client.$transaction;
  client.$transaction = (async (callback) => callback(transaction)) as typeof client.$transaction;
  context.after(() => {
    client.$transaction = original;
  });
}

test("PATCH /memories/:id rejects missing and blank surgery notes", async () => {
  for (const note of [undefined, "  "]) {
    await rejects(
      service.updateMemory("memory-1", { content: "Updated content", note }),
      noteError,
    );
  }
});

test("PATCH /memories/:id records the surgery note in audit details", async (context) => {
  let auditData: { details: unknown } | undefined;
  const tx = {
    memory: {
      findFirst: async () => ({ id: "memory-1", content: "Before", type: "fact", pinned: false }),
      update: async () => undefined,
      findUnique: async () => ({ id: "memory-1" }),
    },
    memoryVersion: {
      findFirst: async () => ({ version: 2 }),
      create: async () => undefined,
    },
    surgeryOp: {
      create: async (input: { data: { details: unknown } }) => { auditData = input.data; },
    },
  };
  installTransaction(context, tx);
  const client = prisma as unknown as { timeline: { findUnique: unknown } };
  const originalFindUnique = client.timeline.findUnique;
  client.timeline.findUnique = async () => ({ id: "timeline-2", name: "Branch" });
  context.after(() => { client.timeline.findUnique = originalFindUnique; });

  await service.updateMemory("memory-1", { content: "After", note: "Corrected an outdated fact" });

  ok(auditData);
  deepStrictEqual(auditData.details, { version: 3, note: "Corrected an outdated fact" });
});

test("PATCH /memories/:id/pin rejects missing and blank surgery notes", async () => {
  for (const note of [undefined, "  "]) {
    await rejects(service.setPinned("memory-1", { pinned: true, note }), noteError);
  }
});

test("PATCH /memories/:id/pin records the surgery note in audit details", async (context) => {
  let auditData: { details: unknown } | undefined;
  const tx = {
    memory: {
      findFirst: async () => ({ id: "memory-1", content: "Keep this", type: "fact", pinned: false }),
      update: async () => undefined,
      findUnique: async () => ({ id: "memory-1" }),
    },
    memoryVersion: {
      findFirst: async () => ({ version: 2 }),
      create: async () => undefined,
    },
    surgeryOp: {
      create: async (input: { data: { details: unknown } }) => { auditData = input.data; },
    },
  };
  installTransaction(context, tx);
  const client = prisma as unknown as { timeline: { findUnique: unknown } };
  const originalFindUnique = client.timeline.findUnique;
  client.timeline.findUnique = async () => ({ id: "timeline-2", name: "Branch" });
  context.after(() => { client.timeline.findUnique = originalFindUnique; });

  await service.setPinned("memory-1", { pinned: true, note: "This is important" });

  ok(auditData);
  deepStrictEqual(auditData.details, { version: 3, note: "This is important" });
});

test("DELETE /memories/:id rejects missing and blank surgery notes", async () => {
  for (const note of [undefined, "  "]) {
    await rejects(service.forgetMemory("memory-1", { note }), noteError);
  }
});

test("DELETE /memories/:id records the note and only soft-forgets the memory", async (context) => {
  let updateData: Record<string, unknown> | undefined;
  let auditData: { details: unknown } | undefined;
  let hardDeleteCalls = 0;
  const tx = {
    memory: {
      findFirst: async () => ({ id: "memory-1", content: "Retire this", type: "fact", pinned: false }),
      update: async (input: { data: Record<string, unknown> }) => { updateData = input.data; },
      delete: async () => { hardDeleteCalls += 1; },
    },
    surgeryOp: {
      create: async (input: { data: { details: unknown } }) => { auditData = input.data; },
    },
  };
  installTransaction(context, tx);
  const client = prisma as unknown as { timeline: { findUnique: unknown } };
  const originalFindUnique = client.timeline.findUnique;
  client.timeline.findUnique = async () => ({ id: "timeline-2", name: "Branch" });
  context.after(() => { client.timeline.findUnique = originalFindUnique; });

  const result = await service.forgetMemory("memory-1", { note: "No longer relevant" });

  ok(updateData?.forgottenAt instanceof Date);
  equal(hardDeleteCalls, 0);
  ok(auditData);
  const details = auditData.details as { forgottenAt: string; note: string };
  equal(details.note, "No longer relevant");
  equal(details.forgottenAt, (updateData.forgottenAt as Date).toISOString());
  equal((result as { id: string }).id, "memory-1");
});

test("POST /timelines/:id/fork rejects missing and blank surgery notes", async () => {
  for (const note of [undefined, "  "]) {
    await rejects(timelineService.forkTimeline("timeline-1", { name: "Branch", note }), noteError);
  }
});

test("POST /timelines/:id/fork records the note in each fork audit record", async (context) => {
  let memoryCreateData: { surgeryOps: { create: { details: unknown } }; versions: { create: { provenance: { create: unknown } } } } | undefined;
  const sourceTimeline = {
    id: "timeline-1",
    name: "Main",
    agentId: "agent-1",
    memories: [{ id: "memory-1", content: "Copy me", type: "fact", pinned: true, agentId: "agent-1" }],
  };
  let timelineReads = 0;
  const tx = {
    timeline: {
      findUnique: async () => {
        timelineReads += 1;
        return timelineReads === 1 ? sourceTimeline : { id: "timeline-2", name: "Branch" };
      },
      create: async () => ({ id: "timeline-2" }),
    },
    memory: {
      create: async (input: { data: typeof memoryCreateData }) => { memoryCreateData = input.data; },
    },
  };
  installTransaction(context, tx);
  const client = prisma as unknown as { timeline: { findUnique: unknown } };
  const originalFindUnique = client.timeline.findUnique;
  client.timeline.findUnique = async () => ({ id: "timeline-2", name: "Branch" });
  context.after(() => { client.timeline.findUnique = originalFindUnique; });

  await timelineService.forkTimeline("timeline-1", {
    name: "Branch",
    actor: "user",
    note: "Explore a separate direction",
  });

  ok(memoryCreateData);
  const auditDetails = memoryCreateData.surgeryOps.create.details as { note: string; sourceMemoryId: string };
  equal(auditDetails.note, "Explore a separate direction");
  equal(auditDetails.sourceMemoryId, "memory-1");
  deepStrictEqual(memoryCreateData.versions.create.provenance.create, {
    source: "timeline_fork",
    actor: "user",
    metadata: { sourceTimelineId: "timeline-1", sourceMemoryId: "memory-1" },
  });
});
