import { deepStrictEqual } from "node:assert";
import { test } from "node:test";
import { getDiffScreenState } from "./diff-state";
import { formatTraceValue } from "./format-value";

test("diff screen state covers loading, success, failed, and empty states", () => {
  deepStrictEqual(getDiffScreenState({ loading: true, error: "", hasDiff: false, hasRerun: false }), "loading");
  deepStrictEqual(getDiffScreenState({ loading: false, error: "", hasDiff: true, hasRerun: true }), "success");
  deepStrictEqual(getDiffScreenState({ loading: false, error: "Job failed", hasDiff: false, hasRerun: true }), "error");
  deepStrictEqual(getDiffScreenState({ loading: false, error: "", hasDiff: false, hasRerun: false }), "empty");
  deepStrictEqual(getDiffScreenState({ loading: false, error: "", hasDiff: false, hasRerun: true }), "waiting");
});

test("trace field values are formatted without losing null or undefined", () => {
  deepStrictEqual(formatTraceValue(null), "null");
  deepStrictEqual(formatTraceValue(undefined), "undefined");
  deepStrictEqual(formatTraceValue({ before: [1, 2] }), '{\n  "before": [\n    1,\n    2\n  ]\n}');
  deepStrictEqual(formatTraceValue("{\"ok\":true}"), '{\n  "ok": true\n}');
});
