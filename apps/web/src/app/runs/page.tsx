"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeftRight,
  CircleDot,
  LoaderCircle,
  Network,
  Play,
  RefreshCw,
  Sparkles,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type MemorySummary = { id: string; agentId: string; timelineId?: string | null };
type Timeline = { id: string; name: string; parentTimelineId?: string | null };
type TraceEvent = {
  id?: string;
  tool?: string;
  operation?: string;
  status?: string;
  durationMs?: number;
  arguments?: unknown;
  result?: unknown;
  error?: unknown;
};
type RunResponse = {
  runId: string;
  conversationId: string;
  content: string;
  model: string;
  trace?: TraceEvent[];
};

const DEFAULT_PROMPT =
  "Plan a 3-day Goa trip. Use my saved preferences and previous travel experience. Recommend a suitable beach area and boutique stay. Follow all saved instructions. Explain which memories influenced your recommendations.";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null && "message" in body
        ? body.message
        : `Request failed (${response.status})`;
    throw new Error(Array.isArray(message) ? message.join(", ") : String(message));
  }
  return body as T;
}

export default function RunsPage() {
  const [memories, setMemories] = useState<MemorySummary[]>([]);
  const [timelines, setTimelines] = useState<Timeline[]>([]);
  const [agentId, setAgentId] = useState("");
  const [timelineId, setTimelineId] = useState("");
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [loadingAgents, setLoadingAgents] = useState(true);
  const [loadingTimelines, setLoadingTimelines] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [runResult, setRunResult] = useState<RunResponse | null>(null);

  const agents = useMemo(
    () => [...new Set(memories.map((memory) => memory.agentId))].sort(),
    [memories],
  );

  const loadAgents = useCallback(async () => {
    setLoadingAgents(true);
    setError("");
    try {
      const list = await api<MemorySummary[]>("/memories");
      setMemories(list);
      setAgentId((current) => current || list[0]?.agentId || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load agents.");
    } finally {
      setLoadingAgents(false);
    }
  }, []);

  useEffect(() => {
    const task = Promise.resolve().then(() => loadAgents());
    return () => {
      void task;
    };
  }, [loadAgents]);

  useEffect(() => {
    if (!agentId) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (!active) return undefined;
        setLoadingTimelines(true);
        return api<Timeline[]>(`/timelines?agentId=${encodeURIComponent(agentId)}`);
      })
      .then((list) => {
        if (!active || !list) return;
        setTimelines(list);
        setTimelineId((current) =>
          list.some((item) => item.id === current) ? current : list[0]?.id || "",
        );
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Could not load timelines.");
        }
      })
      .finally(() => {
        if (active) setLoadingTimelines(false);
      });
    return () => {
      active = false;
    };
  }, [agentId]);

  async function startRun(event: FormEvent) {
    event.preventDefault();
    if (!prompt.trim()) return;
    setRunning(true);
    setError("");
    setRunResult(null);
    try {
      const result = await api<RunResponse>("/agent/chat", {
        method: "POST",
        body: JSON.stringify({
          prompt: prompt.trim(),
          ...(agentId ? { agentId } : {}),
          ...(agentId && timelineId ? { timelineId } : {}),
        }),
      });
      setRunResult(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Agent run failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/80">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-lg bg-violet-500/15 text-violet-300">
              <Sparkles size={15} />
            </span>
            Rewire
            <span className="hidden text-zinc-600 sm:inline">/</span>
            <span className="hidden font-normal text-zinc-400 sm:inline">Runs</span>
          </Link>
          <nav className="flex items-center gap-1 text-xs" aria-label="Main navigation">
            <Link href="/" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Overview</Link>
            <Link href="/runs" aria-current="page" className="rounded-md bg-zinc-900 px-3 py-2 text-zinc-100">Runs</Link>
            <Link href="/memory-graph" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Memory graph</Link>
            <Link href="/diff" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Diff</Link>
            <Link href="/evaluation" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Evaluation</Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-7 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-300">
              <Play size={13} />
              Travel Concierge runtime
            </div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Start an agent run</h1>
            <p className="mt-1.5 text-sm text-zinc-500">
              Run a real persisted Travel Concierge task against an agent and timeline, then inspect memories and diffs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAgents()}
            disabled={loadingAgents || running}
            className="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 text-xs text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 disabled:opacity-50"
          >
            <RefreshCw size={13} className={loadingAgents ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        <form onSubmit={startRun} className="mb-6 space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[11px] font-medium text-zinc-500">
              AGENT
              <select
                value={agentId}
                onChange={(event) => setAgentId(event.target.value)}
                disabled={loadingAgents || running}
                className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60 disabled:opacity-50"
              >
                <option value="">{loadingAgents ? "Loading agents…" : agents.length ? "No agent (stateless)" : "No agents with memories"}</option>
                {agents.map((id) => (
                  <option key={id} value={id}>{id}</option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-medium text-zinc-500">
              TIMELINE
              <select
                value={timelineId}
                onChange={(event) => setTimelineId(event.target.value)}
                disabled={!agentId || loadingTimelines || running}
                className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-200 outline-none focus:border-violet-500/60 disabled:opacity-50"
              >
                <option value="">{loadingTimelines ? "Loading timelines…" : timelines.length ? "Select timeline" : "No timelines found"}</option>
                {timelines.map((timeline) => (
                  <option key={timeline.id} value={timeline.id}>
                    {timeline.name}{timeline.parentTimelineId ? " · fork" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-[11px] font-medium text-zinc-500">
            PROMPT
            <textarea
              rows={4}
              maxLength={10000}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              disabled={running}
              className="mt-1.5 w-full resize-y rounded-md border border-zinc-800 bg-zinc-950 p-3 text-xs leading-6 text-zinc-200 outline-none focus:border-violet-500/60 disabled:opacity-60"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={running || !prompt.trim()}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-violet-500 px-4 text-xs font-medium text-white transition hover:bg-violet-400 disabled:opacity-50"
            >
              {running ? <LoaderCircle size={13} className="animate-spin" /> : <Play size={13} />}
              {running ? "Running agent…" : "Start Travel Concierge run"}
            </button>
            <Link href="/memory-graph" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-zinc-800 px-3 text-xs text-zinc-300 hover:border-violet-500/40">
              <Network size={13} />
              Memory graph
            </Link>
            <Link href="/diff" className="inline-flex h-9 items-center gap-1.5 rounded-md border border-zinc-800 px-3 text-xs text-zinc-300 hover:border-violet-500/40">
              <ArrowLeftRight size={13} />
              Diff
            </Link>
          </div>
        </form>

        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/[0.06] px-3.5 py-3 text-xs text-rose-200">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {runResult && (
          <section className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/30 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Persisted run ID</p>
                <code className="font-mono text-xs text-violet-300">{runResult.runId}</code>
              </div>
              <span className="rounded border border-zinc-800 px-2 py-1 font-mono text-[10px] text-zinc-400">
                {runResult.model}
              </span>
            </div>

            <div>
              <p className="mb-2 text-[10px] uppercase tracking-wider text-zinc-500">Agent response</p>
              <div className="whitespace-pre-wrap rounded-md border border-zinc-800 bg-zinc-950/70 p-4 text-[13px] leading-6 text-zinc-200">
                {runResult.content}
              </div>
            </div>

            <div>
              <p className="mb-2 text-[10px] uppercase tracking-wider text-zinc-500">
                Execution trace ({runResult.trace?.length ?? 0} steps)
              </p>
              {runResult.trace?.length ? (
                <div className="space-y-2">
                  {runResult.trace.map((step, index) => (
                    <div key={step.id ?? index} className="rounded-md border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
                      <div className="flex items-center gap-2">
                        <CircleDot size={12} className="text-violet-300" />
                        <span className="font-mono text-zinc-200">{step.tool ?? "unknown"}</span>
                        <span className="text-[10px] text-zinc-500">{step.status ?? "unknown"}</span>
                        {typeof step.durationMs === "number" && (
                          <span className="ml-auto text-[10px] text-zinc-600">{step.durationMs} ms</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-600">No tool or memory retrieval events were recorded.</p>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
