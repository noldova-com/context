/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestDialect } from "./test-dialect.fixture.js";

export class ReclaimingDialect extends TestDialect {
  public override formatReclaimSpace(): readonly string[] {
    return ["RECLAIM 1", "RECLAIM 2"];
  }
}
