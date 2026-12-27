CREATE TYPE "CounterfactualRerunStatus" AS ENUM ('queued', 'active', 'completed', 'failed');

CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "agentId" TEXT,
    "timelineId" TEXT,
    "conversationId" TEXT,
    "task" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "trace" JSONB,
    "counterfactualRerunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CounterfactualRerun" (
    "id" TEXT NOT NULL,
    "baselineRunId" TEXT NOT NULL,
    "timelineId" TEXT NOT NULL,
    "status" "CounterfactualRerunStatus" NOT NULL DEFAULT 'queued',
    "resultRunId" TEXT,
    "errorInfo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "CounterfactualRerun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AgentRun_agentId_createdAt_idx" ON "AgentRun"("agentId", "createdAt");
CREATE INDEX "AgentRun_conversationId_idx" ON "AgentRun"("conversationId");
CREATE INDEX "CounterfactualRerun_status_createdAt_idx" ON "CounterfactualRerun"("status", "createdAt");
CREATE UNIQUE INDEX "AgentRun_counterfactualRerunId_key" ON "AgentRun"("counterfactualRerunId");
CREATE UNIQUE INDEX "CounterfactualRerun_resultRunId_key" ON "CounterfactualRerun"("resultRunId");
CREATE UNIQUE INDEX "CounterfactualRerun_baselineRunId_timelineId_key" ON "CounterfactualRerun"("baselineRunId", "timelineId");

ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_timelineId_fkey" FOREIGN KEY ("timelineId") REFERENCES "Timeline"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CounterfactualRerun" ADD CONSTRAINT "CounterfactualRerun_baselineRunId_fkey" FOREIGN KEY ("baselineRunId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CounterfactualRerun" ADD CONSTRAINT "CounterfactualRerun_timelineId_fkey" FOREIGN KEY ("timelineId") REFERENCES "Timeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CounterfactualRerun" ADD CONSTRAINT "CounterfactualRerun_resultRunId_fkey" FOREIGN KEY ("resultRunId") REFERENCES "AgentRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_counterfactualRerunId_fkey" FOREIGN KEY ("counterfactualRerunId") REFERENCES "CounterfactualRerun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
