import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { prisma } from "@rewire/db";

export function buildContextMemoryQuery(agentId: string, timelineId?: string) {
  return {
    where: {
      agentId,
      forgottenAt: null,
      ...(timelineId ? { timelineId } : {}),
    },
    orderBy: [{ pinned: "desc" as const }, { createdAt: "desc" as const }],
    take: 50,
    select: { id: true, content: true, type: true, pinned: true },
  };
}

@Injectable()
export class MemoryService {
  async getContextMemories(agentId: string, timelineId?: string) {
    return prisma.memory.findMany(buildContextMemoryQuery(agentId, timelineId));
  }

  async createMemory(body: {
    agentId?: string;
    content?: string;
    type?: string;
    timelineId?: string;
    source?: string;
    actor?: string;
  }): Promise<unknown> {
    const agentId = body.agentId?.trim();
    const content = body.content?.trim();
    const type = body.type?.trim() || "general";
    const source = body.source?.trim() || "user";
    const actor = body.actor?.trim() || "user";

    if (!agentId) {
      throw new BadRequestException("A valid agentId is required");
    }
    if (!content || content.length > 10000) {
      throw new BadRequestException(
        "Memory content must contain between 1 and 10000 characters",
      );
    }
    if (type.length > 100 || source.length > 100 || actor.length > 100) {
      throw new BadRequestException(
        "Type, source, and actor must not exceed 100 characters",
      );
    }

    return prisma.$transaction(async (tx) => {
      const agent = await tx.agent.findUnique({
        where: { id: agentId },
      });

      if (!agent) {
        throw new NotFoundException("Agent not found");
      }

      let timelineId = body.timelineId?.trim();

      if (timelineId) {
        const timeline = await tx.timeline.findUnique({
          where: { id: timelineId },
        });

        if (!timeline || timeline.agentId !== agentId) {
          throw new BadRequestException(
            "Timeline does not exist or does not belong to this agent",
          );
        }
      } else {
        let mainTimeline = await tx.timeline.findFirst({
          where: {
            agentId,
            name: "Main",
            parentTimelineId: null,
          },
        });

        if (!mainTimeline) {
          mainTimeline = await tx.timeline.create({
            data: { name: "Main", agentId },
          });
        }

        timelineId = mainTimeline.id;
      }

      return tx.memory.create({
        data: {
          content,
          type,
          agentId,
          timelineId,
          versions: {
            create: {
              version: 1,
              content,
              type,
              pinned: false,
              provenance: {
                create: { source, actor },
              },
            },
          },
          surgeryOps: {
            create: {
              operation: "create",
              actor,
              details: { source, version: 1 },
            },
          },
        },
        include: {
          versions: { include: { provenance: true } },
          surgeryOps: true,
        },
      });
    });
  }

  async getMemories(agentId?: string, timelineId?: string): Promise<unknown> {
    if (agentId !== undefined && !agentId.trim()) {
      throw new BadRequestException("A valid agentId is required");
    }
    if (timelineId !== undefined && !timelineId.trim()) {
      throw new BadRequestException("A valid timelineId is required");
    }

    return prisma.memory.findMany({
      where: {
        forgottenAt: null,
        ...(agentId ? { agentId: agentId.trim() } : {}),
        ...(timelineId ? { timelineId: timelineId.trim() } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        versions: {
          orderBy: { version: "desc" },
          include: { provenance: true },
        },
      },
    });
  }

  async getMemoryById(id: string): Promise<unknown> {
    const memoryId = id.trim();

    if (!memoryId) {
      throw new BadRequestException("A valid memory ID is required");
    }

    const memory = await prisma.memory.findFirst({
      where: { id: memoryId, forgottenAt: null },
      include: {
        versions: {
          orderBy: { version: "desc" },
          include: { provenance: true },
        },
        surgeryOps: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!memory) {
      throw new NotFoundException("Memory not found");
    }

    return memory;
  }

  async updateMemory(
    id: string,
    body: {
      content?: string;
      type?: string;
      source?: string;
      actor?: string;
      note?: string;
    },
  ): Promise<unknown> {
    const memoryId = id.trim();
    const content = body.content?.trim();
    const type = body.type?.trim();
    const source = body.source?.trim() || "memory_surgery";
    const actor = body.actor?.trim() || "user";
    const note = body.note?.trim();

    if (!memoryId) {
      throw new BadRequestException("A valid memory ID is required");
    }
    if (content !== undefined && (!content || content.length > 10000)) {
      throw new BadRequestException(
        "Memory content must contain between 1 and 10000 characters",
      );
    }
    if (type !== undefined && (!type || type.length > 100)) {
      throw new BadRequestException("Memory type must contain 1 to 100 characters");
    }
    if (source.length > 100 || actor.length > 100) {
      throw new BadRequestException("Source and actor must not exceed 100 characters");
    }
    if (content === undefined && type === undefined) {
      throw new BadRequestException("Provide content or type to update");
    }
    if (!note) {
      throw new BadRequestException("A non-empty surgery note is required");
    }

    return prisma.$transaction(async (tx) => {
      const memory = await tx.memory.findFirst({
        where: { id: memoryId, forgottenAt: null },
      });

      if (!memory) {
        throw new NotFoundException("Memory not found");
      }

      const nextContent = content ?? memory.content;
      const nextType = type ?? memory.type;

      const latestVersion = await tx.memoryVersion.findFirst({
        where: { memoryId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      const nextVersion = (latestVersion?.version ?? 0) + 1;

      await tx.memory.update({
        where: { id: memoryId },
        data: { content: nextContent, type: nextType },
      });

      await tx.memoryVersion.create({
        data: {
          memoryId,
          version: nextVersion,
          content: nextContent,
          type: nextType,
          pinned: memory.pinned,
          provenance: {
            create: { source, actor },
          },
        },
      });

      await tx.surgeryOp.create({
        data: {
          memoryId,
          operation: "update",
          actor,
          details: { version: nextVersion, note },
        },
      });

      return tx.memory.findUnique({
        where: { id: memoryId },
        include: {
          versions: {
            orderBy: { version: "desc" },
            include: { provenance: true },
          },
          surgeryOps: {
            orderBy: { createdAt: "desc" },
          },
        },
      });
    });
  }

  async setPinned(
    id: string,
    body: { pinned?: boolean; actor?: string; note?: string },
  ): Promise<unknown> {
    const memoryId = id.trim();
    const actor = body.actor?.trim() || "user";
    const note = body.note?.trim();

    if (!memoryId) {
      throw new BadRequestException("A valid memory ID is required");
    }
    if (typeof body.pinned !== "boolean") {
      throw new BadRequestException("The pinned field must be true or false");
    }
    if (actor.length > 100) {
      throw new BadRequestException("Actor must not exceed 100 characters");
    }
    if (!note) {
      throw new BadRequestException("A non-empty surgery note is required");
    }

    return prisma.$transaction(async (tx) => {
      const memory = await tx.memory.findFirst({
        where: { id: memoryId, forgottenAt: null },
      });

      if (!memory) {
        throw new NotFoundException("Memory not found");
      }

      if (memory.pinned === body.pinned) {
        return tx.memory.findUnique({
          where: { id: memoryId },
          include: {
            versions: {
              orderBy: { version: "desc" },
              include: { provenance: true },
            },
            surgeryOps: { orderBy: { createdAt: "desc" } },
          },
        });
      }

      const latestVersion = await tx.memoryVersion.findFirst({
        where: { memoryId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      const nextVersion = (latestVersion?.version ?? 0) + 1;

      await tx.memory.update({
        where: { id: memoryId },
        data: { pinned: body.pinned },
      });

      await tx.memoryVersion.create({
        data: {
          memoryId,
          version: nextVersion,
          content: memory.content,
          type: memory.type,
          pinned: body.pinned,
          provenance: {
            create: { source: "memory_surgery", actor },
          },
        },
      });

      await tx.surgeryOp.create({
        data: {
          memoryId,
          operation: body.pinned ? "pin" : "unpin",
          actor,
          details: { version: nextVersion, note },
        },
      });

      return tx.memory.findUnique({
        where: { id: memoryId },
        include: {
          versions: {
            orderBy: { version: "desc" },
            include: { provenance: true },
          },
          surgeryOps: { orderBy: { createdAt: "desc" } },
        },
      });
    });
  }

  async forgetMemory(
    id: string,
    body: { actor?: string; note?: string },
  ): Promise<unknown> {
    const memoryId = id.trim();
    const actor = body.actor?.trim() || "user";
    const note = body.note?.trim();

    if (!memoryId) {
      throw new BadRequestException("A valid memory ID is required");
    }
    if (actor.length > 100) {
      throw new BadRequestException("Actor must not exceed 100 characters");
    }
    if (!note) {
      throw new BadRequestException("A non-empty surgery note is required");
    }

    return prisma.$transaction(async (tx) => {
      const memory = await tx.memory.findFirst({
        where: { id: memoryId, forgottenAt: null },
      });

      if (!memory) {
        throw new NotFoundException("Memory not found");
      }

      const forgottenAt = new Date();

      await tx.memory.update({
        where: { id: memoryId },
        data: { forgottenAt },
      });

      await tx.surgeryOp.create({
        data: {
          memoryId,
          operation: "forget",
          actor,
          details: { forgottenAt: forgottenAt.toISOString(), note },
        },
      });

      return {
        id: memoryId,
        forgottenAt,
        message: "Memory was soft-forgotten successfully",
      };
    });
  }
}
