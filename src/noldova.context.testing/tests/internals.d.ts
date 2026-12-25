/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

declare module "@noldova/context.testing/enums/test-worker-message-kind.js" {
  export enum TestWorkerMessageKind {
    Imported = "Imported",
    Ready = "Ready",
    Started = "Started",
    MethodCompleted = "MethodCompleted",
    TimedOut = "TimedOut",
    ClassCompleted = "ClassCompleted"
  }
}

declare module "@noldova/context.testing/enums/test-worker-value-kind.js" {
  export enum TestWorkerValueKind {
    Value = "Value",
    Text = "Text",
    Error = "Error",
    Assert = "Assert",
    Suppressed = "Suppressed",
    Timeout = "Timeout"
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-record.js" {
  export class TestWorkerRecord {
    public static from(value: unknown): TestWorkerRecord;
    public string(name: string): string;
    public optionalString(name: string): string | undefined;
    public boolean(name: string): boolean;
    public count(name: string): number;
    public optionalCount(name: string): number | undefined;
    public duration(name: string): number;
    public strings(name: string): string[];
    public records(name: string): TestWorkerRecord[];
    public value(name: string): unknown;
    public values(name: string): readonly unknown[];
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-text.js" {
  export class TestWorkerText {
    public readonly text: string;
    public constructor(text: string);
    public toString(): string;
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-value.js" {
  import type { TestWorkerValueKind } from "@noldova/context.testing/enums/test-worker-value-kind.js";

  export class TestWorkerValue {
    public readonly kind: TestWorkerValueKind;
    public readonly value: unknown;
    public readonly name: string;
    public readonly message: string;
    public readonly stack: string | undefined;
    public readonly timeoutMilliseconds: number;
    public readonly details: readonly TestWorkerValue[];
    public static of(value: unknown): TestWorkerValue;
    public static from(value: unknown): TestWorkerValue;
    public toData(): object;
    public toValue(): unknown;
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-result.js" {
  import type { TestMethodResult } from "@noldova/context.testing";

  export class TestWorkerResult {
    public readonly methodResult: TestMethodResult;
    public constructor(methodResult: TestMethodResult);
    public static from(value: unknown): TestWorkerResult;
    public toData(): object;
  }
}

declare module "@noldova/context.testing/enums/test-worker-end-step.js" {
  export enum TestWorkerEndStep {
    Told = "Told",
    Heard = "Heard",
    Emptied = "Emptied"
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-end.js" {
  import type { TestWorkerEndStep } from "@noldova/context.testing/enums/test-worker-end-step.js";

  export class TestWorkerEnd {
    public readonly memory: SharedArrayBuffer;
    public constructor(memory?: SharedArrayBuffer);
    public static from(value: unknown): TestWorkerEnd;
    public get openResources(): string;
    public set openResources(names: string);
    public mark(step: TestWorkerEndStep, at?: bigint): void;
    public millisecondsTo(step: TestWorkerEndStep): number | null;
    public millisecondsUntil(at: bigint): number;
  }
}

declare module "@noldova/context.testing/services/execution/test-worker-end-report.js" {
  import type { TestWorkerEnd } from "@noldova/context.testing/models/execution/test-worker-end.js";

  export class TestWorkerEndReport {
    public constructor(end: TestWorkerEnd, threadId: number, coverageDirectory: string | null);
    public describe(otherWorkerCount: number): string;
  }
}

declare module "@noldova/context.testing/resources.js" {
  export class Resources {
    public static testWorkerEndMachine(elapsedMilliseconds: number, processorMilliseconds: number, otherWorkerCount: number, processorCount: number,
      loads: readonly number[]): string;
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-start.js" {
  import type { TestWorkerEnd } from "@noldova/context.testing/models/execution/test-worker-end.js";
  import type { TestProject } from "@noldova/context.testing";

  export class TestWorkerStart {
    public readonly testProjects: readonly TestProject[];
    public readonly filters: readonly string[];
    public readonly timeoutMilliseconds: number;
    public readonly end: TestWorkerEnd;
    public constructor(testProjects: readonly TestProject[], filters: readonly string[], timeoutMilliseconds: number, end?: TestWorkerEnd);
    public static from(value: unknown): TestWorkerStart;
    public toData(): object;
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-run.js" {
  export class TestWorkerRun {
    public readonly classIndex: number;
    public readonly startMethodIndex: number;
    public readonly isStartMethodStopped: boolean;
    public constructor(classIndex: number, startMethodIndex: number, isStartMethodStopped: boolean);
    public static from(value: unknown): TestWorkerRun;
    public toData(): object;
  }
}

declare module "@noldova/context.testing/models/execution/test-timeout-limit.js" {
  export class TestTimeoutLimit {
    public static isValid(timeoutMilliseconds: unknown): timeoutMilliseconds is number;
    public static throwIfInvalid(timeoutMilliseconds: number): void;
  }
}

declare module "@noldova/context.testing/models/execution/test-worker-message.js" {
  import type { TestWorkerMessageKind } from "@noldova/context.testing/enums/test-worker-message-kind.js";
  import type { TestWorkerResult } from "@noldova/context.testing/models/execution/test-worker-result.js";

  export class TestWorkerMessage {
    public readonly kind: TestWorkerMessageKind;
    public readonly classIndex: number;
    public readonly methodIndex: number;
    public readonly filePath: string;
    public readonly result: TestWorkerResult | undefined;
    public readonly classCount: number;
    public readonly methodCount: number;
    public readonly discoveredCount: number;
    public readonly timeoutMilliseconds: number;
    public static imported(filePath: string): TestWorkerMessage;
    public static ready(classCount: number, methodCount: number, discoveredCount: number): TestWorkerMessage;
    public static started(classIndex: number, methodIndex: number, timeoutMilliseconds: number): TestWorkerMessage;
    public static methodCompleted(classIndex: number, methodIndex: number, result: TestWorkerResult): TestWorkerMessage;
    public static timedOut(classIndex: number, methodIndex: number, filePath: string): TestWorkerMessage;
    public static classCompleted(classIndex: number, filePath: string): TestWorkerMessage;
    public static from(value: unknown): TestWorkerMessage;
    public toData(): object;
  }
}

declare module "@noldova/context.testing/services/execution/test-run-worker.js" {
  import type { MessagePort } from "node:worker_threads";

  import type {
    DiscoveredTestClass,
    DiscoveredTestMethod,
    IClock,
    ITestProgressListener,
    TestClassResult,
    TestMethodResult
  } from "@noldova/context.testing";
  import type { TestWorkerRun } from "@noldova/context.testing/models/execution/test-worker-run.js";
  import type { TestWorkerStart } from "@noldova/context.testing/models/execution/test-worker-start.js";

  export class TestRunWorker implements ITestProgressListener {
    public static forParentPort(port: MessagePort | null, start: TestWorkerStart): TestRunWorker;
    public constructor(port: MessagePort, start: TestWorkerStart, clock?: IClock, endClock?: IClock);
    public startAsync(): Promise<void>;
    public runAsync(run: TestWorkerRun): Promise<void>;
    public onMethodStarted(testClass: DiscoveredTestClass, method: DiscoveredTestMethod): void;
    public onMethodCompleted(methodResult: TestMethodResult): void;
    public onClassCompleted(classResult: TestClassResult): void;
  }
}

declare module "@noldova/context.testing/services/timing/system-clock.js" {
  import type { IClock } from "@noldova/context.testing";

  export class SystemClock implements IClock {
    public constructor(keepsProcessAlive?: boolean);
    public now(): number;
    public setTimeout(callback: () => void, delayMilliseconds: number): number;
    public clearTimeout(timer: number | undefined): void;
  }
}

declare module "@noldova/context.testing/services/execution/run-processes.js" {
  import type { IReadOnlyList } from "@noldova/context.collections";
  import type { ProcessIdentity } from "@noldova/context.processes";

  export class RunProcesses {
    public static endDescendantsAsync(): Promise<IReadOnlyList<ProcessIdentity>>;
    public static requireListed(identity: ProcessIdentity | undefined): ProcessIdentity;
  }
}

declare module "@noldova/context.testing/services/execution/test-run-supervisor.js" {
  import type { Worker, WorkerOptions } from "node:worker_threads";

  import type { IClock, ITestProgressListener, TestProject, TestRunResult, TestSelection } from "@noldova/context.testing";

  export class TestRunSupervisor {
    public get selection(): TestSelection;
    public get elapsedMilliseconds(): number;
    public get unendedWorkersMessage(): string | undefined;
    public constructor(timeoutMilliseconds: number, testProjects: readonly TestProject[], filters: readonly string[],
      progressListener: ITestProgressListener | undefined, coverageDirectory: string | null, workerUrl?: URL, workerCount?: number,
      startLimitMilliseconds?: number, createWorker?: (url: URL, options: WorkerOptions) => Worker, clock?: IClock,
      stopLimitMilliseconds?: number);
    public static readCoverageDirectory(): string | null;
    public static readTimeoutMilliseconds(text: string | undefined): number;
    public static readStopLimitMilliseconds(text: string | undefined): number;
    public static defaultWorkerCount(): number;
    public static throwIfLimitsInvalid(timeoutMilliseconds: number, workerCount: number): void;
    public runAsync(): Promise<TestRunResult>;
    public waitForUnendedWorkersAsync(): Promise<boolean>;
  }
}

declare module "@noldova/context.testing/models/coverage/coverage-range.js" {
  export class CoverageRange {
    public readonly startOffset: number;
    public readonly endOffset: number;
    public readonly count: number;
    public constructor(startOffset: number, endOffset: number, count: number);
  }
}

declare module "@noldova/context.testing/models/coverage/function-coverage.js" {
  import type { CoverageRange } from "@noldova/context.testing/models/coverage/coverage-range.js";

  export class FunctionCoverage {
    public readonly ranges: readonly CoverageRange[];
    public constructor(ranges: readonly CoverageRange[]);
  }
}

declare module "@noldova/context.testing/services/coverage/file-coverage-analyzer.js" {
  import type { CoverageProject } from "@noldova/context.testing";
  import type { FunctionCoverage } from "@noldova/context.testing/models/coverage/function-coverage.js";

  export class FileCoverageAnalyzer {
    public constructor(project: CoverageProject);
    public analyzeAsync(filePath: string, scriptEntries: readonly (readonly FunctionCoverage[])[]): Promise<unknown>;
  }
}
