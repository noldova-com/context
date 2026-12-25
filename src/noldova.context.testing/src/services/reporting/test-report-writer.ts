/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { TestOutcome } from "../../enums/test-outcome.js";
import { AssertFailedException } from "../../exceptions/assert-failed.exception.js";
import type { TestClassResult } from "../../models/results/test-class-result.js";
import type { TestMethodResult } from "../../models/results/test-method-result.js";
import type { TestRunResult } from "../../models/results/test-run-result.js";
import type { TestRunTotals } from "../../models/results/test-run-totals.js";
import type { TestSelection } from "../../models/results/test-selection.js";
import { Resources } from "../../resources.js";

export class TestReportWriter {
  private static readonly LABEL_WIDTH: number = 12;
  private static readonly CONTROL_CHARACTERS: RegExp = /\p{Cc}/gu;

  public formatLines(result: TestRunResult, skipPassingDetails: boolean): string[] {
    const lines: string[] = [];
    for (const classResult of result.classResults)
      lines.push(...this.formatClassLines(classResult, skipPassingDetails));

    lines.push(...this.formatSummaryLines(result, result.selection));
    return lines;
  }

  public formatClassLines(classResult: TestClassResult, skipPassingDetails: boolean): string[] {
    return this.formatClassBlock(
      this.formatClassHeading(classResult),
      classResult.methodResults.flatMap(t => this.formatMethodLines(t, skipPassingDetails)),
      skipPassingDetails);
  }

  public formatClassHeading(classResult: TestClassResult): string {
    return `${classResult.packageName}/${classResult.filePath} — ${classResult.className}`;
  }

  public formatMethodLines(methodResult: TestMethodResult, skipPassingDetails: boolean): string[] {
    if (skipPassingDetails && methodResult.outcome === TestOutcome.Passed)
      return [];

    const duration = `${Math.round(methodResult.durationMilliseconds)} ${Resources.millisecondUnit}`;
    const methodName = this.formatMethodName(methodResult);

    if (methodResult.outcome === TestOutcome.Skipped)
      return [`  ${Resources.terminalYellow}${Resources.skippedMark}${Resources.terminalReset} ${Resources.skippedTest(methodName, methodResult.skipReason)}`];

    const lines = methodResult.outcome === TestOutcome.Passed
      ? [`  ${Resources.terminalGreen}${Resources.passedMark}${Resources.terminalReset} ${methodName} (${duration})`]
      : [`  ${Resources.terminalRed}${Resources.failedMark}${Resources.terminalReset} ${methodName} (${duration})`];
    if (methodResult.attachments.count() > 0)
      for (const attachment of methodResult.attachments)
        lines.push(`${Resources.reportIndent.repeat(2)}${TestReportWriter.escapeControlCharacters(attachment.key)}: `
          + TestReportWriter.escapeControlCharacters(attachment.value));

    if (methodResult.outcome === TestOutcome.Failed)
      lines.push(...this.formatFailureLines(methodResult.failure));

    return lines;
  }

  public formatClassBlock(heading: string, methodLines: readonly string[], skipPassingDetails: boolean): string[] {
    if (skipPassingDetails && methodLines.length === 0)
      return [];

    return [heading, ...methodLines, String.empty];
  }

  public formatSummaryLines(totals: TestRunTotals, selection?: TestSelection): string[] {
    const lines = [Resources.testReportSeparator];
    if (selection?.isFiltered === true)
      lines.push(
        this.formatRow(Resources.filtersLabel, selection.filters.map(t => JSON.stringify(t)).join(", ")),
        this.formatRow(Resources.discoveredLabel, selection.discovered),
        this.formatRow(Resources.selectedLabel, selection.selected),
        this.formatRow(Resources.unselectedLabel, selection.unselected));

    lines.push(
      this.formatRow(Resources.totalLabel, totals.total),
      this.formatRow(Resources.timeLabel, this.formatDuration(totals.durationMilliseconds)),
      `${Resources.terminalGreen}${this.formatRow(Resources.passedLabel, totals.passed)}${Resources.terminalReset}`);
    if (totals.failed > 0)
      lines.push(`${Resources.terminalRed}${this.formatRow(Resources.failedLabel, totals.failed)}${Resources.terminalReset}`);
    if (totals.skipped > 0)
      lines.push(`${Resources.terminalYellow}${this.formatRow(Resources.skippedLabel, totals.skipped)}${Resources.terminalReset}`);

    return lines;
  }

  private formatRow(label: string, value: string | number): string {
    return `${label.padEnd(TestReportWriter.LABEL_WIDTH)}${value}`;
  }

  private formatDuration(durationMilliseconds: number): string {
    const roundedMilliseconds = Math.round(durationMilliseconds);
    if (roundedMilliseconds < Resources.millisecondsPerSecond)
      return `${roundedMilliseconds} ${Resources.millisecondUnit}`;

    const totalCentiseconds = Math.round(roundedMilliseconds / Resources.millisecondsPerCentisecond);
    const centisecondsPerMinute = Resources.centisecondsPerSecond * Resources.secondsPerMinute;
    if (totalCentiseconds < centisecondsPerMinute)
      return `${(totalCentiseconds / Resources.centisecondsPerSecond).toFixed(Resources.durationDecimalPlaces)} ${Resources.secondUnit}`;

    const totalMinutes = Math.floor(totalCentiseconds / centisecondsPerMinute);
    const seconds = totalCentiseconds % centisecondsPerMinute / Resources.centisecondsPerSecond;
    if (totalMinutes < Resources.minutesPerHour)
      return `${totalMinutes} ${Resources.minuteUnit} ${seconds.toFixed(Resources.durationDecimalPlaces)} ${Resources.secondUnit}`;

    const hours = Math.floor(totalMinutes / Resources.minutesPerHour);
    const minutes = totalMinutes % Resources.minutesPerHour;
    return `${hours} ${Resources.hourUnit} ${minutes} ${Resources.minuteUnit} ${seconds.toFixed(Resources.durationDecimalPlaces)} ${Resources.secondUnit}`;
  }

  private formatMethodName(methodResult: TestMethodResult): string {
    if (Object.isUndefined(methodResult.testDataIndex))
      return methodResult.methodName;

    return `${methodResult.methodName}[${methodResult.testDataIndex}](${methodResult.testData.map(t => this.formatValue(t)).join(Resources.valueSeparator)})`;
  }

  private static escapeControlCharacters(text: string): string {
    return text.replace(TestReportWriter.CONTROL_CHARACTERS, t => TestReportWriter.escapeControlCharacter(t));
  }

  private static escapeControlCharacter(character: string): string {
    const escaped = JSON.stringify(character).slice(1, -1);

    return escaped === character ? `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}` : escaped;
  }

  private formatFailureLines(failure: unknown, label: string = String.empty, shown: Set<unknown> = new Set()): string[] {
    if (failure instanceof SuppressedError && !shown.has(failure)) {
      shown.add(failure);
      return [
        ...this.formatFailureLines(this.readSafely(() => failure.suppressed), label, new Set(shown)),
        ...this.formatFailureLines(this.readSafely(() => failure.error), `${Resources.cleanUpLabel} `, shown),
      ];
    }

    const valueLabel = String.isNullOrEmpty(label) ? `${Resources.threwLabel} ` : label;
    try {
      if (failure instanceof AssertFailedException)
        return this.formatAssertionLines(failure, label);

      if (failure instanceof Error)
        return this.formatErrorLines(failure, label, shown);

      return [`${Resources.reportIndent.repeat(2)}${valueLabel}${this.formatValue(failure)}`];
    }
    catch {
      return [`${Resources.reportIndent.repeat(2)}${valueLabel}${Resources.unprintableValue}`];
    }
  }

  private formatAssertionLines(failure: AssertFailedException, label: string): string[] {
    const lines = [`${Resources.reportIndent.repeat(2)}${label}${this.formatValue(failure)}`];
    if (!Object.isUndefined(failure.expected) || !Object.isUndefined(failure.actual)) {
      lines.push(`${Resources.reportIndent.repeat(2)}${Resources.expectedLabel} ${this.formatValue(failure.expected)}`);
      lines.push(`${Resources.reportIndent.repeat(2)}${Resources.actualLabel}   ${this.formatValue(failure.actual)}`);
    }

    return lines;
  }

  private formatErrorLines(error: Error, label: string, shown: Set<unknown>): string[] {
    shown.add(error);
    const lines = [`${Resources.reportIndent.repeat(2)}${label}${this.formatValue(error)}`, ...this.formatFrames(error)];
    const cause = this.readCause(error);
    if (Object.isUndefined(cause) || shown.has(cause))
      return lines;

    const causeLabel = `${Resources.causeLabel} `;
    return [
      ...lines,
      ...cause instanceof AssertFailedException ? this.formatErrorLines(cause, causeLabel, shown) : this.formatFailureLines(cause, causeLabel, shown),
    ];
  }

  private formatFrames(error: Error): string[] {
    const stack = this.readSafely(() => error.stack);
    if (!Object.isString(stack))
      return [];

    return stack.split(Resources.stackLineSeparator)
      .slice(this.formatValue(error).split(Resources.stackLineSeparator).length)
      .map(t => t.trim())
      .filter(t => t.startsWith(Resources.stackFramePrefix))
      .map(t => `${Resources.reportIndent.repeat(3)}${t}`);
  }

  private readCause(error: Error): unknown {
    return this.readSafely(() => error.cause);
  }

  private readSafely(read: () => unknown): unknown {
    try {
      return read();
    }
    catch {
      return undefined;
    }
  }

  private formatValue(value: unknown): string {
    try {
      if (Object.isString(value))
        return JSON.stringify(value);

      if (value instanceof Error)
        return `${value.name}: ${value.message}`;

      return String(value);
    }
    catch {
      return Resources.unprintableValue;
    }
  }
}
