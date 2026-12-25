/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import "@noldova/context.core";

import { TestWorkerEndStep } from "../../enums/test-worker-end-step.js";
import { TestingException } from "../../exceptions/testing.exception.js";
import { Resources } from "../../resources.js";

// The steps of a worker's end, in memory both threads see, so the run can read how far a worker came that no longer answers.
export class TestWorkerEnd {
  private static readonly STEPS: readonly TestWorkerEndStep[] = [TestWorkerEndStep.Told, TestWorkerEndStep.Heard, TestWorkerEndStep.Emptied];
  private static readonly TIMES_LENGTH: number = TestWorkerEnd.STEPS.length * BigInt64Array.BYTES_PER_ELEMENT;

  public readonly memory: SharedArrayBuffer;
  private readonly times: BigInt64Array;
  private readonly text: Uint8Array;

  public constructor(memory: SharedArrayBuffer = new SharedArrayBuffer(TestWorkerEnd.TIMES_LENGTH + Resources.testWorkerEndTextLength)) {
    this.memory = memory;
    this.times = new BigInt64Array(memory, 0, TestWorkerEnd.STEPS.length);
    this.text = new Uint8Array(memory, TestWorkerEnd.TIMES_LENGTH);
  }

  public static from(value: unknown): TestWorkerEnd {
    if (!(value instanceof SharedArrayBuffer) || value.byteLength !== TestWorkerEnd.TIMES_LENGTH + Resources.testWorkerEndTextLength)
      throw new TestingException(Resources.testWorkerDataInvalid);

    return new TestWorkerEnd(value);
  }

  // The names of what still kept the worker's event loop busy when it was asked, or an empty text.
  public get openResources(): string {
    const written = Uint8Array.from(this.text);
    return new TextDecoder().decode(written.subarray(0, written.indexOf(0)));
  }

  public set openResources(names: string) {
    new TextEncoder().encodeInto(names, this.text.subarray(0, -1));
  }

  public mark(step: TestWorkerEndStep, at: bigint = process.hrtime.bigint()): void {
    Atomics.store(this.times, TestWorkerEnd.STEPS.indexOf(step), at);
  }

  // The milliseconds from the worker being told to end to that step, or to that time, or null while it hasn't come.
  public millisecondsTo(step: TestWorkerEndStep): number | null {
    const at = this.read(step);
    return at === 0n ? null : this.millisecondsUntil(at);
  }

  public millisecondsUntil(at: bigint): number {
    return Math.round(Number(at - this.read(TestWorkerEndStep.Told)) / Resources.nanosecondsPerMillisecond);
  }

  private read(step: TestWorkerEndStep): bigint {
    return Atomics.load(this.times, TestWorkerEnd.STEPS.indexOf(step));
  }
}
