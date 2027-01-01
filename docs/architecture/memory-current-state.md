# Rewire Memory System — Current State

**Inspection:** Day 15
**Date:** 2027-01-01
**Scope:** Existing Prisma schema, memory service, timeline service,
controllers, tests and migration history.

## 1. Current data model

### Agent
An Agent owns memories and timelines.

### Timeline
A timeline belongs to an agent and can reference a parent timeline
through `parentTimelineId`.

A timeline also owns its own memory records.

### Memory
Current fields:

- `id`
- `content`
- `type`
- `pinned`
- `forgottenAt`
- `agentId`
- `timelineId`
- `createdAt`
- `updatedAt`

Indexes exist for `agentId`, `timelineId` and `forgottenAt`.

### MemoryVersion
Stores historical snapshots of a memory:

- version number
- content
- type
- pinned state
- creation timestamp

The `(memoryId, version)` pair is unique.

### Provenance
A provenance record belongs to a memory version and stores:

- source
- actor
- optional JSON metadata
- creation timestamp

### SurgeryOp
Stores memory operations, actor, optional JSON details and timestamp.

This provides an audit trail for creation, editing, pinning,
forgetting and timeline forks.

## 2. Current memory retrieval

`MemoryService.getContextMemories(agentId, timelineId?)` uses
`buildContextMemoryQuery`.

The query:

1. Restricts results to the requested agent.
2. Excludes records where `forgottenAt` is not null.
3. Restricts to the exact timeline when a timeline ID is supplied.
4. Orders pinned memories before unpinned memories.
5. Orders each group by newest creation time.
6. Limits results to 50.
7. Selects ID, content, type and pinned state.

This is database-backed, exact-scope retrieval. It is not semantic
retrieval and does not use embeddings or vector similarity.

The separate memory listing endpoint also excludes forgotten records.
It can filter by agent and timeline and includes memory versions
and provenance.

The agent-to-service caller path was not verified in this inspection:
the attempted source search failed because `rg` was unavailable.
Do not treat caller-level integration as newly verified by this report.

## 3. Current memory mutations

### Create
Memory creation validates the agent and content, associates the
memory with a valid timeline, creates version 1, records provenance
and creates a `create` SurgeryOp.

### Edit
Editing updates the current memory, creates a new version and
records an `update` SurgeryOp with the required surgery note.

### Pin and unpin
Pinning changes the current pinned state, creates a new version
and records a `pin` or `unpin` SurgeryOp.

A request that does not change the existing pin state returns
without creating another version.

### Soft-forget
Forgetting sets `forgottenAt` and records a `forget` SurgeryOp.
It does not physically delete the memory.

The context query excludes forgotten memories.

## 4. Current timeline fork behaviour

The fork operation:

1. Loads the source timeline and its non-forgotten memories.
2. Creates a child timeline with `parentTimelineId`.
3. Copies each active source memory into the child timeline.
4. Copies content, type and pinned state.
5. Creates a new version and provenance record for each copy.
6. Records a fork SurgeryOp with source memory and timeline IDs
   and the supplied surgery note.

Important distinction:

**The current implementation copies memories into the child timeline.**
It does not dynamically inherit parent memories during retrieval.

The child timeline's parent relationship exists, but the inspected
context query filters by exact `timelineId`.

## 5. Existing tests

The inspected memory tests cover:

- Agent and timeline filtering.
- Exclusion of forgotten memories.
- Pinned-first ordering and bounded memory context.
- Empty memory context behaviour.
- Required surgery notes.
- Surgery audit details for edits, pins and forgetting.
- Fork audit details and copied-memory provenance.

These tests establish useful current behaviour. They do not establish
bi-temporal correctness or historical as-of retrieval.

## 6. Gaps identified

### G1 — No bi-temporal timestamps
The schema does not distinguish when a memory was recorded from
when the information is valid in the real world.

Missing:
- `recordedAt`
- `validFrom`
- `validUntil`

### G2 — No replacement lineage
There is no `supersedesId` relationship connecting a new memory
to the older memory it replaces.

### G3 — No as-of retrieval
The context query cannot answer:
"What did this agent know or believe on a particular date?"

### G4 — No explicit active/expired state
Soft-forgetting is represented through `forgottenAt`, but expiration
based on validity dates does not exist.

A forgotten memory and an expired memory must remain distinct concepts.

### G5 — Exact timeline scope
Retrieval only selects memories assigned to the requested timeline.
Forking currently works by copying memories, not by dynamically
resolving parent and child memory inheritance.

This behaviour must be preserved or deliberately redesigned;
it must not change accidentally during the temporal upgrade.

### G6 — Retrieval quality is basic
Retrieval currently uses pinned-first and newest-first ordering,
with a fixed limit of 50.

There is no embedding search, semantic ranking or hybrid retrieval.

### G7 — Caller-level retrieval verification incomplete
The inspection report could not search the complete agent call path
because ripgrep was unavailable in the terminal environment.
The service query itself was inspected, but caller-level wiring
requires a separate source inspection.

## 7. Migration history

Six migration directories were present during inspection:

- Initial Rewire schema
- Conversations and messages
- Memory engine foundation
- Counterfactual reruns
- Evaluation results
- Evaluation suites

The inspection terminal did not have `DATABASE_URL` configured,
so live migration status was not established by that command.

## 8. Design constraints for the next days

1. Preserve existing memory creation and surgery behaviour.
2. Preserve soft-forget semantics.
3. Preserve version and provenance history.
4. Preserve exact current timeline scoping unless a deliberate
   inheritance design is approved.
5. Make temporal fields nullable initially to protect existing data.
6. Keep recorded time distinct from real-world validity time.
7. Ensure expired memories are not confused with forgotten memories.
8. Add tests before relying on historical retrieval behaviour.

## 9. Day 15 conclusion

The existing system is a persistent, versioned, provenance-aware
memory store with timeline-scoped retrieval and auditable memory
surgery.

It is not yet a bi-temporal memory system.

The next planned task is to design the temporal model before
implementing its migration.
