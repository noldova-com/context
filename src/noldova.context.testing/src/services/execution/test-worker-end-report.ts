/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { existsSync, readdirSync, statSync } from "node:fs";
import { availableParallelism, loadavg } from "node:os";
import { join } from "node:path";

import "@noldova/context.core";

import { TestWorkerEndStep } from "../../enums/test-worker-end-step.js";
import type { TestWorkerEnd } from "../../models/execution/test-worker-end.js";
import { Resources } from "../../resources.js";

export class TestWorkerEndReport {
  private readonly end: TestWorkerEnd;
  private readonly threadId: number;
  private readonly coverageDirectory: string | null;
  private readonly usageBefore: NodeJS.CpuUsage;

  public constructor(end: TestWorkerEnd, threadId: number, coverageDirectory: string | null) {
    this.end = end;
    this.threadId = threadId;
    this.coverageDirectory = coverageDirectory;
    this.usageBefore = process.cpuUsage();
    end.mark(TestWorkerEndStep.Told);
  }

  public describe(otherWorkerCount: number): string {
    const usage = process.cpuUsage(this.usageBefore);
    return [
      this.describeSteps(),
      Resources.testWorkerEndMachine(this.end.millisecondsUntil(process.hrtime.bigint()),
        Math.round((usage.user + usage.system) / Resources.microsecondsPerMillisecond), otherWorkerCount, availableParallelism(), loadavg())
    ].join(Resources.space);
  }

  private describeSteps(): string {
    const heard = this.end.millisecondsTo(TestWorkerEndStep.Heard);
    if (Object.isNull(heard))
      return Resources.testWorkerEndNotHeard;

    const emptied = this.end.millisecondsTo(TestWorkerEndStep.Emptied);
    if (Object.isNull(emptied))
      return Resources.testWorkerEndNotEmptied(heard, this.end.openResources);

    return Resources.testWorkerEndNotExited(heard, emptied, this.describeCoverage());
  }

  private describeCoverage(): string {
    const directory = this.coverageDirectory;
    if (Object.isNull(directory))
      return Resources.testWorkerEndWithoutCoverage;

    const names = existsSync(directory) ? readdirSync(directory) : [];
    const name = names.find(t => {
      const [, processId, threadId] = Resources.coverageProfilePattern.exec(t) ?? [];
      return processId === String(process.pid) && threadId === String(this.threadId);
    });
    return Object.isUndefined(name) ? Resources.testWorkerEndCoverageMissing : Resources.testWorkerEndCoverageWritten(statSync(join(directory, name)).size);
  }
}
