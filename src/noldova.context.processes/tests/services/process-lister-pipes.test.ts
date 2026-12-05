/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

@TestClass
export class ProcessListerPipeTests {
  private static readonly WINDOWS_PLATFORM: string = "win32";
  private static readonly FOLDER_PREFIX: string = "context-lister-pipes-";
  private static readonly READY_MILLISECONDS: number = 10_000;
  private static readonly SHORT_IDLE_MILLISECONDS: number = 50;
  private static readonly LISTER_SCRIPT: string = "console.log(\"end\"); require(\"node:readline\").createInterface({ input: process.stdin })" +
    ".on(\"line\", () => { console.log(process.ppid + \" 1 0 R 1\"); console.log(\"end\"); });";
  private static readonly RACE_LISTER_STARTS: number = 20;
  private static readonly RACE_CLOSE_LIMIT_MILLISECONDS: number = 15_000;
  private static readonly RACE_WIDTH: number = 8;
  private static readonly COVERAGE_VARIABLE: string = "NODE_V8_COVERAGE";
  private static readonly RACE_SCRIPT: string = `
    const { spawn } = require("node:child_process");
    const { once } = require("node:events");
    const { writeFileSync } = require("node:fs");
    const { Worker } = require("node:worker_threads");
    const settings = JSON.parse(process.argv[1]);
    const worker = new Worker(\`
      const { parentPort, workerData } = require("node:worker_threads");
      (async () => {
        const { ProcessLister } = await import(workerData.lister);
        const { ProcessListing } = await import(workerData.listing);
        const { ProcessSignals } = await import(workerData.signals);
        const { Dictionary, KeyValuePair } = await import(workerData.collections);
        const signals = new ProcessSignals("SIGSTOP", "SIGCONT", "SIGTERM", "SIGKILL");
        for (let start = 0; start < workerData.starts; start++) {
          const listing = new ProcessListing(process.execPath, [], "list-processes.cjs", workerData.script, signals, 1, workerData.ready, workerData.idle);
          await ProcessLister.useAsync(10000, t => t.listAsync(), new Dictionary([new KeyValuePair(process.platform, listing)]));
        }
        parentPort.postMessage("started");
        parentPort.once("message", () => undefined);
      })();
    \`, { eval: true, workerData: settings });
    (async () => {
      let failure = "";
      let isStarted = false;
      const started = new Promise(resolve => {
        worker.once("message", resolve);
        worker.once("error", error => { failure = String(error); resolve(); });
        worker.once("exit", () => { failure = failure || "The worker ended before its listers started."; resolve(); });
      }).then(() => { isStarted = true; });
      const running = new Set();
      const closes = [];
      while (!isStarted) {
        const child = spawn("cmd.exe", ["/d", "/c", "exit 0"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
        child.stdout.resume();
        let timer;
        closes.push(Promise.race([once(child, "close").then(() => true), new Promise(resolve => { timer = setTimeout(resolve, settings.limit, false); })])
          .finally(() => { clearTimeout(timer); child.stdout.destroy(); }));
        const exited = once(child, "exit").then(() => running.delete(exited));
        running.add(exited);
        await (running.size >= settings.width ? Promise.race(running) : new Promise(resolve => setImmediate(resolve)));
      }
      await started;
      const isClosed = await Promise.all(closes);
      writeFileSync(settings.result, JSON.stringify({ failure, children: isClosed.length, open: isClosed.filter(t => !t).length }));
      process.exit(0);
    })();
  `;

  @TestMethod
  public async releasesThePipesItsListerInheritedFromAnotherThreadOnWindowsAsync(): Promise<void> {
    if (process.platform !== ProcessListerPipeTests.WINDOWS_PLATFORM)
      return;

    const folder = await mkdtemp(join(tmpdir(), ProcessListerPipeTests.FOLDER_PREFIX));
    try {
      const resultFile = join(folder, "result.json");
      const environment = { ...process.env };
      delete environment[ProcessListerPipeTests.COVERAGE_VARIABLE];
      const settings = JSON.stringify({
        lister: import.meta.resolve("@noldova/context.processes/services/process-lister.js"),
        listing: import.meta.resolve("@noldova/context.processes/models/process-listing.js"),
        signals: import.meta.resolve("@noldova/context.processes/models/process-signals.js"),
        collections: import.meta.resolve("@noldova/context.collections"),
        script: ProcessListerPipeTests.LISTER_SCRIPT,
        starts: ProcessListerPipeTests.RACE_LISTER_STARTS,
        ready: ProcessListerPipeTests.READY_MILLISECONDS,
        idle: ProcessListerPipeTests.SHORT_IDLE_MILLISECONDS,
        width: ProcessListerPipeTests.RACE_WIDTH,
        limit: ProcessListerPipeTests.RACE_CLOSE_LIMIT_MILLISECONDS,
        result: resultFile
      });
      const race = spawn(process.execPath, ["--eval", ProcessListerPipeTests.RACE_SCRIPT, settings], { env: environment, stdio: "ignore", windowsHide: true });

      const [exitCode] = await once(race, "exit");
      const result = JSON.parse(await readFile(resultFile, "utf8"));

      Assert.areEqual(0, exitCode);
      Assert.areEqual("", result.failure);
      Assert.areEqual(0, result.open, `Short children whose pipes were still open ${ProcessListerPipeTests.RACE_CLOSE_LIMIT_MILLISECONDS} ms after they ended, ` +
        `of ${result.children}. Without the lister's idle end, ${ProcessListerPipeTests.RACE_LISTER_STARTS} starts beside ${ProcessListerPipeTests.RACE_WIDTH} short ` +
        "children at a time left 9 to 15 children's pipes open in each of 6 probe runs, so a run without it misses them all well under once in 10,000 runs.");
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
