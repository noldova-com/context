/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BroadcastChannel, threadId, Worker } from "node:worker_threads";

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import {
  Assert, TestClass, TestConsoleReporter, TestData, TestingException, TestMethod, TestMethodResult, TestOutcome, TestProject
} from "@noldova/context.testing";
import { TestWorkerMessage } from "@noldova/context.testing/models/execution/test-worker-message.js";
import { TestWorkerResult } from "@noldova/context.testing/models/execution/test-worker-result.js";
import { TestWorkerStart } from "@noldova/context.testing/models/execution/test-worker-start.js";
import { TestRunSupervisor } from "@noldova/context.testing/services/execution/test-run-supervisor.js";

import { FakeClock } from "../../fixtures/execution/fake-clock.fixture.js";
import { FixtureTestProject } from "../../fixtures/execution/fixture-test-project.fixture.js";
import { RecordingTestProgress } from "../../fixtures/execution/recording-test-progress.fixture.js";
import { ScriptedWorker } from "../../fixtures/execution/scripted-worker.fixture.js";
import { WaitingFixtureTests } from "../../fixtures/execution/waiting-fixture.fixture.js";

@TestClass
export class TestRunSupervisorTests {
  private static readonly TIMEOUT_MILLISECONDS: number = 200;

  @TestData(0)
  @TestData(2_147_483_647)
  @TestMethod
  public rejectsATimeoutOutOfRange(timeoutMilliseconds: number): void {
    Assert.throws(() => new TestRunSupervisor(timeoutMilliseconds, [], [], TestRunSupervisorTests.reporter([]), null), ArgumentOutOfRangeException);
  }

  @TestMethod
  public readsTheDefaultLimitWhenNoneIsSet(): void {
    Assert.areEqual(30_000, TestRunSupervisor.readTimeoutMilliseconds(undefined));
  }

  @TestMethod
  public readsTheLimitASuiteSets(): void {
    Assert.areEqual(1500, TestRunSupervisor.readTimeoutMilliseconds("1500"));
  }

  @TestData("0")
  @TestData("-5")
  @TestData("1.5")
  @TestData("1e3")
  @TestData(" 100")
  @TestData("")
  @TestData("2147483647")
  @TestMethod
  public rejectsALimitThatIsNotAPositiveIntegerWithinTheTimerLimit(text: string): void {
    const failure = Assert.throws(() => TestRunSupervisor.readTimeoutMilliseconds(text), TestingException);

    Assert.areEqual(`CONTEXT_TEST_TIMEOUT_MILLISECONDS must be a positive integer of milliseconds within the timer limit, not "${text}".`, failure.message);
  }

  @TestMethod
  public readsTheDefaultStopLimitWhenNoneIsSet(): void {
    Assert.areEqual(5000, TestRunSupervisor.readStopLimitMilliseconds(undefined));
  }

  @TestData("1")
  @TestData("1000")
  @TestData("2147483647")
  @TestMethod
  public readsTheStopLimitASuiteSets(text: string): void {
    Assert.areEqual(Number(text), TestRunSupervisor.readStopLimitMilliseconds(text));
  }

  @TestData("0")
  @TestData("-5")
  @TestData("1.5")
  @TestData("1e3")
  @TestData(" 100")
  @TestData("")
  @TestData("soon")
  @TestData("2147483648")
  @TestMethod
  public keepsTheDefaultStopLimitForAnInvalidSetting(text: string): void {
    Assert.areEqual(5000, TestRunSupervisor.readStopLimitMilliseconds(text));
  }

  @TestData(0)
  @TestData(1.5)
  @TestMethod
  public rejectsAWorkerCountThatIsNotAPositiveInteger(workerCount: number): void {
    Assert.throws(() => new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined,
      workerCount), ArgumentOutOfRangeException);
  }

  @TestData(0)
  @TestData(2_147_483_648)
  @TestMethod
  public rejectsAStartLimitOutOfRange(startLimitMilliseconds: number): void {
    Assert.throws(() => new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined,
      2, startLimitMilliseconds), ArgumentOutOfRangeException);
  }

  @TestData(0)
  @TestData(1.5)
  @TestData(2_147_483_648)
  @TestMethod
  public rejectsAStopLimitOutOfRange(stopLimitMilliseconds: number): void {
    Assert.throws(() => new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined,
      2, undefined, undefined, undefined, stopLimitMilliseconds), ArgumentOutOfRangeException);
  }

  @TestMethod
  public async reportsTheRunsElapsedTimeRatherThanTheSumOfItsTestsAsync(): Promise<void> {
    const clock = new FakeClock();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"));
    const supervisor = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock);
    const running = supervisor.runAsync();
    clock.advance(42);
    worker.send(TestWorkerMessage.ready(1, 1, 1));

    const result = await running;

    Assert.areEqual(1, result.passed);
    Assert.areEqual(42, supervisor.elapsedMilliseconds);
  }

  @TestMethod
  public async listsItsThreadAndEachWorkerThatEndedByItselfForTheCoverageAsync(): Promise<void> {
    const coverageDirectory = await mkdtemp(join(tmpdir(), "context-threads-"));
    try {
      const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"));
      const workerThreadId = worker.threadId;
      const projects = [new TestProject("Sample", "compiled/tests"), new TestProject("Other", "other/tests")];
      const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, projects, [], TestRunSupervisorTests.reporter([]), coverageDirectory,
        undefined, 1, undefined, () => worker, new FakeClock()).runAsync();
      worker.send(TestWorkerMessage.ready(1, 1, 1));
      await running;

      Assert.areEqual(`Sample compiled/tests, Other other/tests\n${threadId}\n${workerThreadId}\n`,
        await TestRunSupervisorTests.readThreadListAsync(coverageDirectory));
    }
    finally {
      await rm(coverageDirectory, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async leavesAWorkerItStoppedOutOfTheCoverageThreadListAsync(): Promise<void> {
    const coverageDirectory = await mkdtemp(join(tmpdir(), "context-threads-"));
    try {
      const worker = new ScriptedWorker(timingOut => {
        TestRunSupervisorTests.completeMethod(timingOut, 0, TestOutcome.Failed);
        timingOut.send(TestWorkerMessage.timedOut(0, 0, "StoppedFixtureTests.test.js"));
      });
      const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), coverageDirectory,
        undefined, 1, undefined, () => worker, new FakeClock()).runAsync();
      worker.send(TestWorkerMessage.ready(1, 1, 1));
      await running;

      Assert.areEqual(1, worker.terminateCount);
      Assert.areEqual(`\n${threadId}\n`, await TestRunSupervisorTests.readThreadListAsync(coverageDirectory));
    }
    finally {
      await rm(coverageDirectory, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async listsNoThreadWhenTheRunTakesNoCoverageAsync(): Promise<void> {
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"));
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    const result = await running;

    Assert.areEqual(1, result.passed);
  }

  @TestMethod
  public async writesTheClassesInOrderWhicheverWorkerFinishesFirstAsync(): Promise<void> {
    const output: string[] = [];
    const firstFinishing = Promise.withResolvers<void>();
    let writtenBeforeTheFirstClass = -1;
    const first = new ScriptedWorker(worker => void firstFinishing.promise.then(() => TestRunSupervisorTests.completeClass(worker, 0, "FirstTests")));
    const second = new ScriptedWorker(worker => {
      TestRunSupervisorTests.completeClass(worker, 1, "SecondTests");
      writtenBeforeTheFirstClass = output.length;
      firstFinishing.resolve();
    });
    const scripted = [first, second];
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter(output), null,
      undefined, 2, undefined, () => scripted.shift() ?? new ScriptedWorker(() => undefined), new FakeClock()).runAsync();
    first.send(TestWorkerMessage.ready(2, 2, 2));
    second.send(TestWorkerMessage.ready(2, 2, 2));

    const totals = await running;

    const text = output.join("");
    Assert.areEqual(2, totals.passed);
    Assert.areEqual(0, writtenBeforeTheFirstClass);
    Assert.isTrue(text.includes("SecondTests") && text.indexOf("FirstTests") < text.indexOf("SecondTests"), text);
  }

  @TestMethod
  public async countsWhatItsFiltersSelectedOutOfWhatItDiscoveredAsync(): Promise<void> {
    const starts: TestWorkerStart[] = [];
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"));
    const supervisor = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], ["Passing"], TestRunSupervisorTests.reporter([]), null,
      undefined, 1, undefined, (_url, options) => {
        starts.push(TestWorkerStart.from(options.workerData));
        return worker;
      }, new FakeClock());
    const running = supervisor.runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 3));

    const totals = await running;

    Assert.areEqual(1, totals.passed);
    Assert.areEqual("Passing", starts.map(t => t.filters.join()).join());
    Assert.areEqual("Passing", supervisor.selection.filters.join());
    Assert.areEqual(3, supervisor.selection.discovered);
    Assert.areEqual(1, supervisor.selection.selected);
  }

  @TestData(0)
  @TestData(1)
  @TestMethod
  public async resumesAClassWhoseTestNeverEndsAtThatTestWithoutRunningTheOnesBeforeAsync(stoppedMethodIndex: number): Promise<void> {
    const clock = new FakeClock();
    const blocking = new ScriptedWorker(worker => {
      for (let methodIndex = 0; methodIndex < stoppedMethodIndex; methodIndex++)
        TestRunSupervisorTests.completeMethod(worker, methodIndex, TestOutcome.Passed);
      worker.send(TestWorkerMessage.started(0, stoppedMethodIndex, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
      clock.fire(clock.latestTimer);
    });
    const resuming = new ScriptedWorker(worker => {
      for (let methodIndex = stoppedMethodIndex; methodIndex < 3; methodIndex++)
        TestRunSupervisorTests.completeMethod(worker, methodIndex, methodIndex === stoppedMethodIndex ? TestOutcome.Failed : TestOutcome.Passed);
      worker.send(TestWorkerMessage.classCompleted(0, "StoppedFixtureTests.test.js"));
    });
    const scripted = [blocking, resuming];
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => {
        const worker = scripted.shift() ?? new ScriptedWorker(() => undefined);
        queueMicrotask(() => worker.send(TestWorkerMessage.ready(1, 3, 3)));
        return worker;
      }, clock).runAsync();

    const totals = await running;

    Assert.areEqual("0.0 false", TestRunSupervisorTests.describeRuns(blocking));
    Assert.areEqual(`0.${stoppedMethodIndex} true`, TestRunSupervisorTests.describeRuns(resuming));
    Assert.areEqual([0, 1, 2].map(t => `method${t} ${t === stoppedMethodIndex ? TestOutcome.Failed : TestOutcome.Passed}`).join(),
      totals.classResults.flatMap(t => t.methodResults.map(u => `${u.methodName} ${u.outcome}`)).join());
    Assert.areEqual(2, totals.passed);
    Assert.areEqual(1, totals.failed);
  }

  @TestMethod
  public async waitsPastTheRunsLimitForATestWithALongerLimitOfItsOwnAsync(): Promise<void> {
    const clock = new FakeClock();
    const started = Promise.withResolvers<void>();
    const finishing = Promise.withResolvers<void>();
    let created = 0;
    const worker = new ScriptedWorker(slow => {
      slow.send(TestWorkerMessage.started(0, 0, 5_000));
      started.resolve();
      void finishing.promise.then(() => {
        slow.send(TestWorkerMessage.methodCompleted(0, 0, TestRunSupervisorTests.result("SlowFixtureTests")));
        slow.send(TestWorkerMessage.classCompleted(0, "SlowFixtureTests.test.js"));
      });
    });
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => {
        created++;
        return worker;
      }, clock).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await started.promise;

    clock.advance(5_249);
    finishing.resolve();
    const totals = await running;

    Assert.areEqual(1, totals.passed);
    Assert.areEqual(0, worker.terminateCount);
    Assert.areEqual(1, created);
  }

  @TestMethod
  public async stopsATestWithAShorterLimitOfItsOwnAtThatLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const started = Promise.withResolvers<void>();
    const blocking = new ScriptedWorker(worker => {
      worker.send(TestWorkerMessage.started(0, 0, 50));
      started.resolve();
    });
    const resuming = new ScriptedWorker(worker => {
      TestRunSupervisorTests.completeMethod(worker, 0, TestOutcome.Failed);
      worker.send(TestWorkerMessage.classCompleted(0, "StoppedFixtureTests.test.js"));
    });
    const scripted = [blocking, resuming];
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => {
        const worker = scripted.shift() ?? new ScriptedWorker(() => undefined);
        queueMicrotask(() => worker.send(TestWorkerMessage.ready(1, 1, 1)));
        return worker;
      }, clock).runAsync();
    await started.promise;

    clock.advance(299);
    const terminatedBeforeTheLimit = blocking.terminateCount;
    clock.advance(1);
    const totals = await running;

    Assert.areEqual(0, terminatedBeforeTheLimit);
    Assert.areEqual(1, blocking.terminateCount);
    Assert.areEqual("0.0 true", TestRunSupervisorTests.describeRuns(resuming));
    Assert.areEqual(1, totals.failed);
  }

  @TestMethod
  public async finishesWithoutAnotherWorkerWhenTheLastTestTimesOutAsync(): Promise<void> {
    let created = 0;
    const worker = new ScriptedWorker(timingOut => {
      TestRunSupervisorTests.completeMethod(timingOut, 0, TestOutcome.Passed);
      TestRunSupervisorTests.completeMethod(timingOut, 1, TestOutcome.Failed);
      timingOut.send(TestWorkerMessage.timedOut(0, 1, "StoppedFixtureTests.test.js"));
    });
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => {
        created++;
        return worker;
      }, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 2, 2));

    const totals = await running;

    Assert.areEqual(1, totals.passed);
    Assert.areEqual(1, totals.failed);
    Assert.areEqual(1, created);
  }

  @TestMethod
  public async letsAWorkerEndByItselfWhileAnotherStillRunsAsync(): Promise<void> {
    const clock = new FakeClock();
    const secondFinishing = Promise.withResolvers<void>();
    const first = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 0, "FirstTests"));
    const second = new ScriptedWorker(worker => {
      worker.send(TestWorkerMessage.started(1, 0, 10_000));
      void secondFinishing.promise.then(() => {
        worker.send(TestWorkerMessage.methodCompleted(1, 0, TestRunSupervisorTests.result("SecondTests")));
        worker.send(TestWorkerMessage.classCompleted(1, "SecondTests.test.js"));
      });
    });
    const scripted = [first, second];
    const running = new TestRunSupervisor(10_000, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    first.send(TestWorkerMessage.ready(2, 2, 2));
    second.send(TestWorkerMessage.ready(2, 2, 2));
    await first.ending;
    await once(first, "exit");

    clock.advance(5_000);
    secondFinishing.resolve();
    const totals = await running;

    Assert.areEqual(2, totals.passed);
    Assert.areEqual(0, first.terminateCount);
    Assert.areEqual(0, second.terminateCount);
  }

  @TestMethod
  public async replacesAWorkerThatDoesNotEndWithinTheLimitAfterItsTestStopsAndNamesThatTestAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const blocking = new ScriptedWorker(worker => {
      worker.send(TestWorkerMessage.started(0, 0, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
      started.resolve();
    }, release.promise);
    const resuming = new ScriptedWorker(worker => {
      TestRunSupervisorTests.completeMethod(worker, 0, TestOutcome.Failed);
      worker.send(TestWorkerMessage.classCompleted(0, "StoppedFixtureTests.test.js"));
    });
    const scripted = [blocking, resuming];
    const supervisor = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => {
        const worker = scripted.shift() ?? new ScriptedWorker(() => undefined);
        queueMicrotask(() => worker.send(TestWorkerMessage.ready(1, 1, 1)));
        return worker;
      }, clock);
    const running = supervisor.runAsync();
    try {
      await started.promise;
      clock.advance(450);
      await blocking.terminating;
      clock.advance(4_999);
      await new Promise<void>(resolve => setImmediate(resolve));
      const runsBeforeTheLimit = resuming.runs.length;
      clock.advance(1);
      const totals = await running;

      Assert.areEqual(0, runsBeforeTheLimit);
      Assert.areEqual("0.0 true", TestRunSupervisorTests.describeRuns(resuming));
      Assert.areEqual(1, totals.failed);
      Assert.areEqual("Test workers that could not be ended within 5000 milliseconds of being stopped: 1, running StoppedFixtureTests.method0.",
        supervisor.unendedWorkersMessage);
    }
    finally {
      release.resolve();
    }
  }

  @TestMethod
  public async failsTheRunWithoutWaitingForAWorkerThatDoesNotEndOnceStoppedAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const supervisor = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock);
    const running = supervisor.runAsync();
    try {
      worker.send(TestWorkerMessage.ready(1, 1, 1));
      await worker.ending;
      clock.advance(5_000);
      await worker.terminating;
      clock.advance(4_999);
      await new Promise<void>(resolve => setImmediate(resolve));
      const messageBeforeTheLimit = supervisor.unendedWorkersMessage;
      clock.advance(1);
      const error = await Assert.throwsAsync(() => running, Error);

      Assert.isUndefined(messageBeforeTheLimit);
      Assert.areEqual("The test worker did not end within 5000 milliseconds after its last class, FixturePackage/PassingFixtureTests.test.js — PassingFixtureTests, so its coverage is incomplete.", error.message);
      Assert.areEqual("Test workers that could not be ended within 5000 milliseconds of being stopped: 1.", supervisor.unendedWorkersMessage);
    }
    finally {
      release.resolve();
    }
  }

  @TestMethod
  public async findsALeftBehindWorkerEndedWhenItEndsWithinTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    try {
      const supervisor = await TestRunSupervisorTests.leaveAWorkerBehindAsync(clock, release.promise);

      const waiting = supervisor.waitForUnendedWorkersAsync();
      clock.advance(4_999);
      release.resolve();

      Assert.isTrue(await waiting);
    }
    finally {
      release.resolve();
    }
  }

  @TestMethod
  public async leavesAStoppedWorkerBehindAtTheStopLimitItIsGivenAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const supervisor = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock, 1_000);
    const running = supervisor.runAsync();
    try {
      worker.send(TestWorkerMessage.ready(1, 1, 1));
      await worker.ending;
      clock.advance(5_000);
      await worker.terminating;
      clock.advance(999);
      await new Promise<void>(resolve => setImmediate(resolve));
      const messageBeforeTheLimit = supervisor.unendedWorkersMessage;
      clock.advance(1);
      await Assert.throwsAsync(() => running, Error);

      Assert.isUndefined(messageBeforeTheLimit);
      Assert.areEqual("Test workers that could not be ended within 1000 milliseconds of being stopped: 1.", supervisor.unendedWorkersMessage);
    }
    finally {
      release.resolve();
    }
  }

  @TestMethod
  public async waitsTheFullLimitForALeftBehindWorkerWhateverItsStopLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    try {
      const supervisor = await TestRunSupervisorTests.leaveAWorkerBehindAsync(clock, release.promise, 1_000);

      const waiting = supervisor.waitForUnendedWorkersAsync();
      clock.advance(4_999);
      release.resolve();

      Assert.isTrue(await waiting);
    }
    finally {
      release.resolve();
    }
  }

  @TestMethod
  public async stopsWaitingForALeftBehindWorkerAtTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    try {
      const supervisor = await TestRunSupervisorTests.leaveAWorkerBehindAsync(clock, release.promise);

      const waiting = supervisor.waitForUnendedWorkersAsync();
      clock.advance(5_000);

      Assert.isFalse(await waiting);
    }
    finally {
      release.resolve();
    }
  }

  @TestMethod
  public async failsTheRunWhenAWorkerDoesNotEndWithinTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;

    clock.advance(4_999);
    const terminateCountBeforeTheLimit = worker.terminateCount;
    clock.advance(1);
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual(0, terminateCountBeforeTheLimit);
    Assert.areEqual(1, worker.terminateCount);
    Assert.areEqual("The test worker did not end within 5000 milliseconds after its last class, FixturePackage/PassingFixtureTests.test.js — PassingFixtureTests, so its coverage is incomplete.", error.message);
  }

  @TestMethod
  public async passesWhenTheProcessStoodStillPastTheLimitWhileAWorkerWasEndingAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;

    clock.block(60_000);
    clock.advance(0);
    release.resolve();
    const totals = await running;

    Assert.areEqual(1, totals.passed);
    Assert.areEqual(0, worker.terminateCount);
  }

  @TestMethod
  public async passesWhenAWorkerEndsJustBeforeTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;

    clock.advance(4_999);
    release.resolve();
    const totals = await running;
    clock.advance(5_000);

    Assert.areEqual(1, totals.passed);
    Assert.areEqual(0, worker.terminateCount);
  }

  @TestMethod
  public async letsTheOtherWorkersFinishTheirClassAndEndBeforeItFailsForAWorkerThatDoesNotEndAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const progress = new RecordingTestProgress();
    const unending = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 0, "FirstTests"), release.promise);
    const working = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)));
    const scripted = [unending, working];
    let isFailed = false;
    const running = new TestRunSupervisor(10_000, [], [], progress, null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    const failing = running.catch(() => {
      isFailed = true;
    });
    unending.send(TestWorkerMessage.ready(2, 2, 2));
    working.send(TestWorkerMessage.ready(2, 2, 2));
    await unending.ending;

    clock.advance(5_000);
    await unending.terminating;
    release.resolve();
    await once(unending, "exit");
    await new Promise<void>(resolve => setImmediate(resolve));
    const isFailedWhileTheOtherWorks = isFailed;
    working.send(TestWorkerMessage.methodCompleted(1, 0, TestRunSupervisorTests.result("SecondTests")));
    working.send(TestWorkerMessage.classCompleted(1, "SecondTests.test.js"));
    const error = await Assert.throwsAsync(() => running, TestingException);
    await failing;

    Assert.isFalse(isFailedWhileTheOtherWorks);
    Assert.areEqual(0, working.terminateCount);
    Assert.areEqual("complete:FirstTests,complete:SecondTests", progress.events.join());
    Assert.areEqual("The test worker did not end within 5000 milliseconds after its last class, FixturePackage/FirstTests.test.js — FirstTests, so its coverage is incomplete.", error.message);
  }

  @TestMethod
  public async resumesAClassWhoseTestTimedOutThoughAnotherWorkerDoesNotEndMeanwhileAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const progress = new RecordingTestProgress();
    const timingOut = new ScriptedWorker(worker => worker.send(TestWorkerMessage.timedOut(0, 0, String.empty)));
    const unending = new ScriptedWorker(() => undefined, release.promise);
    const resumed = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 0, "ResumedTests"));
    const scripted = [timingOut, unending, resumed];
    const running = new TestRunSupervisor(10_000, [], [], progress, null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    timingOut.send(TestWorkerMessage.ready(1, 1, 1));
    unending.send(TestWorkerMessage.ready(1, 1, 1));
    await unending.ending;
    await once(timingOut, "exit");
    await new Promise<void>(resolve => setImmediate(resolve));

    clock.advance(5_000);
    await unending.terminating;
    release.resolve();
    resumed.send(TestWorkerMessage.ready(1, 1, 1));
    const error = await Assert.throwsAsync(() => running, TestingException);

    Assert.areEqual("0.0 true", TestRunSupervisorTests.describeRuns(resumed));
    Assert.areEqual("complete:ResumedTests", progress.events.join());
    Assert.areEqual("The test worker, which ran no class, did not end within 5000 milliseconds of being told to end, so its coverage is incomplete.",
      error.message);
  }

  @TestMethod
  public async stopsATestPastItsLimitWhileItWaitsToFailForAWorkerThatDoesNotEndAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const progress = new RecordingTestProgress();
    const unending = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 0, "FirstTests"), release.promise);
    const hanging = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)));
    const resumed = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 1, "SecondTests"));
    const scripted = [unending, hanging, resumed];
    const running = new TestRunSupervisor(10_000, [], [], progress, null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    unending.send(TestWorkerMessage.ready(2, 2, 2));
    hanging.send(TestWorkerMessage.ready(2, 2, 2));
    await unending.ending;

    clock.advance(5_000);
    await unending.terminating;
    release.resolve();
    await once(unending, "exit");
    await new Promise<void>(resolve => setImmediate(resolve));
    clock.advance(5_250);
    await hanging.terminating;
    await once(hanging, "exit");
    await new Promise<void>(resolve => setImmediate(resolve));
    resumed.send(TestWorkerMessage.ready(2, 2, 2));
    const error = await Assert.throwsAsync(() => running, TestingException);

    Assert.areEqual(1, hanging.terminateCount);
    Assert.areEqual("1.0 true", TestRunSupervisorTests.describeRuns(resumed));
    Assert.areEqual("complete:FirstTests,complete:SecondTests", progress.events.join());
    Assert.isTrue(error.message.includes("FirstTests"), error.message);
  }

  @TestMethod
  public async failsForTheFirstWorkerThatDoesNotEndWhenAnotherFailsAfterItAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const unending = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 0, "FirstTests"), release.promise);
    const failing = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)));
    const scripted = [unending, failing];
    const running = new TestRunSupervisor(10_000, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    unending.send(TestWorkerMessage.ready(2, 2, 2));
    failing.send(TestWorkerMessage.ready(2, 2, 2));
    await unending.ending;

    clock.advance(5_000);
    await unending.terminating;
    release.resolve();
    failing.emit("message", "not a test worker message");
    const error = await Assert.throwsAsync(() => running, TestingException);

    Assert.isTrue(error.message.includes("did not end within 5000 milliseconds after its last class, FixturePackage/FirstTests.test.js"), error.message);
  }

  @TestMethod
  public async failsForTheFirstOfTwoWorkersThatDoNotEndAsync(): Promise<void> {
    const clock = new FakeClock();
    const releases = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    const first = new ScriptedWorker(worker => TestRunSupervisorTests.completeClass(worker, 0, "FirstTests"), releases[0]?.promise);
    const second = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)), releases[1]?.promise);
    const scripted = [first, second];
    const running = new TestRunSupervisor(10_000, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    first.send(TestWorkerMessage.ready(2, 2, 2));
    second.send(TestWorkerMessage.ready(2, 2, 2));
    await first.ending;

    clock.advance(5_000);
    await first.terminating;
    releases[0]?.resolve();
    await once(first, "exit");
    second.send(TestWorkerMessage.methodCompleted(1, 0, TestRunSupervisorTests.result("SecondTests")));
    second.send(TestWorkerMessage.classCompleted(1, "SecondTests.test.js"));
    await second.ending;
    clock.advance(5_000);
    await second.terminating;
    releases[1]?.resolve();
    const error = await Assert.throwsAsync(() => running, TestingException);

    Assert.areEqual("1,1", [first, second].map(t => t.terminateCount).join());
    Assert.isTrue(error.message.includes("FixturePackage/FirstTests.test.js"), error.message);
  }

  @TestMethod
  public async letsARunningTestCleanUpItsFolderAndItsChildProcessWhileAnotherWorkerDoesNotEndAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const channel = new BroadcastChannel(WaitingFixtureTests.CHANNEL_NAME);
    const project = await FixtureTestProject.createAsync(["passing-fixture", "waiting-fixture"]);
    const directories: string[] = [];
    try {
      const holding = Promise.withResolvers<string>();
      const unending = new ScriptedWorker(worker => void holding.promise.then(() => TestRunSupervisorTests.completeClass(worker, 0, "PassingFixtureTests")),
        release.promise);
      const scripted = [unending];
      channel.onmessage = (event: MessageEvent): void => holding.resolve(String(event.data));
      const running = new TestRunSupervisor(10_000, [project.testProject], [], TestRunSupervisorTests.reporter([]), null, undefined, 2, undefined,
        (url, options) => scripted.shift() ?? new Worker(url, options), clock).runAsync();
      unending.send(TestWorkerMessage.ready(2, 2, 2));
      const directory = await holding.promise;
      directories.push(directory);
      await unending.ending;
      const isHeld = existsSync(directory);

      clock.advance(5_000);
      await unending.terminating;
      release.resolve();
      channel.postMessage("go on");
      const error = await Assert.throwsAsync(() => running, TestingException);

      Assert.isTrue(isHeld);
      Assert.isFalse(existsSync(directory));
      Assert.isTrue(error.message.includes("PassingFixtureTests"), error.message);
    }
    finally {
      release.resolve();
      channel.close();
      for (const left of directories)
        await rm(left, { recursive: true, force: true });
      await project.removeAsync();
    }
  }

  @TestMethod
  public async failsTheRunWhenAWorkerThatRanNoClassDoesNotEndWithinTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(() => undefined, release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock).runAsync();
    worker.send(TestWorkerMessage.ready(0, 0, 0));
    await worker.ending;

    clock.advance(5_000);
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual(0, worker.runs.length);
    Assert.areEqual("The test worker, which ran no class, did not end within 5000 milliseconds of being told to end, so its coverage is incomplete.",
      error.message);
  }

  @TestMethod
  public async failsTheRunWhenAWorkerEndsWithAnExitCodeAfterItsLastClassAsync(): Promise<void> {
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;

    worker.emit("exit", 3);
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual("The test worker ended with exit code 3 after its last class, FixturePackage/PassingFixtureTests.test.js — PassingFixtureTests.", error.message);
  }

  @TestMethod
  public async failsTheRunWhenAWorkerThatRanNoClassEndsWithAnExitCodeAsync(): Promise<void> {
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(() => undefined, release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(0, 0, 0));
    await worker.ending;

    worker.emit("exit", 3);
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual(0, worker.runs.length);
    Assert.areEqual("The test worker, which ran no class, ended with exit code 3 after it was told to end.", error.message);
  }

  @TestMethod
  public async failsTheRunWhenAWorkerFailsAfterItsLastClassAsync(): Promise<void> {
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;

    worker.emit("error", new Error("The worker failed after its last class."));
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual("The worker failed after its last class.", error.message);
  }

  @TestMethod
  public async failsTheRunWhenItsWorkerReturnsFewerResultsThanItSelectedAsync(): Promise<void> {
    const worker = new ScriptedWorker(() => undefined);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(0, 1, 1));

    const error = await Assert.throwsAsync(() => running, Error);

    Assert.isTrue(error.message.includes("0 results for 1 selected tests"), error.message);
  }

  @TestData(false)
  @TestData(true)
  @TestMethod
  public async failsTheRunWithTheListenersOwnErrorAsync(isTimedOut: boolean): Promise<void> {
    const worker = new ScriptedWorker(listening => {
      listening.send(TestWorkerMessage.started(0, 0, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
      listening.send(TestWorkerMessage.methodCompleted(0, 0, TestRunSupervisorTests.result("ListeningFixtureTests")));
      listening.send(isTimedOut ? TestWorkerMessage.timedOut(0, 0, "listening-fixture.test.js")
        : TestWorkerMessage.classCompleted(0, "listening-fixture.test.js"));
    });
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], new RecordingTestProgress(new Error("The listener failed.")), null,
      undefined, 1, undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));

    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual("The listener failed.", error.message);
  }

  @TestData("MethodCompleted")
  @TestData("ClassCompleted")
  @TestMethod
  public async failsTheRunWhenItsWorkerCompletesWhatItDidNotReportAsync(kind: string): Promise<void> {
    const worker = new ScriptedWorker(misbehaving => misbehaving.emit("message",
      { ...TestWorkerMessage.started(0, 0, TestRunSupervisorTests.TIMEOUT_MILLISECONDS).toData(), kind, timeoutMilliseconds: 0 }));
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));

    const error = await Assert.throwsAsync(() => running, Error);

    Assert.isTrue(error.message.includes("not a test worker message"), error.message);
  }

  @TestMethod
  public async waitsForAWorkerThatKeepsImportingItsTestFilesAsync(): Promise<void> {
    const clock = new FakeClock();
    const worker = new ScriptedWorker(importing => {
      importing.send(TestWorkerMessage.started(0, 0, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
      importing.send(TestWorkerMessage.methodCompleted(0, 0, TestRunSupervisorTests.result("ImportingFixtureTests")));
      importing.send(TestWorkerMessage.classCompleted(0, "importing-fixture.test.js"));
    });
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      60_000, () => worker, clock).runAsync();
    for (let file = 0; file < 3; file++) {
      clock.advance(59_999);
      worker.send(TestWorkerMessage.imported(`file-${file}.test.js`));
    }
    worker.send(TestWorkerMessage.ready(1, 1, 1));

    const totals = await running;

    Assert.areEqual(1, totals.passed);
  }

  @TestMethod
  public async failsTheRunWhenItsWorkerImportsNoFurtherFileWithinTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const worker = new ScriptedWorker(() => undefined);
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      60_000, () => worker, clock).runAsync();
    clock.advance(59_999);
    worker.send(TestWorkerMessage.imported("nested/first.test.js"));
    clock.advance(60_000);

    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual("The test worker imported no test file and started no test within 60000 milliseconds after it imported nested/first.test.js.",
      error.message);
  }

  @TestMethod
  public async ignoresAnErrorFromAWorkerItIsStoppingAsync(): Promise<void> {
    const worker = new ScriptedWorker(stopping => {
      stopping.send(TestWorkerMessage.started(0, 0, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
      stopping.send(TestWorkerMessage.methodCompleted(0, 0, TestRunSupervisorTests.result("StoppingFixtureTests")));
      stopping.send(TestWorkerMessage.timedOut(0, 0, "stopping-fixture.test.js"));
      stopping.emit("error", new Error("The worker failed after it timed out."));
    });
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));

    const totals = await running;

    Assert.areEqual(1, totals.passed);
  }

  @TestMethod
  public async startsNoWorkerOnceTheRunHasFailedAsync(): Promise<void> {
    const release = Promise.withResolvers<void>();
    const timingOut = new ScriptedWorker(worker => worker.send(TestWorkerMessage.timedOut(0, 0, "")), release.promise);
    const misbehaving = new ScriptedWorker(() => undefined);
    const scripted = [timingOut, misbehaving];
    let created = 0;
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 2,
      undefined, () => {
        created++;
        return scripted.shift() ?? new ScriptedWorker(() => undefined);
      }, new FakeClock()).runAsync();
    timingOut.send(TestWorkerMessage.ready(2, 2, 2));
    misbehaving.send(TestWorkerMessage.ready(2, 2, 2));
    await timingOut.terminating;

    misbehaving.emit("message", "not a test worker message");
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);
    await Promise.all([timingOut.terminate(), misbehaving.terminate()]);
    await new Promise<void>(resolve => setImmediate(resolve));

    Assert.isTrue(error.message.includes("not a test worker message"), error.message);
    Assert.areEqual(2, created);
  }

  @TestMethod
  public async failsTheRunOnlyOnceItsWorkersHaveStoppedAsync(): Promise<void> {
    const release = Promise.withResolvers<void>();
    const stopping = new ScriptedWorker(() => undefined, release.promise);
    const misbehaving = new ScriptedWorker(() => undefined);
    const scripted = [stopping, misbehaving];
    const running = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 2,
      undefined, () => scripted.shift() ?? new ScriptedWorker(() => undefined), new FakeClock()).runAsync();
    let isFailed = false;
    const failed = running.catch(() => {
      isFailed = true;
    });
    misbehaving.emit("message", "not a test worker message");
    await stopping.terminating;
    await new Promise<void>(resolve => setImmediate(resolve));
    const isFailedWhileStopping = isFailed;

    release.resolve();
    await failed;

    Assert.isFalse(isFailedWhileStopping);
    Assert.isTrue(isFailed);
  }

  private static async readThreadListAsync(coverageDirectory: string): Promise<string> {
    const fileNames = await readdir(coverageDirectory);
    Assert.areEqual(1, fileNames.length);
    Assert.isTrue(fileNames.every(t => t.startsWith(`threads-${process.pid}-`) && t.endsWith(".txt")), fileNames.join());
    return readFile(join(coverageDirectory, fileNames.join()), "utf8");
  }

  private static async leaveAWorkerBehindAsync(clock: FakeClock, released: Promise<void>, stopLimitMilliseconds: number = 5_000): Promise<TestRunSupervisor> {
    const worker = new ScriptedWorker(passing => TestRunSupervisorTests.completeClass(passing, 0, "PassingFixtureTests"), released);
    const supervisor = new TestRunSupervisor(TestRunSupervisorTests.TIMEOUT_MILLISECONDS, [], [], TestRunSupervisorTests.reporter([]), null, undefined, 1,
      undefined, () => worker, clock, stopLimitMilliseconds);
    const running = supervisor.runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;
    clock.advance(5_000);
    await worker.terminating;
    clock.advance(stopLimitMilliseconds);
    await Assert.throwsAsync(() => running, Error);
    return supervisor;
  }

  private static completeClass(worker: ScriptedWorker, classIndex: number, className: string): void {
    worker.send(TestWorkerMessage.started(classIndex, 0, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
    worker.send(TestWorkerMessage.methodCompleted(classIndex, 0, TestRunSupervisorTests.result(className)));
    worker.send(TestWorkerMessage.classCompleted(classIndex, `${className}.test.js`));
  }

  private static completeMethod(worker: ScriptedWorker, methodIndex: number, outcome: TestOutcome): void {
    worker.send(TestWorkerMessage.started(0, methodIndex, TestRunSupervisorTests.TIMEOUT_MILLISECONDS));
    worker.send(TestWorkerMessage.methodCompleted(0, methodIndex, TestRunSupervisorTests.result("StoppedFixtureTests", `method${methodIndex}`, outcome)));
  }

  private static result(className: string, methodName: string = "passes", outcome: TestOutcome = TestOutcome.Passed): TestWorkerResult {
    return new TestWorkerResult(new TestMethodResult("FixturePackage", className, methodName, undefined, [], outcome, 1, undefined, undefined));
  }

  private static describeRuns(worker: ScriptedWorker): string {
    return worker.runs.map(t => `${t.classIndex}.${t.startMethodIndex} ${String(t.isStartMethodStopped)}`).join();
  }

  private static reporter(output: string[]): TestConsoleReporter {
    return new TestConsoleReporter(t => output.push(t), false, false);
  }
}
