/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export enum TestWorkerValueKind {
  Value = "Value",
  Text = "Text",
  Error = "Error",
  Assert = "Assert",
  Suppressed = "Suppressed",
  Timeout = "Timeout"
}
