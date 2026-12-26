import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@rewire/db";

@Injectable()
export class TimelineService {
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

    return prisma.$transaction(async (tx) => {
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

      return tx.timeline.findUnique({
        where: { id: fork.id },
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
    });
  }
}
