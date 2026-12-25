/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { Assert, TestClass, TestData, TestingException, TestMethod } from "@noldova/context.testing";
import { TestWorkerEndStep } from "@noldova/context.testing/enums/test-worker-end-step.js";
import { TestWorkerEnd } from "@noldova/context.testing/models/execution/test-worker-end.js";

@TestClass
export class TestWorkerEndTests {
  @TestMethod
  public readsInOneThreadTheStepsMarkedInTheOther(): void {
    const end = new TestWorkerEnd();
    const other = TestWorkerEnd.from(end.memory);

    end.mark(TestWorkerEndStep.Told, 5_000_000n);
    other.mark(TestWorkerEndStep.Heard, 8_400_000n);

    Assert.areEqual(0, other.millisecondsTo(TestWorkerEndStep.Told));
    Assert.areEqual(3, end.millisecondsTo(TestWorkerEndStep.Heard));
    Assert.isNull(end.millisecondsTo(TestWorkerEndStep.Emptied));
    Assert.areEqual(20, end.millisecondsUntil(25_000_000n));
  }

  @TestMethod
  public keepsTheNamesOfTheOpenResourcesUpToItsLength(): void {
    const end = new TestWorkerEnd();
    const other = TestWorkerEnd.from(end.memory);

    const before = other.openResources;
    end.openResources = "Timeout, TCPSocketWrap";
    const written = other.openResources;
    end.openResources = "x".repeat(2_000);

    Assert.areEqual("", before);
    Assert.areEqual("Timeout, TCPSocketWrap", written);
    Assert.areEqual("x".repeat(999), other.openResources);
  }

  @TestData(undefined)
  @TestData(new SharedArrayBuffer(8))
  @TestMethod
  public refusesMemoryThatIsNoWorkersEnd(memory: SharedArrayBuffer | undefined): void {
    Assert.throws(() => TestWorkerEnd.from(memory), TestingException);
  }
}
