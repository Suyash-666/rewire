import { Injectable } from "@nestjs/common";
import { Job } from "bullmq";
import { prisma } from "@rewire/db";
import { AgentService } from "../agent/agent.service";
import { CounterfactualRerunJobData } from "./counterfactual-rerun.constants";

@Injectable()
export class CounterfactualRerunProcessor {
  constructor(private readonly agentService: AgentService) {}

  async process(job: Job<CounterfactualRerunJobData>) {
    const rerun = await prisma.counterfactualRerun.findUnique({
      where: { id: job.data.rerunId },
      include: { baselineRun: true, timeline: true },
    });
    if (!rerun) {
      throw new Error("Counterfactual rerun record not found");
    }
    if (rerun.status === "completed" || rerun.status === "failed") {
      return { rerunId: rerun.id, runId: rerun.resultRunId };
    }

    await prisma.counterfactualRerun.update({
      where: { id: rerun.id },
      data: { status: "active", errorInfo: null },
    });

    try {
      const agentId = rerun.baselineRun.agentId;
      if (!agentId || rerun.timeline.agentId !== agentId) {
        throw new Error("Rerun timeline does not belong to the baseline run agent");
      }

      const existingRun = await prisma.agentRun.findUnique({
        where: { counterfactualRerunId: rerun.id },
        select: { id: true },
      });
      const execution = existingRun
        ? { runId: existingRun.id }
        : await this.agentService.generateResponse(
            rerun.baselineRun.task,
            undefined,
            agentId,
            rerun.timelineId,
            rerun.id,
          );

      await prisma.counterfactualRerun.update({
        where: { id: rerun.id },
        data: {
          status: "completed",
          resultRunId: execution.runId,
          errorInfo: null,
          completedAt: new Date(),
        },
      });
      return { rerunId: rerun.id, runId: execution.runId };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown rerun error";
      const configuredAttempts = job.opts.attempts ?? 1;
      if (job.attemptsMade + 1 >= configuredAttempts) {
        let recoveredRunId: string | undefined;
        try {
          const recoveredRun = await prisma.agentRun.findUnique({
            where: { counterfactualRerunId: rerun.id },
            select: { id: true },
          });
          recoveredRunId = recoveredRun?.id;
        } catch {
          // Preserve the original processing error if recovery lookup also fails.
        }
        await prisma.counterfactualRerun.update({
          where: { id: rerun.id },
          data: {
            status: "failed",
            resultRunId: recoveredRunId,
            errorInfo: message,
            completedAt: new Date(),
          },
        });
      }
      throw error;
    }
  }
}
