/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { SqlQuery, type SqlSession } from "@noldova/context.data.sql";

import { TestDialect } from "./test-dialect.fixture.js";

export class ReclaimingDialect extends TestDialect {
  public override async reclaimSpaceAsync(session: SqlSession): Promise<void> {
    await session.queryAsync(new SqlQuery("RECLAIM 1"));
    await session.queryAsync(new SqlQuery("RECLAIM 2"));
  }
}
