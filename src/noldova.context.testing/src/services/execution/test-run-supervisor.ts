/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { threadId, Worker, type WorkerOptions } from "node:worker_threads";

import "@noldova/context.core";
import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";

import { TestWorkerMessageKind } from "../../enums/test-worker-message-kind.js";
import { TestingException } from "../../exceptions/testing.exception.js";
import type { IClock } from "../../interfaces/i-clock.js";
import type { ITestProgressListener } from "../../interfaces/i-test-progress-listener.js";
import type { TestProject } from "../../models/discovery/test-project.js";
import { TestTimeoutLimit } from "../../models/execution/test-timeout-limit.js";
import { TestWorkerMessage } from "../../models/execution/test-worker-message.js";
import { TestWorkerRun } from "../../models/execution/test-worker-run.js";
import { TestWorkerStart } from "../../models/execution/test-worker-start.js";
import { TestClassResult } from "../../models/results/test-class-result.js";
import type { TestMethodResult } from "../../models/results/test-method-result.js";
import { TestRunResult } from "../../models/results/test-run-result.js";
import { TestSelection } from "../../models/results/test-selection.js";
import { Resources } from "../../resources.js";
import { TestReportWriter } from "../reporting/test-report-writer.js";
import { SystemClock } from "../timing/system-clock.js";
import { TestWorkerEndReport } from "./test-worker-end-report.js";

export class TestRunSupervisor {
  private readonly timeoutMilliseconds: number;
  private readonly testProjects: readonly TestProject[];
  private readonly filters: readonly string[];
  private readonly progressListener: ITestProgressListener | undefined;
  private readonly workerUrl: URL;
  private readonly workerCount: number;
  private readonly startLimitMilliseconds: number;
  private readonly createWorker: (url: URL, options: WorkerOptions) => Worker;
  private readonly clock: IClock;
  private readonly stopLimitMilliseconds: number;
  private readonly coverageDirectory: string | null;
  private readonly endedThreadIds: number[];
  private readonly runs: TestWorkerRun[];
  private readonly workers: Map<Worker, () => Promise<boolean>>;
  private readonly unendedWorkers: Map<Worker, Promise<unknown>>;
  private readonly unendedTests: Set<string>;
  private readonly methodResults: Map<number, TestMethodResult[]>;
  private readonly finishedClassResults: Map<number, TestClassResult>;
  private readonly classResults: TestClassResult[];
  private readonly reportWriter: TestReportWriter;
  private isQueued: boolean;
  private isFailed: boolean;
  private endFailure: TestingException | undefined;
  private classCount: number;
  private methodCount: number;
  private selectionValue: TestSelection;
  private elapsedMillisecondsValue: number;

  public constructor(timeoutMilliseconds: number, testProjects: readonly TestProject[], filters: readonly string[],
    progressListener: ITestProgressListener | undefined, coverageDirectory: string | null, workerUrl: URL = new URL(Resources.testRunWorkerFileName, import.meta.url),
    workerCount: number = TestRunSupervisor.defaultWorkerCount(),
    startLimitMilliseconds: number = Resources.testWorkerStartMilliseconds,
    createWorker: (url: URL, options: WorkerOptions) => Worker = (url, options) => new Worker(url, options),
    clock: IClock = new SystemClock(),
    stopLimitMilliseconds: number = Resources.testWorkerEndMilliseconds) {
    TestRunSupervisor.throwIfLimitsInvalid(timeoutMilliseconds, workerCount);
    TestRunSupervisor.throwIfLimitInvalid(startLimitMilliseconds, Resources.startLimitMillisecondsParameter, Resources.startLimitInvalid);
    TestRunSupervisor.throwIfLimitInvalid(stopLimitMilliseconds, Resources.stopLimitMillisecondsParameter, Resources.stopLimitInvalid);

    this.timeoutMilliseconds = timeoutMilliseconds;
    this.testProjects = testProjects;
    this.filters = filters;
    this.progressListener = progressListener;
    this.workerUrl = workerUrl;
    this.workerCount = workerCount;
    this.startLimitMilliseconds = startLimitMilliseconds;
    this.createWorker = createWorker;
    this.clock = clock;
    this.stopLimitMilliseconds = stopLimitMilliseconds;
    this.coverageDirectory = coverageDirectory;
    this.endedThreadIds = [];
    this.runs = [];
    this.workers = new Map();
    this.unendedWorkers = new Map();
    this.unendedTests = new Set();
    this.methodResults = new Map();
    this.finishedClassResults = new Map();
    this.classResults = [];
    this.reportWriter = new TestReportWriter();
    this.isQueued = false;
    this.isFailed = false;
    this.endFailure = undefined;
    this.classCount = 0;
    this.methodCount = 0;
    this.selectionValue = new TestSelection(filters, 0, 0);
    this.elapsedMillisecondsValue = 0;
  }

  public get selection(): TestSelection {
    return this.selectionValue;
  }

  public get elapsedMilliseconds(): number {
    return this.elapsedMillisecondsValue;
  }

  public get unendedWorkersMessage(): string | undefined {
    if (this.unendedWorkers.size === 0)
      return undefined;

    const testNames = this.classResults.flatMap((classResult, classIndex) => classResult.methodResults
      .filter((_, methodIndex) => this.unendedTests.has(TestRunSupervisor.formatTestKey(classIndex, methodIndex)))
      .map(t => t.displayName));
    return Resources.testWorkersNotEnded(this.unendedWorkers.size, this.stopLimitMilliseconds, testNames);
  }

  public static readCoverageDirectory(): string | null {
    return process.env[Resources.coverageVariable] ?? null;
  }

  public static readTimeoutMilliseconds(text: string | undefined): number {
    if (Object.isUndefined(text))
      return Resources.defaultTimeoutMilliseconds;

    const timeoutMilliseconds = Number(text);
    if (!Resources.timeoutVariablePattern.test(text) || !TestTimeoutLimit.isValid(timeoutMilliseconds))
      throw new TestingException(Resources.timeoutVariableInvalid(text));

    return timeoutMilliseconds;
  }

  public static readStopLimitMilliseconds(text: string | undefined): number {
    if (Object.isUndefined(text) || !Resources.timeoutVariablePattern.test(text) || Number(text) > Resources.maximumTimeoutMilliseconds)
      return Resources.testWorkerEndMilliseconds;

    return Number(text);
  }

  public static defaultWorkerCount(): number {
    return Math.max(availableParallelism(), Resources.minimumWorkerCount);
  }

  public static throwIfLimitsInvalid(timeoutMilliseconds: number, workerCount: number): void {
    TestTimeoutLimit.throwIfInvalid(timeoutMilliseconds);
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(workerCount, Resources.workerCountParameter, Resources.workerCountInvalid);
  }

  public async runAsync(): Promise<TestRunResult> {
    const start = this.clock.now();
    try {
      await new Promise<void>((resolve, reject) => {
        for (let index = 0; index < this.workerCount; index++)
          this.startWorker(resolve, reject);
      });
    }
    finally {
      await this.writeThreadListAsync();
    }

    const result = new TestRunResult(this.classResults, this.selection);
    if (result.total !== this.methodCount)
      throw new TestingException(Resources.runResultCountMismatch(result.total, this.methodCount));

    this.elapsedMillisecondsValue = this.clock.now() - start;
    return result;
  }

  public waitForUnendedWorkersAsync(): Promise<boolean> {
    return this.endsWithinLimitAsync(Promise.all(this.unendedWorkers.values()), Resources.testWorkerEndMilliseconds);
  }

  private static formatTestKey(classIndex: number, methodIndex: number): string {
    return `${classIndex}:${methodIndex}`;
  }

  private static throwIfLimitInvalid(limitMilliseconds: number, parameterName: string, invalidMessage: string): void {
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(limitMilliseconds, parameterName, invalidMessage);
    if (limitMilliseconds > Resources.maximumTimeoutMilliseconds)
      throw new ArgumentOutOfRangeException(parameterName, limitMilliseconds, Resources.timeoutTooLarge);
  }

  private async endsWithinLimitAsync(ending: Promise<unknown>, limitMilliseconds: number): Promise<boolean> {
    const limit = Promise.withResolvers<boolean>();
    const timer = this.clock.setTimeout(() => limit.resolve(false), limitMilliseconds);
    const isEnded = await Promise.race([ending.then(() => true), limit.promise]);
    this.clock.clearTimeout(timer);
    return isEnded;
  }

  private startWorker(resolve: () => void, reject: (error: unknown) => void): void {
    const start = new TestWorkerStart(this.testProjects, this.filters, this.timeoutMilliseconds);
    const worker = this.createWorker(this.workerUrl, { workerData: start.toData() });
    const workerThreadId = worker.threadId;
    const startLimitMilliseconds = Math.max(this.timeoutMilliseconds + Resources.testWorkerGraceMilliseconds, this.startLimitMilliseconds);
    let started: TestWorkerMessage | undefined;
    let imported: string | undefined;
    let lastClass: string | undefined;
    let watchdog: number | undefined;
    let isStopping = false;
    const stopAsync = async (): Promise<boolean> => {
      isStopping = true;
      this.clock.clearTimeout(watchdog);
      worker.removeAllListeners(Resources.messageEvent);
      worker.removeAllListeners(Resources.exitEvent);
      const ending = Promise.allSettled([worker.terminate()]);
      const isEnded = await this.endsWithinLimitAsync(ending, this.stopLimitMilliseconds);
      if (!isEnded) {
        this.unendedWorkers.set(worker, ending);
        worker.unref();
      }

      return isEnded;
    };
    const finish = (): void => {
      this.workers.delete(worker);
      if (this.workers.size > 0 || this.isFailed)
        return;

      if (Object.isUndefined(this.endFailure))
        resolve();
      else
        reject(this.endFailure);
    };
    const fail = (error: unknown): void => {
      this.isFailed = true;
      this.runs.length = 0;
      void Promise.all([...this.workers.values()].map(stopWorkerAsync => stopWorkerAsync())).then(() => reject(this.endFailure ?? error));
    };
    const giveUp = (report: TestWorkerEndReport): void => {
      this.endFailure ??= new TestingException([Resources.testWorkerDidNotEnd(Resources.testWorkerEndMilliseconds, lastClass),
        report.describe(this.workers.size - 1)].join(Resources.space));
      void stopAsync().then(finish);
    };
    const waitForEnd = (report: TestWorkerEndReport, remainingMilliseconds: number): void => {
      watchdog = this.clock.setTimeout(() => remainingMilliseconds > Resources.testWorkerEndTurnMilliseconds
        ? waitForEnd(report, remainingMilliseconds - Resources.testWorkerEndTurnMilliseconds) : giveUp(report), Resources.testWorkerEndTurnMilliseconds);
    };

    const end = (): void => {
      worker.removeAllListeners(Resources.messageEvent);
      worker.removeAllListeners(Resources.exitEvent);
      worker.once(Resources.exitEvent, (code: number) => {
        this.clock.clearTimeout(watchdog);
        if (code === 0) {
          this.endedThreadIds.push(workerThreadId);
          finish();
        }
        else
          fail(new TestingException(Resources.testWorkerEndedAfterItsLastClass(code, lastClass)));
      });
      this.clock.clearTimeout(watchdog);
      waitForEnd(new TestWorkerEndReport(start.end, workerThreadId, this.coverageDirectory), Resources.testWorkerEndMilliseconds);
      worker.postMessage(undefined);
    };
    const replace = (ending: TestWorkerMessage): void => {
      void stopAsync().then(isEnded => {
        if (!isEnded)
          this.unendedTests.add(TestRunSupervisor.formatTestKey(ending.classIndex, ending.methodIndex));
        if (!this.isFailed)
          this.timeOut(ending);

        if (this.runs.length === 0)
          finish();
        else {
          this.workers.delete(worker);
          this.startWorker(resolve, reject);
        }
      }).catch(fail);
    };
    const arm = (limitMilliseconds: number = this.timeoutMilliseconds + Resources.testWorkerGraceMilliseconds): void => {
      this.clock.clearTimeout(watchdog);
      watchdog = this.clock.setTimeout(() => Object.isUndefined(started)
        ? fail(new TestingException(Object.isUndefined(imported) ? Resources.testWorkerStalled(limitMilliseconds)
          : Resources.testWorkerStalledAfterImport(limitMilliseconds, imported)))
        : replace(TestWorkerMessage.timedOut(started.classIndex, started.methodIndex, String.empty)), limitMilliseconds);
    };
    const runNext = (): void => {
      const run = this.runs.shift();
      if (Object.isUndefined(run)) {
        end();
        return;
      }

      worker.postMessage(run.toData());
      arm();
    };

    this.workers.set(worker, stopAsync);
    worker.on(Resources.messageEvent, (value: unknown) => {
      try {
        const message = TestWorkerMessage.from(value);
        if (message.kind === TestWorkerMessageKind.Imported) {
          imported = message.filePath;
          arm(startLimitMilliseconds);
        }
        else if (message.kind === TestWorkerMessageKind.Ready) {
          imported = undefined;
          this.queue(message);
          runNext();
        }
        else if (message.kind === TestWorkerMessageKind.Started) {
          started = message;
          arm(message.timeoutMilliseconds + Resources.testWorkerGraceMilliseconds);
        }
        else if (message.kind === TestWorkerMessageKind.MethodCompleted) {
          this.completeMethod(message);
          started = undefined;
          arm();
        }
        else if (message.kind === TestWorkerMessageKind.ClassCompleted) {
          lastClass = this.reportWriter.formatClassHeading(this.completeClass(message.classIndex, message.filePath));
          started = undefined;
          runNext();
        }
        else
          replace(message);
      }
      catch (exception) {
        fail(exception);
      }
    });
    worker.on(Resources.errorEvent, (error: unknown) => {
      if (!isStopping)
        fail(error);
    });
    worker.on(Resources.exitEvent, (code: number) => fail(new TestingException(Resources.testWorkerEnded(code))));
    arm(startLimitMilliseconds);
  }

  private async writeThreadListAsync(): Promise<void> {
    if (Object.isNull(this.coverageDirectory))
      return;

    const lines = [Resources.formatThreadListRun(this.testProjects), ...[threadId, ...this.endedThreadIds].map(String)];
    await writeFile(join(this.coverageDirectory, Resources.threadListFileName(process.pid, randomUUID())),
      lines.map(t => `${t}${Resources.lineSeparator}`).join(String.empty));
  }

  private queue(ready: TestWorkerMessage): void {
    if (this.isQueued) {
      if (ready.classCount !== this.classCount || ready.methodCount !== this.methodCount || ready.discoveredCount !== this.selection.discovered)
        throw new TestingException(Resources.testWorkerDiscoveryMismatch(this.classCount, this.methodCount, ready.classCount, ready.methodCount));

      return;
    }

    this.isQueued = true;
    this.classCount = ready.classCount;
    this.methodCount = ready.methodCount;
    this.selectionValue = new TestSelection(this.filters, ready.discoveredCount, ready.methodCount);
    for (let classIndex = 0; classIndex < ready.classCount; classIndex++)
      this.runs.push(new TestWorkerRun(classIndex, 0, false));
  }

  private timeOut(ending: TestWorkerMessage): void {
    if (ending.filePath !== String.empty) {
      this.completeClass(ending.classIndex, ending.filePath);
      return;
    }

    const nextMethodIndex = this.getMethodResults(ending.classIndex).length;
    this.runs.unshift(new TestWorkerRun(ending.classIndex, nextMethodIndex, ending.methodIndex === nextMethodIndex));
  }

  private completeMethod(message: TestWorkerMessage): void {
    if (Object.isUndefined(message.result))
      throw new TestingException(Resources.testWorkerDataInvalid);

    this.methodResults.set(message.classIndex, [...this.getMethodResults(message.classIndex), message.result.methodResult]);
    this.progressListener?.onMethodCompleted?.(message.result.methodResult);
  }

  private completeClass(classIndex: number, filePath: string): TestClassResult {
    const methodResults = this.getMethodResults(classIndex);
    const [firstResult] = methodResults;
    if (Object.isUndefined(firstResult))
      throw new TestingException(Resources.testWorkerDataInvalid);

    const classResult = new TestClassResult(firstResult.packageName, firstResult.className, filePath, methodResults);
    this.finishedClassResults.set(classIndex, classResult);
    this.methodResults.delete(classIndex);
    for (let finished = this.finishedClassResults.get(this.classResults.length); !Object.isUndefined(finished);
      finished = this.finishedClassResults.get(this.classResults.length)) {
      this.finishedClassResults.delete(this.classResults.length);
      this.classResults.push(finished);
      this.progressListener?.onClassCompleted(finished);
    }

    return classResult;
  }

  private getMethodResults(classIndex: number): TestMethodResult[] {
    return this.methodResults.get(classIndex) ?? [];
  }
}
