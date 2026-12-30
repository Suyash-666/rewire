import { Module } from "@nestjs/common";
import { Queue } from "bullmq";
import { AgentModule } from "../agent/agent.module";
import { RedisService } from "../redis.service";
import {
  COUNTERFACTUAL_RERUN_QUEUE,
  COUNTERFACTUAL_RERUN_QUEUE_TOKEN,
  CounterfactualRerunJobData,
} from "./counterfactual-rerun.constants";
import { CounterfactualRerunController } from "./counterfactual-rerun.controller";
import { CounterfactualRerunProcessor } from "./counterfactual-rerun.processor";
import { CounterfactualRerunService } from "./counterfactual-rerun.service";
import { CounterfactualRerunWorker } from "./counterfactual-rerun.worker";

@Module({
  imports: [AgentModule],
  controllers: [CounterfactualRerunController],
  providers: [
    {
      provide: COUNTERFACTUAL_RERUN_QUEUE_TOKEN,
      inject: [RedisService],
      useFactory: (redis: RedisService) =>
        new Queue<CounterfactualRerunJobData>(COUNTERFACTUAL_RERUN_QUEUE, {
          connection: redis.getBullConnectionOptions(),
        }),
    },
    CounterfactualRerunService,
    CounterfactualRerunProcessor,
    CounterfactualRerunWorker,
  ],
  exports: [CounterfactualRerunService],
})
export class CounterfactualRerunModule {}
