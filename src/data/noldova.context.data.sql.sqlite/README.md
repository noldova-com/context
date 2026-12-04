# noldova.context.data.sql.sqlite

The SQLite provider of `noldova.context.data.sql`, on the host's
`node:sqlite`: a connection opens a database file with write-ahead logging,
foreign keys on, deleted rows overwritten, and incremental vacuuming, so
`reclaimSpaceAsync` gives the pages a delete freed back to the file system,
shrinking both the database file and its write-ahead log before it
resolves, or rejects while another connection still reads or writes;
it creates its folder and the file when absent, converts a file in another
vacuum mode once, and runs
its statements and transactions one at a time. Inside a transaction's
action, every statement goes through the transaction the action receives.
A migration that changes an existing table rebuilds it from the live schema,
keeping its rows and the indexes whose columns remain. Foreign keys are off
around the migration's transaction and checked before it commits. The
rebuilt table keeps the default of each column the migration doesn't alter,
as the SQL the live schema holds, but not `AUTOINCREMENT`: an
`INTEGER PRIMARY KEY` still numbers new rows, and may reuse the number of a
deleted last row.

## Install

```bash
npm install @noldova/context.data.sql.sqlite
```

## Use

```ts
import { DbContextOptionsBuilder } from "@noldova/context.data";
import "@noldova/context.data.sql.sqlite";

await using context = new NotesContext(new DbContextOptionsBuilder().useSQLite("data/notes.db"));
await context.database.migrateAsync();
```

The declaration file `api/index.d.ts` documents every member with its
contract.

## License

MIT; see `LICENSE`.
