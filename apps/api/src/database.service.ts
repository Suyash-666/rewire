import { Injectable } from "@nestjs/common";
import { prisma } from "@rewire/db";

@Injectable()
export class DatabaseService {
  async checkConnection(): Promise<string> {
    await prisma.$queryRaw`SELECT 1`;
    return "connected";
  }
}
