import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Worker } from "bullmq";
import { RedisService } from "../redis.service";
import {
  COUNTERFACTUAL_RERUN_QUEUE,
  CounterfactualRerunJobData,
} from "./counterfactual-rerun.constants";
import { CounterfactualRerunProcessor } from "./counterfactual-rerun.processor";

@Injectable()
export class CounterfactualRerunWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CounterfactualRerunWorker.name);
  private worker?: Worker<CounterfactualRerunJobData>;

  constructor(
    private readonly redis: RedisService,
    private readonly processor: CounterfactualRerunProcessor,
  ) {}

  onModuleInit() {
    this.worker = new Worker<CounterfactualRerunJobData>(
      COUNTERFACTUAL_RERUN_QUEUE,
      (job) => this.processor.process(job),
      { connection: this.redis.getBullConnectionOptions() },
    );
    this.worker.on("error", (error) => {
      this.logger.error(`Counterfactual rerun worker error: ${error.message}`);
    });
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
