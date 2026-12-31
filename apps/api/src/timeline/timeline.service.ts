import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { prisma } from "@rewire/db";

const FORK_TRANSACTION_OPTIONS = {
  maxWait: 10_000,
  timeout: 15_000,
};

function isPrismaErrorCode(error: unknown, code: string): error is { code: string; message: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

@Injectable()
export class TimelineService {
  private readonly logger = new Logger(TimelineService.name);
  async getTimelines(agentId?: string): Promise<unknown> {
    if (!agentId) {
      throw new BadRequestException("agentId is required");
    }

    const agent = await prisma.agent.findUnique({
      where: { id: agentId },
    });

    if (!agent) {
      throw new NotFoundException("Agent not found");
    }

    return prisma.timeline.findMany({
      where: { agentId },
      orderBy: { createdAt: "asc" },
      include: {
        parentTimeline: true,
        childTimelines: {
          select: { id: true, name: true },
        },
        _count: {
          select: {
            memories: {
              where: { forgottenAt: null },
            },
          },
        },
      },
    });
  }

  async createTimeline(body: any): Promise<unknown> {
    const { agentId, name } = body ?? {};

    if (!agentId) {
      throw new BadRequestException("agentId is required");
    }

    if (name !== undefined && (typeof name !== "string" || !name.trim())) {
      throw new BadRequestException("name must be a non-empty string");
    }

    if (name && name.length > 100) {
      throw new BadRequestException("name must be 100 characters or fewer");
    }

    const agent = await prisma.agent.findUnique({
      where: { id: agentId },
    });

    if (!agent) {
      throw new NotFoundException("Agent not found");
    }

    return prisma.timeline.create({
      data: {
        agentId,
        name: name?.trim() || "New Timeline",
      },
      include: {
        parentTimeline: true,
        childTimelines: true,
      },
    });
  }

  async forkTimeline(id: string, body: { name?: string; actor?: string; note?: string }): Promise<unknown> {
    const { name, actor = "system", note } = body ?? {};

    if (name !== undefined && (typeof name !== "string" || !name.trim())) {
      throw new BadRequestException("name must be a non-empty string");
    }

    if (name && name.length > 100) {
      throw new BadRequestException("name must be 100 characters or fewer");
    }

    if (typeof actor !== "string" || !actor.trim()) {
      throw new BadRequestException("actor must be a non-empty string");
    }
    if (typeof note !== "string" || !note.trim()) {
      throw new BadRequestException("A non-empty surgery note is required");
    }

    let forkId: string;
    try {
      forkId = await prisma.$transaction(async (tx) => {
        const sourceTimeline = await tx.timeline.findUnique({
          where: { id },
          include: {
            memories: {
              where: { forgottenAt: null },
            },
          },
        });

        if (!sourceTimeline) {
          throw new NotFoundException("Timeline not found");
        }

        const fork = await tx.timeline.create({
          data: {
            agentId: sourceTimeline.agentId,
            name: name?.trim() || `${sourceTimeline.name} (Fork)`,
            parentTimelineId: sourceTimeline.id,
          },
        });

        for (const memory of sourceTimeline.memories) {
          await tx.memory.create({
            data: {
              content: memory.content,
              type: memory.type,
              pinned: memory.pinned,
              agentId: memory.agentId,
              timelineId: fork.id,
              versions: {
                create: {
                  version: 1,
                  content: memory.content,
                  type: memory.type,
                  pinned: memory.pinned,
                  provenance: {
                    create: {
                      source: "timeline_fork",
                      actor: actor.trim(),
                      metadata: {
                        sourceTimelineId: sourceTimeline.id,
                        sourceMemoryId: memory.id,
                      },
                    },
                  },
                },
              },
              surgeryOps: {
                create: {
                  operation: "fork",
                  actor: actor.trim(),
                  details: {
                    sourceTimelineId: sourceTimeline.id,
                    sourceMemoryId: memory.id,
                    version: 1,
                    note: note.trim(),
                  },
                },
              },
            },
          });
        }

        return fork.id;
      }, FORK_TRANSACTION_OPTIONS);
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }
      if (isPrismaErrorCode(error, "P2028")) {
        this.logger.error(`Timeline fork transaction timed out for timeline ${id}: ${error.message}`);
        throw new ServiceUnavailableException(
          "Could not start the timeline fork transaction in time. Please retry.",
        );
      }
      this.logger.error(
        `Failed to fork timeline ${id}: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new InternalServerErrorException("Failed to fork timeline. Please retry.");
    }

    return prisma.timeline.findUnique({
      where: { id: forkId },
      include: {
        parentTimeline: true,
        memories: {
          where: { forgottenAt: null },
          include: {
            versions: { include: { provenance: true } },
            surgeryOps: true,
          },
        },
      },
    });
  }
}
