/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException, ArgumentOutOfRangeException, IndexOutOfRangeException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { EcmaScriptLineTerminator, ReadOnlyStringSpan, SemanticVersion } from "@noldova/context.text";

@TestClass
export class ResourcesTests {
  @TestMethod
  public usesTheCanonicalRangeMessages(): void {
    const lineTerminator = new EcmaScriptLineTerminator();
    const startFailure = Assert.throws(() => new ReadOnlyStringSpan("text", -1), ArgumentOutOfRangeException);
    const startBeyondSourceFailure = Assert.throws(() => new ReadOnlyStringSpan("text", 5), ArgumentOutOfRangeException);
    const lengthFailure = Assert.throws(() => new ReadOnlyStringSpan("text", 0, -1), ArgumentOutOfRangeException);
    const spanFailure = Assert.throws(() => new ReadOnlyStringSpan("text", 3, 2), ArgumentOutOfRangeException);
    const indexFailure = Assert.throws(() => new ReadOnlyStringSpan("text").get(4), IndexOutOfRangeException);
    const lineBreakIndexFailure = Assert.throws(() => lineTerminator.getLength("text", -1), ArgumentOutOfRangeException);

    Assert.areEqual("The span start must be an integer within the source range. (Parameter 'start')", startFailure.message);
    Assert.areEqual("The span start must be an integer within the source range. (Parameter 'start')", startBeyondSourceFailure.message);
    Assert.areEqual("The span length must be a non-negative integer. (Parameter 'length')", lengthFailure.message);
    Assert.areEqual("The span must be contained by its source. (Parameter 'length')", spanFailure.message);
    Assert.areEqual("The index must identify a character within the span.", indexFailure.message);
    Assert.areEqual("The line-break index must be an integer within the string. (Parameter 'index')", lineBreakIndexFailure.message);
  }

  @TestMethod
  public usesTheCanonicalVersionMessages(): void {
    const textFailure = Assert.throws(() => SemanticVersion.parse("1.2"), ArgumentException);
    const majorFailure = Assert.throws(() => new SemanticVersion(-1, 0, 0), ArgumentOutOfRangeException);
    const minorFailure = Assert.throws(() => new SemanticVersion(0, 0.5, 0), ArgumentOutOfRangeException);
    const patchFailure = Assert.throws(() => new SemanticVersion(0, 0, Number.MAX_SAFE_INTEGER + 1), ArgumentOutOfRangeException);
    const preReleaseFailure = Assert.throws(() => new SemanticVersion(1, 0, 0, "01"), ArgumentException);
    const buildFailure = Assert.throws(() => new SemanticVersion(1, 0, 0, null, "a..b"), ArgumentException);

    Assert.areEqual("The text must be a semantic version, such as 1.2.3, 1.2.3-rc.1 or 1.2.3+build.7. (Parameter 'text')", textFailure.message);
    Assert.areEqual("The number must be a non-negative safe integer. (Parameter 'major')", majorFailure.message);
    Assert.areEqual(-1, majorFailure.actualValue);
    Assert.areEqual("The number must be a non-negative safe integer. (Parameter 'minor')", minorFailure.message);
    Assert.areEqual("The number must be a non-negative safe integer. (Parameter 'patch')", patchFailure.message);
    Assert.areEqual("The pre-release must be identifiers of ASCII letters, digits and hyphens, separated by dots, and a number among them has no leading zero. (Parameter 'preRelease')", preReleaseFailure.message);
    Assert.areEqual("The build must be identifiers of ASCII letters, digits and hyphens, separated by dots. (Parameter 'build')", buildFailure.message);
  }
}
