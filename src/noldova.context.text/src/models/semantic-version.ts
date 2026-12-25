/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";

import { Resources } from "../resources.js";

export class SemanticVersion {
  public readonly major: number;
  public readonly minor: number;
  public readonly patch: number;
  public readonly preRelease: string | null;
  public readonly build: string | null;

  public constructor(major: number, minor: number, patch: number, preRelease: string | null = null, build: string | null = null) {
    SemanticVersion.validateNumber(major, Resources.majorParameterName);
    SemanticVersion.validateNumber(minor, Resources.minorParameterName);
    SemanticVersion.validateNumber(patch, Resources.patchParameterName);
    if (!Object.isNull(preRelease) && !Resources.versionPreRelease.test(preRelease))
      throw new ArgumentException(Resources.versionPreReleaseInvalid, Resources.preReleaseParameterName);

    if (!Object.isNull(build) && !Resources.versionBuild.test(build))
      throw new ArgumentException(Resources.versionBuildInvalid, Resources.buildParameterName);

    this.major = major;
    this.minor = minor;
    this.patch = patch;
    this.preRelease = preRelease;
    this.build = build;
  }

  public static parse(text: string): SemanticVersion {
    const version = SemanticVersion.tryParse(text);
    if (Object.isNull(version))
      throw new ArgumentException(Resources.versionInvalid, Resources.textParameterName);

    return version;
  }

  public static tryParse(text: string): SemanticVersion | null {
    return SemanticVersion.read(Resources.version, text);
  }

  public static tryParseShortened(text: string): SemanticVersion | null {
    return SemanticVersion.read(Resources.versionShortened, text);
  }

  public static compare(left: SemanticVersion, right: SemanticVersion): number {
    return left.compareTo(right);
  }

  public compareTo(other: SemanticVersion): number {
    if (this.major !== other.major)
      return Math.sign(this.major - other.major);

    if (this.minor !== other.minor)
      return Math.sign(this.minor - other.minor);

    if (this.patch !== other.patch)
      return Math.sign(this.patch - other.patch);

    if (this.preRelease === other.preRelease)
      return 0;

    if (Object.isNull(this.preRelease))
      return 1;

    return Object.isNull(other.preRelease) ? -1 : SemanticVersion.comparePreReleases(this.preRelease, other.preRelease);
  }

  public toString(): string {
    const preRelease = Object.isNull(this.preRelease) ? String.empty : `${Resources.versionPreReleaseMark}${this.preRelease}`;
    const build = Object.isNull(this.build) ? String.empty : `${Resources.versionBuildMark}${this.build}`;
    return `${this.major}${Resources.versionSeparator}${this.minor}${Resources.versionSeparator}${this.patch}${preRelease}${build}`;
  }

  private static read(pattern: RegExp, text: string): SemanticVersion | null {
    const match = pattern.exec(text);
    if (Object.isNull(match))
      return null;

    const major = Number(match[1]);
    const minor = Number(match[2] ?? 0);
    const patch = Number(match[3] ?? 0);
    if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch))
      return null;

    return new SemanticVersion(major, minor, patch, match[4] ?? null, match[5] ?? null);
  }

  private static comparePreReleases(left: string, right: string): number {
    const leftIdentifiers = left.split(Resources.versionSeparator);
    const rightIdentifiers = right.split(Resources.versionSeparator);
    for (const [index, identifier] of leftIdentifiers.entries()) {
      const other = rightIdentifiers[index];
      if (Object.isUndefined(other))
        return 1;

      if (identifier !== other)
        return SemanticVersion.compareIdentifiers(identifier, other);
    }

    return -1;
  }

  private static compareIdentifiers(left: string, right: string): number {
    const isLeftNumeric = Resources.versionNumericIdentifier.test(left);
    if (isLeftNumeric !== Resources.versionNumericIdentifier.test(right))
      return isLeftNumeric ? -1 : 1;

    if (isLeftNumeric && left.length !== right.length)
      return Math.sign(left.length - right.length);

    return left < right ? -1 : 1;
  }

  private static validateNumber(value: number, parameterName: string): void {
    if (!Number.isSafeInteger(value) || value < 0)
      throw new ArgumentOutOfRangeException(parameterName, value, Resources.versionNumberInvalid);
  }
}
