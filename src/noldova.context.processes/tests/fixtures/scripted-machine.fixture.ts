/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type IReadOnlyList, List } from "@noldova/context.collections";
import { ProcessesException } from "@noldova/context.processes";
import type { ProcessEndAnswer } from "@noldova/context.processes/enums/process-end-answer.js";
import type { IProcessMachine } from "@noldova/context.processes/interfaces/i-process-machine.js";
import { ListedProcess } from "@noldova/context.processes/models/listed-process.js";
import { ProcessListing } from "@noldova/context.processes/models/process-listing.js";
import { ProcessSignals } from "@noldova/context.processes/models/process-signals.js";

export class ScriptedMachine implements IProcessMachine {
  private static readonly FREEZE_ROUNDS: number = 2;
  private static readonly SEPARATOR: string = ", ";
  public readonly listing: ProcessListing;
  private readonly listings: (readonly string[])[];
  private readonly answers: (readonly ProcessEndAnswer[])[];
  private readonly refused: string[];
  private readonly done: string[];

  private constructor(signals: ProcessSignals | null, listings: readonly (readonly string[])[], answers: readonly (readonly ProcessEndAnswer[])[],
    refused: readonly string[]) {
    this.listing = new ProcessListing(String.empty, [], String.empty, String.empty, signals, ScriptedMachine.FREEZE_ROUNDS, 0, 0);
    this.listings = [...listings];
    this.answers = [...answers];
    this.refused = [...refused];
    this.done = [];
  }

  public get log(): string {
    return this.done.join(ScriptedMachine.SEPARATOR);
  }

  public static withSignals(listings: readonly (readonly string[])[], refused: readonly string[] = []): ScriptedMachine {
    return new ScriptedMachine(new ProcessSignals("SIGSTOP", "SIGCONT", "SIGTERM", "SIGKILL"), listings, [], refused);
  }

  public static withAnswers(listings: readonly (readonly string[])[], answers: readonly (readonly ProcessEndAnswer[])[]): ScriptedMachine {
    return new ScriptedMachine(null, listings, answers, []);
  }

  public listAsync(): Promise<IReadOnlyList<ListedProcess>> {
    const lines = this.listings.shift();
    this.done.push("list");
    if (Object.isUndefined(lines))
      return Promise.reject(new ProcessesException("No listing is left."));

    return Promise.resolve(new List(lines.map(t => ListedProcess.parse(t))));
  }

  public endAsync(processes: IReadOnlyList<ListedProcess>): Promise<IReadOnlyList<ProcessEndAnswer>> {
    this.done.push(`end ${processes.select(t => `${t.processId}:${t.mark}`).toArray().join(" ")}`);
    return Promise.resolve(new List(this.answers.shift()));
  }

  public send(processId: number, signal: NodeJS.Signals): boolean {
    const sent = `${signal} ${processId}`;
    this.done.push(sent);
    const index = this.refused.indexOf(sent);
    if (index < 0)
      return true;

    this.refused.splice(index, 1);
    return false;
  }
}
