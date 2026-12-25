/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BroadcastChannel } from "node:worker_threads";

import { TestClass, TestMethod } from "@noldova/context.testing";

@TestClass
export class WaitingFixtureTests {
  public static readonly CHANNEL_NAME: string = "waiting-fixture";
  private static readonly CHILD_SCRIPT: string = "process.stdin.resume();";

  @TestMethod
  public async holdsAFolderAndAChildProcessUntilItIsToldToGoOnAsync(): Promise<void> {
    const directory = await mkdtemp(join(tmpdir(), "waiting-"));
    const child = spawn(process.execPath, ["--eval", WaitingFixtureTests.CHILD_SCRIPT],
      { env: { ...process.env, NODE_V8_COVERAGE: "" }, stdio: ["pipe", "ignore", "ignore"] });
    const channel = new BroadcastChannel(WaitingFixtureTests.CHANNEL_NAME);
    try {
      await new Promise<void>(resolve => {
        channel.onmessage = (): void => resolve();
        channel.postMessage(directory);
      });
    }
    finally {
      channel.close();
      const closed = once(child, "close");
      child.stdin.end();
      await closed;
      await rm(directory, { recursive: true });
    }
  }
}
