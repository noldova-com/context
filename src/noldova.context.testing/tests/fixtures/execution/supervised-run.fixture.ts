/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestConsoleReporter, TestMethodResult, TestOutcome } from "@noldova/context.testing";
import { TestWorkerMessage } from "@noldova/context.testing/models/execution/test-worker-message.js";
import { TestWorkerResult } from "@noldova/context.testing/models/execution/test-worker-result.js";

import type { ScriptedWorker } from "./scripted-worker.fixture.js";

export class SupervisedRun {
  public static readonly TIMEOUT_MILLISECONDS: number = 200;

  public static completeClass(worker: ScriptedWorker, classIndex: number, className: string): void {
    worker.send(TestWorkerMessage.started(classIndex, 0, SupervisedRun.TIMEOUT_MILLISECONDS));
    worker.send(TestWorkerMessage.methodCompleted(classIndex, 0, SupervisedRun.result(className)));
    worker.send(TestWorkerMessage.classCompleted(classIndex, `${className}.test.js`));
  }

  public static completeMethod(worker: ScriptedWorker, methodIndex: number, outcome: TestOutcome): void {
    worker.send(TestWorkerMessage.started(0, methodIndex, SupervisedRun.TIMEOUT_MILLISECONDS));
    worker.send(TestWorkerMessage.methodCompleted(0, methodIndex, SupervisedRun.result("StoppedFixtureTests", `method${methodIndex}`, outcome)));
  }

  public static result(className: string, methodName: string = "passes", outcome: TestOutcome = TestOutcome.Passed): TestWorkerResult {
    return new TestWorkerResult(new TestMethodResult("FixturePackage", className, methodName, undefined, [], outcome, 1, undefined, undefined));
  }

  public static describeRuns(worker: ScriptedWorker): string {
    return worker.runs.map(t => `${t.classIndex}.${t.startMethodIndex} ${String(t.isStartMethodStopped)}`).join();
  }

  public static reporter(output: string[]): TestConsoleReporter {
    return new TestConsoleReporter(t => output.push(t), false, false);
  }
}
