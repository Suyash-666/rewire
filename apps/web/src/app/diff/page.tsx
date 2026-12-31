"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeftRight, Check, CircleDot, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { getDiffScreenState } from "./diff-state";
import { formatTraceValue } from "./format-value";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
type AnswerPart = { kind: "unchanged" | "added" | "removed"; text: string };
type TraceStep = { kind: "unchanged" | "added" | "removed" | "changed"; baselineIndex: number | null; counterfactualIndex: number | null; baseline: unknown; counterfactual: unknown; changes: Record<string, { baseline: unknown; counterfactual: unknown }>; memoryRead: boolean };
type DiffData = { baselineRunId: string; counterfactualRunId: string; baselineTimelineId: string | null; counterfactualTimelineId: string | null; baselineAnswer: string; counterfactualAnswer: string; answerDiff: AnswerPart[]; answerSummary?: { added: number; removed: number; unchanged: number }; baselineTrace: unknown[]; counterfactualTrace: unknown[]; traceDiff: TraceStep[]; summary: { added: number; removed: number; changed: number; unchanged: number } };
type Rerun = { id: string; status: "queued" | "active" | "completed" | "failed"; baselineRunId: string; timelineId: string; resultRunId: string | null; errorInfo: string | null };

async function request<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "message" in data ? data.message : `Request failed (${response.status})`;
    throw new Error(Array.isArray(message) ? message.join(", ") : String(message));
  }
  return data as T;
}

function answerColumn(parts: AnswerPart[], side: "baseline" | "counterfactual") {
  const visible = parts.filter((part) => part.kind === "unchanged" || (side === "baseline" ? part.kind === "removed" : part.kind === "added"));
  return visible.length ? visible.map((part, index) => <span key={`${part.kind}-${index}`} className={part.kind === "unchanged" ? "text-zinc-300" : part.kind === "added" ? "rounded bg-emerald-400/10 text-emerald-200" : "rounded bg-rose-400/10 text-rose-200 line-through decoration-rose-300/60"}>{part.text}</span>) : <span className="italic text-zinc-600">Empty answer</span>;
}

function TraceCard({ title, entry }: { title: string; entry: unknown }) {
  if (!entry || typeof entry !== "object") return <div className="min-w-0 rounded-md border border-zinc-800 bg-zinc-950/70 p-3 text-xs text-zinc-600">No step</div>;
  const item = entry as Record<string, unknown>;
  const tool = typeof item.tool === "string" ? item.tool : "Unknown tool";
  return <div className="min-w-0 overflow-hidden rounded-md border border-zinc-800 bg-zinc-950/70">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2"><span className="font-mono text-xs text-zinc-200">{tool}</span><div className="flex items-center gap-2 text-[10px] text-zinc-500"><span>{String(item.status ?? "status unknown")}</span>{typeof item.durationMs === "number" && <span>{item.durationMs} ms</span>}</div></div>
    <div className="grid gap-2 p-3 sm:grid-cols-2"><div className="min-w-0"><p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-600">Arguments</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-zinc-900/70 p-2 font-mono text-[11px] leading-5 text-zinc-400">{formatTraceValue(item.arguments)}</pre></div><div className="min-w-0"><p className="mb-1 text-[10px] uppercase tracking-wider text-zinc-600">{item.error !== undefined ? "Error" : "Result"}</p><pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-zinc-900/70 p-2 font-mono text-[11px] leading-5 text-zinc-400">{formatTraceValue(item.error ?? item.result)}</pre></div></div>
    <span className="sr-only">{title}</span>
  </div>;
}

export default function DiffPage() {
  const [rerunId, setRerunId] = useState("");
  const [baselineId, setBaselineId] = useState("");
  const [counterfactualId, setCounterfactualId] = useState("");
  const [rerun, setRerun] = useState<Rerun | null>(null);
  const [diff, setDiff] = useState<DiffData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [polling, setPolling] = useState(false);
  const screenState = getDiffScreenState({ loading, error, hasDiff: Boolean(diff), hasRerun: Boolean(rerun) });

  async function loadDiff(base: string, other: string) {
    setLoading(true); setError(""); setDiff(null);
    try { setDiff(await request<DiffData>(`/runs/${encodeURIComponent(base)}/diff/${encodeURIComponent(other)}`)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load comparison."); }
    finally { setLoading(false); }
  }

  async function openRerun(id: string) {
    setError(""); setDiff(null); setRerun(null); setLoading(true);
    try {
      const current = await request<Rerun>(`/counterfactual-reruns/${encodeURIComponent(id)}`);
      setRerun(current); setBaselineId(current.baselineRunId); setCounterfactualId(current.resultRunId ?? "");
      if (current.status === "completed" && current.resultRunId) await loadDiff(current.baselineRunId, current.resultRunId);
      else if (current.status === "failed") setError(current.errorInfo || "This counterfactual rerun failed.");
      else setPolling(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load rerun."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (!polling || !rerun) return;
    let active = true;
    const timer = setInterval(() => {
      void request<Rerun>(`/counterfactual-reruns/${encodeURIComponent(rerun.id)}`).then((current) => {
        if (!active) return;
        setRerun(current);
        if (current.status === "completed" && current.resultRunId) { setPolling(false); setCounterfactualId(current.resultRunId); void loadDiff(current.baselineRunId, current.resultRunId); }
        if (current.status === "failed") { setPolling(false); setError(current.errorInfo || "This counterfactual rerun failed."); }
      }).catch((reason: unknown) => { if (active) { setPolling(false); setError(reason instanceof Error ? reason.message : "Could not poll rerun status."); } });
    }, 1800);
    return () => { active = false; clearInterval(timer); };
  }, [polling, rerun]);

  function submitRerun(event: FormEvent) { event.preventDefault(); if (rerunId.trim()) void openRerun(rerunId.trim()); }
  function submitRuns(event: FormEvent) { event.preventDefault(); if (baselineId.trim() && counterfactualId.trim()) void loadDiff(baselineId.trim(), counterfactualId.trim()); }

  return <main className="min-h-screen bg-[#09090b] text-zinc-100">
    <header className="border-b border-zinc-800/80 bg-zinc-950/80"><div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8"><Link href="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight"><span className="grid size-7 place-items-center rounded-lg bg-violet-500/15 text-violet-300"><Sparkles size={15} /></span>Rewire<span className="hidden text-zinc-600 sm:inline">/</span><span className="hidden font-normal text-zinc-400 sm:inline">Run comparison</span></Link><nav className="flex items-center gap-1 text-xs" aria-label="Main navigation"><Link href="/" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Overview</Link><Link href="/runs" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Runs</Link><Link href="/memory-graph" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Memory graph</Link><Link href="/diff" aria-current="page" className="rounded-md bg-zinc-900 px-3 py-2 text-zinc-100">Diff</Link><Link href="/evaluation" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Evaluation</Link></nav></div></header>
    <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-7 sm:px-6 lg:px-8">
      <div className="mb-6"><div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-300"><ArrowLeftRight size={13} />Counterfactual diff</div><h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Compare agent runs</h1><p className="mt-1.5 text-sm text-zinc-500">Inspect answer and tool behavior across a forked memory rerun.</p></div>
      <section className="mb-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2 sm:p-4" aria-label="Open a comparison">
        <form onSubmit={submitRerun} className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end"><label className="min-w-0 flex-1 text-[11px] text-zinc-400">RERUN ID<input aria-label="Rerun ID" value={rerunId} onChange={(event) => setRerunId(event.target.value)} placeholder="Paste a counterfactual rerun ID" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><button className="h-9 rounded-md bg-violet-500 px-3 text-xs font-medium text-white hover:bg-violet-400 disabled:opacity-50" disabled={!rerunId.trim() || loading}>Open rerun</button></form>
        <form onSubmit={submitRuns} className="grid min-w-0 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label className="min-w-0 text-[11px] text-zinc-400">BASELINE RUN<input aria-label="Baseline run ID" value={baselineId} onChange={(event) => setBaselineId(event.target.value)} placeholder="Baseline run ID" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><label className="min-w-0 text-[11px] text-zinc-400">COUNTERFACTUAL RUN<input aria-label="Counterfactual run ID" value={counterfactualId} onChange={(event) => setCounterfactualId(event.target.value)} placeholder="Forked run ID" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><button className="h-9 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-200 hover:border-violet-500/40 disabled:opacity-50" disabled={!baselineId.trim() || !counterfactualId.trim() || loading}>Compare runs</button></form>
      </section>
      {rerun && <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2.5 text-xs"><CircleDot size={14} className={rerun.status === "completed" ? "text-emerald-300" : rerun.status === "failed" ? "text-rose-300" : "text-amber-300"} /><span className="text-zinc-300">Rerun <code className="font-mono text-zinc-400">{rerun.id}</code></span><span className="rounded border border-zinc-700 px-2 py-0.5 capitalize text-zinc-300">{rerun.status}</span>{polling && <span className="flex items-center gap-1.5 text-zinc-500"><LoaderCircle size={12} className="animate-spin" />Checking status</span>}</div>}
      {screenState === "error" && error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/[0.06] px-3.5 py-3 text-xs text-rose-200"><AlertCircle size={15} className="mt-0.5 shrink-0" /><div className="min-w-0 flex-1"><p>{error}</p><button type="button" onClick={() => rerun ? void openRerun(rerun.id) : baselineId.trim() && counterfactualId.trim() && void loadDiff(baselineId.trim(), counterfactualId.trim())} className="mt-2 inline-flex items-center gap-1 text-rose-100 underline underline-offset-2"><RefreshCw size={11} />Retry</button></div></div>}
      {screenState === "loading" && <div role="status" className="flex min-h-56 items-center justify-center gap-2 text-xs text-zinc-500"><LoaderCircle size={15} className="animate-spin text-violet-300" />Loading comparison…</div>}
      {screenState === "empty" && <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 px-6 text-center"><ArrowLeftRight size={19} className="mb-3 text-zinc-600" /><p className="text-sm font-medium text-zinc-300">No comparison selected</p><p className="mt-1 max-w-sm text-xs leading-5 text-zinc-500">Open a rerun to track its status, or enter both run IDs to inspect a completed comparison.</p></div>}
      {screenState === "waiting" && rerun && <div role="status" className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/30 text-center"><LoaderCircle size={18} className="mb-3 animate-spin text-violet-300" /><p className="text-sm text-zinc-300">Rerun is {rerun.status}</p><p className="mt-1 text-xs text-zinc-500">This page checks status without enqueueing another job.</p></div>}
      {screenState === "success" && diff && <>
        <section className="mb-4 rounded-xl border border-zinc-800 bg-zinc-900/30 p-4"><div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded border border-emerald-400/20 bg-emerald-400/[0.07] px-2 py-1 text-[10px] text-emerald-300"><Check size={11} />Completed comparison</span></div><div className="mt-3 grid gap-3 text-xs sm:grid-cols-2"><div className="min-w-0"><p className="text-zinc-600">BASELINE RUN</p><code className="mt-1 block break-all font-mono text-zinc-300">{diff.baselineRunId}</code><p className="mt-2 text-zinc-600">TIMELINE <code className="break-all text-zinc-400">{diff.baselineTimelineId ?? "None"}</code></p></div><div className="min-w-0"><p className="text-zinc-600">COUNTERFACTUAL RUN</p><code className="mt-1 block break-all font-mono text-zinc-300">{diff.counterfactualRunId}</code><p className="mt-2 text-zinc-600">FORKED TIMELINE <code className="break-all text-zinc-400">{diff.counterfactualTimelineId ?? "None"}</code></p></div></div></section>
        <section className="mb-4 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/30"><div className="border-b border-zinc-800 px-4 py-3"><h2 className="text-xs font-medium text-zinc-200">Final answer</h2><p className="mt-1 text-[11px] text-zinc-600">Removed text appears on the baseline side; added text appears on the counterfactual side.</p></div><div className="grid md:grid-cols-2"><article className="min-w-0 border-b border-zinc-800 p-4 md:border-b-0 md:border-r" aria-label="Baseline answer"><p className="mb-2 text-[10px] uppercase tracking-wider text-zinc-600">Baseline</p><div className="min-h-16 whitespace-pre-wrap break-words text-[13px] leading-6">{answerColumn(diff.answerDiff, "baseline")}</div></article><article className="min-w-0 p-4" aria-label="Counterfactual answer"><p className="mb-2 text-[10px] uppercase tracking-wider text-zinc-600">Counterfactual</p><div className="min-h-16 whitespace-pre-wrap break-words text-[13px] leading-6">{answerColumn(diff.answerDiff, "counterfactual")}</div></article></div></section>
        <section className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Diff summary">{([["Lines added", diff.answerSummary?.added ?? diff.answerDiff.filter((p) => p.kind === "added").length, "text-emerald-300"], ["Lines removed", diff.answerSummary?.removed ?? diff.answerDiff.filter((p) => p.kind === "removed").length, "text-rose-300"], ["Lines unchanged", diff.answerSummary?.unchanged ?? diff.answerDiff.filter((p) => p.kind === "unchanged").length, "text-zinc-300"], ["Added steps", diff.summary.added, "text-emerald-300"], ["Changed steps", diff.summary.changed, "text-amber-300"], ["Removed steps", diff.summary.removed, "text-rose-300"]] as const).map(([label, count, tone]) => <div key={label} className="rounded-lg border border-zinc-800 bg-zinc-900/30 px-3 py-2.5"><p className="text-[10px] uppercase tracking-wider text-zinc-600">{label}</p><p className={`mt-1 font-mono text-lg ${tone}`}>{count}</p></div>)}</section>
        <section className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/30"><div className="border-b border-zinc-800 px-4 py-3"><h2 className="text-xs font-medium text-zinc-200">Tool trace</h2><p className="mt-1 text-[11px] text-zinc-600">Aligned in execution order. IDs, timestamps, and duration alone do not count as behavior changes.</p></div>{diff.traceDiff.length ? <div className="space-y-2 p-3">{diff.traceDiff.map((step, index) => <article key={`${step.baselineIndex}-${step.counterfactualIndex}-${index}`} className="min-w-0 rounded-lg border border-zinc-800/80 bg-zinc-950/30 p-2.5"><div className="mb-2 flex flex-wrap items-center gap-2"><span className={`rounded border px-1.5 py-0.5 text-[10px] capitalize ${step.kind === "added" ? "border-emerald-400/20 text-emerald-300" : step.kind === "removed" ? "border-rose-400/20 text-rose-300" : step.kind === "changed" ? "border-amber-400/20 text-amber-300" : "border-zinc-700 text-zinc-500"}`}>{step.kind}</span><span className="text-[10px] text-zinc-600">Step {index + 1}</span>{step.memoryRead ? <span className="rounded bg-violet-400/10 px-1.5 py-0.5 text-[10px] text-violet-300">Memory retrieval</span> : <span className="rounded bg-sky-400/10 px-1.5 py-0.5 text-[10px] text-sky-300">External tool</span>}</div><div className="grid min-w-0 gap-2 xl:grid-cols-2"><TraceCard title="Baseline trace step" entry={step.baseline} /><TraceCard title="Counterfactual trace step" entry={step.counterfactual} /></div>{Object.keys(step.changes).length > 0 && <div className="mt-2 space-y-2">{Object.entries(step.changes).map(([field, values]) => <div key={field} className="min-w-0 rounded-md border border-amber-400/15 bg-amber-400/[0.035] p-2"><p className="mb-1.5 font-mono text-[10px] text-amber-200">{field}</p><div className="grid min-w-0 gap-2 md:grid-cols-2"><div className="min-w-0"><p className="mb-1 text-[9px] uppercase tracking-wider text-zinc-600">Baseline</p><pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-zinc-950/70 p-2 font-mono text-[10px] leading-4 text-zinc-400">{formatTraceValue(values.baseline)}</pre></div><div className="min-w-0"><p className="mb-1 text-[9px] uppercase tracking-wider text-violet-400/70">Counterfactual</p><pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all rounded bg-zinc-950/70 p-2 font-mono text-[10px] leading-4 text-zinc-300">{formatTraceValue(values.counterfactual)}</pre></div></div></div>)}</div>}</article>)}</div> : <div className="flex min-h-32 flex-col items-center justify-center px-4 text-center"><CircleDot size={16} className="mb-2 text-zinc-600" /><p className="text-xs text-zinc-400">No external tool calls or memory retrieval events were recorded in either run.</p><p className="mt-1 text-[10px] text-zinc-600">New runs with an agentId record memory retrieval automatically.</p></div>}</section>
      </>}
    </div>
  </main>;
}
