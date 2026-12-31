"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  CircleDot,
  GitBranch,
  Layers3,
  LoaderCircle,
  Network,
  Pencil,
  Pin,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type Provenance = { source?: string; actor?: string; createdAt?: string; metadata?: unknown };
type Version = { id: string; version: number; content: string; type: string; pinned: boolean; createdAt: string; provenance?: Provenance | null };
type Memory = { id: string; content: string; type: string; pinned: boolean; agentId: string; timelineId?: string | null; createdAt: string; versions?: Version[] };
type Timeline = { id: string; name: string; parentTimelineId?: string | null; _count?: { memories?: number } };

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.message === "string") message = body.message;
    } catch { /* use status message */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

async function mutate<T>(path: string, method: "PATCH" | "DELETE" | "POST", body: object): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const result: unknown = await response.json();
      if (typeof result === "object" && result !== null && "message" in result) {
        const detail = result.message;
        if (typeof detail === "string") message = detail;
        else if (Array.isArray(detail)) message = detail.join(", ");
      }
    } catch { /* use status message */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

function typeTone(type: string) {
  const value = type.toLowerCase();
  if (value.includes("preference")) return "border-sky-400/20 bg-sky-400/10 text-sky-300";
  if (value.includes("fact")) return "border-emerald-400/20 bg-emerald-400/10 text-emerald-300";
  if (value.includes("goal")) return "border-amber-400/20 bg-amber-400/10 text-amber-300";
  if (value.includes("episod")) return "border-orange-400/20 bg-orange-400/10 text-orange-300";
  return "border-violet-400/20 bg-violet-400/10 text-violet-300";
}

function dateLabel(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export default function MemoryGraphPage() {
  const [allMemories, setAllMemories] = useState<Memory[]>([]);
  const [timelines, setTimelines] = useState<Timeline[]>([]);
  const [agentId, setAgentId] = useState("");
  const [timelineId, setTimelineId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [pinFilter, setPinFilter] = useState("all");
  const [loadingAgents, setLoadingAgents] = useState(true);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [error, setError] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [surgeryNote, setSurgeryNote] = useState("");
  const [forkName, setForkName] = useState("");
  const [forkNote, setForkNote] = useState("");
  const [forgetConfirm, setForgetConfirm] = useState(false);
  const [discardConfirm, setDiscardConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [operationError, setOperationError] = useState("");
  const [operationMessage, setOperationMessage] = useState("");

  const agents = useMemo(() => [...new Set(allMemories.map((memory) => memory.agentId))].sort(), [allMemories]);

  const loadAllMemories = useCallback(async () => {
    setLoadingAgents(true);
    setError("");
    try {
      const memories = await api<Memory[]>("/memories");
      setAllMemories(memories);
      setAgentId((current) => current || memories[0]?.agentId || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load memories.");
    } finally {
      setLoadingAgents(false);
    }
  }, []);

  useEffect(() => {
    const task = Promise.resolve().then(() => loadAllMemories());
    return () => { void task; };
  }, [loadAllMemories]);

  useEffect(() => {
    if (!agentId) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return undefined;
      setLoadingWorkspace(true);
      setError("");
      return Promise.all([
        api<Timeline[]>(`/timelines?agentId=${encodeURIComponent(agentId)}`),
        api<Memory[]>(`/memories?agentId=${encodeURIComponent(agentId)}`),
      ]);
    }).then((result) => {
      if (!result) return;
      const [nextTimelines, nextMemories] = result;
      if (!active) return;
      setTimelines(nextTimelines);
      setTimelineId((current) => nextTimelines.some((item) => item.id === current) ? current : nextTimelines[0]?.id || "");
      setAllMemories((current) => [...current.filter((item) => item.agentId !== agentId), ...nextMemories]);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Could not load this agent's memories.");
    }).finally(() => { if (active) setLoadingWorkspace(false); });
    return () => { active = false; };
  }, [agentId]);

  const memories = useMemo(() => allMemories.filter((memory) => memory.agentId === agentId && (!timelineId || memory.timelineId === timelineId)), [allMemories, agentId, timelineId]);
  const types = useMemo(() => [...new Set(memories.map((memory) => memory.type))].sort(), [memories]);
  const visibleMemories = useMemo(() => memories.filter((memory) => (typeFilter === "all" || memory.type === typeFilter) && (pinFilter === "all" || (pinFilter === "pinned" ? memory.pinned : !memory.pinned))), [memories, pinFilter, typeFilter]);
  const selected = visibleMemories.find((memory) => memory.id === selectedId) || visibleMemories[0];
  const currentTimeline = timelines.find((item) => item.id === timelineId);

  const refreshWorkspace = useCallback(async (preferredSelection?: string, targetTimelineId = timelineId) => {
    if (!agentId) return;
    const [nextTimelines, nextMemories] = await Promise.all([
      api<Timeline[]>(`/timelines?agentId=${encodeURIComponent(agentId)}`),
      api<Memory[]>(`/memories?agentId=${encodeURIComponent(agentId)}`),
    ]);
    setTimelines(nextTimelines);
    setAllMemories((current) => [...current.filter((item) => item.agentId !== agentId), ...nextMemories]);
    const validTimelineId = nextTimelines.some((item) => item.id === targetTimelineId) ? targetTimelineId : nextTimelines[0]?.id ?? "";
    setTimelineId(validTimelineId);
    const nextVisible = nextMemories.filter((memory) => (!validTimelineId || memory.timelineId === validTimelineId) && (typeFilter === "all" || memory.type === typeFilter) && (pinFilter === "all" || (pinFilter === "pinned" ? memory.pinned : !memory.pinned)));
    const nextSelection = nextVisible.find((memory) => memory.id === preferredSelection)?.id ?? nextVisible[0]?.id ?? "";
    setSelectedId(nextSelection);
  }, [agentId, pinFilter, timelineId, typeFilter]);

  const runOperation = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setOperationError("");
    setOperationMessage("");
    try {
      await action();
      setOperationMessage(success);
      setSurgeryNote("");
    } catch (reason) {
      setOperationError(reason instanceof Error ? reason.message : "The surgery could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/80">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight"><span className="grid size-7 place-items-center rounded-lg bg-violet-500/15 text-violet-300"><Sparkles size={15} /></span>Rewire<span className="hidden text-zinc-600 sm:inline">/</span><span className="hidden font-normal text-zinc-400 sm:inline">Memory workspace</span></Link>
          <nav className="flex items-center gap-1 text-xs" aria-label="Main navigation">
            <Link href="/" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Overview</Link>
            <Link href="/runs" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Runs</Link>
            <Link href="/memory-graph" className="rounded-md bg-zinc-900 px-3 py-2 text-zinc-100">Memory graph</Link>
            <Link href="/diff" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Diff</Link>
            <Link href="/evaluation" className="rounded-md px-3 py-2 text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200">Evaluation</Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-7 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div><div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-300"><Network size={13} />Memory graph</div><h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Memory workspace</h1><p className="mt-1.5 text-sm text-zinc-500">Browse an agent&apos;s memories, versions, and provenance.</p></div>
          <button onClick={() => void loadAllMemories()} disabled={loadingAgents || busy} className="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 text-xs text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 disabled:opacity-50"><RefreshCw size={13} className={loadingAgents ? "animate-spin" : ""} />Refresh</button>
        </div>

        <section className="mb-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 sm:grid-cols-[minmax(190px,1fr)_minmax(190px,1fr)_auto] sm:items-end sm:p-4" aria-label="Memory scope and filters">
          <label className="block text-[11px] font-medium text-zinc-500">AGENT<span className="relative mt-1.5 block"><select aria-label="Select agent" value={agentId} onChange={(event) => { setAgentId(event.target.value); setSelectedId(""); }} disabled={loadingAgents || agents.length === 0 || editMode || busy} className="h-9 w-full appearance-none rounded-md border border-zinc-800 bg-zinc-950 px-3 pr-9 text-xs text-zinc-200 outline-none focus:border-violet-500/60 disabled:opacity-50"><option value="">{loadingAgents ? "Loading agents…" : agents.length ? "Select agent" : "No agents with memories"}</option>{agents.map((id) => <option key={id} value={id}>{id}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500" /></span></label>
          <label className="block text-[11px] font-medium text-zinc-500">TIMELINE<span className="relative mt-1.5 block"><select aria-label="Select timeline" value={timelineId} onChange={(event) => { setTimelineId(event.target.value); setSelectedId(""); }} disabled={!agentId || loadingWorkspace || timelines.length === 0 || editMode || busy} className="h-9 w-full appearance-none rounded-md border border-zinc-800 bg-zinc-950 px-3 pr-9 text-xs text-zinc-200 outline-none focus:border-violet-500/60 disabled:opacity-50"><option value="">{loadingWorkspace ? "Loading timelines…" : timelines.length ? "All timelines" : "No timelines found"}</option>{timelines.map((timeline) => <option key={timeline.id} value={timeline.id}>{timeline.name}{timeline.parentTimelineId ? " · fork" : ""}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500" /></span></label>
          <div className="flex flex-wrap gap-2 sm:justify-end"><label className="relative"><span className="sr-only">Filter by memory type</span><select aria-label="Filter by memory type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} disabled={editMode} className="h-9 appearance-none rounded-md border border-zinc-800 bg-zinc-950 py-0 pl-3 pr-8 text-xs text-zinc-300 outline-none focus:border-violet-500/60"><option value="all">All types</option>{types.map((type) => <option key={type} value={type}>{type}</option>)}</select><ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500" /></label><label className="relative"><span className="sr-only">Filter by pinned status</span><select aria-label="Filter by pinned status" value={pinFilter} onChange={(event) => setPinFilter(event.target.value)} disabled={editMode} className="h-9 appearance-none rounded-md border border-zinc-800 bg-zinc-950 py-0 pl-3 pr-8 text-xs text-zinc-300 outline-none focus:border-violet-500/60"><option value="all">All status</option><option value="pinned">Pinned</option><option value="unpinned">Unpinned</option></select><ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500" /></label></div>
        </section>

        {error && <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-lg border border-rose-500/20 bg-rose-500/[0.06] px-3.5 py-3 text-xs text-rose-200"><AlertCircle size={15} className="mt-0.5 shrink-0 text-rose-300" /><div className="min-w-0 flex-1"><p className="font-medium">Couldn&apos;t load memory data</p><p className="mt-1 break-words text-rose-200/70">{error}</p></div><button onClick={() => void loadAllMemories()} className="inline-flex shrink-0 items-center gap-1 text-rose-200 hover:text-white"><RefreshCw size={12} />Retry</button></div>}

        <div className="mb-3 flex items-center justify-between px-1 text-[11px] text-zinc-500"><div className="flex items-center gap-2"><Layers3 size={13} />{currentTimeline ? <><span>{currentTimeline.name}</span><span className="text-zinc-700">/</span><span>{visibleMemories.length} memories</span></> : `${visibleMemories.length} memories`}</div><div className="hidden items-center gap-1.5 sm:flex"><span className="size-1.5 rounded-full bg-violet-400" />Selected node</div></div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(310px,0.75fr)]">
          <section className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/30" aria-label="Memory nodes">
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3"><div className="flex items-center gap-2 text-xs font-medium text-zinc-300"><Network size={14} className="text-violet-300" />Memory nodes</div><span className="rounded bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">{visibleMemories.length.toString().padStart(2, "0")}</span></div>
            {loadingWorkspace || loadingAgents ? <div className="flex min-h-64 items-center justify-center gap-2 text-xs text-zinc-500"><LoaderCircle size={15} className="animate-spin text-violet-300" />Loading memory graph…</div> : !agentId ? <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><div className="mb-3 grid size-10 place-items-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-500"><Network size={18} /></div><p className="text-sm font-medium text-zinc-300">No memories to map yet</p><p className="mt-1 max-w-xs text-xs leading-5 text-zinc-500">Create a memory for an agent to see it here. Agent choices come from existing memory records.</p></div> : visibleMemories.length === 0 ? <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><CircleDot size={19} className="mb-3 text-zinc-600" /><p className="text-sm font-medium text-zinc-300">No matching memories</p><p className="mt-1 text-xs text-zinc-500">Try another timeline or clear the current filters.</p></div> : <div className="max-h-[620px] overflow-y-auto p-3 sm:p-4"><div className="relative space-y-2 before:absolute before:bottom-5 before:left-[17px] before:top-5 before:w-px before:bg-zinc-800 sm:before:left-[19px]">{visibleMemories.map((memory) => <button key={memory.id} onClick={() => { setSelectedId(memory.id); setEditContent(memory.content); setEditMode(false); setForgetConfirm(false); }} disabled={editMode || busy} aria-pressed={selected?.id === memory.id} className={`group relative flex w-full items-start gap-3 rounded-lg border p-3 text-left transition sm:gap-3.5 ${selected?.id === memory.id ? "border-violet-500/35 bg-violet-500/[0.07] shadow-[inset_2px_0_0_0_rgba(167,139,250,0.8)]" : "border-transparent bg-zinc-900/60 hover:border-zinc-800 hover:bg-zinc-900"}`}><span className={`relative z-10 mt-1 grid size-4 shrink-0 place-items-center rounded-full border ${selected?.id === memory.id ? "border-violet-300 bg-violet-400/20" : "border-zinc-700 bg-zinc-950"}`}><span className={`size-1.5 rounded-full ${selected?.id === memory.id ? "bg-violet-300" : "bg-zinc-600"}`} /></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-1.5"><span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${typeTone(memory.type)}`}>{memory.type}</span>{memory.pinned && <span className="inline-flex items-center gap-1 rounded border border-amber-400/20 bg-amber-400/[0.08] px-1.5 py-0.5 text-[10px] text-amber-300"><Bookmark size={9} fill="currentColor" />Pinned</span>}<span className="ml-auto text-[10px] text-zinc-600">{dateLabel(memory.createdAt)}</span></span><span className="mt-2 block line-clamp-2 text-xs leading-5 text-zinc-300">{memory.content}</span></span><ArrowUpRight size={13} className={`mt-0.5 shrink-0 ${selected?.id === memory.id ? "text-violet-300" : "text-zinc-700 opacity-0 transition group-hover:opacity-100"}`} /></button>)}</div></div>}
          </section>

          <aside className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/30" aria-label="Selected memory details">
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3"><div className="flex items-center gap-2 text-xs font-medium text-zinc-300"><CircleDot size={14} className="text-violet-300" />Memory details</div>{selected && <span className="font-mono text-[10px] text-zinc-600">{selected.id.slice(0, 8)}</span>}</div>
            {selected ? <div className="max-h-[620px] space-y-5 overflow-y-auto p-4"><div><div className="mb-2 flex flex-wrap items-center gap-2"><span className={`rounded border px-2 py-0.5 text-[10px] font-medium ${typeTone(selected.type)}`}>{selected.type}</span><span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] ${selected.pinned ? "border-amber-400/20 bg-amber-400/[0.08] text-amber-300" : "border-zinc-800 bg-zinc-900 text-zinc-500"}`}><Bookmark size={10} fill={selected.pinned ? "currentColor" : "none"} />{selected.pinned ? "Pinned" : "Not pinned"}</span></div>{editMode ? <label className="block text-xs text-zinc-400">Memory content<textarea aria-label="Edit memory content" maxLength={10000} rows={7} value={editContent} onChange={(event) => setEditContent(event.target.value)} disabled={busy} className="mt-2 w-full resize-y rounded-md border border-zinc-800 bg-zinc-950 p-3 text-[13px] leading-6 text-zinc-200 outline-none focus:border-violet-500/60 disabled:opacity-60" /></label> : <p className="whitespace-pre-wrap text-[13px] leading-6 text-zinc-200">{selected.content}</p>}<p className="mt-3 text-[10px] text-zinc-600">Created {dateLabel(selected.createdAt)}</p></div>
              <section className="space-y-3 border-t border-zinc-800/80 pt-4" aria-label="Memory Surgeon actions"><div className="flex items-center justify-between"><h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-violet-300">Memory Surgeon</h3><span className="text-[10px] text-zinc-600">Audited operation</span></div>
                <label className="block text-[11px] text-zinc-400">Surgery note <span className="text-rose-300">required</span><textarea aria-label="Surgery note" rows={2} maxLength={1000} value={surgeryNote} onChange={(event) => setSurgeryNote(event.target.value)} disabled={busy} placeholder="Explain why this change is being made" className="mt-1.5 w-full resize-y rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-violet-500/60 disabled:opacity-60" /></label>
                <div className="flex flex-wrap gap-2">{editMode ? <><button type="button" disabled={busy || !editContent.trim() || !surgeryNote.trim()} onClick={() => void runOperation(async () => { await mutate<Memory>(`/memories/${encodeURIComponent(selected.id)}`, "PATCH", { content: editContent, note: surgeryNote }); await refreshWorkspace(selected.id); setEditMode(false); }, "Memory updated and version history refreshed.")} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-violet-500 px-3 text-xs font-medium text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"><Save size={13} />Save edit</button><button type="button" disabled={busy} onClick={() => { if (editContent !== selected.content) setDiscardConfirm(true); else setEditMode(false); }} className="h-8 rounded-md border border-zinc-800 px-3 text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-50">Cancel</button></> : <button type="button" disabled={busy} onClick={() => { setEditContent(selected.content); setEditMode(true); setOperationError(""); setOperationMessage(""); }} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-200 hover:border-violet-500/40 disabled:opacity-50"><Pencil size={13} />Edit memory</button>}
                  <button type="button" disabled={busy || !surgeryNote.trim()} onClick={() => void runOperation(async () => { await mutate<Memory>(`/memories/${encodeURIComponent(selected.id)}/pin`, "PATCH", { pinned: !selected.pinned, note: surgeryNote }); await refreshWorkspace(selected.id); }, selected.pinned ? "Memory unpinned." : "Memory pinned.")} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 text-xs text-zinc-200 hover:border-amber-400/40 disabled:cursor-not-allowed disabled:opacity-50"><Pin size={13} />{selected.pinned ? "Unpin" : "Pin"}</button>
                  <button type="button" disabled={busy} onClick={() => setForgetConfirm((value) => !value)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/[0.06] px-3 text-xs text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"><Trash2 size={13} />Forget</button></div>
                {discardConfirm && <div role="alertdialog" aria-label="Discard unsaved edit" className="rounded-md border border-amber-400/20 bg-amber-400/[0.05] p-3 text-xs text-zinc-300"><p>Discard your unsaved content changes?</p><div className="mt-2 flex gap-2"><button type="button" onClick={() => { setEditContent(selected.content); setEditMode(false); setDiscardConfirm(false); }} className="rounded bg-amber-500/15 px-2.5 py-1.5 text-amber-200">Discard changes</button><button type="button" onClick={() => setDiscardConfirm(false)} className="rounded border border-zinc-700 px-2.5 py-1.5 text-zinc-300">Keep editing</button></div></div>}
                {forgetConfirm && <div role="alertdialog" aria-label="Confirm soft-forget" className="rounded-md border border-rose-500/25 bg-rose-500/[0.06] p-3 text-xs"><p className="font-medium text-rose-200">Soft-forget this memory?</p><p className="mt-1 leading-5 text-zinc-400">It will be tombstoned and removed from the active graph. Its record will not be hard-deleted.</p><div className="mt-3 flex gap-2"><button type="button" disabled={busy || !surgeryNote.trim()} onClick={() => void runOperation(async () => { await mutate<{ id: string; forgottenAt: string }>(`/memories/${encodeURIComponent(selected.id)}`, "DELETE", { note: surgeryNote }); await refreshWorkspace(); setForgetConfirm(false); setEditMode(false); }, "Memory soft-forgotten and removed from the active graph.")} className="h-8 rounded-md bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50">Confirm forget</button><button type="button" disabled={busy} onClick={() => setForgetConfirm(false)} className="h-8 rounded-md border border-zinc-700 px-3 text-xs text-zinc-300 disabled:opacity-50">Keep memory</button></div></div>}
                {operationError && <p role="alert" className="rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">{operationError}</p>}{operationMessage && <p role="status" className="rounded-md border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs text-emerald-200">{operationMessage}</p>}
              </section>
              <div className="border-t border-zinc-800/80 pt-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Version history</h3><span className="text-[10px] text-zinc-600">{selected.versions?.length || 0} versions</span></div>{selected.versions?.length ? <div className="space-y-3">{selected.versions.map((version) => <div key={version.id} className="relative border-l border-zinc-800 pl-3"><div className="flex items-center justify-between gap-2"><span className="text-[11px] font-medium text-zinc-300">Version {version.version}</span><span className="text-[10px] text-zinc-600">{dateLabel(version.createdAt)}</span></div><p className="mt-1 line-clamp-3 text-[11px] leading-5 text-zinc-500">{version.content}</p>{version.provenance && <p className="mt-1.5 text-[10px] text-zinc-600">Source <span className="text-zinc-400">{version.provenance.source || "unknown"}</span> · Actor <span className="text-zinc-400">{version.provenance.actor || "unknown"}</span></p>}</div>)}</div> : <p className="text-xs text-zinc-600">No version history was returned.</p>}</div>
              <div className="border-t border-zinc-800/80 pt-4"><div className="mb-2 flex items-center gap-2"><GitBranch size={13} className="text-zinc-500" /><h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Provenance</h3></div>{selected.versions?.some((version) => version.provenance) ? <div className="space-y-2">{selected.versions.filter((version) => version.provenance).map((version) => <div key={version.id} className="rounded-md border border-zinc-800/70 bg-zinc-950/50 px-3 py-2"><p className="text-[10px] text-zinc-500">Version {version.version}</p><p className="mt-1 text-[11px] text-zinc-300">{version.provenance?.source || "Unknown source"}<span className="text-zinc-600"> · </span>{version.provenance?.actor || "Unknown actor"}</p></div>)}</div> : <p className="text-xs text-zinc-600">No provenance recorded for this memory.</p>}</div>
            </div> : <div className="flex min-h-64 items-center justify-center px-5 text-center text-xs text-zinc-600">Select a memory node to inspect its details.</div>}
          </aside>
        </div>
        <section className="mt-4 rounded-xl border border-zinc-800 bg-zinc-900/30 p-4" aria-label="Fork current timeline">
          <div className="mb-3 flex items-center gap-2"><GitBranch size={14} className="text-violet-300" /><h2 className="text-xs font-medium text-zinc-200">Fork timeline</h2></div>
          {currentTimeline ? <><p className="mb-3 text-xs leading-5 text-zinc-500">Create an independent child of <span className="text-zinc-300">{currentTimeline.name}</span>. The fork starts with copies of its active memories; later changes stay independent.</p><div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"><label className="text-[11px] text-zinc-400">New timeline name<input aria-label="New timeline name" required maxLength={100} value={forkName} onChange={(event) => setForkName(event.target.value)} disabled={busy} placeholder={`${currentTimeline.name} (Fork)`} className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-violet-500/60 disabled:opacity-60" /></label><label className="text-[11px] text-zinc-400">Surgery note <span className="text-rose-300">required</span><input aria-label="Timeline fork surgery note" required maxLength={1000} value={forkNote} onChange={(event) => setForkNote(event.target.value)} disabled={busy} placeholder="Why should this timeline branch?" className="mt-1.5 h-9 w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-violet-500/60 disabled:opacity-60" /></label><button type="button" disabled={busy || !forkName.trim() || !forkNote.trim()} onClick={() => void runOperation(async () => { const fork = await mutate<Timeline>(`/timelines/${encodeURIComponent(currentTimeline.id)}/fork`, "POST", { name: forkName, note: forkNote, actor: "user" }); setTimelineId(fork.id); setSelectedId(""); await refreshWorkspace(undefined, fork.id); setForkName(""); setForkNote(""); }, `Forked from ${currentTimeline.name}; the new timeline is independent.`)} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-violet-500 px-3 text-xs font-medium text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"><GitBranch size={13} />Fork timeline</button></div>{operationError && <p role="alert" className="mt-3 rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">{operationError}</p>}{operationMessage && <p role="status" className="mt-3 rounded-md border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs text-emerald-200">{operationMessage}</p>}</> : <p className="text-xs text-zinc-500">Select a timeline to fork it.</p>}
        </section>
        <p className="mt-4 flex items-center gap-1.5 px-1 text-[10px] text-zinc-600"><GitBranch size={11} />Timeline relationships are shown in the selector; memory links are not available from the current API.</p>
      </div>
    </main>
  );
}
