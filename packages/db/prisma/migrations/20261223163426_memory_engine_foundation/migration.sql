-- AlterTable
ALTER TABLE "Memory" ADD COLUMN     "forgottenAt" TIMESTAMP(3),
ADD COLUMN     "timelineId" TEXT;

-- CreateTable
CREATE TABLE "Timeline" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Main',
    "agentId" TEXT NOT NULL,
    "parentTimelineId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Timeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryVersion" (
    "id" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemoryVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Provenance" (
    "id" TEXT NOT NULL,
    "memoryVersionId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Provenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurgeryOp" (
    "id" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SurgeryOp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Timeline_agentId_idx" ON "Timeline"("agentId");

-- CreateIndex
CREATE INDEX "Timeline_parentTimelineId_idx" ON "Timeline"("parentTimelineId");

-- CreateIndex
CREATE INDEX "MemoryVersion_memoryId_createdAt_idx" ON "MemoryVersion"("memoryId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemoryVersion_memoryId_version_key" ON "MemoryVersion"("memoryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Provenance_memoryVersionId_key" ON "Provenance"("memoryVersionId");

-- CreateIndex
CREATE INDEX "SurgeryOp_memoryId_createdAt_idx" ON "SurgeryOp"("memoryId", "createdAt");

-- CreateIndex
CREATE INDEX "Memory_timelineId_idx" ON "Memory"("timelineId");

-- CreateIndex
CREATE INDEX "Memory_forgottenAt_idx" ON "Memory"("forgottenAt");

-- AddForeignKey
ALTER TABLE "Timeline" ADD CONSTRAINT "Timeline_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Timeline" ADD CONSTRAINT "Timeline_parentTimelineId_fkey" FOREIGN KEY ("parentTimelineId") REFERENCES "Timeline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Memory" ADD CONSTRAINT "Memory_timelineId_fkey" FOREIGN KEY ("timelineId") REFERENCES "Timeline"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryVersion" ADD CONSTRAINT "MemoryVersion_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "Memory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Provenance" ADD CONSTRAINT "Provenance_memoryVersionId_fkey" FOREIGN KEY ("memoryVersionId") REFERENCES "MemoryVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurgeryOp" ADD CONSTRAINT "SurgeryOp_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "Memory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
