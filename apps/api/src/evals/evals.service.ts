import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { prisma } from "@rewire/db";
import { findEvalFixture } from "./fixtures";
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
}
