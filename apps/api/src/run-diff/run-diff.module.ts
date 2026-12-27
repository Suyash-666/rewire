import { Module } from "@nestjs/common";
import { RunDiffController } from "./run-diff.controller";
import { RunDiffService } from "./run-diff.service";

@Module({ controllers: [RunDiffController], providers: [RunDiffService] })
export class RunDiffModule {}
