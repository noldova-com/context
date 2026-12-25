# Changelog

**Scope:** What each version of CONTEXT's `@noldova` packages holds, newest first.

Each version's section is written by the pull request that changes the version, from the pull requests merged since the previous version; other pull requests don't edit this file.
Every package moves to each version together, as [VERSIONING-AND-COMPATIBILITY.md](documents/VERSIONING-AND-COMPATIBILITY.md) says.
Versions before 0.0.6 are described in their version pull requests.

## 0.0.24

A run that fails because a test worker doesn't end now says which step of its end the worker is in.

- `@noldova/context.testing`, the failure of a worker that hasn't ended 5 seconds after its last class (#161, for #160):
  - it says whether the worker heard that it is to end, whether its event loop ran empty and what keeps it open, or how much of its coverage is written, and after how many milliseconds each step came;
  - it says how much processor time the run used meanwhile, how many other workers were left, how many processors the machine has and, except on Windows, which doesn't measure it, its average load;
  - the limit of 5 seconds stays, and nothing is tried again. What makes a worker hang isn't known yet, so #160 stays open.
- No other package's source changes.
- Moving from 0.0.23: no caller's code changes.

## 0.0.23

`@noldova/context.text` reads, writes and compares version numbers with `SemanticVersion`, as [Semantic Versioning 2.0.0](https://semver.org/) defines them.

- `@noldova/context.text`, new class `SemanticVersion` (#157, for #129):
  - `parse` and `tryParse` read a complete version, strictly: a `v`, a space, a missing number or a leading zero isn't accepted, where `parse` throws `ArgumentException` and `tryParse` gives null;
  - `tryParseShortened` also takes a version without its last numbers, such as `2.1`, and reads each missing one as 0;
  - `compareTo` and `compare` order versions by the specification's precedence: `1.9.0` before `1.10.0`, a pre-release before its release, and the build after `+` doesn't count;
  - the three numbers go up to `Number.MAX_SAFE_INTEGER`; a number in a pre-release can have any size.
- No other package's source changes.
- Moving from 0.0.22: no caller's code changes.

## 0.0.22

`ProcessTree` ends a process only while it is proven to be the one meant, so an id that passed to another program in between ends nothing of that program.

- `@noldova/context.processes`, `ProcessTree.endAsync` and `endDescendantsAsync` (#154, for #153):
  - on Linux and macOS a process is stopped first and ended only once a new listing shows it stopped and with its own start time; whatever else took the id gets `SIGCONT` at once and is left alone;
  - on Windows the process lister opens the process, compares its creation time on that handle, and ends it through the same handle, so the id can't pass on in between. If the lister is gone or too slow, the call throws and nothing is ended by its id alone;
  - a process's start is compared more exactly, in the kernel's clock ticks on Linux and in 100 ns on Windows; macOS tells it only to the second, so there a program that started in the same second as the process whose id it took can't be told from it;
  - when a call fails, each process it stopped and didn't end goes on running;
  - a process once ended is only waited for, no longer ended again in each round.
- No other package's source changes.
- Moving from 0.0.21: no caller's code changes. `ProcessTreeEndException.survivors` can now also name a process that couldn't be ended because it was never proven to be stopped.

## 0.0.21

A test that ran past its limit always fails, a worker that doesn't end leaves the other workers' tests alone, a failing clean-up no longer hides why a test failed, and a package can name a field as `JsonReader` does.

- `@noldova/context.json`: `JsonReader.formatKeyPath(parent, key)` gives the path of a child field as the reader's own failures name it, `$.params.name` for a plain name and `$["a.b"]` for any other key, for a check of your own on a field that was already read (#147, for #113).
- `@noldova/context.testing`:
  - a test that ends at or past its limit now fails with `TestTimeoutException` also when it never gave control back to a timer, such as one that awaits only settled promises; before, it passed. A failure of its own still comes first (#144, for #143);
  - a worker that doesn't end within five seconds after its last class still fails the run, with the same message, but the other workers now finish their class and end by themselves, so their tests clean up. The five seconds are counted in 50 turns of 100 ms, so a machine that stands still for a while no longer uses them up (#145, for #8);
  - when a test fails and its `using` or `await using` clean-up then fails too, the report shows the test's own error first and each clean-up's error after it, on a `clean-up:` line, where before it showed only "An error was suppressed". A parallel run gives the same report, and its results carry the `SuppressedError` with both errors (#146, for #142).
- No other package's source changes.
- Moving from 0.0.20: no caller's code changes; a test that ran past its limit without being noticed now fails, and needs less work or a longer limit of its own.

## 0.0.20

The process lister ends once no call has used it for two seconds, and notices its end by its exit.

- `@noldova/context.processes`: the lister process is kept while calls use it and ends once no call has used it for 2 seconds, and the next call starts another, which took about 0.2 s on a Windows PC. On Windows, a pipe the lister inherited from a child another thread was starting at the same moment is now held at most that long, where before it was held for the life of the thread and a wait for that child's `close` hung. The package notices the lister's end by its exit, with up to 1 s more for its last output, so a process that still holds the lister's output no longer delays it. The README gives the Windows rule for code that starts children from several threads (#131, for #130).
- `@noldova/context.testing`: a run that leaves a worker behind no longer starts the process lister at that moment; it starts it once its results are written (#131, for #130).
- No other package's source changes.
- Moving from 0.0.19: nothing in a caller's code changes; code that lists processes more than 2 s apart pays a lister start for each listing.

## 0.0.19

A data context maps its entities to tables by convention and configuration, migrations can drop and change what they created, deleting data removes its change-feed records and frees SQLite's space, and strings compare with or without letter case.

- `@noldova/context.core`: `String.equals(left, right, comparison)` compares two strings as `StringComparison.Ordinal` or `StringComparison.OrdinalIgnoreCase` says (#103, for #28).
- `@noldova/context.data`:
  - a context's model: `DbContext.model` maps each entity class to a table, its properties to columns, its key and its relations, by convention (table and column names from the class and its properties, the key `id` or `<Entity>Id`, foreign keys named from the navigation and the principal's key, names matched in any letter case with an exact match first) and by configuration in `onModelCreating` (`ModelBuilder.entity(T)` with `toTable`, `hasKey`, `property(...).hasColumnName` and `hasOne(...).hasForeignKey`). A context passes a `ModelSnapshot` as its constructor's new optional third argument, since property types are erased at run time; the model is built once per context class. Each mapping error is a `DataException` of its own, thrown when `model` is read: `AmbiguousRelationException`, `ColumnMappedTwiceException`, `EntityKeyMissingException`, `EntityPropertyMissingException`, `ForeignKeyMismatchException`, `ReferenceMissingException`, `RelationTargetUnmappedException`, `StaleSnapshotException` and `TableMappedTwiceException` (#103, for #28);
  - `PropertyType` (`String`, `Integer`) names a property's type (#103, for #28), and `DbContext.createModelBuilder(contextClass)` runs a context class's `onModelCreating` without constructing it, with `ModelBuilder.entityClasses` listing the classes it mapped (#107, for #106);
  - `ChangeFeed.removeAsync(entity, entityId, transaction?)` removes every change recorded for an entity and returns how many it removed, in the caller's transaction when one is given; a store implements the new abstract `removeCoreAsync` (#124, for #123);
  - the package now depends on `@noldova/context.collections`.
- `@noldova/context.data.sql`:
  - `SqlModelValidator.validate(model, snapshot, dialect)` checks a context's model against its snapshot, the model its migrations were written for, without reading a migration, and throws `SchemaMismatchException`, naming the table and, where it has one, the column, at the first difference (#103, for #28; #107, for #106);
  - `SqlSchema` gives the tables of a model or a snapshot, and `SchemaDiffer.diff` the operations from one set of tables to another (#107, for #106);
  - migrations can drop a table, add, drop and alter a column, and add and drop a primary key and foreign keys, through new `MigrationBuilder` methods and operations, with constraints named `PK_<table>` and `FK_<table>_<column>`; `ColumnBuilder.hasDefaultValue` and `hasDefaultValueSql` give a column a default, and a column made required takes its default in each row that holds `NULL` (#107, for #106);
  - a column's type is the provider's own name, from the dialect's `formatColumnType(PropertyType)`: `TEXT` and `INTEGER` on SQLite, `TEXT` and `BIGINT` on PostgreSQL (#103, for #28);
  - `SqlChangeFeed` removes an entity's changes under the feed's lock; sequences are never reused. `SqlConnection.reclaimSpaceAsync()` frees a database's unused space in the connection's turn, through the dialect's new `reclaimSpaceAsync`, which runs nothing by default (#124, for #123);
  - the package now depends on `@noldova/context.collections`.
- `@noldova/context.data.sql.sqlite`:
  - a change to an existing table rebuilds it from its live schema inside the migration's transaction, keeping its rows, each column's default and the indexes whose columns remain, with foreign keys off around the transaction and checked before it commits; the rebuilt table loses `AUTOINCREMENT` (#107, for #106);
  - a connection opens its file with `secure_delete` on, so a deleted row's bytes are overwritten, and with `auto_vacuum = INCREMENTAL`; a file in another mode is converted once with `VACUUM` on its first open, which needs the file's write lock within the five-second busy timeout. `reclaimSpaceAsync` gives the pages a delete freed back to the file system, shrinking both the database file and its write-ahead log, and rejects with `DataException` while another connection still reads or writes (#124, for #123).
- `@noldova/context.data.sql.postgresql`: alters a table in place, dropping a column's old default before it alters the column (#107, for #106).
- `@noldova/context.sdk` (#109, #110, for #17 and #18) and `@noldova/context.data.tools` (#107, for #106) are marked private and aren't published; the build packs them apart from the release archives (#126, for #125).
- No other package's source changes.
- Moving from 0.0.18:
  - `ColumnType` is gone: a migration's `addColumn(t => t.x, ColumnType.Text)` becomes `addColumn(t => t.x, "TEXT")`, with the provider's type name, and a dialect's `formatColumnType` takes a `PropertyType` (#103);
  - a class that extends `ChangeFeed` must implement `removeCoreAsync`, and one that extends `SqlDialect` must implement `renderAlterColumn` (#107, #124);
  - the first open of an existing SQLite file rewrites it once (#124).

## 0.0.18

The Windows process lister starts without loading a PowerShell module, strings join, lists run an action on each item and read their last element by index, and a cancellation can come after a delay.

- `@noldova/context.processes`: the Windows process lister no longer loads a PowerShell module when it starts, which took about 22 s on Windows arm64; it now works the same with module loading turned off, and still reports the machine's refusal in constrained language (#100, for #99).
- `@noldova/context.core`: `String.join(separator, values)` puts the separator between the values of any iterable (#98, for #94).
- `@noldova/context.collections`:
  - `List.forEach(action)` runs the action on each item in order, and throws `InvalidOperationException` when the action changes the list (#98, for #96);
  - `List`, `ChunkedList` and `ReadOnlyList` answer `last`, `lastOrDefault`, `elementAt` and `elementAtOrDefault` by index, without walking the list; with a predicate, on an empty list or for an invalid position they behave as before (#97, for #93).
- `@noldova/context.threading`: `CancellationTokenSource.cancelAfter(milliseconds)` cancels the source once the delay passes; a later call replaces the pending delay, `cancel` and disposing the source clear it, a canceled source ignores the call, and a disposed one throws `InvalidOperationException`; a delay that isn't an integer from 0 to 2147483647 throws `ArgumentOutOfRangeException`. The source takes an optional `ITimer` in its constructor, the host's timer by default, so the package now uses the host's timer for `cancelAfter`, and a pending delay keeps the process running until it fires or is cleared (#98, for #95).
- No other package's source changes.
- Moving from 0.0.17: nothing in a caller's code changes.

## 0.0.17

A test can attach measured values to its result, and writing to the console no longer fails a test run's leak check.

- `@noldova/context.testing` (#82):
  - `TestContext.current.addAttachment(name, value)` attaches a named text value to the running test's result; `TestContext.current` follows the test across its awaits and throws `TestingException` outside a test, and `addAttachment` throws `ArgumentException` for a blank or repeated name or a value that isn't text, and `InvalidOperationException` once the test ended (#88);
  - `TestMethodResult` and `TestTimeRecord` carry the test's `attachments`, and take them as an optional last constructor argument; the console shows each as `name: value` under the test's line, with control characters escaped, and the results file `CONTEXT_TEST_RESULTS_FILE` names writes them as the test's `attachments` object, left out when there are none (#88);
  - a test that writes to standard output or standard error no longer fails its class with "left MessagePort open", and a test module's writes while it loads no longer hide a port its tests leave open: the worker waits for the writes to reach the main thread before it takes its baseline and before each check (#85).
- No other package's source changes.
- Moving from 0.0.16: nothing in a caller's code changes. A script that reads the results file can read the new optional `attachments`.

## 0.0.16

CONTEXT gets a threading package with cancellation.

- `@noldova/context.threading` (new), on the language's own built-ins only, so it runs on every host (#80):
  - `CancellationTokenSource` cancels the `CancellationToken` it hands out; `cancel()` runs the token's callbacks, the last registered first, and when any throws, throws `CancellationCallbacksFailedException` with every error; `createLinkedTokenSource(...tokens)` makes a source that is canceled when any of the tokens is; once disposed, a source drops its callbacks, a linked one stops watching its tokens, and `cancel` throws `InvalidOperationException`;
  - `CancellationToken` watches for the cancellation: `CancellationToken.none` is never canceled, `register(callback)` returns a `CancellationTokenRegistration` that takes the callback back, and `throwIfCancellationRequested()` throws `OperationCanceledException`, which carries the token;
  - `ThreadingException` is the base of the package's exceptions.
- No other package's source changes.
- Moving from 0.0.15: nothing in a caller's code changes.

## 0.0.15

CONTEXT's processes package lists the machine's processes, and its collections get binary searches.

- `@noldova/context.processes`:
  - `Processes.listAsync()` lists the running processes as an `IReadOnlyList<ProcessEntry>`, through the process lister the package keeps, on Linux, macOS and Windows (#71);
  - `ProcessEntry` is public: a process's `processId`, `parentId`, `groupId` (`null` on Windows, which has no groups), `isZombie` and `startTime`, with its `identity` for `ProcessTree.endAsync`; its constructor takes each field, so a test can stand an entry in for a listed process, and throws `ArgumentOutOfRangeException` for an id or a start time that isn't an integer from 0 (#71);
  - the process lister's start limit is 45 seconds, down from 60, and a lister that isn't ready in time fails with a message giving the limit and how long it was waited for (#69).
- `@noldova/context.collections`:
  - `BinarySearchService.search(items, item, comparison?, index?, count?)` searches a sorted array or `IReadOnlyList` and returns the item's index, or on a miss the complement of the index where it would be inserted; `lowerBound`, `upperBound`, `lowerBoundBy` and `upperBoundBy` return the first position not before, or after, a key, the `By` forms comparing a key selected from each item; a range outside the items throws `ArgumentOutOfRangeException`, and a hole in an array `ArgumentException` (#73);
  - `List.binarySearch(item, comparison?)` and `ChunkedList.binarySearch(item, comparison?)` search the list (#73);
  - `Enumerable` is no longer abstract: a subclass may pass its protected constructor a factory that starts each enumeration, rather than override `[Symbol.iterator]` (#73).
- No other package's source changes.
- Moving from 0.0.14: nothing in a caller's code changes; a subclass of `Enumerable` that overrides `[Symbol.iterator]` works as before.

## 0.0.14

CONTEXT's collections get a list held in chunks that sums its elements' weights.

- `@noldova/context.collections`: `ChunkedList<T>` is a list like `List`, kept in chunks of the size its constructor takes, `new ChunkedList(chunkSize, fill, length?, weigh?)`; a chunk that holds only the fill value takes no storage until an element in it is set, and each chunk keeps its elements' weight sum, so `totalWeight`, `weightBefore(index)`, `nextWeightedIndex(index)` and `previousWeightedIndex(index)` skip chunks that weigh nothing (#66).
- No other package's source changes.
- Moving from 0.0.13: nothing in a caller's code changes.

## 0.0.13

CONTEXT gets a package that ends a process tree and the `ctx` command host, and its test runner, PostgreSQL provider, JSON, Text and SQLite packages get fixes.

- `@noldova/context.processes` (new):
  - `ProcessTree.endAsync(root, options?)` ends a process and every process it started, and `ProcessTree.endDescendantsAsync(root, options?)` ends every process a root started but leaves the root running, on Linux, macOS and Windows (#12);
  - each returns the identities it ended as an `IReadOnlyList<ProcessIdentity>` once none of them runs, or throws `ProcessTreeEndException`, whose `survivors` lists those still running, when its limit passes (#51);
  - `ProcessIdentity` is a process id with its start time, and `ProcessIdentity.readAsync(processId)` reads a running process's;
  - a process listing line it can't read fails with `ProcessesException` naming the line (#51);
  - it takes `@noldova/context.collections` as a peer (#51).
- `@noldova/context` (new): the `ctx` command host (#40, #53).
  - `ctx <command> [arguments]` reads the folder's one `.ctxp`, loads the project's `sdk`, `noldova.context.sdk` when left out, and its `tools`, and runs the provider's command of that name with the project file's path and the arguments after the name, unchanged; a provider's command is an exported class that extends `Command`.
  - `ctx`, `-h` or `--help` lists the project's commands, and `-v` or `--version` prints `Context <version>`.
  - A missing or failing provider, two providers with the same command, an unknown command and an invalid project file each fail with their own message and exit code 1.
  - Installed globally, `ctx` hands the command to the copy installed for the folder's project, when there is one.
  - It has no command of its own: `build`, `run`, `serve` and `watch` will come from the SDK.
- `@noldova/context.testing`:
  - the run ends the processes a stopped test left through `@noldova/context.processes`, which it takes as a peer, and writes how many it ended with each one's id, as `Processes the run ended that were still running under it: 1, process 4242.`; when it can't list or end them, it writes `The run could not end the processes still running under it.` with the cause and ends its own process, as before (#12);
  - on Windows the run lists processes through `powershell.exe`, so it no longer needs Windows Script Host (#12);
  - a failed test whose error isn't an `AssertFailedException` shows the error's stack frames and each `cause` in turn with its own frames;
  - discovery fails on a base class's marked members, which never ran, and on a data-less test method with default or rest parameters, and a throw from work a test left fails the run naming the test;
  - a test's promise that rejects unhandled after the test ended fails the command-line run at the end of whichever class is running, a later class included;
  - when the run's listing of the processes a stopped test left leaves out the run's own process, the run fails with a `TestingException` naming its process id (#12).
- `@noldova/context.data.sql.postgresql`:
  - the default `sslmode` is `prefer` in place of `disable`;
  - bytes after the startup's last message reach the session; an array deeper than 6 dimensions fails, read with `MalformedMessageException` and sent with `DataException`, so a cyclic array parameter no longer recurses forever; and an answer to the SSL request other than exactly `S` or `N` fails with `MalformedMessageException`;
  - a callback that throws fails the operation it belongs to, and a date or time that isn't ISO fails with a `DataException` in place of being read by `new Date(text)`;
  - a lease's `closed` resolves once its released connection is back, in place of staying pending;
  - `PostgreSQLClientException`, extending `DataException`, is the base of the package's own exceptions; `PostgreSQLException` stays the server's error;
  - `Backend.readRowDescription` and `Backend.readDataRow`, which nothing called, are removed, and per-row work is faster with the same behavior.
- `@noldova/context.json`: a number too large to be finite and an integer outside the safe range fail with their own messages, and a path key that isn't a plain name is quoted, as `$["a.b"]`.
- `@noldova/context.text`: a second loaded copy fails with an `Error` saying two copies are loaded.
- `@noldova/context.data.sql.sqlite`: `prepare` refuses text holding more than one statement, which `node:sqlite` would run only the first of.
- No other package's behavior changes; `@noldova/context.collections`, `diagnostics` and `exceptions` get import lines in their declaration examples, and a caught failure is named `exception` throughout the source and the declaration examples (#39).
- The repository's scripts, which other repositories copy: `scripts/suite-script.ts` starts PostgreSQL for the tests and adds the `scripts` test project only when `scripts/config.ts` sets `START_POSTGRESQL` and `TEST_SCRIPTS` to true, and a `config.ts` that leaves one out turns it off (#49).
- Moving from 0.0.12:
  - install `@noldova/context.processes` beside `@noldova/context.testing`, since testing now takes it as a peer, and `@noldova/context.collections` beside processes; npm 7 and later installs both by itself;
  - a PostgreSQL connection that relied on the `disable` default now asks for SSL first and falls back without it; set `sslmode=disable` to keep it unencrypted;
  - a repository that copies the scripts sets `START_POSTGRESQL` and `TEST_SCRIPTS` in its `scripts/config.ts` to keep starting PostgreSQL and testing its scripts;
  - nothing else changes in a caller's code.

## 0.0.12

Every CONTEXT package is published again at one version, including the seven that 0.0.11's release left out.

- `@noldova/context.query` and `@noldova/context.query.expressions` reach npm for the first time, with what 0.0.11 describes (#197, #193).
- `@noldova/context.parsers`, `@noldova/context.parsers.regex`, `@noldova/context.parsers.typescript`, `@noldova/context.testing` and `@noldova/context.text` reach npm at this version; npm had them at 0.0.10, since 0.0.11's release stopped at the first package npm didn't have yet (#206).
- No package's source changes from 0.0.11.

## 0.0.11

CONTEXT gets collections and queries: a collections library, expression trees for queries and the queries built on them, and its PostgreSQL provider, migrations, core and test runner get fixes.

- `@noldova/context.query` (new): `Queryable<T>` builds a query as an expression tree with `where`, `select`, `orderBy`, `orderByDescending`, `thenBy`, `thenByDescending`, `skip` and `take`, and runs it only when a result is asked for, through `toArrayAsync`, `firstAsync`, `firstOrDefaultAsync`, `singleAsync`, `singleOrDefaultAsync`, `anyAsync`, `countAsync` or `for await`; `QueryProvider` is the contract a provider implements, and `InMemoryQueryProvider` runs a query over an `Enumerable` (#197).
- `@noldova/context.query.expressions` (new): immutable expression trees that describe a query's code as data, built with `Expression.constant`, `parameter`, `member`, `unary`, `binary`, `conditional`, `call`, `object`, `property` and `lambda`; `toString` writes an expression as TypeScript source, and `replace` puts one expression in place of another throughout a tree (#193).
- `@noldova/context.collections`: `Enumerable.from(iterable)` gives any iterable the query operators, and `List`, `Dictionary`, `HashSet`, `Queue` and `Stack` are enumerables with read-only views; `IEqualityComparer`, `DefaultEqualityComparer`, `EqualityComparers.by`, `Comparer.compare` and `KeyValuePair` compare and pair their elements; the package now takes `@noldova/context.core` and `@noldova/context.exceptions` as peers (#191).
- `@noldova/context.exceptions`: `InvalidOperationException`, `KeyNotFoundException` and two `ArgumentOutOfRangeException` guards, which the collections throw (#191).
- `@noldova/context.data.sql.postgresql`:
  - a connection closes when the server sends a message whose fields, lengths, terminators or array elements pass its end or don't match its columns, and each query waiting on it fails with a `ConnectionClosedException` whose `cause` is the new `MalformedMessageException`; a malformed message while the session starts fails the start with `MalformedMessageException` (GHSA-h83m-787c-32mg);
  - a pool keeps the keys it derives for SCRAM-SHA-256 sign-in to itself and forgets them once it ends, in place of one cache for the whole process (#202).
- `@noldova/context.data.sql`: `createUniqueIndex` names its index `UX_<table>_<columns>`, so it no longer shares a name with a plain index on the same columns, and a migration whose builder would create two indexes of the same name throws `InvalidOperationException` before anything runs (#196).
- `@noldova/context.core`: `String.isNullOrWhitespace` no longer builds a trimmed copy of the string, with the same results (#200).
- `@noldova/context.testing`:
  - `CONTEXT_TEST_STOP_LIMIT_MILLISECONDS` sets how long the runner waits for a stopped worker, for the runner's own tests; it keeps 5000 ms when unset (#181);
  - the source-map decoder's VLQ constants, `Resources.sourceMapBase64Alphabet`, `sourceMapValueMask` and `sourceMapContinuationBit`, are private constants of `SourceMap`, with no change in behavior (#198).
- No other package's source changes.

## 0.0.10

CONTEXT's text package orders strings by Unicode code point, and its data packages, PostgreSQL provider and test runner get fixes.

- `@noldova/context.text`:
  - `CodePointComparer.compare(left, right)` orders two strings by Unicode code point, a surrogate pair counting as the one code point it encodes, which is the order of their UTF-8 bytes on every locale and host; it returns -1, 0 or 1, so `names.sort(CodePointComparer.compare)` works, and a lone surrogate sorts by its own value (#175);
  - `EcmaScriptLineTerminator`'s example says that an empty string is no line terminator, which is what `isLineTerminator` returns (#169).
- `@noldova/context.data` and `@noldova/context.data.sql`: when an action swallows a nested action's failure, the transaction's `DataException` gives the first such failure as its `cause` (#170).
- `@noldova/context.data`: `DatabaseFacade`'s constructor closes the connection it opened when the provider's migrator or change-feed factory throws, and rethrows the provider's error (#171).
- `@noldova/context.data.sql.postgresql`: once the server ends a connection's session, as a restart, a dropped network, `idle_session_timeout` or `pg_terminate_backend` do, the connection's next operation outside a transaction reserves a new session, and an insert reads its key on the session that ran the insert; inside a transaction, its statements keep failing until it ends (#173).
- `@noldova/context.testing`: a worker that doesn't end within 5000 ms of being stopped is left behind and the run goes on; once the summary and results file are written, the command-line run fails, names each test whose worker was left behind, ends the processes still running under the run, and ends its own process only when that worker still hasn't ended (#156).
- No other package's source changes.

## 0.0.9

CONTEXT's packages take their siblings as peers in a range, its text package decodes octal escapes, and its test runner, data packages, JSON reader and TypeScript parser get fixes.

- Every package: its CONTEXT siblings are peers at `>=0.0.9 <0.1.0` in place of exact dependencies, so one copy of each serves an app whose packages need different versions in that range (#110).
- `@noldova/context.core`: a second copy refuses to load, with an error that names `npm ls @noldova/context.core`, in place of a `TypeError` (#110).
- `@noldova/context.text`: `OctalEscapeService.decode(text)` turns each three-digit octal escape, `\000` to `\377`, into the single character with that code, and leaves other backslashes alone (#162).
- `@noldova/context.testing`:
  - a run fails when a test's promise rejects after the test ended, with a `TestingException` that names the test (#157);
  - test files run in the order of their `/`-separated relative paths, the same on every system (#158);
  - the timing check's stale line says a list measured on several machines drops a file only once it is stale on every one of them (#114);
  - the reporter and coverage analyzer prove values they asserted non-null, with no change to what they report (#115, #125).
- `@noldova/context.data` and `@noldova/context.data.sql`: a statement that fails in a transaction marks it rollback-only, so the connection rolls it back and rejects with `DataException` even when the action caught the failure (#159).
- `@noldova/context.data.sql.postgresql`:
  - a query that a cancel sent for an earlier query stopped runs once more where the connection can retry it, and otherwise fails with a message that says so (#160);
  - SCRAM sign-in refuses a server's iteration count above 1,000,000, derives the key off the event loop so the connection's timeouts keep running, and connections that sign in with the same password, salt and count share one running derivation.
- `@noldova/context.json`: `JsonReader` converts a value reached through several references once, and the result shares it wherever the source does.
- `@noldova/context.parsers.typescript`: the source parser merges the top-level regions it parses again, such as top-level awaits, in one pass over all of them.
  It and `@noldova/context.parsers` and `@noldova/context.parsers.regex` prove the values they asserted non-null, with no change to what they parse or report (#115, #125, #126).
- No other package's source changes.

## 0.0.8

CONTEXT's test runner takes its hang limit from the suite, writes each test's time to a file, and judges test files' times for a timing check kept apart from the suite.

- `@noldova/context.testing`:
  - a command-line run takes its limit from `CONTEXT_TEST_TIMEOUT_MILLISECONDS`, 30 seconds when it's unset, and fails before a test starts on any value but a positive integer within the timer limit less the main thread's grace (#105);
  - with `CONTEXT_TEST_RESULTS_FILE` set, the run writes each test's identity, outcome and duration there as JSON once its tests end (#105);
  - a timed-out test's message gives its limit, "The test did not settle within its limit of 30000 milliseconds." (#105);
  - new classes for a timing check (#105):
    - `TestTimeRecord` reads and writes that file and formats the slowest tests;
    - `TestTimingCheck` judges test files by the median of their times over several runs, against a budget or a time the suite lists, plus a margin, and reads that list from a README;
    - `TestFileTiming` is one file's result, over its limit or listed but within the budget;
  - discovery throws a `TestingException` for a member a class lists without a property descriptor, and a test worker refuses to start without a parent port (#98).
- `@noldova/context.data.sql.postgresql`: the connect and cancel limits run on the client's own `ClientTimers` instead of the global `setTimeout` (#105).
  Its twelve exceptions take their name from the base `Exception`, and each name is unchanged (#93).
- `@noldova/context.data`: `DataException` takes its name from the base `Exception`, and its declaration no longer lists `name`; the name is unchanged (#93).
- `@noldova/context.parsers` and `@noldova/context.parsers.typescript`: the parsers prove the values they asserted non-null, through their types and by splitting flag-keyed methods in two, with no change to what they parse or report (#97, #98, #99, #101).
- `@noldova/context.text`: its README names the Unicode data its identifier tables come from, with the file's SHA-256 (#95).
- No other package's source changes.

## 0.0.7

CONTEXT gets helpers for reading JSON of any shape, and its PostgreSQL provider loads without creating the process's standard streams.

- `@noldova/context.core`: `Object.isPlainObject(value)`, true for an object whose prototype is `Object.prototype` or null, and false for anything else, including an object literal from another realm and a proxy whose prototype can't be read (#83).
- `@noldova/context.json`: `JsonReader.parseValue(text, path?)`, which parses a value of any root, and `readNumberArray(name)` (#83).
- `@noldova/context.data.sql.postgresql`: loading the package no longer makes Node create `process.stdin`, `stdout` and `stderr` (#81); its README says how a cancel behaves, including that PostgreSQL ignores one that arrives between statements (#85).
- No other package's source changes.

## 0.0.6

CONTEXT gets its data packages: a provider-independent data model, its SQL implementation, and SQLite and PostgreSQL providers.

- `@noldova/context.data` (new): data sources, connections, transactions, migrations and their history, the change feed, and `DbContext` with its options (#59).
- `@noldova/context.data.sql` (new): the SQL implementation of that model, with the schema model, the migration builder, the SQL dialect, and SQL connections, transactions, migration history and the change feed (#59).
- `@noldova/context.data.sql.sqlite` (new): the SQLite provider, over the host's SQLite engine (#59).
- `@noldova/context.data.sql.postgresql` (new): the PostgreSQL dialect, CONTEXT's own PostgreSQL client with its protocol, connection pool, types and TLS (#59), and the PostgreSQL provider (#60):
  - `PostgreSQLProvider`, and `usePostgreSQL(location)` on `DbContextOptionsBuilder`, which names the data source after the connection string's database;
  - one reserved client connection per session, with `?` parameters written as `$1`, `$2`, and an insert's key read with `lastval()`.
- `@noldova/context.testing`: a test run fails when a test thread that the run listed as ended by itself wrote no coverage report, since its coverage would be incomplete (#59).
- No other package's source changes.
