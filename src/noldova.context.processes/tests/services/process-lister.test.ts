/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";

import { Dictionary, type IReadOnlyDictionary, type IReadOnlyList, KeyValuePair, List } from "@noldova/context.collections";
import { ProcessesException, ProcessTree, ProcessTreeEndOptions } from "@noldova/context.processes";
import { ProcessEndAnswer } from "@noldova/context.processes/enums/process-end-answer.js";
import { ListedProcess } from "@noldova/context.processes/models/listed-process.js";
import { ProcessListing } from "@noldova/context.processes/models/process-listing.js";
import { Resources } from "@noldova/context.processes/resources.js";
import { ProcessLister } from "@noldova/context.processes/services/process-lister.js";
import { ProcessTreeEnd } from "@noldova/context.processes/services/process-tree-end.js";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { StartedTree } from "../fixtures/started-tree.fixture.js";
import { TreeShape } from "../fixtures/tree-shape.fixture.js";

@TestClass
export class ProcessListerTests {
  private static readonly STOP_COVERAGE: string = "require(\"node:v8\").stopCoverage(); ";
  private static readonly READY_MILLISECONDS: number = 10_000;
  private static readonly PROCESS_HANDLE: string = "ProcessWrap";
  private static readonly PIPE_HANDLE: string = "PipeWrap";
  private static readonly FOLDER_PREFIX: string = "context-lister-";
  private static readonly ANSWERING_SCRIPT: string = "let answers = 0; console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin })" +
    ".on(\"line\", () => { answers++; console.log(process.ppid + \" 1 0 R \" + answers); console.log(\"end\"); });";
  private static readonly REFUSAL: string = "Cannot create type. Only core types are supported in this language mode.";
  private static readonly WINDOWS_PLATFORM: string = "win32";
  private static readonly NO_MODULE_LOADING: string = "$PSModuleAutoLoadingPreference = 'None'\n";
  private static readonly CONSTRAINED_LANGUAGE: string = "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'\n";
  private static readonly IDLE_MILLISECONDS: number = 10_000;
  private static readonly SHORT_IDLE_MILLISECONDS: number = 50;

  @TestMethod
  public async listsAgainWhenAListingLeavesOutItsCallerAsync(): Promise<void> {
    const entries = await ProcessLister.useAsync(10_000, t => t.listAsync(), ProcessListerTests.answering(2));

    Assert.areEqual(1, entries.count());
    Assert.areEqual(process.pid, entries.get(0).processId);
    Assert.areEqual(2, entries.get(0).startTime);
  }

  @TestMethod
  public async throwsNamingItsListingsWhenEachLeavesOutItsCallerAsync(): Promise<void> {
    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.listAsync(), ProcessListerTests.answering(Infinity)), ProcessesException);

    Assert.areEqual(`The process lister "${process.execPath}" left the process that called it out of every listing, so each was incomplete; listings made: 3.`,
      error.message);
  }

  @TestMethod
  public async listsOnceWhenItsLimitHasPassedAsync(): Promise<void> {
    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(0, t => t.listAsync(), ProcessListerTests.answering(Infinity)), ProcessesException);

    Assert.isTrue(error.message.endsWith("listings made: 1."), error.message);
  }

  @TestMethod
  public async keepsOneListerForEveryCallAsync(): Promise<void> {
    const listings = ProcessListerTests.answering(1);

    const first = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);
    const second = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);

    Assert.areEqual(1, first.get(0).startTime);
    Assert.areEqual(2, second.get(0).startTime);
  }

  @TestMethod
  public async startsAnotherListerOnceItsListerHasEndedAsync(): Promise<void> {
    const listings = ProcessListerTests.fakeListings("let answers = 0; console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin })" +
      ".on(\"line\", () => { answers++; if (answers === 2) process.exit(0); console.log(process.ppid + \" 1 0 R \" + answers); console.log(\"end\"); });",
    ProcessListerTests.READY_MILLISECONDS);

    const first = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);
    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.listAsync(), listings), ProcessesException);
    const third = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);

    Assert.areEqual(1, first.get(0).startTime);
    Assert.areEqual(`The process lister "${process.execPath}" ended before it answered.`, error.message);
    Assert.areEqual(1, third.get(0).startTime);
  }

  @TestMethod
  public async endsAListerThatDoesNotAnswerWithinTheCallsLimitAsync(): Promise<void> {
    const listings = ProcessListerTests.fakeListings("console.log(\"end\"); process.stdin.resume();", ProcessListerTests.READY_MILLISECONDS);

    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(0, t => t.listAsync(), listings), ProcessesException);

    Assert.areEqual(`The process lister "${process.execPath}" ended before it answered.`, error.message);
  }

  @TestMethod
  public async throwsWhenItsListerIsNotReadyWithinItsOwnLimitAsync(): Promise<void> {
    const handlesBefore = ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE);
    const listings = ProcessListerTests.fakeListings("process.stdin.resume();", 100);

    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.listAsync(), listings), ProcessesException);

    Assert.isTrue(error.message.startsWith(`The process lister "${process.execPath}" was not ready within its 100 ms limit; it was waited for `), error.message);
    Assert.isTrue(/waited for \d+ ms\.$/u.test(error.message), error.message);
    Assert.areEqual(handlesBefore, ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE));
  }

  @TestMethod
  public async throwsSayingTheMachineRefusedItsListingAsync(): Promise<void> {
    const handlesBefore = ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE);
    const listings = ProcessListerTests.fakeListings(`console.log("refused ${ProcessListerTests.REFUSAL}"); process.exit(1);`, ProcessListerTests.READY_MILLISECONDS);

    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.listAsync(), listings), ProcessesException);

    Assert.areEqual(`The process lister "${process.execPath}" could not set up its listing, as the machine refused it: ${ProcessListerTests.REFUSAL}`, error.message);
    Assert.areEqual(handlesBefore, ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE));
  }

  @TestMethod
  public async keepsTheListerStartedWhileAFailedStartEndsAsync(): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), ProcessListerTests.FOLDER_PREFIX));
    try {
      const refusedOnce = JSON.stringify(join(folder, "refused"));
      const hold = join(folder, "hold");
      const holding = `const wait = () => require("node:fs").existsSync(${JSON.stringify(hold)}) ? setTimeout(wait, 10) : undefined; wait();`;
      const listings = ProcessListerTests.fakeListings(`if (!require("node:fs").existsSync(${refusedOnce})) { require("node:fs").writeFileSync(${refusedOnce}, ""); ` +
        `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(holding)}], { stdio: ["ignore", "inherit", "ignore"] }); ` +
        `console.log("refused ${ProcessListerTests.REFUSAL}"); process.exit(1); } ${ProcessListerTests.ANSWERING_SCRIPT}`, ProcessListerTests.READY_MILLISECONDS);
      await writeFile(hold, "");
      const processesBefore = ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE);
      const pipesBefore = ProcessListerTests.countHandles(ProcessListerTests.PIPE_HANDLE);
      let isFailedSettled = false;
      const failed = ProcessLister.useAsync(10_000, t => t.listAsync(), listings);
      failed.catch(() => undefined).finally(() => {
        isFailedSettled = true;
      });
      while (ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE) === processesBefore)
        await setImmediate();
      while (ProcessListerTests.countHandles(ProcessListerTests.PROCESS_HANDLE) > processesBefore)
        await setImmediate();
      await rm(hold);
      while (ProcessListerTests.countHandles(ProcessListerTests.PIPE_HANDLE) > pipesBefore)
        await setImmediate();

      const isFailedSettledAtSecondStart = isFailedSettled;
      const second = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);
      await Assert.throwsAsync(() => failed, ProcessesException);
      const third = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);

      Assert.isFalse(isFailedSettledAtSecondStart);
      Assert.areEqual(1, second.get(0).startTime);
      Assert.areEqual(2, third.get(0).startTime);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async endsItsListerOnceNoCallHasUsedItForItsIdleTimeAsync(): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), ProcessListerTests.FOLDER_PREFIX));
    try {
      const processIdFile = join(folder, "lister.pid");
      const listings = ProcessListerTests.fakeListings(ProcessListerTests.writingProcessId(processIdFile) + ProcessListerTests.ANSWERING_SCRIPT,
        ProcessListerTests.READY_MILLISECONDS, ProcessListerTests.SHORT_IDLE_MILLISECONDS);

      const first = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);
      const firstLister = Number(await readFile(processIdFile, "utf8"));
      while (ProcessListerTests.isRunning(firstLister))
        await setImmediate();
      const second = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);

      Assert.areEqual(1, first.get(0).startTime);
      Assert.areEqual(1, second.get(0).startTime);
      Assert.areNotEqual(firstLister, Number(await readFile(processIdFile, "utf8")));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async keepsItsListerWhileACallUsesItPastItsIdleTimeAsync(): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), ProcessListerTests.FOLDER_PREFIX));
    try {
      const processIdFile = join(folder, "other.pid");
      const listings = ProcessListerTests.fakeListings(ProcessListerTests.ANSWERING_SCRIPT, ProcessListerTests.READY_MILLISECONDS,
        ProcessListerTests.SHORT_IDLE_MILLISECONDS);
      const otherListings = ProcessListerTests.fakeListings(ProcessListerTests.writingProcessId(processIdFile) + ProcessListerTests.ANSWERING_SCRIPT,
        ProcessListerTests.READY_MILLISECONDS, ProcessListerTests.SHORT_IDLE_MILLISECONDS);

      const answers = await ProcessLister.useAsync(10_000, async t => {
        const first = await t.listAsync();
        await ProcessLister.useAsync(10_000, u => u.listAsync(), otherListings);
        const otherLister = Number(await readFile(processIdFile, "utf8"));
        while (ProcessListerTests.isRunning(otherLister))
          await setImmediate();
        const second = await t.listAsync();
        return [first.get(0).startTime, second.get(0).startTime];
      }, listings);

      Assert.areEqual("1,2", answers.join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async endsAListerWhoseOutputAnotherProcessStillHoldsAsync(): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), ProcessListerTests.FOLDER_PREFIX));
    try {
      const hold = join(folder, "hold");
      const holding = `const wait = () => require("node:fs").existsSync(${JSON.stringify(hold)}) ? setTimeout(wait, 10) : undefined; wait();`;
      const listings = ProcessListerTests.fakeListings("console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin }).on(\"line\", () => { " +
        `require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(holding)}], { stdio: ["ignore", "inherit", "ignore"] }); process.exit(0); });`,
      ProcessListerTests.READY_MILLISECONDS);
      await writeFile(hold, "");

      const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.listAsync(), listings), ProcessesException);

      Assert.areEqual(`The process lister "${process.execPath}" ended before it answered.`, error.message);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async listsOnWindowsWithoutLoadingAModuleAsync(): Promise<void> {
    if (process.platform !== ProcessListerTests.WINDOWS_PLATFORM)
      return;

    const listings = ProcessListerTests.windowsListings(ProcessListerTests.NO_MODULE_LOADING);

    const entries = await ProcessLister.useAsync(10_000, t => t.listAsync(), listings);

    Assert.isTrue(entries.any(t => t.processId === process.pid));
  }

  @TestMethod
  public async refusesOnWindowsInConstrainedLanguageWithoutLoadingAModuleAsync(): Promise<void> {
    if (process.platform !== ProcessListerTests.WINDOWS_PLATFORM)
      return;

    const listings = ProcessListerTests.windowsListings(ProcessListerTests.CONSTRAINED_LANGUAGE + ProcessListerTests.NO_MODULE_LOADING);

    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.listAsync(), listings), ProcessesException);

    Assert.areEqual(`The process lister "powershell.exe" could not set up its listing, as the machine refused it: ${ProcessListerTests.REFUSAL}`, error.message);
  }

  private static writingProcessId(file: string): string {
    return `require("node:fs").writeFileSync(${JSON.stringify(file)}, String(process.pid)); `;
  }

  private static isRunning(processId: number): boolean {
    try {
      process.kill(processId, 0);
      return true;
    }
    catch {
      return false;
    }
  }

  private static countHandles(type: string): number {
    return process.getActiveResourcesInfo().filter(t => t === type).length;
  }

  @TestMethod
  public async leavesAProcessRunningWhoseIdBelongsToAnotherOneOnceItWasStoppedAsync(): Promise<void> {
    const stranger = await StartedTree.startAsync(TreeShape.of());
    const { processId, startTime } = stranger.identity;
    const listings = ProcessListerTests.fakeListings("let answers = 0; console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin })" +
      `.on("line", () => { console.log(process.ppid + " 1 0 R 1"); console.log("${processId} 1 0 T ${startTime} " + ++answers); console.log("end"); });`,
    ProcessListerTests.READY_MILLISECONDS);

    await ProcessLister.useAsync(10_000, t => new ProcessTreeEnd(t, stranger.identity, new ProcessTreeEndOptions(), false).endAsync(), listings);

    const listed = await ProcessLister.useAsync(10_000, async t => (await t.listAsync()).firstOrDefault(entry => entry.processId === processId));
    Assert.isDefined(listed);
    Assert.areEqual(startTime, listed.startTime);
    Assert.isFalse(listed.isStopped);
    Assert.isFalse(listed.entry.isZombie);
    await ProcessTree.endAsync(stranger.identity);
    await stranger.waitUntilExitedAsync();
  }

  @TestMethod
  public async endsAProcessOnWindowsOnlyByItsOwnMarkAsync(): Promise<void> {
    if (process.platform !== ProcessListerTests.WINDOWS_PLATFORM)
      return;

    const tree = await StartedTree.startAsync(TreeShape.of());
    const { processId } = tree.identity;

    const answers = await ProcessLister.useAsync(10_000, async t => {
      const own = (await t.listAsync()).first(entry => entry.processId === processId);
      const other = new ListedProcess(own.entry, false, `${own.mark}1`);
      const refused = await t.endAsync(new List([other]));
      const isLeft = (await t.listAsync()).any(entry => entry.isSame(own));
      const ended = await t.endAsync(new List([own]));
      await tree.waitUntilExitedAsync();
      const later = await t.endAsync(new List([own]));
      return [refused.get(0), isLeft, ended.get(0), later.get(0) === ProcessEndAnswer.Ended];
    });

    Assert.areEqual([ProcessEndAnswer.Other, true, ProcessEndAnswer.Ended, false].join(" "), answers.join(" "));
  }

  @TestMethod
  public async readsAnAnswerForEachProcessItsListerWasAskedToEndAsync(): Promise<void> {
    const listings = ProcessListerTests.ending("ended", "gone");

    const answers = await ProcessLister.useAsync(10_000, t => t.endAsync(ProcessListerTests.asked("200 1 - R 10 1", "300 1 - R 10 2")), listings);
    const none = await ProcessLister.useAsync(10_000, t => t.endAsync(ProcessListerTests.asked()), listings);

    Assert.areEqual("ended gone", answers.toArray().join(" "));
    Assert.areEqual(0, none.count());
  }

  @TestData("ended what")
  @TestData("ended ended ended")
  @TestData("ended")
  @TestMethod
  public async throwsWhenItsListerDoesNotAnswerForEachProcessAsync(answers: string): Promise<void> {
    const lines = answers.split(" ");
    const asked = ProcessListerTests.asked("200 1 - R 10 1", "300 1 - R 10 2");
    const listings = ProcessListerTests.ending(...lines);

    const error = await Assert.throwsAsync(() => ProcessLister.useAsync(10_000, t => t.endAsync(asked), listings), ProcessesException);

    Assert.areEqual(`The process lister was asked to end 2 processes and answered "${lines.join(", ")}".`, error.message);
  }

  @TestMethod
  public async saysWhetherTheSystemTookASignalAsync(): Promise<void> {
    const tree = await StartedTree.startAsync(TreeShape.of());

    const isSent = await ProcessListerTests.killAsync(tree.identity.processId);
    await tree.waitUntilExitedAsync();
    const isSentLater = await ProcessListerTests.killAsync(tree.identity.processId);

    Assert.isTrue(isSent);
    Assert.isFalse(isSentLater);
  }

  private static killAsync(processId: number): Promise<boolean> {
    return ProcessLister.useAsync(10_000, t => Promise.resolve(t.send(processId, "SIGKILL")), ProcessListerTests.answering(1));
  }

  private static asked(...lines: readonly string[]): IReadOnlyList<ListedProcess> {
    return new List(lines.map(t => ListedProcess.parse(t)));
  }

  private static ending(...lines: readonly string[]): IReadOnlyDictionary<string, ProcessListing> {
    return ProcessListerTests.fakeListings("console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin })" +
      `.on("line", line => { console.log(line === "200:1 300:2" ? "${lines.join("\\n")}" : "unexpected"); console.log("end"); });`,
    ProcessListerTests.READY_MILLISECONDS);
  }

  private static answering(completeFrom: number): IReadOnlyDictionary<string, ProcessListing> {
    return ProcessListerTests.fakeListings("let answers = 0; console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin }).on(\"line\", () => { answers++; " +
      `if (answers >= ${completeFrom}) console.log(process.ppid + " 1 0 R " + answers); console.log("end"); });`, ProcessListerTests.READY_MILLISECONDS);
  }

  private static windowsListings(prefix: string): IReadOnlyDictionary<string, ProcessListing> {
    const listing = Resources.listings.get(ProcessListerTests.WINDOWS_PLATFORM);

    return new Dictionary([new KeyValuePair(ProcessListerTests.WINDOWS_PLATFORM, new ProcessListing(listing.file, listing.arguments, listing.scriptFileName,
      prefix + listing.script, listing.signals, listing.freezeRounds, listing.readyMilliseconds, listing.idleMilliseconds))]);
  }

  private static fakeListings(script: string, readyMilliseconds: number,
    idleMilliseconds: number = ProcessListerTests.IDLE_MILLISECONDS): IReadOnlyDictionary<string, ProcessListing> {
    const { signals } = Resources.listings.get(process.platform);
    return new Dictionary([new KeyValuePair(process.platform, new ProcessListing(process.execPath, [], "list-processes.cjs", ProcessListerTests.STOP_COVERAGE + script, signals, 1,
      readyMilliseconds, idleMilliseconds))]);
  }
}
