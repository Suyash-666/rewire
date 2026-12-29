const api = process.env.REWIRE_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
import { failedCriteria, suiteFailed } from "./cli-utils";

async function main() {
  const response = await fetch(`${api}/evals/suites`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  const suite = await response.json() as { id?: string; status?: string; summary?: { total?: number; passed?: number; failed?: number; errors?: number; consistency?: number | null; instructionFollowing?: number | null }; fixtures?: Array<{ fixtureId: string; fixtureName: string; status: string; scores?: { consistency: number; instructionFollowing: number; criteria?: Array<{ criterionId: string; passed: boolean }> } | null; errorInfo?: string | null }> };
  if (!response.ok) throw new Error(typeof suite === "object" && "message" in suite ? String(suite.message) : `API request failed (${response.status})`);
  console.log(`Evaluation suite ${suite.id ?? "unknown"} — ${suite.status ?? "unknown"}`);
  console.log(`${"FIXTURE".padEnd(24)} ${"STATUS".padEnd(9)} ${"CONS".padStart(5)} ${"INSTR".padStart(5)}  DETAILS`);
  for (const item of suite.fixtures ?? []) {
    const details = item.errorInfo ?? failedCriteria(item.scores?.criteria) ?? "";
    console.log(`${item.fixtureId.padEnd(24)} ${item.status.padEnd(9)} ${String(item.scores?.consistency ?? "—").padStart(5)} ${String(item.scores?.instructionFollowing ?? "—").padStart(5)}  ${details}`);
  }
  console.log(`\nScores: consistency ${suite.summary?.consistency ?? "—"}/100; instruction-following ${suite.summary?.instructionFollowing ?? "—"}/100`);
  console.log(`Fixtures: ${suite.summary?.passed ?? 0} passed, ${suite.summary?.failed ?? 0} failed, ${suite.summary?.errors ?? 0} errors of ${suite.summary?.total ?? 10}`);
  if (!response.ok || suiteFailed(suite.status, suite.summary?.failed ?? 0, suite.summary?.errors ?? 0)) process.exitCode = 1;
}

main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
