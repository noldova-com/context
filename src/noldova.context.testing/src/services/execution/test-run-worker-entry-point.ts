/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { parentPort, workerData } from "node:worker_threads";

import { TestWorkerEndStep } from "../../enums/test-worker-end-step.js";
import { TestWorkerStart } from "../../models/execution/test-worker-start.js";
import { Resources } from "../../resources.js";
import { TestRunWorker } from "./test-run-worker.js";

export class TestRunWorkerEntryPoint {
  public async runAsync(): Promise<void> {
    const start = TestWorkerStart.from(workerData);
    process.once(Resources.exitEvent, () => start.end.mark(TestWorkerEndStep.Emptied));
    await TestRunWorker.forParentPort(parentPort, start).startAsync();
  }
}

await new TestRunWorkerEntryPoint().runAsync();
