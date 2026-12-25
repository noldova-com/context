/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class Resources {
  public static readonly asciiDigitOne: string = "1";
  public static readonly asciiDigitSeven: string = "7";
  public static readonly asciiDigitZero: string = "0";
  public static readonly carriageReturn: string = "\r";
  public static readonly lineFeed: string = "\n";
  public static readonly lineSeparator: string = "\u2028";
  public static readonly octalEscape: RegExp = /\\([0-3][0-7]{2})/gu;
  public static readonly octalRadix: number = 8;
  public static readonly paragraphSeparator: string = "\u2029";

  public static readonly version: RegExp = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*))?(?:\+([\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?$/u;
  public static readonly versionBuild: RegExp = /^[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*$/u;
  public static readonly versionBuildMark: string = "+";
  public static readonly versionNumericIdentifier: RegExp = /^\d+$/u;
  public static readonly versionPreRelease: RegExp = /^(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*$/u;
  public static readonly versionPreReleaseMark: string = "-";
  public static readonly versionSeparator: string = ".";
  public static readonly versionShortened: RegExp = /^(0|[1-9]\d*)(?:\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?)?(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*))?(?:\+([\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?$/u;

  public static readonly buildParameterName: string = "build";
  public static readonly indexParameterName: string = "index";
  public static readonly lengthParameterName: string = "length";
  public static readonly majorParameterName: string = "major";
  public static readonly minorParameterName: string = "minor";
  public static readonly patchParameterName: string = "patch";
  public static readonly preReleaseParameterName: string = "preRelease";
  public static readonly startParameterName: string = "start";
  public static readonly textParameterName: string = "text";

  public static readonly indexOutOfRange: string = "The index must identify a character within the span.";
  public static readonly lengthInvalid: string = "The span length must be a non-negative integer.";
  public static readonly lineBreakIndexInvalid: string = "The line-break index must be an integer within the string.";
  public static readonly spanOutOfRange: string = "The span must be contained by its source.";
  public static readonly startInvalid: string = "The span start must be an integer within the source range.";
  public static readonly textCopiesLoaded: string = "Two copies of @noldova/context.text are loaded, so this one cannot add its extensions. The app's packages need one context version that each of their ranges meets; npm ls @noldova/context.text names the packages that bring each copy.";
  public static readonly versionBuildInvalid: string = "The build must be identifiers of ASCII letters, digits and hyphens, separated by dots.";
  public static readonly versionInvalid: string = "The text must be a semantic version, such as 1.2.3, 1.2.3-rc.1 or 1.2.3+build.7.";
  public static readonly versionNumberInvalid: string = "The number must be a non-negative safe integer.";
  public static readonly versionPreReleaseInvalid: string = "The pre-release must be identifiers of ASCII letters, digits and hyphens, separated by dots, and a number among them has no leading zero.";
}
