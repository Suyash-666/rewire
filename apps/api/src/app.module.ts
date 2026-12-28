import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { HealthController } from "./health/health.controller";
import { DatabaseService } from "./database.service";
import { RedisModule } from "./redis.module";
import { AgentModule } from "./agent/agent.module";
import { MemoryModule } from "./memory/memory.module";
import { TimelineModule } from "./timeline/timeline.module";
import { CounterfactualRerunModule } from "./counterfactual-rerun/counterfactual-rerun.module";
import { RunDiffModule } from "./run-diff/run-diff.module";
import { EvalsModule } from "./evals/evals.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: "../../.env",
    }),
    AgentModule,
    MemoryModule,
    TimelineModule,
    RedisModule,
    CounterfactualRerunModule,
    RunDiffModule,
    EvalsModule,
  ],
  controllers: [HealthController],
  providers: [DatabaseService],
})
export class AppModule {}
