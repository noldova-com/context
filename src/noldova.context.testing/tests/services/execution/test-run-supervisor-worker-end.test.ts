/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod, TestOutcome } from "@noldova/context.testing";
import { TestWorkerMessage } from "@noldova/context.testing/models/execution/test-worker-message.js";
import { TestRunSupervisor } from "@noldova/context.testing/services/execution/test-run-supervisor.js";

import { FakeClock } from "../../fixtures/execution/fake-clock.fixture.js";
import { ScriptedWorker } from "../../fixtures/execution/scripted-worker.fixture.js";
import { SupervisedRun } from "../../fixtures/execution/supervised-run.fixture.js";

@TestClass
export class TestRunSupervisorWorkerEndTests {
  @TestMethod
  public async replacesAWorkerThatDoesNotEndWithinTheLimitAfterItsTestStopsAndNamesThatTestAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const blocking = new ScriptedWorker(worker => {
      worker.send(TestWorkerMessage.started(0, 0, SupervisedRun.TIMEOUT_MILLISECONDS));
      started.resolve();
    }, release.promise);
    const resuming = new ScriptedWorker(worker => {
      SupervisedRun.completeMethod(worker, 0, TestOutcome.Failed);
      worker.send(TestWorkerMessage.classCompleted(0, "StoppedFixtureTests.test.js"));
    });
    const scripted = [blocking, resuming];
    const supervisor = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
      Assert.areEqual("0.0 true", SupervisedRun.describeRuns(resuming));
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
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const supervisor = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
      Assert.isTrue(error.message.startsWith("The test worker did not end within 5000 milliseconds after its last class, FixturePackage/PassingFixtureTests.test.js — PassingFixtureTests, so its coverage is incomplete. It has not heard yet"),
      error.message);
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
      const supervisor = await TestRunSupervisorWorkerEndTests.leaveAWorkerBehindAsync(clock, release.promise);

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
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const supervisor = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
      const supervisor = await TestRunSupervisorWorkerEndTests.leaveAWorkerBehindAsync(clock, release.promise, 1_000);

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
      const supervisor = await TestRunSupervisorWorkerEndTests.leaveAWorkerBehindAsync(clock, release.promise);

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
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
    Assert.isTrue(error.message.startsWith("The test worker did not end within 5000 milliseconds after its last class, FixturePackage/PassingFixtureTests.test.js — PassingFixtureTests, so its coverage is incomplete. It has not heard yet"),
      error.message);
  }

  @TestMethod
  public async passesWhenTheProcessStoodStillPastTheLimitWhileAWorkerWasEndingAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
  public async failsTheRunWhenAWorkerThatRanNoClassDoesNotEndWithinTheLimitAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(() => undefined, release.promise);
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
      undefined, () => worker, clock).runAsync();
    worker.send(TestWorkerMessage.ready(0, 0, 0));
    await worker.ending;

    clock.advance(5_000);
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual(0, worker.runs.length);
    Assert.isTrue(error.message.startsWith("The test worker, which ran no class, did not end within 5000 milliseconds of being told to end, so its coverage is incomplete. It has not heard yet"),
      error.message);
  }

  @TestMethod
  public async failsTheRunWhenAWorkerEndsWithAnExitCodeAfterItsLastClassAsync(): Promise<void> {
    const release = Promise.withResolvers<void>();
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), release.promise);
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
      undefined, () => worker, new FakeClock()).runAsync();
    worker.send(TestWorkerMessage.ready(1, 1, 1));
    await worker.ending;

    worker.emit("error", new Error("The worker failed after its last class."));
    release.resolve();
    const error = await Assert.throwsAsync(() => running, Error);

    Assert.areEqual("The worker failed after its last class.", error.message);
  }

  private static async leaveAWorkerBehindAsync(clock: FakeClock, released: Promise<void>, stopLimitMilliseconds: number = 5_000): Promise<TestRunSupervisor> {
    const worker = new ScriptedWorker(passing => SupervisedRun.completeClass(passing, 0, "PassingFixtureTests"), released);
    const supervisor = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
}
