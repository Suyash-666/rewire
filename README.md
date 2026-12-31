# Rewire — Agentic Memory Surgery Studio

Rewire is an AI-agent memory control plane that makes persistent agent memory inspectable, editable, versioned, and testable.

Instead of treating an AI agent's memory as a black box, Rewire lets developers inspect what an agent remembers, surgically change its memories, fork timelines, rerun the same task, and compare the resulting decisions.

## Core Workflow

**Run → Inspect Memory → Perform Surgery → Counterfactual Rerun → Compare → Evaluate**

## Features

### AI Agent Runtime
- Groq-powered agent execution.
- Tool calling and execution traces.
- Persistent conversations and message history.
- Optional agent and timeline context.

### Memory Engine
- Persistent agent memories.
- Memory version history.
- Provenance and surgery audit records.
- Pin and soft-forget operations.
- Independent timeline creation and forking.
- Memory context injected into agent execution.

### Memory Graph and Surgeon
- Browse memories by agent and timeline.
- Inspect memory details, versions, and provenance.
- Edit memories with an audit note.
- Pin or unpin memories.
- Soft-forget memories.
- Fork timelines with a recorded reason.

### Counterfactual Execution
- Background jobs powered by Redis and BullMQ.
- Rerun baseline tasks against forked timelines.
- Job status, execution results, and trace persistence.
- Retry and idempotency protections.

### Run Diff
- Compare baseline and counterfactual answers.
- Identify added, removed, and unchanged answer content.
- Compare execution trace steps and changed fields.
- Inspect counterfactual rerun status.

### Evaluation System
- Ten evaluation fixtures.
- Consistency and instruction-following scores.
- Per-criterion evaluation results.
- Evaluation suite execution.
- Baseline and counterfactual suite comparison.
- CLI evaluation workflow.

## Architecture

```text
                 Developer / User
                        |
                 Next.js Web Studio
                        |
       +----------------+----------------+
       |                |                |
   Memory Graph      Run Diff       Evaluation UI
       |                |                |
       +----------------+----------------+
                        |
                   NestJS API
                        |
       +----------------+----------------+
       |                |                |
   Agent Runtime    Memory Engine    Evaluation
       |                |                |
       +----------------+----------------+
                        |
             PostgreSQL + Prisma
                        |
                 Redis + BullMQ
                        |
              Counterfactual Worker
                        |
                 Groq API
```

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript |
| Backend | NestJS, Node.js, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| AI API | Groq |
| Background jobs | Redis, BullMQ |
| Package manager | pnpm |

## Repository Structure

```text
rewire/
├── apps/
│   ├── api/              # NestJS backend and agent runtime
│   └── web/              # Next.js dashboard
├── packages/
│   └── db/               # Prisma schema and migrations
├── infra/                # Local infrastructure configuration
├── package.json
└── pnpm-workspace.yaml
```

## Getting Started

### Prerequisites

- Node.js
- pnpm
- Docker Desktop
- PostgreSQL and Redis through the provided infrastructure
- A Groq API key

### Installation

```bash
git clone https://github.com/Suyash-666/rewire.git
cd rewire
pnpm install
```

Configure the root `.env` file with the database connection, Redis connection, and Groq API credentials required by the application.

Start Docker Desktop, then start the project's infrastructure using its Compose configuration:

```bash
docker compose -f infra/docker-compose.yml up -d
```

### Database

Load the database URL from `.env` into the current Git Bash session:

```bash
set -a
source <(grep -E '^DATABASE_URL=' .env)
set +a
```

Apply the committed Prisma migrations:

```bash
pnpm --filter @rewire/db exec prisma migrate deploy --schema prisma/schema.prisma
```

Generate the Prisma client and build the database package:

```bash
pnpm --filter @rewire/db exec prisma generate --schema prisma/schema.prisma
pnpm --filter @rewire/db build
```

### Run the application

```bash
pnpm dev
```

Run the API and web applications using the workspace development scripts.

## Evaluation CLI

The repository includes an evaluation CLI:

```bash
pnpm eval
```

It communicates with the running API and executes the evaluation suite. Evaluation runs create persisted records, so use it when the API, database, and required infrastructure are ready.

## Main API Capabilities

| Area | Endpoint |
|---|---|
| Agent chat | `POST /agent/chat` |
| Memory CRUD | `/memories` |
| Memory pinning | `PATCH /memories/:id/pin` |
| Timeline management | `/timelines` |
| Counterfactual reruns | `/counterfactual-reruns` |
| Run comparison | `GET /runs/:id/diff/:otherId` |
| Single evaluation | `POST /evals/run` |
| Evaluation fixtures | `GET /evals/fixtures` |
| Evaluation suites | `POST /evals/suites` |
| Suite comparison | `GET /evals/suites/:baselineSuiteId/compare/:counterfactualSuiteId` |

## Project Goal

Rewire explores how persistent memory influences AI-agent decisions and provides an auditable workflow for changing that memory and measuring the consequences.

The central idea is simple:

**Don't just inspect what an AI agent answers. Inspect what it remembers, change that memory, and measure what changes.**

## How Rewire Differs from Mem0, Zep, and Letta

- **Mem0**, **Zep**, and **Letta** primarily focus on storing, indexing, and retrieving persistent memory for agents at runtime.
- **Rewire** treats agent memory as a controllable, versioned artifact: every memory carries provenance and version history, and edits, pins, soft-forgets, and timeline forks require audited `SurgeryOp` records.
- Instead of only improving recall, Rewire lets you **fork a timeline**, rerun the exact same task via **BullMQ counterfactual execution**, inspect a side-by-side **answer + execution trace diff**, and measure the impact with a **10-fixture evaluation suite**.
- In short: Rewire is a **memory surgery and counterfactual evaluation studio**, not just a memory store.

---

Built by Suyash Pawar.
