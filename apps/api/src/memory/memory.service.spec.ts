import { deepStrictEqual, strictEqual } from "node:assert";
import { test } from "node:test";
import { buildContextMemoryQuery } from "./memory.service";
import { formatMemoryContext } from "../agent/agent.service";

test("agent memory retrieval excludes forgotten memories and isolates agent and timeline", () => {
  deepStrictEqual(buildContextMemoryQuery("agent-a", "timeline-a"), {
    where: { agentId: "agent-a", timelineId: "timeline-a", forgottenAt: null },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 50,
    select: { id: true, content: true, type: true, pinned: true },
  });
});

test("agent memory retrieval keeps agent scope when no timeline is provided", () => {
  deepStrictEqual(buildContextMemoryQuery("agent-a").where, {
    agentId: "agent-a",
    forgottenAt: null,
  });
});

test("memory context preserves pinned-first retrieval order and stays bounded", () => {
  const context = formatMemoryContext([
    { content: "Pinned preference", type: "preference", pinned: true },
    { content: "Regular memory", type: "general", pinned: false },
    ...Array.from({ length: 10 }, (_, index) => ({
      content: `memory ${index}`,
      type: "general",
      pinned: false,
    })),
  ]);

  strictEqual(context?.includes("[Pinned | preference] Pinned preference"), true);
  strictEqual(context?.indexOf("Pinned preference") < context!.indexOf("Regular memory"), true);
  strictEqual((context?.match(/\[Memory \|/g) ?? []).length, 7);
  strictEqual(context!.length <= 6000, true);
});

test("empty memory results do not add memory context", () => {
  strictEqual(formatMemoryContext([]), undefined);
});
