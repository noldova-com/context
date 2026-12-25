/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";

import { Enumerable, type IReadOnlyList, List } from "@noldova/context.collections";

import { ProcessEndAnswer } from "../enums/process-end-answer.js";
import { ProcessesException } from "../exceptions/processes.exception.js";
import { ListedProcess } from "../models/listed-process.js";
import type { ProcessListing } from "../models/process-listing.js";
import { Resources } from "../resources.js";

export class ListerProcess {
  private readonly listing: ProcessListing;
  private readonly child: ChildProcessByStdio<Writable, Readable, null>;
  private readonly ended: Promise<never>;
  private readonly onEnded: () => void;
  private answer: PromiseWithResolvers<readonly string[]>;
  private lines: string[];
  private turn: Promise<unknown>;
  private users: number;
  private idleTimer: NodeJS.Timeout | undefined;
  private isEnded: boolean;

  private constructor(child: ChildProcessByStdio<Writable, Readable, null>, listing: ProcessListing, onEnded: () => void) {
    this.listing = listing;
    this.child = child;
    this.answer = Promise.withResolvers<readonly string[]>();
    this.lines = [];
    this.turn = Promise.resolve();
    this.onEnded = onEnded;
    this.users = 0;
    this.idleTimer = undefined;
    this.isEnded = false;
    const exited = once(child, Resources.exitEvent).then(() => delay(Resources.listerOutputMilliseconds, undefined, { ref: false }));
    this.ended = Promise.race([once(child, Resources.closeEvent), exited]).then(() => {
      this.isEnded = true;
      clearTimeout(this.idleTimer);
      child.stdin.destroy();
      child.stdout.destroy();
      onEnded();
      throw new ProcessesException(Resources.formatListerEnded(listing.file));
    });
    this.ended.catch(() => undefined);
    void once(child.stdin, Resources.errorEvent);
    createInterface({ input: child.stdout }).on(Resources.lineEvent, (line: string) => this.receive(line));
  }

  public static async startAsync(listing: ProcessListing, onEnded: () => void): Promise<ListerProcess> {
    const folder = await mkdtemp(join(tmpdir(), Resources.listerFolderPrefix));
    try {
      const script = join(folder, listing.scriptFileName);
      await writeFile(script, listing.script, Resources.textEncoding);
      const child = spawn(listing.file, [...listing.arguments, script],
        { env: { ...process.env, ...Resources.listingEnvironment }, stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
      const lister = new ListerProcess(child, listing, onEnded);
      try {
        await lister.waitReadyAsync();
      }
      catch (exception) {
        lister.stop();
        await Promise.allSettled([lister.ended]);
        throw exception;
      }

      child.unref();
      for (const stream of [child.stdin, child.stdout])
        if (stream instanceof Socket)
          stream.unref();

      return lister;
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: Resources.removalRetries });
    }
  }

  public listAsync(): Promise<IReadOnlyList<ListedProcess>> {
    return this.askAsync(String.empty, t => Enumerable.from(t).select(line => ListedProcess.parse(line))
      .where(process => process.processId !== this.child.pid && process.entry.parentId !== this.child.pid).toList());
  }

  public async endAsync(processes: IReadOnlyList<ListedProcess>): Promise<IReadOnlyList<ProcessEndAnswer>> {
    if (!processes.any())
      return new List<ProcessEndAnswer>();

    const request = processes.select(t => Resources.formatEndRequest(t.processId, t.mark)).toArray().join(Resources.requestSeparator);
    return await this.askAsync(request, t => ListerProcess.readAnswers(t, processes.count()));
  }

  public stop(): void {
    this.child.kill();
  }

  public hold(): void {
    this.users++;
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
  }

  public release(): void {
    this.users--;
    if (this.users === 0 && !this.isEnded)
      this.idleTimer = setTimeout(() => this.endIdle(), this.listing.idleMilliseconds).unref();
  }

  private endIdle(): void {
    this.onEnded();
    this.stop();
  }

  private async waitReadyAsync(): Promise<void> {
    const started = performance.now();
    const late = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => late.resolve(false), this.listing.readyMilliseconds);
    const isReady = await Promise.race([this.waitAsync().then(() => true), late.promise]).finally(() => clearTimeout(timer));
    if (!isReady)
      throw new ProcessesException(Resources.formatListerNotReady(this.listing.file, this.listing.readyMilliseconds, Math.round(performance.now() - started)));
  }

  private askAsync<T>(request: string, read: (lines: readonly string[]) => T): Promise<T> {
    const answered = this.turn.then(async () => {
      this.answer = Promise.withResolvers<readonly string[]>();
      this.child.stdin.write(`${request}${Resources.lineSeparator}`);
      return read(await this.waitAsync());
    });
    this.turn = answered.catch(() => undefined);
    return answered;
  }

  private static readAnswers(lines: readonly string[], count: number): IReadOnlyList<ProcessEndAnswer> {
    const answers = new List<ProcessEndAnswer>(lines.flatMap(line => Object.values(ProcessEndAnswer).filter(t => t === line)));
    if (lines.length !== count || answers.count() !== count)
      throw new ProcessesException(Resources.formatAnswersInvalid(lines, count));

    return answers;
  }

  private waitAsync(): Promise<readonly string[]> {
    return Promise.race([this.answer.promise, this.ended]);
  }

  private receive(line: string): void {
    const text = line.trim();
    if (text.startsWith(Resources.refusedPrefix)) {
      this.answer.reject(new ProcessesException(Resources.formatListerRefused(this.listing.file, text.slice(Resources.refusedPrefix.length))));
      return;
    }

    if (text !== Resources.endLine) {
      this.lines.push(text);
      return;
    }

    const lines = this.lines;
    this.lines = [];
    this.answer.resolve(lines);
  }
}
