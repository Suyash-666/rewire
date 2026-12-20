import {
  Injectable,
  OnModuleDestroy,
} from "@nestjs/common";
import Redis from "ioredis";

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor() {
    this.redis = new Redis(
      process.env.REDIS_URL || "redis://localhost:6381",
      {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
      }
    );
  }

  async checkConnection(): Promise<string> {
    if (this.redis.status === "wait") {
      await this.redis.connect();
    }

    return await this.redis.ping() === "PONG"
      ? "connected"
      : "disconnected";
  }

  async onModuleDestroy() {
    if (this.redis.status === "ready") {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }
}
