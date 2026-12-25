/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Dictionary, type Enumerable, type IReadOnlyList } from "@noldova/context.collections";

import type { IProcessIdentity } from "../interfaces/i-process-identity.js";
import type { ListedProcess } from "./listed-process.js";
import type { ProcessIdentity } from "./process-identity.js";
import { ProcessIdentityComparer } from "./process-identity-comparer.js";

export class ProcessTreeMembers {
  private readonly root: ProcessIdentity;
  private readonly members: Dictionary<IProcessIdentity, ProcessIdentity>;
  private readonly listed: Dictionary<IProcessIdentity, ListedProcess>;
  private isGroupLost: boolean;

  public constructor(root: ProcessIdentity) {
    this.root = root;
    this.members = new Dictionary<IProcessIdentity, ProcessIdentity>([], ProcessIdentityComparer.instance);
    this.members.set(root, root);
    this.listed = new Dictionary<IProcessIdentity, ListedProcess>([], ProcessIdentityComparer.instance);
    this.isGroupLost = false;
  }

  public get identities(): Enumerable<ProcessIdentity> {
    return this.members.values();
  }

  public has(listed: ListedProcess): boolean {
    return this.listed.tryGet(listed)?.isSame(listed) === true;
  }

  public collect(entries: IReadOnlyList<ListedProcess>): void {
    this.isGroupLost ||= entries.any(t => t.processId === this.root.processId && !this.isRoot(t));
    for (const listed of entries.orderBy(t => t.startTime))
      if (!this.listed.containsKey(listed) && (this.members.containsKey(listed) || this.belongs(listed, entries))) {
        this.members.set(listed, listed.entry.identity);
        this.listed.set(listed, listed);
      }
  }

  private belongs(listed: ListedProcess, entries: IReadOnlyList<ListedProcess>): boolean {
    return !this.isGroupLost && listed.entry.groupId === this.root.processId && listed.startTime >= this.root.startTime ||
      this.members.values().any(t => t.processId === listed.entry.parentId && t.startTime <= listed.startTime && !this.isReused(t, listed, entries));
  }

  private isRoot(listed: ListedProcess): boolean {
    return listed.startTime === this.root.startTime && this.listed.tryGet(listed)?.isSame(listed) !== false;
  }

  private isReused(member: ProcessIdentity, listed: ListedProcess, entries: IReadOnlyList<ListedProcess>): boolean {
    return entries.any(t => t.processId === member.processId && t.startTime <= listed.startTime &&
      (t.startTime > member.startTime || this.listed.tryGet(t)?.isSame(t) === false));
  }
}
