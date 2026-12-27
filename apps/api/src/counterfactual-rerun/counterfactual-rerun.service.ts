import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from "@nestjs/common";
import { Queue } from "bullmq";
import { prisma } from "@rewire/db";
import {
  COUNTERFACTUAL_RERUN_QUEUE_TOKEN,
  CounterfactualRerunJobData,
} from "./counterfactual-rerun.constants";

export interface CounterfactualRerunEnqueued {
  id: string;
  baselineRunId: string;
  timelineId: string;
  status: string;
  createdAt: Date;
}

export interface CounterfactualRerunView extends CounterfactualRerunEnqueued {
  resultRunId: string | null;
  result: unknown;
  trace: unknown;
  errorInfo: string | null;
  completedAt: Date | null;
}

@Injectable()
export class CounterfactualRerunService implements OnModuleDestroy {
  constructor(
    @Inject(COUNTERFACTUAL_RERUN_QUEUE_TOKEN)
    private readonly queue: Queue<CounterfactualRerunJobData>,
  ) {}

  async enqueue(
    baselineRunId: string,
    timelineId: string,
  ): Promise<CounterfactualRerunEnqueued> {
    const baselineRun = await prisma.agentRun.findUnique({
      where: { id: baselineRunId },
      select: { id: true, agentId: true },
    });
    if (!baselineRun) {
      throw new NotFoundException("Baseline run not found");
    }
    if (!baselineRun.agentId) {
      throw new BadRequestException("Baseline run must belong to an agent");
    }

    const timeline = await prisma.timeline.findUnique({
      where: { id: timelineId },
      select: { id: true, agentId: true },
    });
    if (!timeline) {
      throw new NotFoundException("Timeline not found");
    }
    if (timeline.agentId !== baselineRun.agentId) {
      throw new BadRequestException(
        "Timeline does not belong to the baseline run agent",
      );
    }

    const rerun = await prisma.counterfactualRerun.upsert({
      where: {
        baselineRunId_timelineId: { baselineRunId, timelineId },
      },
      create: { baselineRunId, timelineId },
      update: {},
    });

    if (rerun.status !== "completed" && rerun.status !== "failed") {
      await this.queue.add(
        "execute-counterfactual-rerun",
        { rerunId: rerun.id },
        {
          jobId: rerun.id,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: false,
          removeOnFail: false,
        },
      );
    }

    return {
      id: rerun.id,
      baselineRunId: rerun.baselineRunId,
      timelineId: rerun.timelineId,
      status: rerun.status,
      createdAt: rerun.createdAt,
    };
  }

  async getById(id: string): Promise<CounterfactualRerunView> {
    const rerun = await prisma.counterfactualRerun.findUnique({
      where: { id },
      include: {
        resultRun: { select: { result: true, trace: true } },
      },
    });
    if (!rerun) {
      throw new NotFoundException("Counterfactual rerun not found");
    }

    return {
      id: rerun.id,
      baselineRunId: rerun.baselineRunId,
      timelineId: rerun.timelineId,
      status: rerun.status,
      resultRunId: rerun.resultRunId,
      result: rerun.resultRun?.result ?? null,
      trace: rerun.resultRun?.trace ?? null,
      errorInfo: rerun.errorInfo,
      createdAt: rerun.createdAt,
      completedAt: rerun.completedAt,
    };
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}
