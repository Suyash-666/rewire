import {
  Injectable,
  OnModuleDestroy,
} from "@nestjs/common";
import Redis from "ioredis";

export interface BullRedisConnectionOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
  db?: number;
  tls?: Record<string, never>;
  maxRetriesPerRequest: null;
}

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

  getBullConnectionOptions(): BullRedisConnectionOptions {
    const url = new URL(process.env.REDIS_URL || "redis://localhost:6381");
    const database = url.pathname.slice(1);
    return {
      host: url.hostname,
      port: Number(url.port || (url.protocol === "rediss:" ? 6380 : 6379)),
      ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
      ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
      ...(database ? { db: Number(database) } : {}),
      ...(url.protocol === "rediss:" ? { tls: {} } : {}),
      maxRetriesPerRequest: null,
    };
  }

  async onModuleDestroy() {
    if (this.redis.status === "ready") {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }
}
