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
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setImmediate } from "node:timers/promises";

import { Dictionary, type IReadOnlyDictionary, KeyValuePair } from "@noldova/context.collections";
import { ProcessesException } from "@noldova/context.processes";
import { ProcessListing } from "@noldova/context.processes/models/process-listing.js";
import { ProcessSignals } from "@noldova/context.processes/models/process-signals.js";
import { Resources } from "@noldova/context.processes/resources.js";
import { ProcessLister } from "@noldova/context.processes/services/process-lister.js";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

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
  private static readonly RACE_LISTER_STARTS: number = 20;
  private static readonly RACE_CLOSE_LIMIT_MILLISECONDS: number = 15_000;
  private static readonly RACE_WIDTH: number = 8;
  private static readonly COVERAGE_VARIABLE: string = "NODE_V8_COVERAGE";
  private static readonly RACE_SCRIPT: string = `
    const { spawn } = require("node:child_process");
    const { once } = require("node:events");
    const { writeFileSync } = require("node:fs");
    const { Worker } = require("node:worker_threads");
    const settings = JSON.parse(process.argv[1]);
    const worker = new Worker(\`
      const { parentPort, workerData } = require("node:worker_threads");
      (async () => {
        const { ProcessLister } = await import(workerData.lister);
        const { ProcessListing } = await import(workerData.listing);
        const { ProcessSignals } = await import(workerData.signals);
        const { Dictionary, KeyValuePair } = await import(workerData.collections);
        const signals = new ProcessSignals("SIGSTOP", "SIGCONT", "SIGTERM", "SIGKILL");
        for (let start = 0; start < workerData.starts; start++) {
          const listing = new ProcessListing(process.execPath, [], "list-processes.cjs", workerData.script, signals, 1, workerData.ready, workerData.idle);
          await ProcessLister.useAsync(10000, t => t.listAsync(), new Dictionary([new KeyValuePair(process.platform, listing)]));
        }
        parentPort.postMessage("started");
        parentPort.once("message", () => undefined);
      })();
    \`, { eval: true, workerData: settings });
    (async () => {
      let failure = "";
      let isStarted = false;
      const started = new Promise(resolve => {
        worker.once("message", resolve);
        worker.once("error", error => { failure = String(error); resolve(); });
        worker.once("exit", () => { failure = failure || "The worker ended before its listers started."; resolve(); });
      }).then(() => { isStarted = true; });
      const running = new Set();
      const closes = [];
      while (!isStarted) {
        const child = spawn("cmd.exe", ["/d", "/c", "exit 0"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
        child.stdout.resume();
        let timer;
        closes.push(Promise.race([once(child, "close").then(() => true), new Promise(resolve => { timer = setTimeout(resolve, settings.limit, false); })])
          .finally(() => { clearTimeout(timer); child.stdout.destroy(); }));
        const exited = once(child, "exit").then(() => running.delete(exited));
        running.add(exited);
        await (running.size >= settings.width ? Promise.race(running) : new Promise(resolve => setImmediate(resolve)));
      }
      await started;
      const isClosed = await Promise.all(closes);
      writeFileSync(settings.result, JSON.stringify({ failure, children: isClosed.length, open: isClosed.filter(t => !t).length }));
      process.exit(0);
    })();
  `;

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
  public async releasesThePipesItsListerInheritedFromAnotherThreadOnWindowsAsync(): Promise<void> {
    if (process.platform !== ProcessListerTests.WINDOWS_PLATFORM)
      return;

    const folder = await mkdtemp(join(tmpdir(), ProcessListerTests.FOLDER_PREFIX));
    try {
      const resultFile = join(folder, "result.json");
      const environment = { ...process.env };
      delete environment[ProcessListerTests.COVERAGE_VARIABLE];
      const settings = JSON.stringify({
        lister: import.meta.resolve("@noldova/context.processes/services/process-lister.js"),
        listing: import.meta.resolve("@noldova/context.processes/models/process-listing.js"),
        signals: import.meta.resolve("@noldova/context.processes/models/process-signals.js"),
        collections: import.meta.resolve("@noldova/context.collections"),
        script: ProcessListerTests.ANSWERING_SCRIPT,
        starts: ProcessListerTests.RACE_LISTER_STARTS,
        ready: ProcessListerTests.READY_MILLISECONDS,
        idle: ProcessListerTests.SHORT_IDLE_MILLISECONDS,
        width: ProcessListerTests.RACE_WIDTH,
        limit: ProcessListerTests.RACE_CLOSE_LIMIT_MILLISECONDS,
        result: resultFile
      });
      const race = spawn(process.execPath, ["--eval", ProcessListerTests.RACE_SCRIPT, settings], { env: environment, stdio: "ignore", windowsHide: true });

      const [exitCode] = await once(race, "exit");
      const result = JSON.parse(await readFile(resultFile, "utf8"));

      Assert.areEqual(0, exitCode);
      Assert.areEqual("", result.failure);
      Assert.areEqual(0, result.open, `Short children whose pipes were still open ${ProcessListerTests.RACE_CLOSE_LIMIT_MILLISECONDS} ms after they ended, ` +
        `of ${result.children}. Without the lister's idle end, ${ProcessListerTests.RACE_LISTER_STARTS} starts beside ${ProcessListerTests.RACE_WIDTH} short ` +
        "children at a time left 9 to 15 children's pipes open in each of 6 probe runs, so a run without it misses them all well under once in 10,000 runs.");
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
    const signals = new ProcessSignals("SIGSTOP", "SIGCONT", "SIGTERM", "SIGKILL");
    return new Dictionary([new KeyValuePair(process.platform, new ProcessListing(process.execPath, [], "list-processes.cjs", ProcessListerTests.STOP_COVERAGE + script, signals, 1,
      readyMilliseconds, idleMilliseconds))]);
  }
}
