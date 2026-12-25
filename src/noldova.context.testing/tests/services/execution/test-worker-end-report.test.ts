/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TestWorkerEndStep } from "@noldova/context.testing/enums/test-worker-end-step.js";
import { TestWorkerEnd } from "@noldova/context.testing/models/execution/test-worker-end.js";
import { Resources } from "@noldova/context.testing/resources.js";
import { TestWorkerEndReport } from "@noldova/context.testing/services/execution/test-worker-end-report.js";

@TestClass
export class TestWorkerEndReportTests {
  private static readonly THREAD_ID: number = 7;

  @TestMethod
  public saysThatAWorkerHasNotHeardOfItsEndAndHowBusyTheMachineWas(): void {
    const text = new TestWorkerEndReport(new TestWorkerEnd(), TestWorkerEndReportTests.THREAD_ID, null).describe(2);

    Assert.isTrue(new RegExp("^It has not heard yet that it is to end, so it is still busy with something else\\. "
      + "In these \\d+ ms the run used \\d+ ms of processor time, "
      + "with 2 other workers left; the machine has \\d+ processors"
      + "( and an average load of \\d+\\.\\d, \\d+\\.\\d, \\d+\\.\\d over 1, 5 and 15 minutes)?\\.$", "u").test(text), text);
  }

  @TestMethod
  public leavesTheLoadOutWhereTheSystemMeasuresNone(): void {
    const start = "In these 5000 ms the run used 40 ms of processor time, with 2 other workers left; the machine has 4 processors";

    Assert.areEqual(`${start} and an average load of 0.0, 1.3, 12.0 over 1, 5 and 15 minutes.`, Resources.testWorkerEndMachine(5_000, 40, 2, 4, [0, 1.25, 12]));
    Assert.areEqual(`${start}.`, Resources.testWorkerEndMachine(5_000, 40, 2, 4, [0, 0, 0]));
  }

  @TestMethod
  public saysThatAWorkersEventLoopHasNotRunEmptyAndWhatKeepsItOpen(): void {
    const end = new TestWorkerEnd();
    const report = new TestWorkerEndReport(end, TestWorkerEndReportTests.THREAD_ID, null);
    end.mark(TestWorkerEndStep.Told, 1_000_000n);
    end.mark(TestWorkerEndStep.Heard, 4_000_000n);

    const before = report.describe(0);
    end.openResources = "Timeout";
    const after = report.describe(0);

    Assert.isTrue(before.startsWith("It heard after 3 ms that it is to end, and its event loop has not run empty yet. In these"), before);
    Assert.isTrue(after.startsWith("It heard after 3 ms that it is to end, and its event loop has not run empty yet, kept open by Timeout. In these"), after);
  }

  @TestMethod
  public async saysHowFarAWorkerWhoseEventLoopRanEmptyCameWithItsCoverageAsync(): Promise<void> {
    const directory = await mkdtemp(join(tmpdir(), "context-worker-end-"));
    try {
      const own = `coverage-${process.pid}-1-${TestWorkerEndReportTests.THREAD_ID}.json`;
      await writeFile(join(directory, `coverage-${process.pid + 1}-1-${TestWorkerEndReportTests.THREAD_ID}.json`), "of another process");
      await writeFile(join(directory, `coverage-${process.pid}-1-1${TestWorkerEndReportTests.THREAD_ID}.json`), "of another thread");
      await writeFile(join(directory, "threads.txt"), "no coverage");

      const missing = TestWorkerEndReportTests.describeEmptied(directory);
      await writeFile(join(directory, own), "12345");
      const written = TestWorkerEndReportTests.describeEmptied(directory);
      const unmade = TestWorkerEndReportTests.describeEmptied(join(directory, "unmade"));
      const without = TestWorkerEndReportTests.describeEmptied(null);

      const steps = "It heard after 3 ms that it is to end, its event loop ran empty after 5 ms, and it ";
      Assert.isTrue(missing.startsWith(`${steps}is collecting its coverage, of which no file is there yet. In these`), missing);
      Assert.isTrue(unmade.startsWith(`${steps}is collecting its coverage, of which no file is there yet. In these`), unmade);
      Assert.isTrue(written.startsWith(`${steps}is writing its coverage or ending its thread, with 5 bytes of coverage in its file. In these`), written);
      Assert.isTrue(without.startsWith(`${steps}is ending its thread, with no coverage to write. In these`), without);
    }
    finally {
      await rm(directory, { recursive: true });
    }
  }

  private static describeEmptied(coverageDirectory: string | null): string {
    const end = new TestWorkerEnd();
    const report = new TestWorkerEndReport(end, TestWorkerEndReportTests.THREAD_ID, coverageDirectory);
    end.mark(TestWorkerEndStep.Told, 1_000_000n);
    end.mark(TestWorkerEndStep.Heard, 4_000_000n);
    end.mark(TestWorkerEndStep.Emptied, 6_000_000n);
    return report.describe(0);
  }
}
