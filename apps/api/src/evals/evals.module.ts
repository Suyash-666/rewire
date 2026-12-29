import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { CounterfactualRerunModule } from "../counterfactual-rerun/counterfactual-rerun.module";
import { EvalsController } from "./evals.controller";
import { EvalsService } from "./evals.service";

@Module({ imports: [AgentModule, CounterfactualRerunModule], controllers: [EvalsController], providers: [EvalsService] })
export class EvalsModule {}
