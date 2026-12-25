# CONTEXT library topology

**Scope:** Framework-library ownership, package topology, global identities, extensions, support classification, TypeScript declaration mapping, and the data packages' host boundary

## 1. One source of truth

CONTEXT libraries are ordinary TypeScript projects compiled by the ordinary CONTEXT source compiler.
Their `.ctxl` artifacts contain executable code and all required public semantic metadata; type-only sources produce semantic metadata without invented runtime behavior.

Vendored declarations follow the conformance-only intake rules in `TYPESCRIPT-COMPATIBILITY.md`.
CONTEXT defines its own class-based library API while matching accepted TypeScript and ECMAScript observable behavior.

Keywords, primitive keyword types, syntax, binding rules, and language constructs remain compiler responsibilities.
Public identities such as `Array<T>`, `String`, `Promise`, and `Map` belong to library packages, and CONTEXT creates no public `Native*` parallel identity for them.
For a built-in global that TypeScript represents as an instance interface, a constructor interface, and one declared value, CONTEXT maps the runtime object to one concrete class; a constructor interface may describe the framework's call and construction projection, but APIs return the concrete class.
The compiler owns any associated primitive keyword type.

## 2. Core

`noldova.context.core` is the lowest ordinary library package.
It owns the public contracts and implementations of its foundational types: `Object`, `Function`, primitive wrappers, and property descriptors; `Array`, `ReadonlyArray`, `String`, `RegExp`, and their core identities; the concrete iterator and regular-expression result identities those APIs require; `IArguments` and other foundational call identities; the ECMAScript base `Error` hierarchy; and TypeScript's type-only utility types, which Core's own standard signatures use, as `Object.freeze` returns `Readonly<T>`.
Core owns the complete accepted standard behavior of every identity it owns and splits none across packages.
Behavior that belongs to or needs an identity a higher package owns is added by that package as an extension, as section 5 shows.
Separately accepted CONTEXT additions use the extension-method contract in `ARCHITECTURE.md`.

During the stage-zero bootstrap, Core augments host global identities with accepted CONTEXT additions, declares no class sharing a built-in global's name, and may add foundational value types of its own.
The accepted Core additions are the `Object` value checks `isBigInt`, `isBoolean`, `isFunction`, `isNull`, `isNullOrUndefined`, `isNumber`, `isObject`, `isPlainObject`, `isString`, `isSymbol`, and `isUndefined`; `String.empty`, `String.format`, `String.isNullOrEmpty`, and `String.isNullOrWhitespace`; and the ASCII decimal-digit, hexadecimal-digit, and letter classifications.
`isPlainObject` is a shared need: `noldova.context.json` uses it to tell the records JSON can carry from other objects, and Core's consumers use it where they check for a record of fields, which `typeof` and `isObject` can't tell apart from arrays, class instances or functions; the host has no equivalent.
Every bootstrap augmentation is recorded for re-analysis by its owning standard-library campaign.
A Core type that needs a host primitive declares the host contract as a typed ambient declaration rather than importing a host module.
Core temporarily hosts the `nameof` shim under `LANGUAGE-SURFACE.md`; that shim creates no dependency on a reflection package.

The framework projection of `String` remains callable: `String(value)` returns a primitive string, while `new String(value)` returns the concrete class.
The future Runtime owns callable, indexed-property, and prototype-observable projection; Core does not simulate them with a second source function or Node-specific property wiring.

Core does not own console, environment, process, threading, files, paths, networking, general collections, promises, typed memory, date and time, internationalization, reflection, JSON, URL, DOM, Worker APIs, compiler metadata, SDK tools, or operating-system services.
Package size never justifies moving an unrelated responsibility into Core.

## 3. Package responsibilities

| Package | Responsibility |
|---|---|
| `noldova.context.core` | Foundational global identities with their complete standard behavior, utility types, and base Errors |
| `noldova.context.exceptions` | Additional CONTEXT exceptions (`EXCEPTIONS-CONTRACT.md`) |
| `noldova.context.collections` | Collections and their queries: `Enumerable` with the query operators, `List`, `Dictionary`, `HashSet`, `Queue`, `Stack`, `ChunkedList`, their read-only views, comparers, and collection algorithms; planned: weak collections |
| `noldova.context.text` | Additional text abstractions and accepted String augmentations; planned: ECMAScript URI encoding functions |
| `noldova.context.json` | JSON reading; planned: serialization |
| `noldova.context.processes` | Process identities, listing the machine's processes and ending a process tree (section 8) |
| `noldova.context.threading` | Cancellation: `CancellationTokenSource`, `CancellationToken`, their registrations and `OperationCanceledException` |
| `noldova.context` | The `ctx` command host: project-file reading and the command providers it runs (section 9) |
| `noldova.context.query.expressions` | Expression trees: the immutable expression classes, their factories and operators, their source text and expression replacement; no evaluation or translation |
| `noldova.context.query` | Queries built as expression trees, the query provider contract, and the in-memory provider that runs the trees on `Enumerable`; their results are asynchronous |
| `noldova.context.data` | The provider-independent data model: data sources, connections, transactions, migrations and their history, the change feed, and `DbContext` with its options (section 7) |
| `noldova.context.data.sql` | The SQL implementation of the data model: the schema model, the migration builder, the SQL dialect, and SQL connections, transactions, migration history and change feed |
| `noldova.context.data.sql.sqlite` | The SQLite provider: its dialect, its connection, and `useSQLite` |
| `noldova.context.data.sql.postgresql` | The PostgreSQL provider: its dialect, its connection, `usePostgreSQL`, and the PostgreSQL client it talks to its server through (section 7.5) |
| `noldova.context.sdk` | The SDK's development commands for `ctx`: `build`, which builds a project and the projects it depends on in dependency order, running the plugins of the packages each names first (section 10) |
| `noldova.context.data.tools` | The data context's commands for `ctx`: `migrations add`, which writes a migration, the model snapshot and the migrations list from a context's model (section 7.6) |
| `noldova.context.testing` | The test framework: discovery of decorated test classes, parallel runs in worker threads, assertions, reports and code coverage (`TESTING-CONTRACT.md`) |
| `noldova.context.diagnostics` | The diagnostic model parsers and tools report through: codes, categories, message chains, locations and templates (`DIAGNOSTIC-CONTRACT.md`) |
| `noldova.context.parsers` | The shared parser foundation: sources, spans, line positions, the reader, and the lexer and parser bases; no grammar |
| `noldova.context.parsers.regex` | The ECMAScript regular expression parser |
| `noldova.context.parsers.typescript` | The TypeScript parser |

Experimental resource-management and Temporal surfaces extend these owners or belong to separately accepted packages.
ECMAScript years and TypeScript `lib.*.d.ts` filenames never become package identities.

A package joins CONTEXT only with what survives its move onto its own compiler and Runtime: its public API names the language's own built-ins, such as `Promise`, iterators and typed arrays, and CONTEXT's types, never a host's, such as `AbortSignal`, `Worker`, `MessagePort` or a `node:` module's.
Behind that API, a package may use host modules during the bootstrap, as sections 7 to 9 describe.
Work that exists only because of a host, such as slicing work for a single-threaded event loop or a message protocol for workers, stays with the application that needs it, since the Runtime replaces it.

## 4. Dependency direction

The accepted direct library dependencies are:

| Package | Direct library dependencies |
|---|---|
| Core | None |
| Exceptions | Core |
| Collections | Core, Exceptions |
| Text | Core, Exceptions, Collections |
| JSON | Core, Exceptions |
| Processes | Core, Exceptions, Collections |
| Threading | Core, Exceptions |
| Context (the host) | Core, Exceptions, JSON |
| Query.Expressions | Core, Exceptions |
| Query | Core, Exceptions, Collections, Query.Expressions |
| Data | Core, Exceptions |
| Data.Sql | Core, Exceptions, Data |
| Data.Sql.SQLite | Core, Exceptions, Data, Data.Sql |
| Data.Sql.PostgreSQL | Core, Exceptions, Data, Data.Sql |
| Data.Tools | Core, Exceptions, Collections, JSON, Context (the host), Data, Data.Sql, Diagnostics, Parsers, Parsers.TypeScript |
| Testing | Core, Exceptions, Collections, Text, Processes |
| Diagnostics | Core, Exceptions |
| Parsers | Core, Exceptions, Collections, Text, Diagnostics |
| Parsers.Regex | Core, Exceptions, Text, Diagnostics, Parsers |
| Parsers.TypeScript | Core, Collections, Text, Diagnostics, Parsers, Parsers.Regex |

`PACKAGE-CONTRACT.md` owns graph validation and source-import permissions.
During partial stage-zero implementation, a package declares only the dependencies its implemented slice uses.

## 5. Identity and extension ownership

One package owns each public identity.
Another package may add cohesive behavior without becoming a second owner:

```text
Core owns String and its complete accepted standard behavior
  -> Text may add separately accepted CONTEXT behavior
```

An extension augments the owning identity's instance or constructor contract and its corresponding runtime prototype or value.
It never exposes a parallel public `StringExtensions`, `ObjectExtensions`, or equivalent identity.
Concrete result and iterator identities required by a Core-owned member remain in Core so the lowest package acquires no reverse dependency; higher package-specific adapters remain with their concrete owners.

Text owns `ReadOnlyStringSpan`, `StringBuilder`, `SemanticVersion`, the `LineTerminator` contract with its `EcmaScriptLineTerminator`, `CodePointComparer`, `OctalEscapeService`, and `UnicodeCodePointService`; Collections owns `BinarySearchService`, which `UnicodeCodePointService` uses, and the collections with their query operators; arrays stay the host's, and `Enumerable.from` gives any iterable the operators.
`UnicodeCodePointService` holds the Unicode 15.1 `ID_Start` and `ID_Continue` ranges from `DerivedCoreProperties.txt` (SHA-256 `f55d0db69123431a7317868725b1fcbf1eab6b265d756d1bd7f0f6d9f9ee108b`), and its test pins every code point's classification by a hash.
Their contracts are documented in the packages' public APIs.
Text's accepted `String` augmentations are the ASCII binary-digit and octal-digit classifications.
`appendLine` and every environment-selected newline remain deferred until the Environment and Runtime package boundaries are accepted and implemented.
Generic source mapping consumes an explicitly selected `LineTerminator`; lexical whitespace and line-break policy remain with each language parser.

Query.Expressions owns the expression classes and the operations every consumer needs; a package that runs or translates expressions adds that operation as an extension method on `Expression`, as `ARCHITECTURE.md` section 4 describes: Query its interpreter, and later Data.Sql its SQL translation, whose base rejects an expression it can't translate.

## 6. Framework environments and campaigns

The stable portable environment composes the accepted stable packages.
Web and Worker environments are optional and share common Web packages rather than duplicating identities.
ESNext behavior is experimental until explicitly adopted into the stable environment.
Script Host is not an adopted Runtime environment; its vendored declarations remain conformance evidence.
Node APIs are not TypeScript built-ins and require a separate future framework or package decision; sections 7, 8 and 9 record the package decisions taken so far, the data providers', Processes' and the command host's.
The exact framework identities and the complete Web package topology remain deferred.

Implementation of a standard-library global begins with the complete surface inventory defined by `TYPESCRIPT-COMPATIBILITY.md`.
A campaign selects one public identity and its complete dependency closure; prerequisite identities may be implemented within it, and unrelated work does not replace or suspend it.
Every inventoried declaration, member, overload, augmentation, symbol member, deprecated member, and related type is assigned to its identity owner or extension owner and receives one machine-readable ledger classification:

| Classification | Contract |
|---|---|
| Required | Supported by every framework that includes its owner |
| Deprecated required | Still supported; deprecation metadata and replacement guidance are preserved |
| Optional framework | Supported only when its declared environment is referenced |
| Excluded environment | Not supplied by an adopted framework, with one explicit reason |
| Compatibility only | Vendored aggregator, alias, or empty placeholder with no CONTEXT runtime API |
| Temporarily unimplemented | Development failure; never an accepted exclusion or inapplicability reason |

Each ledger entry records its framework, type-only or runtime-bearing status, and expected result when its owning environment is absent.

CONTEXT additions are recorded separately and never satisfy an upstream entry.
The ledger also records each upstream interface or type alias mapped to a concrete class; a declaration-kind difference never hides an unimplemented member or observable difference.
A campaign remains in progress until every applicable upstream entry is implemented through every required layer and verified, every accepted exclusion has an objective framework reason, and the unaccounted count is zero.

Deprecation does not authorize removal, an extra compiler error, or behavior change under the pinned TypeScript surface.
The deprecated status required for semantic tooling is public `.ctxl` metadata; explanatory documentation and replacement prose may travel in `.ctxd`.
The compiler emits a diagnostic only when accepted TypeScript behavior requires one, and the language server presents the same fact from package metadata.

## 7. Data packages and their host boundary

The data packages are framework code: a portable data model, a SQL layer that stores it in tables, and one provider package for each database engine.

### 7.1 Portable model and host providers

Data and Data.Sql are portable: they import no host module and perform no I/O.
Everything that reaches a database is an abstract member a provider implements: a connection's open, close and statements, a transaction's commit and rollback, and the dialect's SQL forms.

A provider package is the only place a database engine or the network is reached, and it is the host boundary for every Node module it needs.
During the Node bootstrap, the SQLite provider uses `node:sqlite`, `node:fs` and `node:path`, and the PostgreSQL provider reaches its server only through `node:net` and `node:tls`, with `node:crypto` for its SCRAM-SHA-256 sign-in, and also uses `node:buffer`, `node:stream`, `node:fs/promises`, `node:timers` and `node:perf_hooks`.
Each file that imports one of them carries the Node note in `TESTING-CONTRACT.md` section 1.
When the Runtime owns files and networking, each provider moves onto the Runtime's contracts, and neither the portable packages nor a provider's public API changes for it.

No provider belongs to a framework composition: an application takes the one it uses as an ordinary package dependency, and a portable package never depends on a provider.
No CONTEXT package depends on a third-party package: the PostgreSQL client is CONTEXT's own code, as section 7.5 says.

### 7.2 Asynchronous operations

A network database can't answer synchronously, so every data operation that reaches a database is asynchronous, on SQLite too, so that an application's code is the same on both engines.
Executing, inserting and querying, beginning, committing and rolling back a transaction, migrating, closing, and appending to and reading the change feed each return a `Promise` and take the `Async` suffix.
Opening a connection stays synchronous and never waits on a network, so a context still opens its database in its constructor: SQLite opens its file, creating its folder, when the connection opens, and PostgreSQL connects on the connection's first operation.
Connections, transactions and contexts implement `AsyncDisposable`, so a caller writes `await using`.
The SQLite provider settles each promise from `node:sqlite`'s synchronous call, so its results and their order are those of the synchronous calls.
Building a schema, a migration or a query does no I/O and stays synchronous.

A connection is one session whose operations take turns.
A transaction holds the connection from its start until it commits or rolls back, and any operation started meanwhile, from any caller, statements and other transactions alike, waits for its turn, so two callers never share a transaction.
Inside a transaction's action, everything goes through the transaction the action receives: its statements, a nested transaction through its `runInTransactionAsync`, which joins it, and the change feed, given the transaction.
Never call the connection inside an action: that call waits for a turn that comes only after the action ends, so it never settles.
The portable packages can't tell an action's own calls from another caller's without a host's asynchronous context, so the transaction is passed explicitly.

### 7.3 Dialects

The SQL in Data.Sql, its own tables' included, is written once and rendered through the dialect, which owns every form the two engines spell differently:
- an identifier: quoted with double quotes, which both engines accept, so a mixed-case name such as `entityId` keeps its case in PostgreSQL;
- a column type: an integer is SQLite's `INTEGER` and PostgreSQL's `BIGINT`, and text is `TEXT` in both;
- a generated key: SQLite's `INTEGER PRIMARY KEY AUTOINCREMENT` and PostgreSQL's `BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`;
- a transaction's begin: SQLite's `BEGIN IMMEDIATE`, which takes the file's write lock at once, and PostgreSQL's `BEGIN`;
- a lock until the transaction ends: none in SQLite, whose transactions already hold the write lock from their begin, and PostgreSQL's `pg_advisory_xact_lock`.

The rest belongs to the provider's session, which runs the statements:
- a parameter: every query writes `?`, which SQLite takes as it is, and the PostgreSQL session rewrites to `$1`, `$2`, so the queries of an application stay the same on both;
- an insert's new key: SQLite's last-row identifier, and PostgreSQL's `lastval()`, read in the same session right after the insert.

The PostgreSQL rewrite scans the statement as the server's lexer does: it leaves `?` alone inside quoted text (`'…'`, `E'…'` with its backslash escapes), quoted identifiers, dollar-quoted text (`$$…$$` and `$tag$…$tag$`), and `--` and `/* */` comments, nested ones included.
It refuses with `DataException`, rather than guess, PostgreSQL's own operators spelled with a question mark: `?|` and `?&`, any `?` joined to another operator character (such as the geometric `?-` and `?#`), and `?` used as the `jsonb` operator, which it tells from a parameter by what comes before it: a parameter follows an operator, a comma, an opening parenthesis or a keyword, and an operator follows an operand, such as a column name, a literal or a closing parenthesis.
It also refuses a statement whose count of placeholders differs from its count of parameters.
An application that needs those operators calls their functions instead, such as `jsonb_exists`.

Both insert keys read the last key the session generated, so they assume that the insert fires no trigger that inserts into another table with a generated key; the framework's own tables have no triggers.

A value read from a database is text, a number, or null, in both providers.
The PostgreSQL provider reads a `BIGINT` as a number when it is a safe integer and throws `DataException` otherwise, as the SQLite provider throws for a value of another kind.

### 7.4 Connections, migrations and the change feed

A SQL connection runs its statements on one session a provider supplies, and its transactions over the same session.
A PostgreSQL connection holds one server session, reserved from the client's pool, until it is closed or the server ends it, and then reserves a new one on its next operation outside a transaction, so a transaction and the order of its statements behave as on one SQLite file handle; the data source's location is the server's connection string, which the provider never writes into a message, an exception or a log.
Migrating takes a lock first, so that several processes starting at once apply each migration once: SQLite's write lock on its file, which `BEGIN IMMEDIATE` takes and a busy timeout of five seconds waits for, and PostgreSQL's transaction-scoped advisory lock.
Appending to the change feed, and reading it, take the same kind of lock until the transaction ends, so the feed's sequence numbers become visible in order and a reader of the changes after a sequence never skips one that commits later.
Reading the migration history takes the migration lock too, and both create their table under their lock, in a transaction, since two PostgreSQL sessions running `CREATE TABLE IF NOT EXISTS` for the same table at once can both try to create it, and one then fails.

### 7.5 The PostgreSQL client

The PostgreSQL provider's client is a port of postgres.js (`porsager/postgres`) at its `v4.1.0` tag, commit `d84da749342240a4c1fb44e4f9a6b22d2350fb7b`, rewritten in CONTEXT's style: classes, `Resources`, the package's exceptions, and the code rules in `ARCHITECTURE.md`.
postgres.js is under the Unlicense and has no dependencies, so the port owes no notice; the package's README names the source, its tag and commit, and what changed from it.

The port keeps, from `src/`, the connection, the pool, the entry point's options and client, the type conversions, the sign-in with SCRAM-SHA-256 and TLS, the protocol messages, queries with their cursors and COPY streams, the socket, errors, and results.
It leaves out `subscribe.js` (logical replication), `large.js` (large objects), `cf.js` (Cloudflare sockets), `diagnostics.js` (the diagnostics channels), and `build.js` (the tagged-template query builder), since Data.Sql renders every statement as text with parameters, and the password file.
It reads the TLS certificate options, `sslrootcert`, `sslcert`, `sslkey` and `sslpassword`, from the files the connection string names.
The client is internal to the package: the provider's connection is its only user, and the package's public API is the provider's.

### 7.6 The data tools

`noldova.context.data.tools` gives `ctx` the `migrations` command, for development only: an application never loads it at run time.
`migrations add` reads the project's sources and its compiled output, and compares the context's model with the snapshot of its last migration, as `SqlSchema` and `SchemaDiffer` give them; it writes the migration, the new snapshot and the list of the context's migrations, and reads no migration's operations.
The model's types come from one place, `EntityTypeReader`, which reads each mapped entity's property types from its source with Parsers.TypeScript, so that it is the only part to change when the SDK's checker gives types.

The package's one host boundary is `ProjectSources`: during the Node bootstrap it reads the project's `tsconfig.json` and sources and writes the generated files through `node:fs/promises`, builds paths with `node:path`, imports the compiled context, the compiled snapshot and the provider through `node:url`'s file URLs, and resolves the provider from the project file's folder with `node:module`'s `createRequire`, as the command host does.
Its file carries the Node note in `TESTING-CONTRACT.md` section 1, and when the Runtime owns files and module loading it moves onto the Runtime's contracts without a change to the command.

## 8. Processes and its host boundary

`noldova.context.processes` ends a process and every process it started, for any package or application that starts processes, so none of them needs a test package or a way of its own.
It depends on Core, Exceptions and Collections only, and its public API is `ProcessIdentity`, `ProcessEntry`, `Processes`, `ProcessTree`, `ProcessTreeEndOptions` and its exceptions; the identities and entries it returns are an `IReadOnlyList`.
`noldova.context.testing` uses it to end the processes a stopped test left, with `ProcessTree.endDescendantsAsync` from the run's own identity, so the run itself is never signalled.

During the Node bootstrap it reaches the operating system through `node:child_process`, `node:events`, `node:fs/promises`, `node:net`, `node:os`, `node:path`, `node:readline` and `node:timers/promises`, and each file that imports one of them carries the Node note in `TESTING-CONTRACT.md` section 1.
It lists processes through one lister process per system listing, started on first use, unref'd, and ended once no call has used it for two seconds, taking one request at a time; its script is the only part that differs by system, with the signals it sends: `sh` running `ps` on Linux and macOS, and on Windows `powershell.exe`, which defines a few `ntdll` calls with Reflection.Emit, so no compiler runs, and reads every process with one `NtQuerySystemInformation` call, without WMI.
A process is ended only while it is proven to be the one meant, never by its id alone.
On Linux and macOS the package stops it with the host's `process.kill`, lists again, and ends it only when that listing shows it stopped and with its own start; whatever else took the id gets `SIGCONT` at once, so a stranger may stand still for a moment.
The start is compared in the kernel's clock ticks on Linux and in 100 ns on Windows; `ps` on macOS gives it only to the second.
On Windows the lister ends it, through a handle on which it compared the creation time, and answers for each process whether it was ended, another one, gone or refused; without that answer nothing is ended.
The lister gets ready within its own 45 s limit, apart from a call's limit, which starts once the lister is ready, since a fresh `powershell.exe` can take many seconds to start; one that ends is started again on the next call.
A listing that leaves out the process that asked for it is incomplete: the lister lists again, three times at most within the call's limit, and then throws, so a partial listing never reads as an ended tree.
A line of a listing that is not a process id, parent id, group id, state and start time makes the listing throw, so a malformed answer never reads as a process.
When the Runtime owns processes, the package moves onto its contracts, and its public API doesn't change for it.

## 9. The command host and its host boundary

`noldova.context` is the `ctx` command host that `RUNTIME-AND-SDK.md` section 2 describes, and its npm package `@noldova/context` installs the `ctx` command.
It depends on Core, Exceptions and JSON only, and its public API is `CommandHost`, `Command`, `CommandContext`, `CommandOutput`, `ConsoleOutput`, `Project`, `ProjectEntryPoint`, `ProjectKind` and its exceptions; providers such as the SDK and Data.Tools depend on it for `Command`, and it depends on none of them.

During the Node bootstrap it reads the project file through `node:fs/promises`, resolves each provider from the project file's folder with `node:module`'s `createRequire`, imports providers through `node:url`'s file URLs, builds paths with `node:path`, and writes through `process.stdout` and `process.stderr`; each file that does carries the Node note in `TESTING-CONTRACT.md` section 1.
When the Runtime owns module loading and the console, the package moves onto its contracts, and its public API doesn't change for it.

## 10. The SDK and its host boundary

`noldova.context.sdk` is the default `sdk` provider `RUNTIME-AND-SDK.md` section 2 names, for development only: an application never loads it at run time.
It depends on the command host, Core, Collections, Diagnostics, Exceptions, JSON, Parsers, the TypeScript parser and Text only, and its public API is `BuildCommand` and `SDKException`.
It owns the project graph `PACKAGE-CONTRACT.md` section 5 sets: `ProjectGraphReader` reads `dependencies.projects` from each project file, validates every reference before any build, and gives the projects dependencies first, in their declared order.

Before a project's `tsc`, the build runs the plugins (`RUNTIME-AND-SDK.md` section 3) of the packages its `dependencies.packages` names, in their order, and never their dependencies' plugins.
It reads the project's `tsconfig.json` as `tsc` does, through the project's own `tsc --showConfig`, which needs `rootDir` and `outDir` set there or in a configuration it extends.
A plugin reads the project's sources, parsed once with the TypeScript parser, resolves the declaration a name stands for through imports and re-exports to a project source or a package's declaration file, and changes the build's copy: it replaces text, adds files and reports diagnostics, and an error stops the build before `tsc`.
Two plugins changing the same text fail, naming both.
The project's own source never changes: the build writes a copy of every file under `rootDir` but `outDir`, `_build` and `node_modules`, with the plugins' changes, to `_build/.generated`, and points the `compilerOptions.paths` that name files under `rootDir` at the copy, checks the original with `tsc --noEmit`, then emits the copy into the project's `outDir` with `tsc --noCheck`, and a project no plugin changes gets the one plain `tsc` run.
Every position names the original source: a plugin's diagnostics are made on it, and the build maps `tsc`'s errors in the copy and the emitted source maps back to it, so `node --enable-source-maps` shows original lines.
The plugins and their mechanics live in the SDK's `plugins` folder, and none is public: they exist for the `tsc` bridge, and a public plugin contract, with types, waits for the SDK's own compiler.
The folder keeps its own `PluginResources` and `PluginHost`, so it can be removed whole, without a change elsewhere but the call that runs it.

The package's host boundaries are `BuildHost` and, for plugins, `PluginHost`.
During the Node bootstrap `BuildHost` reads project files and lists folders through `node:fs/promises`, builds paths with `node:path`, resolves each project's `typescript` package from its project file's folder with `node:module`'s `createRequire`, and runs that package's `tsc` through `node:child_process`, reading its output with `node:readline`.
`PluginHost` reads and writes the generated copy and lists inputs through `node:fs` and `node:fs/promises`, reads the configuration with `tsc --showConfig` through `node:child_process`, and finds a package's root with `createRequire`.
Both files carry the Node note in `TESTING-CONTRACT.md` section 1, and when the SDK's own compiler builds projects, `BuildHost` is the only part of the command to change, and the `plugins` folder goes with the `tsc` bridge.
