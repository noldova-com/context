/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AsyncResource } from "node:async_hooks";

import { Assert } from "@noldova/context.testing";

import type { FakeClock } from "./fake-clock.fixture.js";

export class ExecutionFixture {
  private static readonly OUTSIDE_TEST_EXECUTION: AsyncResource = new AsyncResource("outside-test-execution");

  private counter = 0;

  public increments(): void {
    this.counter++;
    Assert.areEqual(1, this.counter);
  }

  public incrementsAgain(): void {
    this.counter++;
    Assert.areEqual(1, this.counter);
  }

  public receivesData(value: string, expectedLength: number): void {
    this.counter++;
    Assert.areEqual(1, this.counter);
    Assert.areEqual(expectedLength, value.length);
  }

  public recordsExecution(events: string[], name: string): void {
    events.push(`run:${name}`);
  }

  public async receivesDataAsync(value: string): Promise<void> {
    await Promise.resolve();
    Assert.areEqual("async", value);
  }

  public failsOnAssertion(): void {
    Assert.areEqual(1, 2);
  }

  public throwsAnError(): void {
    throw new Error("boom");
  }

  public async resolvesLaterAsync(): Promise<void> {
    await new Promise<void>(t => {
      setImmediate(t);
    });
  }

  public async resolvesWithAsync(settled: Promise<void>): Promise<void> {
    await settled;
  }

  public async rejectsAsync(): Promise<void> {
    throw new Error("rejected");
  }

  public leavesAStrayRejection(): void {
    void Promise.reject(new Error("stray"));
  }

  public leavesALateRejection(): void {
    void ExecutionFixture.rejectAfterTurnsAsync(3, new Error("late"));
  }

  public leavesAStrayThrow(): void {
    setImmediate(() => {
      throw new Error("stray");
    });
  }

  public leavesALateThrow(): void {
    ExecutionFixture.throwAfterTurns(3, new Error("late"));
  }

  public async waitsSeveralTurnsAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn++)
      await new Promise<void>(t => setImmediate(t));
  }

  public async hangsAsync(): Promise<void> {
    await new Promise<void>(() => { });
  }

  public blocks(clock: FakeClock, milliseconds: number): void {
    clock.block(milliseconds);
  }

  public async blocksBetweenSettledPromisesAsync(clock: FakeClock, milliseconds: number): Promise<void> {
    await Promise.resolve();
    clock.block(milliseconds);
    await Promise.resolve();
  }

  public blocksAndThrows(clock: FakeClock, milliseconds: number): void {
    clock.block(milliseconds);
    throw new Error("own");
  }

  public blocksAndLeavesAStrayRejection(clock: FakeClock, milliseconds: number): void {
    clock.block(milliseconds);
    void Promise.reject(new Error("stray"));
  }

  public emitUnhandledRejectionOutsideTestExecution(reason: unknown): void {
    ExecutionFixture.OUTSIDE_TEST_EXECUTION.runInAsyncScope(() => process.emit("unhandledRejection", reason, Promise.resolve()));
  }

  public emitUncaughtExceptionOutsideTestExecution(error: Error): void {
    ExecutionFixture.OUTSIDE_TEST_EXECUTION.runInAsyncScope(() => process.emit("uncaughtException", error));
  }

  public throwsAndRejects(): void {
    void Promise.reject(new Error("stray"));
    throw new Error("primary");
  }

  private static throwAfterTurns(turns: number, reason: Error): void {
    setImmediate(() => {
      if (turns > 1) {
        ExecutionFixture.throwAfterTurns(turns - 1, reason);
        return;
      }

      throw reason;
    });
  }

  private static async rejectAfterTurnsAsync(turns: number, reason: Error): Promise<void> {
    for (let turn = 0; turn < turns; turn++)
      await new Promise<void>(t => setImmediate(t));

    throw reason;
  }
}
