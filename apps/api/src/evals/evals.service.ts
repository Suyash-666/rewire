import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@rewire/db";
import { AgentService } from "../agent/agent.service";
import { CounterfactualRerunService } from "../counterfactual-rerun/counterfactual-rerun.service";
import { EVAL_FIXTURES, findEvalFixture } from "./fixtures";
import { scoreEvaluation } from "./scoring";

function answerOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "content" in value && typeof value.content === "string") {
    return value.content;
  }
  return "";
}

function normalizedPrompt(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

@Injectable()
export class EvalsService {
  constructor(
    private readonly agent?: AgentService,
    private readonly reruns?: CounterfactualRerunService,
  ) {}

  private async waitForCounterfactual(rerunId: string, timeoutMs = 5 * 60_000) {
    if (!this.reruns) throw new Error("Counterfactual rerun service is unavailable");
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const rerun = await this.reruns.getById(rerunId);
      if (rerun.status === "completed") {
        if (!rerun.resultRunId) throw new Error("Counterfactual rerun completed without a result run");
        return rerun.resultRunId;
      }
      if (rerun.status === "failed") throw new Error(rerun.errorInfo || "Counterfactual rerun failed");
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("Counterfactual rerun timed out while waiting for the BullMQ worker");
  }

  async evaluate(runId: string, fixtureId: string) {
    const fixture = findEvalFixture(fixtureId);
    if (!fixture) throw new NotFoundException("Evaluation fixture not found");

    const run = await prisma.agentRun.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException("Run not found");
    if (normalizedPrompt(run.task) !== normalizedPrompt(fixture.prompt)) {
      throw new BadRequestException("Run task does not match the selected evaluation fixture");
    }

    const scores = scoreEvaluation(answerOf(run.result), fixture);
    const evaluation = await prisma.evalResult.create({
      data: { runId: run.id, fixtureId: fixture.id, scores: scores as never },
    });
    return {
      evaluationId: evaluation.id,
      runId: run.id,
      fixtureId: fixture.id,
      fixtureName: fixture.name,
      createdAt: evaluation.createdAt,
      scores,
    };
  }

  async runSuite(input: { agentId?: string; timelineId?: string; baselineSuiteId?: string }): Promise<any> {
    if (!this.agent) throw new Error("Agent runtime is unavailable");
    if (input.agentId && !await prisma.agent.findUnique({ where: { id: input.agentId }, select: { id: true } })) throw new NotFoundException("Agent not found");
    if (input.timelineId && !input.agentId) throw new BadRequestException("agentId is required with timelineId");
    if (input.timelineId) {
      const timeline = await prisma.timeline.findUnique({ where: { id: input.timelineId }, select: { id: true, agentId: true } });
      if (!timeline) throw new NotFoundException("Timeline not found");
      if (timeline.agentId !== input.agentId) throw new BadRequestException("Timeline does not belong to the selected agent");
    }
    const baseline = input.baselineSuiteId
      ? await prisma.evalSuite.findUnique({ where: { id: input.baselineSuiteId }, include: { items: { include: { evalResult: true } } } })
      : null;
    if (input.baselineSuiteId && !baseline) throw new NotFoundException("Baseline suite not found");
    if (baseline && baseline.items.length !== EVAL_FIXTURES.length) throw new BadRequestException("Baseline suite is incomplete");
    if (baseline && !input.timelineId) throw new BadRequestException("timelineId is required for a counterfactual suite");
    if (baseline) {
      if (baseline.status !== "completed" && baseline.status !== "failed") throw new BadRequestException("Baseline suite must be completed successfully");
      for (const fixture of EVAL_FIXTURES) {
        const baseItem = baseline.items.find((candidate: { fixtureId: string }) => candidate.fixtureId === fixture.id);
        if (!baseItem || (baseItem.status !== "passed" && baseItem.status !== "failed") || !baseItem.runId || !baseItem.evalResultId || baseItem.evalResult?.fixtureId !== fixture.id) {
          throw new BadRequestException(`Baseline suite is not fully successful for ${fixture.id}`);
        }
        const baseRun = baseItem?.runId ? await prisma.agentRun.findUnique({ where: { id: baseItem.runId }, select: { task: true, agentId: true } }) : null;
        if (!baseRun || normalizedPrompt(baseRun.task) !== normalizedPrompt(fixture.prompt)) throw new BadRequestException(`Baseline run does not match fixture prompt for ${fixture.id}`);
        if (!baseRun.agentId || baseRun.agentId !== input.agentId) throw new BadRequestException(`Baseline suite must use the selected agent for ${fixture.id}`);
      }
    }

    const suite = await prisma.evalSuite.create({ data: {
      status: "running", baselineSuiteId: input.baselineSuiteId ?? null, timelineId: input.timelineId ?? null,
      items: { create: EVAL_FIXTURES.map((fixture) => ({ fixtureId: fixture.id })) },
    } });
    const results: Array<Record<string, unknown>> = [];
    for (const fixture of EVAL_FIXTURES) {
      const item = await prisma.evalSuiteItem.findUnique({ where: { suiteId_fixtureId: { suiteId: suite.id, fixtureId: fixture.id } } });
      if (!item) continue;
      try {
        await prisma.evalSuiteItem.update({ where: { id: item.id }, data: { status: "running" } });
        let runId: string;
        if (baseline) {
          const baseItem = baseline.items.find((candidate: { fixtureId: string }) => candidate.fixtureId === fixture.id);
          if (!baseItem?.runId) throw new Error("Matching baseline fixture has no run");
          const baseRun = await prisma.agentRun.findUnique({ where: { id: baseItem.runId }, select: { id: true, task: true, agentId: true } });
          if (!baseRun || normalizedPrompt(baseRun.task) !== normalizedPrompt(fixture.prompt)) throw new Error("Baseline run does not match fixture prompt");
          if (!baseRun.agentId || baseRun.agentId !== input.agentId) throw new Error("Baseline and counterfactual must use the same agent");
          if (!this.reruns) throw new Error("Counterfactual rerun service is unavailable");
          const rerun = await this.reruns.enqueue(baseRun.id, input.timelineId!);
          runId = await this.waitForCounterfactual(rerun.id);
        } else {
          const execution = await this.executeFixtureWithRetry(fixture.prompt, input.agentId, input.timelineId);
          runId = execution.runId;
        }
        const evaluation = await this.evaluate(runId, fixture.id);
        const status = evaluation.scores.criteria.every((criterion) => criterion.passed) ? "passed" : "failed";
        await prisma.evalSuiteItem.update({ where: { id: item.id }, data: { runId, evalResultId: evaluation.evaluationId, status } });
        results.push({ ...evaluation, status });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown fixture execution error";
        await prisma.evalSuiteItem.update({ where: { id: item.id }, data: { status: "error", errorInfo: message } });
        results.push({ fixtureId: fixture.id, fixtureName: fixture.name, status: "error", errorInfo: message });
      }
    }
    const failed = results.some((result) => result.status === "failed" || result.status === "error");
    await prisma.evalSuite.update({ where: { id: suite.id }, data: { status: failed ? "failed" : "completed", completedAt: new Date() } });
    return this.getSuite(suite.id);
  }

  async getSuite(id: string): Promise<any> {
    const suite = await prisma.evalSuite.findUnique({ where: { id }, include: { items: { orderBy: { fixtureId: "asc" }, include: { evalResult: true } } } });
    if (!suite) throw new NotFoundException("Evaluation suite not found");
    const items = EVAL_FIXTURES.map((fixture) => {
      const item = suite.items.find((candidate: { fixtureId: string }) => candidate.fixtureId === fixture.id);
      return { fixtureId: fixture.id, fixtureName: fixture.name, status: item?.status ?? "pending", runId: item?.runId ?? null, errorInfo: item?.errorInfo ?? null, scores: item?.evalResult?.scores ?? null };
    });
    const scored = items.flatMap((item) => {
      if (!item.scores || typeof item.scores !== "object" || Array.isArray(item.scores)) return [];
      const scores = item.scores as { consistency?: unknown; instructionFollowing?: unknown };
      return typeof scores.consistency === "number" && typeof scores.instructionFollowing === "number" ? [{ consistency: scores.consistency, instructionFollowing: scores.instructionFollowing }] : [];
    });
    const summary = { total: 10, passed: items.filter((item) => item.status === "passed").length, failed: items.filter((item) => item.status === "failed").length, errors: items.filter((item) => item.status === "error").length, consistency: scored.length ? Math.round(scored.reduce((sum, item) => sum + item.consistency, 0) / scored.length) : null, instructionFollowing: scored.length ? Math.round(scored.reduce((sum, item) => sum + item.instructionFollowing, 0) / scored.length) : null };
    return { id: suite.id, status: suite.status, baselineSuiteId: suite.baselineSuiteId, timelineId: suite.timelineId, createdAt: suite.createdAt, completedAt: suite.completedAt, summary, fixtures: items };
  }

  async compareSuites(baselineSuiteId: string, counterfactualSuiteId: string): Promise<any> {
    const baseline = await prisma.evalSuite.findUnique({ where: { id: baselineSuiteId }, include: { items: { include: { evalResult: true, run: true } } } });
    const counterfactual = await prisma.evalSuite.findUnique({ where: { id: counterfactualSuiteId }, include: { items: { include: { evalResult: true, run: { include: { counterfactualRerun: true } } } } } });
    if (!baseline || !counterfactual) throw new NotFoundException("Evaluation suite not found");
    if (counterfactual.baselineSuiteId !== baseline.id) throw new BadRequestException("Suites are not linked as baseline and counterfactual");
    if (baseline.status === "running" || counterfactual.status === "running") {
      throw new BadRequestException("Both suites must finish before comparison");
    }
    const fixtures = EVAL_FIXTURES.map((fixture) => {
      const before = baseline.items.find((item: { fixtureId: string }) => item.fixtureId === fixture.id);
      const after = counterfactual.items.find((item: { fixtureId: string }) => item.fixtureId === fixture.id);
      if (!before?.runId || !before.evalResultId || !before.evalResult || !before.run) {
        throw new BadRequestException(`Baseline run or evaluation is missing for ${fixture.id}`);
      }
      if (!after?.runId || !after.evalResultId || !after.evalResult || !after.run) {
        throw new BadRequestException(`Counterfactual run or evaluation is missing for ${fixture.id}`);
      }
      if (before.evalResult.fixtureId !== fixture.id || after.evalResult.fixtureId !== fixture.id) {
        throw new BadRequestException(`Evaluation fixture association mismatch for ${fixture.id}`);
      }
      if (normalizedPrompt(before.run.task) !== normalizedPrompt(fixture.prompt) || normalizedPrompt(after.run.task) !== normalizedPrompt(fixture.prompt)) {
        throw new BadRequestException(`Run task does not match fixture prompt for ${fixture.id}`);
      }
      if (after?.run?.counterfactualRerun?.baselineRunId !== before?.runId) throw new BadRequestException(`Counterfactual run lineage mismatch for ${fixture.id}`);
      const a = before?.evalResult?.scores as { consistency?: number; instructionFollowing?: number } | null;
      const b = after?.evalResult?.scores as { consistency?: number; instructionFollowing?: number } | null;
      if (typeof a?.consistency !== "number" || typeof a.instructionFollowing !== "number") throw new BadRequestException(`Baseline scores are missing for ${fixture.id}`);
      if (typeof b?.consistency !== "number" || typeof b.instructionFollowing !== "number") throw new BadRequestException(`Counterfactual scores are missing for ${fixture.id}`);
      return { fixtureId: fixture.id, fixtureName: fixture.name, baseline: a ?? null, counterfactual: b ?? null, delta: a && b ? { consistency: (b.consistency ?? 0) - (a.consistency ?? 0), instructionFollowing: (b.instructionFollowing ?? 0) - (a.instructionFollowing ?? 0), overall: Math.round(((b.consistency ?? 0) + (b.instructionFollowing ?? 0) - (a.consistency ?? 0) - (a.instructionFollowing ?? 0)) / 2) } : null };
    });
    const paired = fixtures.filter((item) => item.delta !== null) as Array<{ baseline: { consistency?: number; instructionFollowing?: number }; counterfactual: { consistency?: number; instructionFollowing?: number }; delta: { overall: number } }>;
    const average = (values: number[]) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
    const summary = {
      baseline: { consistency: average(paired.map((item) => item.baseline.consistency ?? 0)), instructionFollowing: average(paired.map((item) => item.baseline.instructionFollowing ?? 0)) },
      counterfactual: { consistency: average(paired.map((item) => item.counterfactual.consistency ?? 0)), instructionFollowing: average(paired.map((item) => item.counterfactual.instructionFollowing ?? 0)) },
      overallDelta: average(paired.map((item) => item.delta.overall)),
      comparedFixtures: paired.length,
    };
    return { baselineSuiteId, counterfactualSuiteId, summary, fixtures };
  }

  private isTransientProviderError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /429|rate limit|temporarily unavailable|timeout|timed out/i.test(message);
  }

  private async executeFixtureWithRetry(prompt: string, agentId?: string, timelineId?: string) {
    if (!this.agent) throw new Error("Agent runtime is unavailable");
    let lastError: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await this.agent.generateResponse(prompt, undefined, agentId, timelineId);
      } catch (error) {
        lastError = error;
        if (!this.isTransientProviderError(error) || attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 10_000 * attempt));
      }
    }
    throw lastError;
  }
}
