/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IReadOnlyList } from "@noldova/context.collections";

import type { ProcessEndAnswer } from "../enums/process-end-answer.js";
import type { ListedProcess } from "../models/listed-process.js";
import type { ProcessListing } from "../models/process-listing.js";

export interface IProcessMachine {
  readonly listing: ProcessListing;

  listAsync(): Promise<IReadOnlyList<ListedProcess>>;

  endAsync(processes: IReadOnlyList<ListedProcess>): Promise<IReadOnlyList<ProcessEndAnswer>>;

  send(processId: number, signal: NodeJS.Signals): boolean;
}
