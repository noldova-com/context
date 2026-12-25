/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, AssertFailedException, TestClass, TestData, TestingException, TestMethod, TestTimeoutException } from "@noldova/context.testing";
import { TestWorkerText } from "@noldova/context.testing/models/execution/test-worker-text.js";
import { TestWorkerValue } from "@noldova/context.testing/models/execution/test-worker-value.js";

@TestClass
export class TestWorkerValueTests {
  @TestData("text")
  @TestData(-0)
  @TestData(true)
  @TestData(10n)
  @TestData(null)
  @TestData(undefined)
  @TestMethod
  public keepsAPlainValue(value: unknown): void {
    Assert.areEqual(value, TestWorkerValueTests.cross(value));
  }

  @TestMethod
  public printsAnyOtherValueAsItPrinted(): void {
    const crossed = TestWorkerValueTests.cross({ toString: (): string => "sample value" });

    Assert.isInstanceOf(crossed, TestWorkerText);
    Assert.areEqual("sample value", String(crossed));
    Assert.areEqual("Symbol(sample)", String(TestWorkerValueTests.cross(Symbol("sample"))));
  }

  @TestMethod
  public printsAValueThatCannotPrintAsUnprintable(): void {
    Assert.areEqual("<unprintable value>", String(TestWorkerValueTests.cross(Object.create(null))));
  }

  @TestMethod
  public rebuildsAnAssertionFailureWithItsValues(): void {
    const failure = new AssertFailedException("Sample failed.", 1, { toString: (): string => "two" });

    const crossed = TestWorkerValueTests.cross(failure);

    Assert.isInstanceOf(crossed, AssertFailedException);
    Assert.areEqual("AssertFailedException", crossed.name);
    Assert.areEqual("Sample failed.", crossed.message);
    Assert.areEqual(failure.stack, crossed.stack);
    Assert.areEqual(1, crossed.expected);
    Assert.areEqual("two", String(crossed.actual));
  }

  @TestMethod
  public rebuildsATimeout(): void {
    const timeout = new TestTimeoutException(250);

    const crossed = TestWorkerValueTests.cross(timeout);

    Assert.isInstanceOf(crossed, TestTimeoutException);
    Assert.areEqual(250, crossed.timeoutMilliseconds);
    Assert.areEqual(timeout.message, crossed.message);
    Assert.areEqual(timeout.stack, crossed.stack);
  }

  @TestMethod
  public rebuildsAnyOtherErrorWithItsNameMessageAndStack(): void {
    const error = new RangeError("Sample out of range.");

    const crossed = TestWorkerValueTests.cross(error);

    Assert.isInstanceOf(crossed, Error);
    Assert.isFalse(crossed instanceof RangeError);
    Assert.areEqual("RangeError", crossed.name);
    Assert.areEqual("Sample out of range.", crossed.message);
    Assert.areEqual(error.stack, crossed.stack);
  }

  @TestMethod
  public rebuildsEachCauseOfAnError(): void {
    const middle = new TypeError("Sample middle.", { cause: "sample root" });
    const error = new RangeError("Sample outer.", { cause: middle });

    const crossed = TestWorkerValueTests.cross(error);

    Assert.isInstanceOf(crossed, Error);
    Assert.isInstanceOf(crossed.cause, Error);
    Assert.areEqual("TypeError", crossed.cause.name);
    Assert.areEqual("Sample middle.", crossed.cause.message);
    Assert.areEqual(middle.stack, crossed.cause.stack);
    Assert.areEqual("sample root", crossed.cause.cause);
  }

  @TestMethod
  public dropsACauseThatLeadsBackToAnErrorOfTheChain(): void {
    const first = new Error("Sample first.");
    const second = new Error("Sample second.", { cause: first });
    Object.defineProperty(first, "cause", { value: second });

    const crossed = TestWorkerValueTests.cross(first);

    Assert.isInstanceOf(crossed, Error);
    Assert.isInstanceOf(crossed.cause, Error);
    Assert.areEqual("Sample second.", crossed.cause.message);
    Assert.isUndefined(crossed.cause.cause);
  }

  @TestMethod
  public rebuildsTheErrorsOfFailedCleanUpsAndTheOneTheyHid(): void {
    const own = new AssertFailedException("Sample own.", 1, 2);
    const first = new RangeError("Sample first.", { cause: "sample root" });
    const inner = new SuppressedError(first, own, "Sample inner.");

    const crossed = TestWorkerValueTests.cross(new SuppressedError("sample second", inner, "Sample outer."));

    Assert.isInstanceOf(crossed, SuppressedError);
    Assert.areEqual("Sample outer.", crossed.message);
    Assert.areEqual("sample second", crossed.error);
    Assert.isInstanceOf(crossed.suppressed, SuppressedError);
    Assert.isInstanceOf(crossed.suppressed.error, Error);
    Assert.areEqual("RangeError", crossed.suppressed.error.name);
    Assert.areEqual(first.stack, crossed.suppressed.error.stack);
    Assert.areEqual("sample root", crossed.suppressed.error.cause);
    Assert.isInstanceOf(crossed.suppressed.suppressed, AssertFailedException);
    Assert.areEqual(1, crossed.suppressed.suppressed.expected);
    Assert.areEqual(2, crossed.suppressed.suppressed.actual);
  }

  @TestMethod
  public printsAHiddenErrorThatLeadsBackToItsOwn(): void {
    const error = new SuppressedError("sample clean-up", undefined, "Sample again.");
    Object.defineProperty(error, "suppressed", { value: error });

    const crossed = TestWorkerValueTests.cross(error);

    Assert.isInstanceOf(crossed, SuppressedError);
    Assert.areEqual("sample clean-up", crossed.error);
    Assert.areEqual("SuppressedError: Sample again.", String(crossed.suppressed));
  }

  @TestMethod
  public crossesAnErrorWhoseStackAndCauseCannotBeReadWithoutThem(): void {
    const error = new Error("Sample unreadable.");
    Object.defineProperties(error, {
      stack: { get: (): never => { throw new Error("Sample unreadable stack."); } },
      cause: { get: (): never => { throw new Error("Sample unreadable cause."); } },
    });

    const crossed = TestWorkerValueTests.cross(error);

    Assert.isInstanceOf(crossed, Error);
    Assert.areEqual("Sample unreadable.", crossed.message);
    Assert.isUndefined(crossed.cause);
    Assert.isTrue(Object.isString(crossed.stack));
  }

  @TestMethod
  public keepsTheRebuiltStackOfAnErrorThatHadNone(): void {
    const error = new Error("Sample without a stack.");
    Object.defineProperty(error, "stack", { value: undefined });

    const crossed = TestWorkerValueTests.cross(error);

    Assert.isInstanceOf(crossed, Error);
    Assert.isUndefined(error.stack);
    Assert.isDefined(crossed.stack);
  }

  @TestMethod
  public printsTheNameAndMessageOfAnErrorWhenTheyAreNoStrings(): void {
    const error = new Error();
    Object.defineProperties(error, {
      name: { value: 7 },
      message: { value: { toString: (): string => "sample message" } },
      stack: { value: 42 },
    });

    const crossed = TestWorkerValueTests.cross(error);

    Assert.isInstanceOf(crossed, Error);
    Assert.areEqual("7", crossed.name);
    Assert.areEqual("sample message", crossed.message);
    Assert.isTrue(Object.isString(crossed.stack));
  }

  @TestData({ kind: "Paused" })
  @TestData({ value: {} })
  @TestData({ kind: "Assert" })
  @TestData({ details: [{}] })
  @TestMethod
  public rejectsDataThatIsNoValue(change: object): void {
    Assert.throws(() => TestWorkerValue.from({ ...TestWorkerValue.of(1).toData(), ...change }), TestingException);
  }

  @TestData("Value", 1)
  @TestData("Error", 2)
  @TestData("Assert", 1)
  @TestData("Suppressed", 1)
  @TestMethod
  public rejectsAKindWithAnotherNumberOfDetails(kind: string, count: number): void {
    const detail = TestWorkerValue.of(1).toData();

    Assert.throws(() => TestWorkerValue.from({ ...TestWorkerValue.of(1).toData(), kind, details: Array.from({ length: count }, () => detail) }), TestingException);
  }

  private static cross(value: unknown): unknown {
    return TestWorkerValue.from(structuredClone(TestWorkerValue.of(value).toData())).toValue();
  }
}
