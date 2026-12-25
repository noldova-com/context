/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { readdirSync, statSync } from "node:fs";
import { availableParallelism, loadavg } from "node:os";
import { join } from "node:path";

import "@noldova/context.core";

import { TestWorkerEndStep } from "../../enums/test-worker-end-step.js";
import type { TestWorkerEnd } from "../../models/execution/test-worker-end.js";
import { Resources } from "../../resources.js";

// Says, for a worker that doesn't end in time, which step of its end it is in, how long each took, and how busy the machine was.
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
        Math.round((usage.user + usage.system) / Resources.microsecondsPerMillisecond), otherWorkerCount, availableParallelism(),
        loadavg().map(t => t.toFixed(1)).join(Resources.valueSeparator))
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

    const name = readdirSync(directory).find(t => {
      const [, processId, threadId] = Resources.coverageProfilePattern.exec(t) ?? [];
      return processId === String(process.pid) && threadId === String(this.threadId);
    });
    return Object.isUndefined(name) ? Resources.testWorkerEndCoverageMissing : Resources.testWorkerEndCoverageWritten(statSync(join(directory, name)).size);
  }
}
