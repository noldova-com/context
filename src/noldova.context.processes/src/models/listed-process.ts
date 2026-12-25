/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ProcessesException } from "../exceptions/processes.exception.js";
import type { IProcessIdentity } from "../interfaces/i-process-identity.js";
import { Resources } from "../resources.js";
import { ProcessEntry } from "./process-entry.js";

export class ListedProcess implements IProcessIdentity {
  public readonly entry: ProcessEntry;
  public readonly isStopped: boolean;
  public readonly mark: string;

  public constructor(entry: ProcessEntry, isStopped: boolean, mark: string) {
    this.entry = entry;
    this.isStopped = isStopped;
    this.mark = mark;
  }

  public get processId(): number {
    return this.entry.processId;
  }

  public get startTime(): number {
    return this.entry.startTime;
  }

  public isSame(other: ListedProcess): boolean {
    return this.processId === other.processId && this.startTime === other.startTime &&
      (this.mark === other.mark || String.isNullOrEmpty(this.mark) || String.isNullOrEmpty(other.mark));
  }

  public static parse(line: string): ListedProcess {
    const fields = Resources.entryPattern.exec(line)?.groups;
    if (Object.isUndefined(fields))
      throw new ProcessesException(Resources.formatEntryInvalid(line));

    const groupId = String(fields[Resources.groupIdGroup]);
    const state = String(fields[Resources.stateGroup]);
    const entry = new ProcessEntry(Number(fields[Resources.processIdGroup]), Number(fields[Resources.parentIdGroup]),
      groupId === Resources.noGroup ? null : Number(groupId), state.startsWith(Resources.zombieState), Number(fields[Resources.startTimeGroup]));
    return new ListedProcess(entry, Resources.stoppedPattern.test(state), String(fields[Resources.markGroup]));
  }
}
