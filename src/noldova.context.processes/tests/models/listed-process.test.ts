/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ProcessesException } from "@noldova/context.processes";
import { ListedProcess } from "@noldova/context.processes/models/listed-process.js";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

@TestClass
export class ListedProcessTests {
  @TestMethod
  public readsEachFieldOfALine(): void {
    const { entry } = ListedProcess.parse("200   100 50 Ss 1763806000000");

    Assert.areEqual(200, entry.processId);
    Assert.areEqual(100, entry.parentId);
    Assert.areEqual(50, entry.groupId);
    Assert.isFalse(entry.isZombie);
    Assert.areEqual(1_763_806_000_000, entry.startTime);
    Assert.areEqual(200, entry.identity.processId);
    Assert.areEqual(1_763_806_000_000, entry.identity.startTime);
  }

  @TestMethod
  public readsAZombieByItsState(): void {
    Assert.isTrue(ListedProcess.parse("200 100 50 Z+ 10").entry.isZombie);
  }

  @TestData("S+", false)
  @TestData("R", false)
  @TestData("Z", false)
  @TestData("T", true)
  @TestData("Ts+", true)
  @TestData("t", true)
  @TestMethod
  public readsAStoppedProcessByItsState(state: string, isStopped: boolean): void {
    Assert.areEqual(isStopped, ListedProcess.parse(`200 100 50 ${state} 10`).isStopped);
  }

  @TestData("200 100 50 S 10 4711", "4711")
  @TestData("200 100 50 S 10", "")
  @TestMethod
  public readsTheMarkWhereTheSystemGivesOne(line: string, mark: string): void {
    const entry = ListedProcess.parse(line);

    Assert.areEqual(10, entry.startTime);
    Assert.areEqual(mark, entry.mark);
  }

  @TestData("200 1 1 T 10 5", true)
  @TestData("200 100 50 S 10", true)
  @TestData("200 100 50 S 10 6", false)
  @TestData("200 100 50 S 20 5", false)
  @TestData("201 100 50 S 10 5", false)
  @TestMethod
  public isTheSameByItsIdItsStartTimeAndItsMarkWhereBothHaveOne(line: string, isSame: boolean): void {
    const entry = ListedProcess.parse("200 100 50 S 10 5");

    Assert.areEqual(isSame, entry.isSame(ListedProcess.parse(line)));
    Assert.areEqual(isSame, ListedProcess.parse(line).isSame(entry));
  }

  @TestMethod
  public readsNoGroupFromADash(): void {
    Assert.isNull(ListedProcess.parse("200 100 - R 10").entry.groupId);
  }

  @TestData("")
  @TestData("200 100 50 S")
  @TestData("200 100 50 S 10 20 30")
  @TestData("pid 100 50 S 10")
  @TestData("200 100 50 S -10")
  @TestData("200 100 50 S 1.5")
  @TestMethod
  public refusesALineThatIsNotAProcess(line: string): void {
    const error = Assert.throws(() => ListedProcess.parse(line), ProcessesException);

    Assert.areEqual(`The process lister answered "${line}", which is not a process id, parent id, group id, state and start time.`, error.message);
  }
}
