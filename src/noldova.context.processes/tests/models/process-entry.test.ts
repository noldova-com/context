/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { ProcessEntry } from "@noldova/context.processes/models/process-entry.js";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

@TestClass
export class ProcessEntryTests {
  @TestMethod
  public keepsEachFieldItIsGiven(): void {
    const entry = new ProcessEntry(200, 100, null, true, 10);

    Assert.areEqual(200, entry.processId);
    Assert.areEqual(100, entry.parentId);
    Assert.isNull(entry.groupId);
    Assert.isTrue(entry.isZombie);
    Assert.areEqual(10, entry.startTime);
  }

  @TestData(-1, 0, 0, 0, "processId")
  @TestData(1.5, 0, 0, 0, "processId")
  @TestData(0, -1, 0, 0, "parentId")
  @TestData(0, 0.5, 0, 0, "parentId")
  @TestData(0, 0, -1, 0, "groupId")
  @TestData(0, 0, 0.5, 0, "groupId")
  @TestData(0, 0, 0, -1, "startTime")
  @TestData(0, 0, 0, 0.5, "startTime")
  @TestMethod
  public refusesAnIdOrAStartTimeOutOfRange(processId: number, parentId: number, groupId: number, startTime: number, parameterName: string): void {
    const error = Assert.throws(() => new ProcessEntry(processId, parentId, groupId, false, startTime), ArgumentOutOfRangeException);

    Assert.areEqual(parameterName, error.parameterName);
  }
}
