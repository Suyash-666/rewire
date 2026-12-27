export type DiffKind = "unchanged" | "added" | "removed" | "changed";

export interface AnswerDiffPart {
  kind: "unchanged" | "added" | "removed";
  text: string;
}

export interface TraceEntry {
  tool: string;
  arguments?: unknown;
  result?: unknown;
  error?: unknown;
  status?: unknown;
  durationMs?: unknown;
  [key: string]: unknown;
}

export interface TraceDiffStep {
  kind: DiffKind;
  baselineIndex: number | null;
  counterfactualIndex: number | null;
  baseline: unknown;
  counterfactual: unknown;
  changes: Record<string, { baseline: unknown; counterfactual: unknown }>;
  memoryRead: boolean;
}

export function answerDiff(baseline: string, counterfactual: string): AnswerDiffPart[] {
  const a = splitLines(baseline);
  const b = splitLines(counterfactual);
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const parts: AnswerDiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      appendPart(parts, "unchanged", a[i++]); j++;
    } else if (j < b.length && (i === a.length || dp[i][j + 1] > dp[i + 1][j])) {
      appendPart(parts, "added", b[j++]);
    } else {
      appendPart(parts, "removed", a[i++]);
    }
  }
  return parts;
}

function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.match(/.*(?:\n|$)/g)?.filter(Boolean) ?? [text];
  return lines;
}

function appendPart(parts: AnswerDiffPart[], kind: AnswerDiffPart["kind"], text: string) {
  const last = parts[parts.length - 1];
  if (last?.kind === kind) last.text += text;
  else parts.push({ kind, text });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function traceEntries(trace: unknown): TraceEntry[] {
  if (!Array.isArray(trace)) return [];
  return trace.filter((entry): entry is TraceEntry => isRecord(entry) && typeof entry.tool === "string");
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (isRecord(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

function memoryRead(entry: TraceEntry): boolean {
  const identity = `${entry.tool} ${typeof entry.operation === "string" ? entry.operation : ""}`.toLowerCase();
  return identity.includes("memory") && (identity.includes("read") || identity.includes("get") || identity.includes("search") || identity.includes("retrieve"));
}

const meaningfulFields = ["tool", "arguments", "result", "error", "status"] as const;
function differences(a: TraceEntry, b: TraceEntry) {
  const changes: Record<string, { baseline: unknown; counterfactual: unknown }> = {};
  for (const field of meaningfulFields) {
    if (stable(a[field]) !== stable(b[field])) changes[field] = { baseline: a[field] ?? null, counterfactual: b[field] ?? null };
  }
  return changes;
}

export function traceDiff(baselineTrace: unknown, counterfactualTrace: unknown): TraceDiffStep[] {
  const a = traceEntries(baselineTrace);
  const b = traceEntries(counterfactualTrace);
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  const identity = (entry: TraceEntry) => entry.tool;
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    dp[i][j] = identity(a[i]) === identity(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const pairs: Array<[number | null, number | null]> = [];
  let i = 0; let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && identity(a[i]) === identity(b[j])) { pairs.push([i++, j++]); }
    else if (j < b.length && (i === a.length || dp[i][j + 1] > dp[i + 1][j])) pairs.push([null, j++]);
    else pairs.push([i++, null]);
  }
  // Pair same-position unmatched entries as changed so tool-name changes remain inspectable.
  const steps: TraceDiffStep[] = [];
  for (let p = 0; p < pairs.length; p++) {
    let [ai, bi] = pairs[p];
    if (ai !== null && bi === null && p + 1 < pairs.length && pairs[p + 1][0] === null) {
      bi = pairs[++p][1];
    } else if (ai === null && bi !== null && p + 1 < pairs.length && pairs[p + 1][1] === null) {
      ai = pairs[++p][0];
    }
    const baseline = ai === null ? null : a[ai];
    const counterfactual = bi === null ? null : b[bi];
    const changes = baseline && counterfactual ? differences(baseline, counterfactual) : {};
    steps.push({
      kind: baseline === null ? "added" : counterfactual === null ? "removed" : Object.keys(changes).length ? "changed" : "unchanged",
      baselineIndex: ai, counterfactualIndex: bi, baseline, counterfactual, changes,
      memoryRead: Boolean((baseline && memoryRead(baseline)) || (counterfactual && memoryRead(counterfactual))),
    });
  }
  return steps;
}
