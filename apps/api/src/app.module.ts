import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { HealthController } from "./health/health.controller";
import { DatabaseService } from "./database.service";
import { RedisService } from "./redis.service";
import { AgentModule } from './agent/agent.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: "../../.env",
    }),
    AgentModule,
  ],
  controllers: [HealthController],
  providers: [DatabaseService, RedisService],
})
export class AppModule {}
