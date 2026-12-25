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
import { rm } from "node:fs/promises";
import { BroadcastChannel, Worker } from "node:worker_threads";

import { Assert, TestClass, TestingException, TestMethod, TestOutcome } from "@noldova/context.testing";
import { TestWorkerMessage } from "@noldova/context.testing/models/execution/test-worker-message.js";
import { TestRunSupervisor } from "@noldova/context.testing/services/execution/test-run-supervisor.js";

import { FakeClock } from "../../fixtures/execution/fake-clock.fixture.js";
import { FixtureTestProject } from "../../fixtures/execution/fixture-test-project.fixture.js";
import { RecordingTestProgress } from "../../fixtures/execution/recording-test-progress.fixture.js";
import { ScriptedWorker } from "../../fixtures/execution/scripted-worker.fixture.js";
import { SupervisedRun } from "../../fixtures/execution/supervised-run.fixture.js";
import { WaitingFixtureTests } from "../../fixtures/execution/waiting-fixture.fixture.js";

@TestClass
export class TestRunSupervisorWorkerEndTests {
  @TestMethod
  public async letsAWorkerEndByItselfWhileAnotherStillRunsAsync(): Promise<void> {
    const clock = new FakeClock();
    const secondFinishing = Promise.withResolvers<void>();
    const first = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 0, "FirstTests"));
    const second = new ScriptedWorker(worker => {
      worker.send(TestWorkerMessage.started(1, 0, 10_000));
      void secondFinishing.promise.then(() => {
        worker.send(TestWorkerMessage.methodCompleted(1, 0, SupervisedRun.result("SecondTests")));
        worker.send(TestWorkerMessage.classCompleted(1, "SecondTests.test.js"));
      });
    });
    const scripted = [first, second];
    const running = new TestRunSupervisor(10_000, [], [], SupervisedRun.reporter([]), null, undefined, 2, undefined,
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
    Assert.areEqual("The test worker did not end within 5000 milliseconds after its last class, FixturePackage/PassingFixtureTests.test.js — PassingFixtureTests, so its coverage is incomplete.", error.message);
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
  public async letsTheOtherWorkersFinishTheirClassAndEndBeforeItFailsForAWorkerThatDoesNotEndAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const progress = new RecordingTestProgress();
    const unending = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 0, "FirstTests"), release.promise);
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
    working.send(TestWorkerMessage.methodCompleted(1, 0, SupervisedRun.result("SecondTests")));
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
    const resumed = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 0, "ResumedTests"));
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

    Assert.areEqual("0.0 true", SupervisedRun.describeRuns(resumed));
    Assert.areEqual("complete:ResumedTests", progress.events.join());
    Assert.areEqual("The test worker, which ran no class, did not end within 5000 milliseconds of being told to end, so its coverage is incomplete.",
      error.message);
  }

  @TestMethod
  public async stopsATestPastItsLimitWhileItWaitsToFailForAWorkerThatDoesNotEndAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const progress = new RecordingTestProgress();
    const unending = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 0, "FirstTests"), release.promise);
    const hanging = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)));
    const resumed = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 1, "SecondTests"));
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
    Assert.areEqual("1.0 true", SupervisedRun.describeRuns(resumed));
    Assert.areEqual("complete:FirstTests,complete:SecondTests", progress.events.join());
    Assert.isTrue(error.message.includes("FirstTests"), error.message);
  }

  @TestMethod
  public async failsForTheFirstWorkerThatDoesNotEndWhenAnotherFailsAfterItAsync(): Promise<void> {
    const clock = new FakeClock();
    const release = Promise.withResolvers<void>();
    const unending = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 0, "FirstTests"), release.promise);
    const failing = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)));
    const scripted = [unending, failing];
    const running = new TestRunSupervisor(10_000, [], [], SupervisedRun.reporter([]), null, undefined, 2, undefined,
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
    const first = new ScriptedWorker(worker => SupervisedRun.completeClass(worker, 0, "FirstTests"), releases[0]?.promise);
    const second = new ScriptedWorker(worker => worker.send(TestWorkerMessage.started(1, 0, 10_000)), releases[1]?.promise);
    const scripted = [first, second];
    const running = new TestRunSupervisor(10_000, [], [], SupervisedRun.reporter([]), null, undefined, 2, undefined,
      () => scripted.shift() ?? new ScriptedWorker(() => undefined), clock).runAsync();
    first.send(TestWorkerMessage.ready(2, 2, 2));
    second.send(TestWorkerMessage.ready(2, 2, 2));
    await first.ending;

    clock.advance(5_000);
    await first.terminating;
    releases[0]?.resolve();
    await once(first, "exit");
    second.send(TestWorkerMessage.methodCompleted(1, 0, SupervisedRun.result("SecondTests")));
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
      const unending = new ScriptedWorker(worker => void holding.promise.then(() => SupervisedRun.completeClass(worker, 0, "PassingFixtureTests")),
        release.promise);
      const scripted = [unending];
      channel.onmessage = (event: MessageEvent): void => holding.resolve(String(event.data));
      const running = new TestRunSupervisor(10_000, [project.testProject], [], SupervisedRun.reporter([]), null, undefined, 2, undefined,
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
    const running = new TestRunSupervisor(SupervisedRun.TIMEOUT_MILLISECONDS, [], [], SupervisedRun.reporter([]), null, undefined, 1,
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
