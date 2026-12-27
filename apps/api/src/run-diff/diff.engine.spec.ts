import { deepStrictEqual, equal } from "node:assert";
import { test } from "node:test";
import { answerDiff, traceDiff } from "./diff.engine";

test("answer diff preserves identical and empty answers", () => {
  deepStrictEqual(answerDiff("same\n", "same\n"), [{ kind: "unchanged", text: "same\n" }]);
  deepStrictEqual(answerDiff("", ""), []);
});

test("answer diff marks additions, removals, and replacements", () => {
  deepStrictEqual(answerDiff("one\nold\n", "one\nnew\n"), [
    { kind: "unchanged", text: "one\n" },
    { kind: "removed", text: "old\n" },
    { kind: "added", text: "new\n" },
  ]);
  deepStrictEqual(answerDiff("a\n", "a\nb"), [
    { kind: "unchanged", text: "a\n" }, { kind: "added", text: "b" },
  ]);
});

test("trace diff aligns identical tool steps and ignores volatile fields", () => {
  const steps = traceDiff(
    [{ id: "a", timestamp: "yesterday", tool: "multiply_numbers", arguments: "{\"a\":2}", result: { result: 4 }, status: "success", durationMs: 3 }],
    [{ id: "b", timestamp: "today", tool: "multiply_numbers", arguments: "{\"a\":2}", result: { result: 4 }, status: "success", durationMs: 900 }],
  );
  equal(steps[0].kind, "unchanged");
});

test("trace diff reports added and removed steps", () => {
  const steps = traceDiff([{ tool: "old" }], [{ tool: "new" }]);
  deepStrictEqual(steps.map((step) => step.kind), ["changed"]);
  deepStrictEqual(steps[0].changes.tool, { baseline: "old", counterfactual: "new" });
  deepStrictEqual(traceDiff([], [{ tool: "new" }]).map((step) => step.kind), ["added"]);
  deepStrictEqual(traceDiff([{ tool: "old" }], []).map((step) => step.kind), ["removed"]);
});

test("trace diff exposes argument, result, and status changes", () => {
  const [step] = traceDiff(
    [{ tool: "query", arguments: { q: "a" }, result: "x", status: "success" }],
    [{ tool: "query", arguments: { q: "b" }, result: "y", status: "failed" }],
  );
  equal(step.kind, "changed");
  deepStrictEqual(Object.keys(step.changes), ["arguments", "result", "status"]);
});

test("missing and malformed optional traces safely become empty", () => {
  deepStrictEqual(traceDiff(null, { bad: true }), []);
});
