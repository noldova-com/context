# noldova.context.text

Text building blocks for CONTEXT libraries and parsers: a read-only view of part
of a string, a string builder, line-terminator rules, decoding of three-digit
octal escapes, an order of strings by Unicode code point, semantic versions and
their order, Unicode identifier classification, and `String` additions that importing the package installs.

## Install

```bash
npm install @noldova/context.text
```

## Use

```ts
import { CodePointComparer, EcmaScriptLineTerminator, OctalEscapeService, ReadOnlyStringSpan, SemanticVersion, StringBuilder, UnicodeCodePointService } from "@noldova/context.text";

const span = new ReadOnlyStringSpan("hello world", 6, 5);
span.toString(); // "world"
span.slice(1, 3).toString(); // "orl"; indexes are relative to the span.

const builder = new StringBuilder();
builder.append("hello").append(" ").append("world");
builder.toString(); // "hello world"

const terminator = new EcmaScriptLineTerminator();
terminator.getLength("a\r\nb", 1); // 2: CRLF.

// Linux's mount tables write a space in a mount point as \040; split each
// line into its fields first, then decode each field. Each escape becomes one
// character, so formats that escape UTF-8 bytes, such as git's quoted paths,
// need a decoder of their own.
OctalEscapeService.decode("/media/USB\\040Drive"); // "/media/USB Drive"

// The same order under every locale, as UTF-8 bytes sort.
["b", "a", "B", "@scope/a"].sort(CodePointComparer.compare); // ["@scope/a", "B", "a", "b"]

// Versions in Semantic Versioning's order: a pre-release comes before its release.
["1.10.0", "1.9.0", "1.10.0-rc.1"].map(t => SemanticVersion.parse(t)).sort(SemanticVersion.compare).join(" "); // "1.9.0 1.10.0-rc.1 1.10.0"

UnicodeCodePointService.isIdentifierStart("a".codePointAt(0)!); // true
String.isAsciiOctalDigit("7"); // true
```

Lengths and offsets count UTF-16 code units, as JavaScript strings do. The
declaration file `api/index.d.ts` documents every member with its contract and
examples.

## One copy

An app loads one copy of the package, since its `String` additions can be
installed only once. The CONTEXT packages take it as a peer in a range, so npm
installs one copy for packages that need different versions in that range. A
second copy that loads anyway refuses to load with an `Error` saying two copies
are loaded; `npm ls @noldova/context.text` shows which packages bring each.

## License

MIT; see `LICENSE`. The Unicode identifier tables come from the Unicode
Character Database, under the Unicode License v3 in `THIRD-PARTY-NOTICES.txt`.
They are generated from the Unicode 15.1 `ID_Start` and `ID_Continue`
properties in
[DerivedCoreProperties.txt](https://www.unicode.org/Public/15.1.0/ucd/DerivedCoreProperties.txt),
whose SHA-256 is
`f55d0db69123431a7317868725b1fcbf1eab6b265d756d1bd7f0f6d9f9ee108b`.
