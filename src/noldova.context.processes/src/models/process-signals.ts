/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class ProcessSignals {
  public readonly stop: NodeJS.Signals;
  public readonly resume: NodeJS.Signals;
  public readonly terminate: NodeJS.Signals;
  public readonly kill: NodeJS.Signals;

  public constructor(stop: NodeJS.Signals, resume: NodeJS.Signals, terminate: NodeJS.Signals, kill: NodeJS.Signals) {
    this.stop = stop;
    this.resume = resume;
    this.terminate = terminate;
    this.kill = kill;
  }
}
