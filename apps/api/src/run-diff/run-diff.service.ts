import { BadRequestException, Injectable, NotFoundException, ConflictException } from "@nestjs/common";
import { prisma } from "@rewire/db";
import { answerDiff, traceDiff } from "./diff.engine";

export interface RunDiffResponse {
  baselineRunId: string;
  counterfactualRunId: string;
  baselineTimelineId: string | null;
  counterfactualTimelineId: string | null;
  baselineAnswer: string;
  counterfactualAnswer: string;
  answerDiff: ReturnType<typeof answerDiff>;
  answerSummary: { added: number; removed: number; unchanged: number };
  baselineTrace: unknown[];
  counterfactualTrace: unknown[];
  traceDiff: ReturnType<typeof traceDiff>;
  summary: { added: number; removed: number; changed: number; unchanged: number };
}

function answerOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "content" in value && typeof value.content === "string") return value.content;
  return "";
}

@Injectable()
export class RunDiffService {
  async compare(baselineRunId: string, counterfactualRunId: string): Promise<RunDiffResponse> {
    if (!baselineRunId?.trim() || !counterfactualRunId?.trim() || baselineRunId.length > 100 || counterfactualRunId.length > 100) {
      throw new BadRequestException("Valid baseline and counterfactual run IDs are required");
    }
    if (baselineRunId === counterfactualRunId) throw new BadRequestException("A run cannot be compared with itself");
    const [baseline, counterfactual] = await Promise.all([
      prisma.agentRun.findUnique({ where: { id: baselineRunId } }),
      prisma.agentRun.findUnique({ where: { id: counterfactualRunId } }),
    ]);
    if (!baseline || !counterfactual) throw new NotFoundException("One or both runs were not found");
    const rerun = counterfactual.counterfactualRerunId
      ? await prisma.counterfactualRerun.findUnique({ where: { id: counterfactual.counterfactualRerunId } })
      : null;
    if (!rerun || rerun.baselineRunId !== baselineRunId) throw new BadRequestException("These runs are not linked by a counterfactual rerun");
    if (rerun.status !== "completed" || rerun.resultRunId !== counterfactualRunId) throw new ConflictException("Counterfactual rerun has not completed");
    const [forkTimeline, baselineTimeline] = await Promise.all([
      prisma.timeline.findUnique({ where: { id: rerun.timelineId }, select: { id: true, agentId: true, parentTimelineId: true } }),
      baseline.timelineId ? prisma.timeline.findUnique({ where: { id: baseline.timelineId }, select: { id: true, agentId: true } }) : Promise.resolve(null),
    ]);
    if (counterfactual.counterfactualRerunId !== rerun.id || counterfactual.timelineId !== rerun.timelineId ||
      !baseline.agentId || baseline.agentId !== counterfactual.agentId || !forkTimeline || forkTimeline.agentId !== baseline.agentId ||
      (baseline.timelineId !== null && (!baselineTimeline || baselineTimeline.agentId !== baseline.agentId || forkTimeline.parentTimelineId !== baseline.timelineId))) {
      throw new BadRequestException("Run and timeline relationships do not match the counterfactual rerun");
    }
    const baselineAnswer = answerOf(baseline.result);
    const counterfactualAnswer = answerOf(counterfactual.result);
    const answerParts = answerDiff(baselineAnswer, counterfactualAnswer);
    const traceSteps = traceDiff(baseline.trace, counterfactual.trace);
    const countLines = (text: string) => (text ? text.match(/.*(?:\n|$)/g)?.filter(Boolean).length ?? 1 : 0);
    const answerSummary = answerParts.reduce(
      (acc, part) => {
        acc[part.kind] += countLines(part.text);
        return acc;
      },
      { added: 0, removed: 0, unchanged: 0 },
    );
    return {
      baselineRunId: baseline.id,
      counterfactualRunId: counterfactual.id,
      baselineTimelineId: baseline.timelineId,
      counterfactualTimelineId: counterfactual.timelineId,
      baselineAnswer,
      counterfactualAnswer,
      answerDiff: answerParts,
      answerSummary,
      baselineTrace: Array.isArray(baseline.trace) ? baseline.trace : [],
      counterfactualTrace: Array.isArray(counterfactual.trace) ? counterfactual.trace : [],
      traceDiff: traceSteps,
      summary: {
        added: traceSteps.filter((step) => step.kind === "added").length,
        removed: traceSteps.filter((step) => step.kind === "removed").length,
        changed: traceSteps.filter((step) => step.kind === "changed").length,
        unchanged: traceSteps.filter((step) => step.kind === "unchanged").length,
      },
    };
  }
}
