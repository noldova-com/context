/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

// This file uses Node APIs and will change when we replace Node.

import { once } from "node:events";
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";

import { DataException, DataSource } from "@noldova/context.data";
import { SqlQuery } from "@noldova/context.data.sql";
import { SQLiteConnection, SQLiteDialect } from "@noldova/context.data.sql.sqlite";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { TemporaryDirectory } from "../fixtures/temporary-directory.fixture.js";

@TestClass
export class SQLiteConnectionTests {
  private static readonly createNotes: SqlQuery = new SqlQuery("CREATE TABLE notes (id TEXT PRIMARY KEY, text TEXT NOT NULL, count INTEGER)");
  private static readonly shortBusyTimeout: number = 200;
  private static readonly selectNotes: SqlQuery = new SqlQuery("SELECT id, text, count FROM notes ORDER BY id");
  private static readonly writer: string = [
    "const { parentPort, workerData } = require(\"node:worker_threads\");",
    "const { DatabaseSync } = require(\"node:sqlite\");",
    "const database = new DatabaseSync(workerData);",
    "database.exec(\"BEGIN IMMEDIATE\");",
    "database.exec(\"INSERT INTO notes (id, text) VALUES ('a', 'other')\");",
    "database.exec(\"COMMIT\");",
    "database.close();",
    "parentPort.postMessage(\"committed\");"
  ].join("\n");

  @TestMethod
  public async opensTheFileCreatingItsDirectoryWhenAbsent(): Promise<void> {
    using directory = new TemporaryDirectory();
    const dataSource = new DataSource("app", join(directory.path, "nested", "app.db"));
    await using connection = SQLiteConnection.open(dataSource);

    Assert.areEqual(dataSource, connection.dataSource);
    Assert.isTrue(existsSync(dataSource.location));
    Assert.isTrue(connection.isOpen);
    Assert.isInstanceOf(connection.dialect, SQLiteDialect);
  }

  @TestMethod
  public async opensWithWriteAheadLoggingAndABusyTimeout(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));

    Assert.areEqual("wal", (await connection.queryAsync(new SqlQuery("PRAGMA journal_mode")))[0]?.readString("journal_mode"));
    Assert.areEqual(5000, (await connection.queryAsync(new SqlQuery("PRAGMA busy_timeout")))[0]?.readInteger("timeout"));
  }

  @TestMethod
  public async opensWithTheBusyTimeoutItIsGiven(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"), SQLiteConnectionTests.shortBusyTimeout);

    Assert.areEqual(200, (await connection.queryAsync(new SqlQuery("PRAGMA busy_timeout")))[0]?.readInteger("timeout"));
  }

  @TestMethod
  public async opensWithSecureDeleteAndIncrementalAutoVacuum(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));

    Assert.areEqual(1, await SQLiteConnectionTests.readPragmaAsync(connection, "secure_delete"));
    Assert.areEqual(2, await SQLiteConnectionTests.readPragmaAsync(connection, "auto_vacuum"));
  }

  @TestMethod
  public async convertsAFileInAnotherAutoVacuumModeKeepingItsRows(): Promise<void> {
    using directory = new TemporaryDirectory();
    const dataSource = directory.dataSource("app");
    const earlier = new DatabaseSync(dataSource.location);
    earlier.exec("CREATE TABLE notes (id TEXT PRIMARY KEY, text TEXT NOT NULL, count INTEGER)");
    earlier.exec("INSERT INTO notes (id, text) VALUES ('a', 'kept')");
    const earlierMode = earlier.prepare("PRAGMA auto_vacuum").get()?.["auto_vacuum"];
    earlier.close();

    await using connection = SQLiteConnection.open(dataSource);

    Assert.areEqual(0, earlierMode);
    Assert.areEqual(2, await SQLiteConnectionTests.readPragmaAsync(connection, "auto_vacuum"));
    Assert.areEqual("a:kept", (await connection.queryAsync(SQLiteConnectionTests.selectNotes)).map(t => `${t.readString("id")}:${t.readString("text")}`).join(","));
  }

  @TestMethod
  public async opensAnIncrementalFileWithoutRewritingItWhileAnotherConnectionWrites(): Promise<void> {
    using directory = new TemporaryDirectory();
    const dataSource = directory.dataSource("app");
    await SQLiteConnection.open(dataSource).closeAsync();
    const writer = new DatabaseSync(dataSource.location);
    writer.exec("BEGIN IMMEDIATE");

    try {
      await using connection = SQLiteConnection.open(dataSource);

      Assert.isTrue(connection.isOpen);
    }
    finally {
      writer.exec("ROLLBACK");
      writer.close();
    }
  }

  @TestMethod
  public async refusesToConvertAFileAnotherConnectionWritesAndConvertsItOnceItEnds(): Promise<void> {
    using directory = new TemporaryDirectory();
    const dataSource = directory.dataSource("app");
    const earlier = new DatabaseSync(dataSource.location);
    earlier.exec("PRAGMA journal_mode = WAL");
    earlier.exec("CREATE TABLE notes (id TEXT PRIMARY KEY, text TEXT NOT NULL, count INTEGER)");
    earlier.exec("INSERT INTO notes (id, text) VALUES ('a', 'kept')");
    earlier.exec("BEGIN IMMEDIATE");

    const exception = Assert.throws(() => SQLiteConnection.open(dataSource, SQLiteConnectionTests.shortBusyTimeout), Error);

    earlier.exec("ROLLBACK");
    const mode = earlier.prepare("PRAGMA auto_vacuum").get()?.["auto_vacuum"];
    const rows = earlier.prepare("SELECT id, text FROM notes").all().map(t => `${String(t["id"])}:${String(t["text"])}`).join(",");
    earlier.close();
    Assert.isTrue(exception.message.includes("database is locked"), exception.message);
    Assert.areEqual(0, mode);
    Assert.areEqual("a:kept", rows);
    Assert.isFalse(existsSync(`${dataSource.location}-wal`));
    renameSync(dataSource.location, `${dataSource.location}.moved`);
    renameSync(`${dataSource.location}.moved`, dataSource.location);

    await using connection = SQLiteConnection.open(dataSource);

    Assert.areEqual(2, await SQLiteConnectionTests.readPragmaAsync(connection, "auto_vacuum"));
    Assert.areEqual("a:kept", (await connection.queryAsync(SQLiteConnectionTests.selectNotes)).map(t => `${t.readString("id")}:${t.readString("text")}`).join(","));
  }

  @TestMethod
  public async reclaimsEveryPageADeleteFreedFromBothFilesOnDisk(): Promise<void> {
    using directory = new TemporaryDirectory();
    const location = directory.location("app");
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);
    await connection.runInTransactionAsync(async t => {
      for (let index = 0; index < 100; index++)
        await t.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES (?, ?)", [String(index), "x".repeat(4000)]));
    });
    await connection.reclaimSpaceAsync();
    const filledSize = statSync(location).size;
    await connection.executeAsync(new SqlQuery("DELETE FROM notes"));
    const logSize = statSync(`${location}-wal`).size;
    const freedSize = await SQLiteConnectionTests.readPragmaAsync(connection, "freelist_count") * await SQLiteConnectionTests.readPragmaAsync(connection, "page_size");

    await connection.reclaimSpaceAsync();

    Assert.isTrue(logSize > 0, String(logSize));
    Assert.isTrue(freedSize > 0, String(freedSize));
    Assert.areEqual(0, statSync(`${location}-wal`).size);
    Assert.isTrue(statSync(location).size <= filledSize - freedSize, `${statSync(location).size} of ${filledSize}`);
  }

  @TestMethod
  public async leavesNoDeletedRowsBytesInEitherFile(): Promise<void> {
    using directory = new TemporaryDirectory();
    const location = directory.location("app");
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);
    await connection.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('a', 'kept-row-text')"));
    await connection.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('b', 'deleted-row-text')"));
    await connection.reclaimSpaceAsync();
    const filled = readFileSync(location);
    await connection.executeAsync(new SqlQuery("DELETE FROM notes WHERE id = 'b'"));

    await connection.reclaimSpaceAsync();

    const file = readFileSync(location);
    Assert.isTrue(filled.includes("deleted-row-text"));
    Assert.isTrue(file.includes("kept-row-text"));
    Assert.isFalse(file.includes("deleted-row-text"));
    Assert.isFalse(readFileSync(`${location}-wal`).includes("deleted-row-text"));
  }

  @TestMethod
  public async rejectsAReclaimWhileAnotherConnectionReadsAndReclaimsOnceItEnds(): Promise<void> {
    using directory = new TemporaryDirectory();
    const location = directory.location("app");
    await using connection = SQLiteConnection.open(directory.dataSource("app"), SQLiteConnectionTests.shortBusyTimeout);
    await connection.executeAsync(SQLiteConnectionTests.createNotes);
    await connection.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('a', ?)", ["x".repeat(4000)]));
    await connection.executeAsync(new SqlQuery("DELETE FROM notes"));
    const reader = new DatabaseSync(location);
    reader.exec("BEGIN");
    reader.prepare("SELECT count(*) FROM notes").get();

    try {
      await Assert.throwsAsync(async () => connection.reclaimSpaceAsync(), DataException);
      Assert.isTrue(statSync(`${location}-wal`).size > 0);
    }
    finally {
      reader.exec("COMMIT");
      reader.close();
    }

    await connection.reclaimSpaceAsync();

    Assert.areEqual(0, statSync(`${location}-wal`).size);
    Assert.areEqual(0, await SQLiteConnectionTests.readPragmaAsync(connection, "freelist_count"));
  }

  @TestMethod
  public opensNoHandleOnAFileThatIsNotADatabase(): void {
    using directory = new TemporaryDirectory();
    const dataSource = directory.dataSource("text");
    writeFileSync(dataSource.location, "This is not a SQLite database, only some text in a file.".repeat(20));

    Assert.throws(() => SQLiteConnection.open(dataSource), Error);
    rmSync(dataSource.location);
    Assert.isFalse(existsSync(dataSource.location));
  }

  @TestMethod
  public async executesInsertsAndQueriesRecords(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);

    Assert.areEqual(1, await connection.executeAsync(new SqlQuery("INSERT INTO notes (id, text, count) VALUES (?, ?, ?)", ["a", "first", 1])));
    Assert.areEqual(2, await connection.insertAsync(new SqlQuery("INSERT INTO notes (id, text, count) VALUES (?, ?, ?)", ["b", "second", null])));
    const records = await connection.queryAsync(SQLiteConnectionTests.selectNotes);
    Assert.areEqual(2, records.length);
    Assert.areEqual("first", records[0]?.readString("text"));
    Assert.areEqual(1, records[0]?.readInteger("count"));
    Assert.isNull(records[1]?.readNullableInteger("count"));
    Assert.areEqual(1, (await connection.queryAsync(new SqlQuery("SELECT id FROM notes WHERE text = ?", ["second"]))).length);
  }

  @TestMethod
  public async refusesAQueryHoldingMoreThanOneStatementBeforeRunningAny(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);
    await connection.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('a', 'first'), ('b', 'second')"));
    const message = "The query holds more than one statement; SQLite runs one statement per query, so send each on its own.";

    const update = await Assert.throwsAsync(() => connection.executeAsync(new SqlQuery("UPDATE notes SET count = 1 WHERE id = 'a'; UPDATE notes SET count = 2 WHERE id = 'b'")), DataException);
    const insert = await Assert.throwsAsync(() => connection.insertAsync(new SqlQuery("-- two rows\nINSERT INTO notes (id, text) VALUES ('c', 'third');\nINSERT INTO notes (id, text) VALUES ('d', 'fourth')")), DataException);
    const query = await Assert.throwsAsync(() => connection.queryAsync(new SqlQuery("SELECT 1 AS one; SELECT 2 AS two")), DataException);
    const commented = await Assert.throwsAsync(() => connection.executeAsync(new SqlQuery("UPDATE notes SET count = 1 WHERE id = 'a'; /* a */ UPDATE notes SET count = 2 WHERE id = 'b'; /* b */")), DataException);
    const stray = await Assert.throwsAsync(() => connection.executeAsync(new SqlQuery("UPDATE notes SET count = 1 WHERE id = 'a'; /* a */ */")), DataException);

    Assert.areEqual(message, update.message);
    Assert.areEqual(message, insert.message);
    Assert.areEqual(message, query.message);
    Assert.areEqual(message, commented.message);
    Assert.areEqual(message, stray.message);
    const records = await connection.queryAsync(SQLiteConnectionTests.selectNotes);
    Assert.areEqual(2, records.length);
    Assert.isNull(records[0]?.readNullableInteger("count"));
    Assert.isNull(records[1]?.readNullableInteger("count"));
  }

  @TestMethod
  public async runsAStatementFollowedOnlyBySemicolonsCommentsAndSpace(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(new SqlQuery("  /* notes */ CREATE TABLE notes (id TEXT PRIMARY KEY, text TEXT NOT NULL, count INTEGER);\n"));

    Assert.areEqual(1, await connection.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES (?, ?);; -- one row\n/* done */ ", ["a", "first"])));
    Assert.areEqual(2, await connection.insertAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('b', 'second'); /* unterminated")));
    Assert.areEqual(2, (await connection.queryAsync(new SqlQuery("SELECT id FROM notes; -- both"))).length);
    Assert.areEqual(";", (await connection.queryAsync(new SqlQuery("SELECT ';' AS text; -- a string")))[0]?.readString("text"));
    Assert.areEqual(1, (await connection.queryAsync(new SqlQuery("SELECT 1 AS \"a;b\" /* an identifier */")))[0]?.readInteger("a;b"));
    Assert.areEqual(1, (await connection.queryAsync(new SqlQuery("SELECT 1 AS one /* ; */ -- ;")))[0]?.readInteger("one"));
  }

  @TestMethod
  public async rollsBackATransactionThatThrows(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);

    await Assert.throwsAsync(async () => connection.runInTransactionAsync(async t => {
      await t.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('a', 'first')"));
      throw new Error("stop");
    }), Error);

    Assert.areEqual(0, (await connection.queryAsync(SQLiteConnectionTests.selectNotes)).length);
  }

  @TestMethod
  public async enforcesForeignKeys(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(new SqlQuery("CREATE TABLE owners (id TEXT PRIMARY KEY)"));
    await connection.executeAsync(new SqlQuery("CREATE TABLE pets (id TEXT PRIMARY KEY, ownerId TEXT NOT NULL REFERENCES owners(id))"));

    await Assert.throwsAsync(async () => connection.executeAsync(new SqlQuery("INSERT INTO pets (id, ownerId) VALUES ('p', 'missing')")), Error);
  }

  @TestMethod
  public async rejectsRowsHoldingUnsupportedValues(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));

    await Assert.throwsAsync(async () => connection.queryAsync(new SqlQuery("SELECT x'00' AS blob")), DataException);
  }

  @TestMethod
  public async refusesWorkOnceClosedAndClosesOnlyOnce(): Promise<void> {
    using directory = new TemporaryDirectory();
    const connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.closeAsync();
    await connection.closeAsync();

    Assert.isFalse(connection.isOpen);
    await Assert.throwsAsync(async () => connection.executeAsync(SQLiteConnectionTests.createNotes), DataException);
    await Assert.throwsAsync(async () => connection.insertAsync(SQLiteConnectionTests.createNotes), DataException);
    await Assert.throwsAsync(async () => connection.queryAsync(SQLiteConnectionTests.selectNotes), DataException);
    await Assert.throwsAsync(async () => connection.runInTransactionAsync(async () => 1), DataException);
    await Assert.throwsAsync(async () => connection.reclaimSpaceAsync(), DataException);
  }

  @TestMethod
  public async commitsNestedTransactionsAsOne(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);

    await connection.runInTransactionAsync(async t => {
      await t.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('a', 'first')"));
      await t.runInTransactionAsync(async nested => nested.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('b', 'second')")));
    });

    Assert.areEqual(2, (await connection.queryAsync(SQLiteConnectionTests.selectNotes)).length);
  }

  @TestMethod
  public async runsConcurrentTransactionsOneAfterAnother(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("app"));
    await connection.executeAsync(SQLiteConnectionTests.createNotes);

    const results = await Promise.allSettled([
      connection.runInTransactionAsync(async t => {
        await t.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('a', 'first')"));
        throw new Error("stop");
      }),
      connection.runInTransactionAsync(async t => t.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES ('b', 'second')")))
    ]);

    Assert.areEqual("rejected,fulfilled", results.map(t => t.status).join(","));
    Assert.areEqual("b", (await connection.queryAsync(SQLiteConnectionTests.selectNotes)).map(t => t.readString("id")).join(","));
  }

  @TestMethod
  public async readsAnotherConnectionsCommit(): Promise<void> {
    using directory = new TemporaryDirectory();
    const dataSource = directory.dataSource("app");
    await using connection = SQLiteConnection.open(dataSource);
    await connection.executeAsync(SQLiteConnectionTests.createNotes);
    const writer = new Worker(SQLiteConnectionTests.writer, { eval: true, workerData: dataSource.location });
    const exited = once(writer, "exit");
    await once(writer, "message");

    const seen = await connection.runInTransactionAsync(async t => {
      const rows = await t.queryAsync(SQLiteConnectionTests.selectNotes);
      await t.executeAsync(new SqlQuery("INSERT INTO notes (id, text) VALUES (?, ?)", ["b", String(rows.length)]));
      return rows.length;
    });
    await exited;

    Assert.areEqual(1, seen);
    Assert.areEqual("a,b", (await connection.queryAsync(SQLiteConnectionTests.selectNotes)).map(t => t.readString("id")).join(","));
  }

  @TestMethod
  public async rollsBackAFailedCommitAndAllowsTheNextTransaction(): Promise<void> {
    using directory = new TemporaryDirectory();
    await using connection = SQLiteConnection.open(directory.dataSource("commit-failure"));
    await connection.executeAsync(new SqlQuery("CREATE TABLE owners (id INTEGER PRIMARY KEY)"));
    await connection.executeAsync(new SqlQuery("CREATE TABLE pets (ownerId INTEGER REFERENCES owners(id) DEFERRABLE INITIALLY DEFERRED)"));

    const failure = await Assert.throwsAsync(async () => connection.runInTransactionAsync(async t => {
      await t.executeAsync(new SqlQuery("INSERT INTO pets (ownerId) VALUES (?)", [1]));
    }), Error);

    Assert.areEqual("FOREIGN KEY constraint failed", failure.message);
    Assert.isFalse(connection.isInTransaction);
    Assert.areEqual(0, (await connection.queryAsync(new SqlQuery("SELECT ownerId FROM pets"))).length);

    await connection.runInTransactionAsync(async t => {
      await t.executeAsync(new SqlQuery("INSERT INTO owners (id) VALUES (?)", [1]));
      await t.executeAsync(new SqlQuery("INSERT INTO pets (ownerId) VALUES (?)", [1]));
    });

    Assert.areEqual(1, (await connection.queryAsync(new SqlQuery("SELECT ownerId FROM pets"))).length);
  }

  private static async readPragmaAsync(connection: SQLiteConnection, name: string): Promise<number> {
    return (await connection.queryAsync(new SqlQuery(`PRAGMA ${name}`)))[0]?.readInteger(name) ?? -1;
  }
}
