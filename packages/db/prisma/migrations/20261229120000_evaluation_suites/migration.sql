CREATE TYPE "EvalSuiteStatus" AS ENUM ('running', 'completed', 'failed');
CREATE TYPE "EvalSuiteItemStatus" AS ENUM ('pending', 'running', 'passed', 'failed', 'error');

CREATE TABLE "EvalSuite" (
  "id" TEXT NOT NULL,
  "status" "EvalSuiteStatus" NOT NULL DEFAULT 'running',
  "baselineSuiteId" TEXT,
  "timelineId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "EvalSuite_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "EvalSuiteItem" (
  "id" TEXT NOT NULL,
  "suiteId" TEXT NOT NULL,
  "fixtureId" TEXT NOT NULL,
  "status" "EvalSuiteItemStatus" NOT NULL DEFAULT 'pending',
  "runId" TEXT,
  "evalResultId" TEXT,
  "errorInfo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EvalSuiteItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EvalSuiteItem_suiteId_fixtureId_key" ON "EvalSuiteItem"("suiteId", "fixtureId");
CREATE INDEX "EvalSuite_baselineSuiteId_idx" ON "EvalSuite"("baselineSuiteId");
CREATE INDEX "EvalSuite_status_createdAt_idx" ON "EvalSuite"("status", "createdAt");
CREATE INDEX "EvalSuiteItem_runId_idx" ON "EvalSuiteItem"("runId");
ALTER TABLE "EvalSuite" ADD CONSTRAINT "EvalSuite_baselineSuiteId_fkey" FOREIGN KEY ("baselineSuiteId") REFERENCES "EvalSuite"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EvalSuite" ADD CONSTRAINT "EvalSuite_timelineId_fkey" FOREIGN KEY ("timelineId") REFERENCES "Timeline"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EvalSuiteItem" ADD CONSTRAINT "EvalSuiteItem_suiteId_fkey" FOREIGN KEY ("suiteId") REFERENCES "EvalSuite"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EvalSuiteItem" ADD CONSTRAINT "EvalSuiteItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "EvalSuiteItem" ADD CONSTRAINT "EvalSuiteItem_evalResultId_fkey" FOREIGN KEY ("evalResultId") REFERENCES "EvalResult"("id") ON DELETE SET NULL ON UPDATE CASCADE;
