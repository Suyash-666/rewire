import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { HealthController } from "./health/health.controller";
import { DatabaseService } from "./database.service";
import { RedisService } from "./redis.service";
import { AgentModule } from "./agent/agent.module";
import { MemoryModule } from "./memory/memory.module";
import { TimelineModule } from "./timeline/timeline.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: "../../.env",
    }),
    AgentModule,
    MemoryModule,
    TimelineModule,
  ],
  controllers: [HealthController],
  providers: [DatabaseService, RedisService],
})
export class AppModule {}
