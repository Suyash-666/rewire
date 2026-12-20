import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { HealthController } from "./health/health.controller";
import { DatabaseService } from "./database.service";
import { RedisService } from "./redis.service";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: "../../.env",
    }),
  ],
  controllers: [HealthController],
  providers: [DatabaseService, RedisService],
})
export class AppModule {}
