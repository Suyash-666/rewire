"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, Check, CircleDot, LoaderCircle, Play, RefreshCw, Sparkles, X } from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
type Criterion = { criterionId: string; description: string; dimension: string; passed: boolean; matchedTerms: string[]; missingTerms: string[]; forbiddenTermsFound: string[] };
type Fixture = { id: string; name: string; criteria: Criterion[] };
type Item = { fixtureId: string; fixtureName: string; status: string; runId: string | null; errorInfo: string | null; scores: { consistency: number; instructionFollowing: number; criteria: Criterion[] } | null };
type Suite = { id: string; status: string; baselineSuiteId: string | null; summary: { total: number; passed: number; failed: number; errors: number; consistency: number | null; instructionFollowing: number | null }; fixtures: Item[] };
type Comparison = { summary: { baseline: { consistency: number | null; instructionFollowing: number | null }; counterfactual: { consistency: number | null; instructionFollowing: number | null }; overallDelta: number | null; comparedFixtures: number }; fixtures: Array<{ fixtureId: string; baseline: { consistency?: number; instructionFollowing?: number } | null; counterfactual: { consistency?: number; instructionFollowing?: number } | null; delta: { consistency: number; instructionFollowing: number; overall: number } | null }> };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, cache: "no-store", headers: { "content-type": "application/json", ...init?.headers } });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) { const message = typeof body === "object" && body !== null && "message" in body ? body.message : `Request failed (${response.status})`; throw new Error(Array.isArray(message) ? message.join(", ") : String(message)); }
  return body as T;
}

function Status({ value }: { value: string }) {
  const style = value === "passed" || value === "completed" ? "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-300" : value === "failed" || value === "error" ? "border-rose-400/20 bg-rose-400/[0.07] text-rose-300" : value === "running" ? "border-violet-400/20 bg-violet-400/[0.07] text-violet-300" : "border-zinc-700 bg-zinc-900 text-zinc-400";
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] capitalize ${style}`}>{value === "passed" ? <Check size={10} /> : value === "failed" || value === "error" ? <X size={10} /> : value === "running" ? <LoaderCircle size={10} className="animate-spin" /> : <CircleDot size={10} />}{value}</span>;
}

export default function EvaluationPage() {
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [suite, setSuite] = useState<Suite | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [agentId, setAgentId] = useState("");
  const [timelineId, setTimelineId] = useState("");
  const [baselineId, setBaselineId] = useState("");
  const [suiteId, setSuiteId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true); setError("");
    try { setFixtures(await request<Fixture[]>("/evals/fixtures")); if (suiteId.trim()) setSuite(await request<Suite>(`/evals/suites/${encodeURIComponent(suiteId.trim())}`)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load evaluation data."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    void request<Fixture[]>("/evals/fixtures").then((value) => { if (active) setFixtures(value); }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Could not load evaluation data."); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!suite?.baselineSuiteId) return;
    let active = true;
    void request<Comparison>(`/evals/suites/${encodeURIComponent(suite.baselineSuiteId)}/compare/${encodeURIComponent(suite.id)}`).then((value) => { if (active) setComparison(value); }).catch(() => { if (active) setComparison(null); });
    return () => { active = false; };
  }, [suite?.id, suite?.baselineSuiteId]);

  async function start(counterfactual = false) {
    setBusy(true); setError("");
    try {
      const result = await request<Suite>("/evals/suites", { method: "POST", body: JSON.stringify({ ...(agentId.trim() ? { agentId: agentId.trim() } : {}), ...(timelineId.trim() ? { timelineId: timelineId.trim() } : {}), ...(counterfactual ? { baselineSuiteId: baselineId.trim() } : {}) }) });
      setSuite(result); setSuiteId(result.id); if (!counterfactual) setBaselineId(result.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Suite execution failed."); }
    finally { setBusy(false); }
  }
  function openSuite() { void load(); }
  const byId = new Map(suite?.fixtures.map((item) => [item.fixtureId, item]) ?? []);
  const compareById = new Map(comparison?.fixtures.map((item) => [item.fixtureId, item]) ?? []);

  return <main className="min-h-screen bg-[#09090b] text-zinc-100">
    <header className="border-b border-zinc-800/80 bg-zinc-950/80"><div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8"><Link href="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight"><span className="grid size-7 place-items-center rounded-lg bg-violet-500/15 text-violet-300"><Sparkles size={15} /></span>Rewire<span className="hidden text-zinc-600 sm:inline">/</span><span className="hidden font-normal text-zinc-400 sm:inline">Evaluation</span></Link><nav className="flex items-center gap-1 text-xs" aria-label="Main navigation"><Link href="/" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Overview</Link><Link href="/runs" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Runs</Link><Link href="/memory-graph" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Memory graph</Link><Link href="/diff" className="rounded-md px-3 py-2 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">Diff</Link><Link href="/evaluation" aria-current="page" className="rounded-md bg-zinc-900 px-3 py-2 text-zinc-100">Evaluation</Link></nav></div></header>
    <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-7 sm:px-6 lg:px-8">
      <div className="mb-6"><div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-300"><Sparkles size={13} />Deterministic evaluation</div><h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Evaluation suite</h1><p className="mt-1.5 text-sm text-zinc-500">Execute all ten fixture prompts, inspect criterion results, and compare a forked rerun.</p></div>
      <section className="mb-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 md:grid-cols-2 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2"><label className="text-[10px] text-zinc-500">AGENT ID<input value={agentId} onChange={(event) => setAgentId(event.target.value)} placeholder="Optional for baseline run" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><label className="text-[10px] text-zinc-500">TIMELINE ID<input value={timelineId} onChange={(event) => setTimelineId(event.target.value)} placeholder="Required for comparison" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><button onClick={() => void start()} disabled={busy} className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-violet-500 px-3 text-xs font-medium text-white hover:bg-violet-400 disabled:opacity-50"><Play size={12} />Run all fixtures</button></div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]"><label className="text-[10px] text-zinc-500">BASELINE SUITE ID<input value={baselineId} onChange={(event) => setBaselineId(event.target.value)} placeholder="For counterfactual evaluation" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><button onClick={() => void start(true)} disabled={busy || !baselineId.trim() || !agentId.trim() || !timelineId.trim()} className="self-end h-9 rounded-md border border-zinc-700 px-3 text-xs text-zinc-200 hover:border-violet-500/40 disabled:opacity-50">Run counterfactual suite</button><div className="grid gap-2 sm:grid-cols-[1fr_auto]"><label className="text-[10px] text-zinc-500">OPEN SAVED SUITE<input value={suiteId} onChange={(event) => setSuiteId(event.target.value)} placeholder="Suite ID" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 font-mono text-xs text-zinc-200 outline-none focus:border-violet-500/60" /></label><button onClick={openSuite} disabled={loading || !suiteId.trim()} className="self-end h-9 rounded-md border border-zinc-700 px-3 text-xs text-zinc-200 disabled:opacity-50">Open suite</button></div></div>
      </section>
      {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/[0.06] px-3.5 py-3 text-xs text-rose-200"><AlertCircle size={15} className="mt-0.5 shrink-0" /><div className="flex-1">{error}<button onClick={() => void load()} className="ml-3 inline-flex items-center gap-1 underline"><RefreshCw size={11} />Retry</button></div></div>}
      {loading && <div role="status" className="flex min-h-48 items-center justify-center gap-2 text-xs text-zinc-500"><LoaderCircle size={15} className="animate-spin text-violet-300" />Loading evaluation fixtures…</div>}
      {!loading && !error && !suite && <div className="mb-4 rounded-xl border border-dashed border-zinc-800 px-5 py-8 text-center"><CircleDot className="mx-auto mb-2 text-zinc-600" size={18} /><p className="text-sm text-zinc-300">No suite selected</p><p className="mt-1 text-xs text-zinc-500">Run the fixture suite or open an existing suite by ID.</p></div>}
      {suite && <>
        <section className="mb-4 grid gap-2 sm:grid-cols-4"><div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3"><p className="text-[10px] uppercase tracking-wider text-zinc-600">Suite status</p><div className="mt-2"><Status value={suite.status} /></div><p className="mt-2 break-all font-mono text-[10px] text-zinc-500">{suite.id}</p></div>{([["Passed fixtures", suite.summary.passed, "text-emerald-300"], ["Consistency", suite.summary.consistency, "text-violet-300"], ["Instruction following", suite.summary.instructionFollowing, "text-sky-300"]] as const).map(([name, value, color]) => <div key={name} className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-3"><p className="text-[10px] uppercase tracking-wider text-zinc-600">{name}</p><p className={`mt-2 font-mono text-2xl ${color}`}>{value ?? "—"}<span className="ml-1 text-xs text-zinc-600">{value === null ? "no scores" : "/ 100"}</span></p></div>)}</section>
        {comparison && <section className="mb-4 rounded-xl border border-zinc-800 bg-zinc-900/30 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] uppercase tracking-wider text-zinc-600">Suite score change</p><p className="mt-1 text-xs text-zinc-400">{comparison.summary.comparedFixtures} matching fixtures with scores</p></div><div className="flex flex-wrap gap-5 text-xs">{([["Consistency", comparison.summary.baseline.consistency, comparison.summary.counterfactual.consistency], ["Instruction following", comparison.summary.baseline.instructionFollowing, comparison.summary.counterfactual.instructionFollowing]] as const).map(([label, before, after]) => <div key={label}><p className="text-[10px] text-zinc-600">{label}</p><p className="mt-1 font-mono text-zinc-300">{before ?? "—"} → {after ?? "—"}</p></div>)}<div><p className="text-[10px] text-zinc-600">Overall delta</p><p className={`mt-1 font-mono ${comparison.summary.overallDelta === null ? "text-zinc-500" : comparison.summary.overallDelta > 0 ? "text-emerald-300" : comparison.summary.overallDelta < 0 ? "text-rose-300" : "text-zinc-300"}`}>{comparison.summary.overallDelta === null ? "—" : `${comparison.summary.overallDelta > 0 ? "+" : ""}${comparison.summary.overallDelta}`}</p></div></div></div></section>}
        <section className="space-y-3">{fixtures.map((fixture) => { const item = byId.get(fixture.id); const cmp = compareById.get(fixture.id); const criteria = item?.scores?.criteria ?? []; return <article key={fixture.id} className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/30"><div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800 px-4 py-3"><div><p className="font-mono text-[10px] text-violet-300">{fixture.id}</p><h2 className="mt-1 text-sm font-medium text-zinc-200">{fixture.name}</h2></div><div className="flex items-center gap-2"><Status value={item?.status ?? "pending"} /><span className="rounded border border-zinc-800 px-2 py-1 text-[10px] text-zinc-400">C {item?.scores?.consistency ?? "—"}</span><span className="rounded border border-zinc-800 px-2 py-1 text-[10px] text-zinc-400">IF {item?.scores?.instructionFollowing ?? "—"}</span></div></div><div className="grid gap-3 p-3 sm:grid-cols-2"><div className="space-y-1.5">{criteria.length ? criteria.map((criterion) => <div key={criterion.criterionId} className="flex items-start gap-2 rounded-md bg-zinc-950/60 px-2.5 py-2"><span className={`mt-0.5 ${criterion.passed ? "text-emerald-300" : "text-rose-300"}`}>{criterion.passed ? <Check size={12} /> : <X size={12} />}</span><div className="min-w-0 flex-1"><p className="text-[11px] text-zinc-300">{criterion.description}</p>{!criterion.passed && <p className="mt-1 text-[10px] text-rose-300">{criterion.missingTerms.length ? `Missing: ${criterion.missingTerms.join(", ")}` : `Forbidden: ${criterion.forbiddenTermsFound.join(", ")}`}</p>}</div></div>) : <p className="px-2 text-xs text-zinc-600">{item?.errorInfo ?? "Criteria pending evaluation."}</p>}</div><div className="rounded-lg border border-zinc-800/70 bg-zinc-950/40 p-3"><p className="mb-2 text-[10px] uppercase tracking-wider text-zinc-600">Baseline vs counterfactual</p>{cmp?.delta ? <div className="grid grid-cols-3 gap-2 text-center">{([["Consistency", cmp.delta.consistency], ["Instruction", cmp.delta.instructionFollowing], ["Overall", cmp.delta.overall]] as const).map(([label, delta]) => <div key={label}><p className="text-[9px] text-zinc-600">{label}</p><p className={`mt-1 font-mono text-sm ${delta > 0 ? "text-emerald-300" : delta < 0 ? "text-rose-300" : "text-zinc-400"}`}>{delta > 0 ? "+" : ""}{delta}</p></div>)}</div> : <p className="text-[11px] text-zinc-600">{suite.baselineSuiteId ? "Scores unavailable for one or both runs." : "No baseline comparison for this suite."}</p>}</div></div></article>; })}</section>
      </>}
      {busy && <div role="status" className="fixed inset-x-0 bottom-0 border-t border-violet-400/20 bg-zinc-950/95 px-4 py-3 text-center text-xs text-violet-200"><LoaderCircle size={13} className="mr-2 inline animate-spin" />Executing fixture prompts one at a time…</div>}
    </div>
  </main>;
}
