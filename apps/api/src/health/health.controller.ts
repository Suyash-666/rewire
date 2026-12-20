import { Controller, Get } from "@nestjs/common";
import { DatabaseService } from "../database.service";
import { RedisService } from "../redis.service";

@Controller("health")
export class HealthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check() {
    const [database, redis] = await Promise.allSettled([
      this.database.checkConnection(),
      this.redis.checkConnection(),
    ]);

    const services = {
      database:
        database.status === "fulfilled"
          ? database.value
          : "disconnected",

      redis:
        redis.status === "fulfilled"
          ? redis.value
          : "disconnected",
    };

    const healthy =
      services.database === "connected" &&
      services.redis === "connected";

    return {
      status: healthy ? "ok" : "degraded",
      services,
    };
  }
}
