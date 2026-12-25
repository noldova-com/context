/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, AssertFailedException, TestClass, TestMethod } from "@noldova/context.testing";

class FailingCleanUp {
  private readonly name: string;
  private readonly cause: Error | undefined;

  public constructor(name: string, cause?: Error) {
    this.name = name;
    this.cause = cause;
  }

  public [Symbol.dispose](): void {
    throw new Error(`Sample clean-up ${this.name}.`, { cause: this.cause });
  }

  public [Symbol.asyncDispose](): Promise<void> {
    return Promise.reject(new AssertFailedException(`Sample clean-up ${this.name}.`, "ended", "running"));
  }
}

@TestClass
export class FailingCleanUpFixtureTests {
  @TestMethod
  public async failsAnAssertionAndACleanUpAsync(): Promise<void> {
    await using _ = new FailingCleanUp("one");

    Assert.areEqual(1, 2);
  }

  @TestMethod
  public async failsAnAssertionAndTwoCleanUpsAsync(): Promise<void> {
    await using _ = new FailingCleanUp("last");
    using __ = new FailingCleanUp("first");

    Assert.areEqual(1, 2);
  }

  @TestMethod
  public throwsAnErrorAndFailsACleanUp(): void {
    using _ = new FailingCleanUp("one");

    throw new RangeError("Sample out of range.");
  }

  @TestMethod
  public throwsAnErrorAndFailsTwoCleanUps(): void {
    using _ = new FailingCleanUp("last");
    using __ = new FailingCleanUp("first");

    throw new RangeError("Sample out of range.");
  }

  @TestMethod
  public throwsAnErrorAndFailsACleanUpForTheSameCause(): void {
    const cause = new Error("Sample connection lost.");
    using _ = new FailingCleanUp("one", cause);

    throw new RangeError("Sample out of range.", { cause });
  }
}
