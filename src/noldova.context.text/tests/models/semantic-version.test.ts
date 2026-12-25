/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { SemanticVersion } from "@noldova/context.text";

@TestClass
export class SemanticVersionTests {
  @TestMethod
  @TestData("1.2.3", "1 2 3 null null")
  @TestData("0.0.0", "0 0 0 null null")
  @TestData("10.20.30-rc.1", "10 20 30 rc.1 null")
  @TestData("1.0.0+build.7", "1 0 0 null build.7")
  @TestData("1.0.0-alpha.1+001.sha-5114f85", "1 0 0 alpha.1 001.sha-5114f85")
  @TestData("1.0.0--.-0a.0-", "1 0 0 -.-0a.0- null")
  public readsEachPartAndWritesTheSameText(text: string, parts: string): void {
    const version = SemanticVersion.parse(text);

    Assert.areEqual(parts, `${version.major} ${version.minor} ${version.patch} ${version.preRelease} ${version.build}`);
    Assert.areEqual(text, version.toString());
  }

  @TestMethod
  public readsTheVersionsTheSpecificationAllows(): void {
    const texts = ["0.0.4", "1.1.2-prerelease+meta", "1.1.2+meta-valid", "1.0.0-alpha", "1.0.0-alpha0.valid", "1.0.0-alpha.0valid", "1.0.0-0.3.7", "1.0.0-x.7.z.92", "1.0.0-x-y-z.--",
      "1.0.0-rc.1+build.123", "1.2.3----RC-SNAPSHOT.12.9.1--.12+788", "1.0.0+0.build.1-rc.10000aaa-kk-0.1", "1.0.0-0A.is.legal", "1.0.0+21AF26D3---117B344092BD", "1.0.0-99999999999999999999999"];

    for (const text of texts)
      Assert.areEqual(text, SemanticVersion.tryParse(text)?.toString(), text);
  }

  @TestMethod
  public refusesWhatTheSpecificationDoesNotAllow(): void {
    const texts = [String.empty, "1", "1.2", "1.2.3.4", "01.1.1", "1.01.1", "1.1.01", "v1.2.3", "=1.2.3", " 1.2.3", "1.2.3 ", "1.2.3\n", "-1.0.3", "1.-2.3", "1.2.x", "1.2.3-", "1.2.3+", "1.2.3-+b",
      "1.2.3-a..b", "1.2.3-a.", "1.2.3-.a", "1.2.3-01", "1.2.3-a.007", "1.2.3-a_b", "1.2.3-\u00e9", "1.2.3+a+b", "1.2.3+a..b", "1.2.3+a_b", "1.\u0662.3", "1e3.0.0", "latest"];

    for (const text of texts) {
      Assert.isNull(SemanticVersion.tryParse(text), JSON.stringify(text));
      Assert.areEqual("text", Assert.throws(() => SemanticVersion.parse(text), ArgumentException).parameterName, JSON.stringify(text));
    }
  }

  @TestMethod
  public readsNumbersUpToTheLargestSafeInteger(): void {
    Assert.areEqual(Number.MAX_SAFE_INTEGER, SemanticVersion.parse("9007199254740991.0.0").major);
    for (const text of ["9007199254740992.0.0", "0.9007199254740992.0", "0.0.9007199254740992", `${"9".repeat(400)}.0.0`]) {
      Assert.isNull(SemanticVersion.tryParse(text));
      Assert.isNull(SemanticVersion.tryParseShortened(text));
    }
  }

  @TestMethod
  @TestData("2", "2.0.0")
  @TestData("2.1", "2.1.0")
  @TestData("2.1.211", "2.1.211")
  @TestData("2.1-beta.1+b", "2.1.0-beta.1+b")
  @TestData("2-rc", "2.0.0-rc")
  public readsAShortenedVersionWithZerosForTheNumbersLeftOut(text: string, version: string): void {
    Assert.areEqual(version, SemanticVersion.tryParseShortened(text)?.toString());
  }

  @TestMethod
  public refusesAShortenedVersionThatIsWrongInAnotherWay(): void {
    for (const text of [String.empty, "v2", "2.", ".2", "2.01", "2.1.3.4", "2.1-", "2.1-01", "2.x", "two"])
      Assert.isNull(SemanticVersion.tryParseShortened(text), JSON.stringify(text));
  }

  @TestMethod
  public ordersVersionsByTheSpecificationsPrecedence(): void {
    const ordered = ["0.9.9", "1.0.0-0", "1.0.0-2", "1.0.0-10", "1.0.0-99999999999999999998", "1.0.0-99999999999999999999", "1.0.0-100000000000000000000", "1.0.0--", "1.0.0-RC", "1.0.0-alpha",
      "1.0.0-alpha.1", "1.0.0-alpha.1.0", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0", "1.0.1", "1.0.10", "1.2.0", "1.10.0", "2.0.0", "2.1.0", "2.1.1",
      "10.0.0"].map(t => SemanticVersion.parse(t));

    for (const [index, version] of ordered.entries()) {
      Assert.areEqual(0, version.compareTo(version));
      for (const other of ordered.slice(index + 1)) {
        Assert.areEqual(-1, version.compareTo(other), `${version} ${other}`);
        Assert.areEqual(1, other.compareTo(version), `${other} ${version}`);
      }
    }
  }

  @TestMethod
  public leavesTheBuildOutOfTheOrder(): void {
    Assert.areEqual(0, SemanticVersion.parse("1.0.0+a").compareTo(SemanticVersion.parse("1.0.0+b")));
    Assert.areEqual(0, SemanticVersion.parse("1.0.0-rc.1").compareTo(SemanticVersion.parse("1.0.0-rc.1+b")));
  }

  @TestMethod
  public sortsWithTheComparer(): void {
    const sorted = ["1.10.0", "1.9.0", "1.9.0-rc.1"].map(t => SemanticVersion.parse(t)).sort(SemanticVersion.compare);

    Assert.areEqual("1.9.0-rc.1 1.9.0 1.10.0", sorted.join(" "));
  }

  @TestMethod
  public buildsAVersionFromItsParts(): void {
    Assert.areEqual("0.24.0", new SemanticVersion(0, 24, 0).toString());
    Assert.areEqual("1.2.3-rc.1+b.01", new SemanticVersion(1, 2, 3, "rc.1", "b.01").toString());
  }

  @TestMethod
  public refusesPartsNoVersionCanHave(): void {
    for (const number of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      Assert.areEqual("major", Assert.throws(() => new SemanticVersion(number, 0, 0), ArgumentOutOfRangeException).parameterName);
      Assert.areEqual("minor", Assert.throws(() => new SemanticVersion(0, number, 0), ArgumentOutOfRangeException).parameterName);
      Assert.areEqual("patch", Assert.throws(() => new SemanticVersion(0, 0, number), ArgumentOutOfRangeException).parameterName);
    }
    for (const text of [String.empty, "a..b", "01", "a b", "a+b"])
      Assert.areEqual("preRelease", Assert.throws(() => new SemanticVersion(1, 0, 0, text), ArgumentException).parameterName, text);
    for (const text of [String.empty, "a..b", "a b", "a+b"])
      Assert.areEqual("build", Assert.throws(() => new SemanticVersion(1, 0, 0, null, text), ArgumentException).parameterName, text);
  }
}
