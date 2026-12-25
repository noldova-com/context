/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IReadOnlyList } from "@noldova/context.collections";

import type { ProcessIdentity } from "../models/process-identity.js";
import { ProcessTreeEndOptions } from "../models/process-tree-end-options.js";
import { ProcessLister } from "./process-lister.js";
import { ProcessTreeEnd } from "./process-tree-end.js";

export class ProcessTree {
  public static endAsync(root: ProcessIdentity, options: ProcessTreeEndOptions = new ProcessTreeEndOptions()): Promise<IReadOnlyList<ProcessIdentity>> {
    return ProcessTree.endMembersAsync(root, options, false);
  }

  public static endDescendantsAsync(root: ProcessIdentity, options: ProcessTreeEndOptions = new ProcessTreeEndOptions()): Promise<IReadOnlyList<ProcessIdentity>> {
    return ProcessTree.endMembersAsync(root, options, true);
  }

  private static endMembersAsync(root: ProcessIdentity, options: ProcessTreeEndOptions, isRootKept: boolean): Promise<IReadOnlyList<ProcessIdentity>> {
    return ProcessLister.useAsync(options.limitMilliseconds, t => new ProcessTreeEnd(t, root, options, isRootKept).endAsync());
  }
}
