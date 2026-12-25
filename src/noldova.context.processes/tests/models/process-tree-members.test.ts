/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type IReadOnlyList, List } from "@noldova/context.collections";
import { ProcessIdentity } from "@noldova/context.processes";
import { ListedProcess } from "@noldova/context.processes/models/listed-process.js";
import { ProcessTreeMembers } from "@noldova/context.processes/models/process-tree-members.js";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

@TestClass
export class ProcessTreeMembersTests {
  @TestMethod
  public collectsEveryProcessStartedUnderAMember(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));

    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "200 100 1 S 20", "300 200 1 S 30", "400 1 1 S 40"));

    Assert.areEqual("100/10 200/20 300/30", ProcessTreeMembersTests.describe(members));
  }

  @TestMethod
  public collectsEveryProcessInTheRootsGroupStartedNoEarlierThanTheRoot(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));

    members.collect(ProcessTreeMembersTests.entries("100 1 100 S 10", "200 1 100 S 20", "300 1 100 S 5"));

    Assert.areEqual("100/10 200/20", ProcessTreeMembersTests.describe(members));
  }

  @TestData("100 1 100 S 30 3")
  @TestData("100 1 100 S 10 3")
  @TestMethod
  public leavesOutTheGroupOfAnotherProcessThatTookTheRootsId(stranger: string): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));
    members.collect(ProcessTreeMembersTests.entries("100 1 100 S 10 1", "200 100 200 S 20 2"));

    members.collect(ProcessTreeMembersTests.entries(stranger, "200 1 200 S 20 2", "300 100 100 S 40 4"));
    members.collect(ProcessTreeMembersTests.entries("200 1 200 S 20 2", "400 1 100 S 50 5"));

    Assert.areEqual("100/10 200/20", ProcessTreeMembersTests.describe(members));
    Assert.isFalse(members.has(ListedProcess.parse(stranger)));
  }

  @TestMethod
  public collectsAProcessStartedUnderAMemberThatTookTheRootsId(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));
    members.collect(ProcessTreeMembersTests.entries("100 1 100 S 10 1", "200 100 200 S 20 2"));

    members.collect(ProcessTreeMembersTests.entries("200 1 200 S 20 2", "100 200 200 S 30 3"));

    Assert.areEqual("100/10 200/20 100/30", ProcessTreeMembersTests.describe(members));
  }

  @TestMethod
  public leavesOutAProcessStartedBeforeTheMemberWithItsParentsId(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));

    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "200 100 1 S 5"));

    Assert.areEqual("100/10", ProcessTreeMembersTests.describe(members));
  }

  @TestMethod
  public leavesOutAChildOfANewerProcessHoldingAGoneMembersId(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));
    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "200 100 1 S 20"));

    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "200 1 1 S 40", "300 200 1 S 50"));

    Assert.areEqual("100/10 200/20", ProcessTreeMembersTests.describe(members));
  }

  @TestMethod
  public keepsAChildStartedBeforeAGoneMembersIdWasTakenAgain(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));
    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "200 100 1 S 20"));

    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "300 200 1 S 30", "200 1 1 S 40"));

    Assert.areEqual("100/10 200/20 300/30", ProcessTreeMembersTests.describe(members));
  }

  @TestMethod
  public tellsAMemberFromALaterProcessHoldingItsId(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));
    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10", "200 100 1 S 20"));

    Assert.isTrue(members.has(ListedProcess.parse("200 100 1 S 20")));
    Assert.isFalse(members.has(ListedProcess.parse("200 1 1 S 40")));
  }

  @TestMethod
  public tellsAMemberFromAnotherProcessWithItsIdStartedInTheSameSecond(): void {
    const members = new ProcessTreeMembers(new ProcessIdentity(100, 10));
    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10 1", "200 100 1 S 20 2"));

    members.collect(ProcessTreeMembersTests.entries("100 1 1 S 10 1", "200 1 1 S 20 3", "300 200 1 S 30 4"));

    Assert.isTrue(members.has(ListedProcess.parse("200 100 1 T 20 2")));
    Assert.isFalse(members.has(ListedProcess.parse("200 1 1 S 20 3")));
    Assert.areEqual("100/10 200/20", ProcessTreeMembersTests.describe(members));
  }

  private static entries(...lines: readonly string[]): IReadOnlyList<ListedProcess> {
    return new List(lines.map(t => ListedProcess.parse(t)));
  }

  private static describe(members: ProcessTreeMembers): string {
    return members.identities.select(t => `${t.processId}/${t.startTime}`).toArray().join(" ");
  }
}
