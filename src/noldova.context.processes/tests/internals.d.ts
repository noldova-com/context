/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

declare module "@noldova/context.processes/models/process-signals.js" {
  export class ProcessSignals {
    public readonly stop: NodeJS.Signals;
    public readonly resume: NodeJS.Signals;
    public readonly terminate: NodeJS.Signals;
    public readonly kill: NodeJS.Signals;

    public constructor(stop: NodeJS.Signals, resume: NodeJS.Signals, terminate: NodeJS.Signals, kill: NodeJS.Signals);
  }
}

declare module "@noldova/context.processes/models/process-listing.js" {
  import type { ProcessSignals } from "@noldova/context.processes/models/process-signals.js";

  export class ProcessListing {
    public readonly file: string;
    public readonly arguments: readonly string[];
    public readonly scriptFileName: string;
    public readonly script: string;
    public readonly signals: ProcessSignals | null;
    public readonly freezeRounds: number;
    public readonly readyMilliseconds: number;
    public readonly idleMilliseconds: number;

    public constructor(file: string, arguments_: readonly string[], scriptFileName: string, script: string, signals: ProcessSignals | null,
      freezeRounds: number, readyMilliseconds: number, idleMilliseconds: number);
  }
}

declare module "@noldova/context.processes/resources.js" {
  import type { IReadOnlyDictionary } from "@noldova/context.collections";
  import type { ProcessListing } from "@noldova/context.processes/models/process-listing.js";

  export class Resources {
    public static readonly listings: IReadOnlyDictionary<string, ProcessListing>;
  }
}

declare module "@noldova/context.processes/models/process-entry.js" {
  import type { ProcessIdentity } from "@noldova/context.processes";

  export class ProcessEntry {
    public readonly processId: number;
    public readonly parentId: number;
    public readonly groupId: number | null;
    public readonly isZombie: boolean;
    public readonly startTime: number;
    public readonly identity: ProcessIdentity;

    public constructor(processId: number, parentId: number, groupId: number | null, isZombie: boolean, startTime: number);
  }
}

declare module "@noldova/context.processes/enums/process-end-answer.js" {
  export enum ProcessEndAnswer {
    Ended = "ended",
    Other = "other",
    Gone = "gone",
    Refused = "refused",
  }
}

declare module "@noldova/context.processes/models/listed-process.js" {
  import type { ProcessEntry } from "@noldova/context.processes/models/process-entry.js";

  export class ListedProcess {
    public readonly entry: ProcessEntry;
    public readonly isStopped: boolean;
    public readonly mark: string;
    public readonly processId: number;
    public readonly startTime: number;

    public constructor(entry: ProcessEntry, isStopped: boolean, mark: string);

    public isSame(other: ListedProcess): boolean;

    public static parse(line: string): ListedProcess;
  }
}

declare module "@noldova/context.processes/interfaces/i-process-machine.js" {
  import type { IReadOnlyList } from "@noldova/context.collections";
  import type { ProcessEndAnswer } from "@noldova/context.processes/enums/process-end-answer.js";
  import type { ListedProcess } from "@noldova/context.processes/models/listed-process.js";
  import type { ProcessListing } from "@noldova/context.processes/models/process-listing.js";

  export interface IProcessMachine {
    readonly listing: ProcessListing;

    listAsync(): Promise<IReadOnlyList<ListedProcess>>;

    endAsync(processes: IReadOnlyList<ListedProcess>): Promise<IReadOnlyList<ProcessEndAnswer>>;

    send(processId: number, signal: NodeJS.Signals): boolean;
  }
}

declare module "@noldova/context.processes/services/process-tree-end.js" {
  import type { IReadOnlyList } from "@noldova/context.collections";
  import type { ProcessIdentity, ProcessTreeEndOptions } from "@noldova/context.processes";
  import type { IProcessMachine } from "@noldova/context.processes/interfaces/i-process-machine.js";

  export class ProcessTreeEnd {
    public constructor(machine: IProcessMachine, root: ProcessIdentity, options: ProcessTreeEndOptions, isRootKept: boolean);

    public endAsync(): Promise<IReadOnlyList<ProcessIdentity>>;
  }
}

declare module "@noldova/context.processes/models/process-tree-members.js" {
  import type { Enumerable, IReadOnlyList } from "@noldova/context.collections";
  import type { ProcessIdentity } from "@noldova/context.processes";
  import type { ListedProcess } from "@noldova/context.processes/models/listed-process.js";

  export class ProcessTreeMembers {
    public readonly identities: Enumerable<ProcessIdentity>;

    public constructor(root: ProcessIdentity);

    public has(entry: ListedProcess): boolean;

    public collect(entries: IReadOnlyList<ListedProcess>): void;
  }
}

declare module "@noldova/context.processes/services/process-lister.js" {
  import type { IReadOnlyDictionary, IReadOnlyList } from "@noldova/context.collections";
  import type { ProcessEndAnswer } from "@noldova/context.processes/enums/process-end-answer.js";
  import type { IProcessMachine } from "@noldova/context.processes/interfaces/i-process-machine.js";
  import type { ListedProcess } from "@noldova/context.processes/models/listed-process.js";
  import type { ProcessListing } from "@noldova/context.processes/models/process-listing.js";

  export class ProcessLister implements IProcessMachine {
    public readonly listing: ProcessListing;

    public static useAsync<T>(limitMilliseconds: number, action: (lister: ProcessLister) => Promise<T>, listings?: IReadOnlyDictionary<string, ProcessListing>): Promise<T>;

    public listAsync(): Promise<IReadOnlyList<ListedProcess>>;

    public endAsync(processes: IReadOnlyList<ListedProcess>): Promise<IReadOnlyList<ProcessEndAnswer>>;

    public send(processId: number, signal: NodeJS.Signals): boolean;
  }
}
