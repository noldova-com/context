/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ProcessesException, ProcessIdentity, ProcessTreeEndException, ProcessTreeEndOptions } from "@noldova/context.processes";
import { ProcessEndAnswer } from "@noldova/context.processes/enums/process-end-answer.js";
import { ProcessTreeEnd } from "@noldova/context.processes/services/process-tree-end.js";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ScriptedMachine } from "../fixtures/scripted-machine.fixture.js";

@TestClass
export class ProcessTreeEndTests {
  private static readonly ROOT: ProcessIdentity = new ProcessIdentity(100, 10);

  @TestMethod
  public async killsAProcessOnlyOnceAListingShowsItStoppedAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10", "200 100 1 S 20"], ["100 1 1 T 10", "200 100 1 T 20"], []]);

    Assert.areEqual("100 200", await ProcessTreeEndTests.endAsync(machine));

    Assert.areEqual("list, SIGSTOP 100, SIGSTOP 200, list, SIGKILL 100, SIGKILL 200, list", machine.log);
  }

  @TestData("200 1 1 T 30 7")
  @TestData("200 1 1 T 20 7")
  @TestData("200 1 1 S 30 7")
  @TestMethod
  public async resumesAStrangerThatTookAStoppedIdAndNeverKillsItAsync(stranger: string): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10 1", "200 100 1 S 20 2"], ["100 1 1 T 10 1", stranger], [stranger]]);

    await ProcessTreeEndTests.endAsync(machine);

    Assert.areEqual("list, SIGSTOP 100, SIGSTOP 200, list, SIGCONT 200, SIGKILL 100, list", machine.log);
  }

  @TestData("100 1 100 T 30 7")
  @TestData("100 1 100 T 10 7")
  @TestMethod
  public async resumesAStrangerThatTookTheRootsIdWithAGroupOfItsOwnAsync(stranger: string): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 100 S 10 1", "200 100 200 S 20 2"], [stranger, "200 1 200 T 20 2", "300 100 100 S 40 4"],
      [stranger, "300 100 100 S 40 4"]]);

    Assert.areEqual("100 200", await ProcessTreeEndTests.endAsync(machine));

    Assert.areEqual("list, SIGSTOP 100, SIGSTOP 200, list, SIGCONT 100, SIGKILL 200, list", machine.log);
  }

  @TestMethod
  public async stopsAProcessThatAppearsWhileTheTreeIsStoppedAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10"], ["100 1 1 T 10", "200 100 1 S 20"], ["100 1 1 T 10", "200 100 1 T 20"], []]);

    Assert.areEqual("100 200", await ProcessTreeEndTests.endAsync(machine));

    Assert.areEqual("list, SIGSTOP 100, list, SIGSTOP 200, list, SIGKILL 100, SIGKILL 200, list", machine.log);
  }

  @TestMethod
  public async leavesAProcessNotListedAsStoppedForALaterRoundAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10"], ["100 1 1 D 10"], ["100 1 1 D 10"], ["100 1 1 T 10"], ["100 1 1 T 10"], []]);

    await ProcessTreeEndTests.endAsync(machine);

    Assert.areEqual("list, SIGSTOP 100, list, SIGSTOP 100, list, SIGSTOP 100, list, SIGKILL 100, list, list", machine.log);
  }

  @TestMethod
  public async asksAgainWhenTheSystemRefusesASignalAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 T 10"], ["100 1 1 T 10"], ["100 1 1 T 10"], ["100 1 1 T 10"], []], ["SIGSTOP 100", "SIGKILL 100"]);

    await ProcessTreeEndTests.endAsync(machine);

    Assert.areEqual("list, SIGSTOP 100, list, SIGSTOP 100, list, SIGKILL 100, list, SIGKILL 100, list", machine.log);
  }

  @TestMethod
  public async stopsTheTreeAgainAfterTheGraceAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10", "200 100 1 S 20"], ["100 1 1 T 10", "200 100 1 S 20"], ["100 1 1 T 10", "200 100 1 S 20"],
      ["100 1 1 S 10"], ["100 1 1 T 10"], []]);

    await ProcessTreeEndTests.endAsync(machine, new ProcessTreeEndOptions(40));

    Assert.areEqual("list, SIGSTOP 100, SIGSTOP 200, list, SIGSTOP 200, list, SIGTERM 100, SIGCONT 100, SIGCONT 200, list, " +
      "SIGSTOP 100, list, SIGKILL 100, list", machine.log);
  }

  @TestMethod
  public async resumesWhatItStoppedWhenAListingFailsAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10", "200 100 1 S 20"]]);

    await Assert.throwsAsync(() => ProcessTreeEndTests.endAsync(machine), ProcessesException);

    Assert.areEqual("list, SIGSTOP 100, SIGSTOP 200, list, SIGCONT 100, SIGCONT 200", machine.log);
  }

  @TestMethod
  public async killsWhatIsProvenAndResumesTheRestWhenTheLimitPassesAsync(): Promise<void> {
    const listing = ["100 1 1 T 10", "200 100 1 D 20"];
    const machine = ScriptedMachine.withSignals([listing, listing, listing]);

    const error = await Assert.throwsAsync(() => ProcessTreeEndTests.endAsync(machine, new ProcessTreeEndOptions(0, 0)), ProcessTreeEndException);

    Assert.areEqual("100 200", error.survivors.select(t => t.processId).toArray().join(" "));
    Assert.areEqual("list, SIGSTOP 100, SIGSTOP 200, list, SIGSTOP 200, list, SIGKILL 100, SIGSTOP 200, SIGCONT 200", machine.log);
  }

  @TestMethod
  public async neverSignalsAKeptRootAsync(): Promise<void> {
    const machine = ScriptedMachine.withSignals([["100 1 1 S 10", "200 100 1 S 20"], ["100 1 1 S 10", "200 100 1 T 20"], ["100 1 1 S 10", "200 100 1 Z 20"]]);

    Assert.areEqual("200", await ProcessTreeEndTests.endAsync(machine, new ProcessTreeEndOptions(), true));

    Assert.areEqual("list, SIGSTOP 200, list, SIGKILL 200, list", machine.log);
  }

  @TestMethod
  public async asksTheListerToEndAProcessByItsMarkUntilItIsEndedAsync(): Promise<void> {
    const listing = ["100 1 - R 10 1", "200 100 - R 20 2", "300 100 - R 20 3"];
    const machine = ScriptedMachine.withAnswers([listing, listing, listing, listing, []],
      [[ProcessEndAnswer.Ended, ProcessEndAnswer.Refused, ProcessEndAnswer.Other], [ProcessEndAnswer.Gone, ProcessEndAnswer.Ended], [ProcessEndAnswer.Gone]]);

    Assert.areEqual("100 200 300", await ProcessTreeEndTests.endAsync(machine));

    Assert.areEqual("list, list, end 100:1 200:2 300:3, list, end 200:2 300:3, list, end 200:2, list", machine.log);
  }

  @TestMethod
  public async onlyWaitsOutTheGraceWhereTheListerEndsProcessesAsync(): Promise<void> {
    const listing = ["100 1 - R 10 1"];
    const machine = ScriptedMachine.withAnswers([listing, listing, listing, []], [[ProcessEndAnswer.Ended]]);

    await ProcessTreeEndTests.endAsync(machine, new ProcessTreeEndOptions(40));

    Assert.areEqual("list, list, list, end 100:1, list", machine.log);
  }

  private static async endAsync(machine: ScriptedMachine, options: ProcessTreeEndOptions = new ProcessTreeEndOptions(),
    isRootKept: boolean = false): Promise<string> {
    const ended = await new ProcessTreeEnd(machine, ProcessTreeEndTests.ROOT, options, isRootKept).endAsync();
    return ended.select(t => t.processId).toArray().join(" ");
  }
}
