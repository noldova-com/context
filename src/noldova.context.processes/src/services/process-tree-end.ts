/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { setTimeout } from "node:timers/promises";

import { HashSet, type IReadOnlyList, List } from "@noldova/context.collections";

import { ProcessEndAnswer } from "../enums/process-end-answer.js";
import { ProcessTreeEndException } from "../exceptions/process-tree-end.exception.js";
import type { IProcessIdentity } from "../interfaces/i-process-identity.js";
import type { IProcessMachine } from "../interfaces/i-process-machine.js";
import type { ListedProcess } from "../models/listed-process.js";
import type { ProcessIdentity } from "../models/process-identity.js";
import { ProcessIdentityComparer } from "../models/process-identity-comparer.js";
import type { ProcessSignals } from "../models/process-signals.js";
import type { ProcessTreeEndOptions } from "../models/process-tree-end-options.js";
import { ProcessTreeMembers } from "../models/process-tree-members.js";
import { Resources } from "../resources.js";

export class ProcessTreeEnd {
  private readonly machine: IProcessMachine;
  private readonly root: ProcessIdentity;
  private readonly options: ProcessTreeEndOptions;
  private readonly isRootKept: boolean;
  private readonly deadline: number;
  private readonly members: ProcessTreeMembers;
  private readonly stopped: HashSet<number>;
  private readonly held: HashSet<number>;
  private readonly ended: HashSet<IProcessIdentity>;
  private entries: IReadOnlyList<ListedProcess>;

  public constructor(machine: IProcessMachine, root: ProcessIdentity, options: ProcessTreeEndOptions, isRootKept: boolean) {
    this.machine = machine;
    this.root = root;
    this.options = options;
    this.isRootKept = isRootKept;
    this.deadline = performance.now() + options.limitMilliseconds;
    this.members = new ProcessTreeMembers(root);
    this.stopped = new HashSet<number>();
    this.held = new HashSet<number>();
    this.ended = new HashSet<IProcessIdentity>([], ProcessIdentityComparer.instance);
    this.entries = new List<ListedProcess>();
  }

  public async endAsync(): Promise<IReadOnlyList<ProcessIdentity>> {
    this.entries = await this.machine.listAsync();
    if (this.entries.any(t => t.processId === this.root.processId && t.startTime !== this.root.startTime))
      return new List<ProcessIdentity>();

    this.members.collect(this.entries);
    const { signals } = this.machine.listing;
    return Object.isNull(signals) ? await this.endByListerAsync() : await this.endBySignalsAsync(signals);
  }

  private async endByListerAsync(): Promise<IReadOnlyList<ProcessIdentity>> {
    await this.listAsync();
    if (this.options.graceMilliseconds > 0)
      await this.waitOutGraceAsync();

    return await this.endAllAsync();
  }

  private async endBySignalsAsync(signals: ProcessSignals): Promise<IReadOnlyList<ProcessIdentity>> {
    try {
      await this.freezeAsync(signals);
      if (this.options.graceMilliseconds > 0) {
        for (const entry of this.alive().where(t => this.held.contains(t.processId)))
          this.machine.send(entry.processId, signals.terminate);
        this.resumeStopped(signals);
        await this.waitOutGraceAsync();
        await this.freezeAsync(signals);
      }

      return await this.endAllAsync();
    }
    finally {
      this.resumeStopped(signals);
    }
  }

  private async endAllAsync(): Promise<IReadOnlyList<ProcessIdentity>> {
    for (;;) {
      const alive = this.alive();
      if (!alive.any())
        return this.members.identities.where(t => !this.isKept(t)).toList();

      await this.endRoundAsync(alive.where(t => !this.ended.contains(t)).toList());
      if (performance.now() >= this.deadline)
        throw new ProcessTreeEndException(alive.select(t => t.entry.identity).toList(), this.options.limitMilliseconds);

      await setTimeout(Resources.roundMilliseconds);
      await this.listAsync();
    }
  }

  private async endRoundAsync(pending: IReadOnlyList<ListedProcess>): Promise<void> {
    const { signals } = this.machine.listing;
    if (Object.isNull(signals)) {
      const answers = await this.machine.endAsync(pending);
      for (const [index, entry] of pending.toArray().entries())
        if (answers.get(index) === ProcessEndAnswer.Ended)
          this.ended.add(entry);
      return;
    }

    for (const entry of pending.where(t => this.held.contains(t.processId)))
      if (this.machine.send(entry.processId, signals.kill)) {
        this.ended.add(entry);
        this.stopped.remove(entry.processId);
      }
    this.stop(pending, signals);
  }

  private async freezeAsync(signals: ProcessSignals): Promise<void> {
    for (let round = 0; round < this.machine.listing.freezeRounds && this.alive().any(t => !this.held.contains(t.processId)); round++) {
      this.stop(this.alive(), signals);
      await this.listAsync();
    }
  }

  private stop(entries: IReadOnlyList<ListedProcess>, signals: ProcessSignals): void {
    for (const entry of entries.where(t => !this.held.contains(t.processId)))
      if (this.machine.send(entry.processId, signals.stop))
        this.stopped.add(entry.processId);
  }

  private resumeStopped(signals: ProcessSignals): void {
    for (const processId of this.stopped)
      this.machine.send(processId, signals.resume);
    this.stopped.clear();
    this.held.clear();
  }

  private async waitOutGraceAsync(): Promise<void> {
    const graceEnd = performance.now() + this.options.graceMilliseconds;
    while (this.alive().any() && performance.now() < graceEnd) {
      await setTimeout(Resources.roundMilliseconds);
      await this.listAsync();
    }
  }

  private async listAsync(): Promise<void> {
    this.entries = await this.machine.listAsync();
    this.members.collect(this.entries);
    this.held.clear();
    const { signals } = this.machine.listing;
    if (Object.isNull(signals))
      return;

    for (const entry of this.entries.where(t => this.stopped.contains(t.processId)))
      if (!this.members.has(entry)) {
        this.machine.send(entry.processId, signals.resume);
        this.stopped.remove(entry.processId);
      }
      else if (entry.isStopped)
        this.held.add(entry.processId);
  }

  private alive(): IReadOnlyList<ListedProcess> {
    return this.entries.where(t => !t.entry.isZombie && this.members.has(t) && !this.isKept(t)).toList();
  }

  private isKept(identity: IProcessIdentity): boolean {
    return this.isRootKept && ProcessIdentityComparer.instance.equals(identity, this.root);
  }
}
