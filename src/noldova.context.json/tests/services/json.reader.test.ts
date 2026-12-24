/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonException, JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { ISelfReferencing } from "../fixtures/i-self-referencing.fixture.js";

@TestClass
export class JsonReaderTests {
  private static readonly NESTED_FIELD: string = "a";

  @TestMethod
  public parsesValidText(): void {
    const reader = JsonReader.parse("{\"name\":\"fixture name\"}");

    Assert.areEqual("fixture name", reader.readString("name"));
  }

  @TestMethod
  public rejectsInvalidTextAtTheRoot(): void {
    const exception = Assert.throws(() => JsonReader.parse("{not json"), JsonException);

    Assert.areEqual("$", exception.path);
    Assert.isTrue(exception.message.includes("not valid JSON"));
    Assert.isInstanceOf(exception.cause, SyntaxError);
  }

  @TestMethod
  public parsesTextWhoseRootIsAnyJsonValue(): void {
    Assert.areEqual("[1,\"two\",{\"three\":3}]", JSON.stringify(JsonReader.parseValue("[1, \"two\", {\"three\": 3}]")));
    Assert.areEqual("\"text\"", JSON.stringify(JsonReader.parseValue("\"text\"")));
    Assert.areEqual("42", JSON.stringify(JsonReader.parseValue("42")));
    Assert.areEqual("false", JSON.stringify(JsonReader.parseValue("false")));
    Assert.areEqual("null", JSON.stringify(JsonReader.parseValue("null")));
    Assert.areEqual("{\"name\":\"fixture name\"}", JSON.stringify(JsonReader.parseValue("{\"name\":\"fixture name\"}")));
  }

  @TestMethod
  public rejectsInvalidTextForAnyRootAtItsPath(): void {
    const exception = Assert.throws(() => JsonReader.parseValue("[1,", "$.output"), JsonException);

    Assert.areEqual("$.output", exception.path);
    Assert.isTrue(exception.message.includes("not valid JSON"));
    Assert.isInstanceOf(exception.cause, SyntaxError);
  }

  @TestMethod
  public rejectsAnyRootNestedBeyondTheMaximumDepth(): void {
    const text = `${"[".repeat(JsonReader.maximumDepth + 1)}${"]".repeat(JsonReader.maximumDepth + 1)}`;

    Assert.isTrue(Assert.throws(() => JsonReader.parseValue(text), JsonException).message.includes(String(JsonReader.maximumDepth)));
  }

  @TestMethod
  public rejectsValuesThatAreNotObjects(): void {
    Assert.areEqual("$", Assert.throws(() => JsonReader.fromValue([1, 2]), JsonException).path);
    Assert.areEqual("$", Assert.throws(() => JsonReader.fromValue("text"), JsonException).path);
    Assert.areEqual("$", Assert.throws(() => JsonReader.fromValue(null), JsonException).path);
    Assert.areEqual("$.custom", Assert.throws(() => JsonReader.fromValue(42, "$.custom"), JsonException).path);
  }

  @TestMethod
  public narrowsNestedValuesAndDropsUndefinedMembers(): void {
    const json = JsonReader.toJsonValue({ a: [1, "two", true, null, { b: undefined, c: 3 }], d: undefined });

    Assert.areEqual("{\"a\":[1,\"two\",true,null,{\"c\":3}]}", JSON.stringify(json));
  }

  @TestMethod
  public preservesPrototypeNamedFieldsAsOrdinaryJsonData(): void {
    const text = '{"__proto__":{"marker":true},"constructor":"data","toString":null,"nested":[{"__proto__":null}]}';
    const reader = JsonReader.parse(text);

    Assert.areEqual(text, JSON.stringify(reader.toJson()));
    Assert.isTrue(reader.hasField("__proto__"));
    Assert.isTrue(reader.readObject("__proto__").readBoolean("marker"));
    Assert.areEqual("data", reader.readString("constructor"));
    Assert.isNull(reader.readValue("toString"));
    Assert.areEqual(Object.prototype, Object.getPrototypeOf(reader.toJson()));

    for (const nested of reader.readObjectArray("nested")) {
      Assert.isTrue(nested.hasField("__proto__"));
      Assert.isNull(nested.readValue("__proto__"));
      Assert.areEqual(Object.prototype, Object.getPrototypeOf(nested.toJson()));
    }
  }

  @TestMethod
  public rejectsAnObjectCycleAtTheReferencingField(): void {
    const value: ISelfReferencing = {};
    value.self = value;

    const exception = Assert.throws(() => JsonReader.fromValue(value, "$.payload"), JsonException);

    Assert.areEqual("$.payload.self", exception.path);
    Assert.areEqual("$.payload.self: Circular references cannot be carried as JSON.", exception.message);
  }

  @TestMethod
  public rejectsAnArrayCycleAtTheReferencingItem(): void {
    const value: unknown[] = [];
    value.push(value);

    const exception = Assert.throws(() => JsonReader.toJsonValue(value), JsonException);

    Assert.areEqual("$.0", exception.path);
    Assert.areEqual("$.0: Circular references cannot be carried as JSON.", exception.message);
  }

  @TestMethod
  public rejectsAnIndirectCycleThroughObjectsAndArrays(): void {
    const children: unknown[] = [];
    const value = { children };
    children.push({ parent: value });

    const exception = Assert.throws(() => JsonReader.fromValue(value), JsonException);

    Assert.areEqual("$.children.0.parent", exception.path);
  }

  @TestMethod
  public acceptsSharedObjectsAndArraysWithoutCycles(): void {
    const shared = { name: "shared" };
    const items = [shared];
    const reader = JsonReader.fromValue({ first: shared, second: shared, lists: [items, items] });

    Assert.areEqual('{"first":{"name":"shared"},"second":{"name":"shared"},"lists":[[{"name":"shared"}],[{"name":"shared"}]]}', JSON.stringify(reader.toJson()));
    Assert.isTrue(reader.readValue("first") === reader.readValue("second"));
  }

  @TestMethod
  public convertsEachSharedObjectOnce(): void {
    let reads = 0;
    let level: object = {};
    for (let index = 0; index < 20; index += 1) {
      const below = level;
      level = {
        get left(): object {
          reads += 1;
          return below;
        },
        get right(): object {
          reads += 1;
          return below;
        },
      };
    }

    JsonReader.toJsonValue(level);

    Assert.areEqual(40, reads);
  }

  @TestMethod
  public keepsTheSharingOfADeepChainThatHoldsEachLevelTwice(): void {
    let level: object = {};
    for (let index = 0; index < JsonReader.maximumDepth - 1; index += 1)
      level = { left: level, right: level };

    let levels = 0;
    for (let current = JsonReader.fromValue(level); current.hasField("left"); current = current.readObject("left")) {
      Assert.isTrue(current.readValue("left") === current.readValue("right"));
      levels += 1;
    }

    Assert.areEqual(JsonReader.maximumDepth - 1, levels);
  }

  @TestData(54)
  @TestData(55)
  @TestMethod
  public rejectsASharedObjectReachedAgainTooDeepForItsNesting(deeperLevels: number): void {
    const shared = JsonReaderTests.chain({}, 9);
    const deeper = JsonReaderTests.chain(shared, deeperLevels);

    const exception = Assert.throws(() => JsonReader.toJsonValue({ first: shared, deeper }), JsonException);

    Assert.areEqual(`$.deeper${`.${JsonReaderTests.NESTED_FIELD}`.repeat(deeperLevels)}`, exception.path);
  }

  @TestData(50)
  @TestData(53)
  @TestMethod
  public acceptsASharedObjectReachedAgainWhereItsNestingFits(deeperLevels: number): void {
    const shared = JsonReaderTests.chain({}, 9);
    const deeper = JsonReaderTests.chain(shared, deeperLevels);

    const reader = JsonReader.fromValue({ first: shared, deeper });

    Assert.isTrue(reader.readValue("first") === JsonReaderTests.descend(reader.readObject("deeper"), deeperLevels));
  }

  @TestMethod
  public rejectsValuesJsonCannotCarry(): void {
    Assert.areEqual("$.a.0", Assert.throws(() => JsonReader.toJsonValue({ a: [Number.NaN] }), JsonException).path);
    Assert.areEqual("$.b", Assert.throws(() => JsonReader.toJsonValue({ b: Number.POSITIVE_INFINITY }), JsonException).path);
    Assert.areEqual("$.c", Assert.throws(() => JsonReader.toJsonValue({ c: (): void => undefined }), JsonException).path);
    Assert.areEqual("$.d", Assert.throws(() => JsonReader.toJsonValue({ d: Symbol("s") }), JsonException).path);
    Assert.areEqual("$.e", Assert.throws(() => JsonReader.toJsonValue({ e: 10n }), JsonException).path);
    Assert.areEqual("$", Assert.throws(() => JsonReader.toJsonValue(undefined), JsonException).path);
  }

  @TestMethod
  public rejectsANumberTooLargeToBeFiniteAsOutOfRange(): void {
    const parsed = Assert.throws(() => JsonReader.parse("{\"a\":1e400}"), JsonException);
    const negative = Assert.throws(() => JsonReader.parseValue("[-1e400]"), JsonException);
    const value = Assert.throws(() => JsonReader.toJsonValue({ b: Number.NEGATIVE_INFINITY }), JsonException);

    Assert.areEqual("$.a: A number too large to be finite cannot be carried as JSON.", parsed.message);
    Assert.areEqual("$.0: A number too large to be finite cannot be carried as JSON.", negative.message);
    Assert.areEqual("$.b: A number too large to be finite cannot be carried as JSON.", value.message);
    Assert.areEqual("$.c: A value of type \"NaN\" cannot be carried as JSON.", Assert.throws(() => JsonReader.toJsonValue({ c: Number.NaN }), JsonException).message);
  }

  @TestMethod
  public rejectsAnIntegerANumberCannotHoldExactly(): void {
    const reader = JsonReader.parse("{\"id\":9007199254740993,\"low\":-9007199254740992,\"max\":9007199254740991,\"min\":-9007199254740991,\"none\":null}");

    const exception = Assert.throws(() => reader.readInteger("id"), JsonException);

    Assert.areEqual("$.id: Expected an integer from -9007199254740991 to 9007199254740991, which a number holds exactly.", exception.message);
    Assert.areEqual("$.low", Assert.throws(() => reader.readNullableInteger("low"), JsonException).path);
    Assert.areEqual(Number.MAX_SAFE_INTEGER, reader.readInteger("max"));
    Assert.areEqual(Number.MIN_SAFE_INTEGER, reader.readInteger("min"));
    Assert.isNull(reader.readNullableInteger("none"));
  }

  @TestMethod
  public quotesPathKeysThatAreNotPlainNames(): void {
    const dotted = JsonReader.parse("{\"a.b\":1}");
    const nested = JsonReader.parse("{\"a\":{\"b\":1}}");
    const reader = JsonReader.parse("{\"line\\nbreak\":1,\"0\":2,\"$plain_1\":3,\"items\":[{\"x y\":4}]}");

    Assert.areEqual("$[\"a.b\"]", Assert.throws(() => dotted.readString("a.b"), JsonException).path);
    Assert.areEqual("$.a.b", Assert.throws(() => nested.readObject("a").readString("b"), JsonException).path);
    Assert.areEqual("$[\"line\\nbreak\"]: Expected a string.", Assert.throws(() => reader.readString("line\nbreak"), JsonException).message);
    Assert.areEqual("$[\"0\"]", Assert.throws(() => reader.readString("0"), JsonException).path);
    Assert.areEqual("$.$plain_1", Assert.throws(() => reader.readString("$plain_1"), JsonException).path);
    Assert.areEqual("$.items.0[\"x y\"]", Assert.throws(() => reader.readObjectArray("items")[0]?.readString("x y"), JsonException).path);
    Assert.areEqual("$[\"a.b\"].0", Assert.throws(() => JsonReader.toJsonValue({ "a.b": [Number.NaN] }), JsonException).path);
  }

  @TestData("$", "name", "$.name")
  @TestData("$.params", "_$1", "$.params._$1")
  @TestData("$.bindings", "git.folder", "$.bindings[\"git.folder\"]")
  @TestData("$", "", "$[\"\"]")
  @TestData("$", "0", "$[\"0\"]")
  @TestData("$", "say \"hi\"", "$[\"say \\\"hi\\\"\"]")
  @TestData("$", "two\nlines", "$[\"two\\nlines\"]")
  @TestMethod
  public formatsAChildFieldsPathAsItsOwnFailuresNameIt(parent: string, key: string, expected: string): void {
    Assert.areEqual(expected, JsonReader.formatKeyPath(parent, key));
    Assert.areEqual(expected, Assert.throws(() => JsonReader.fromValue({}, parent).readString(key), JsonException).path);
  }

  @TestMethod
  public rejectsObjectsThatAreNotPlainAtTheMember(): void {
    class Sample {
      public readonly name: string = "sample";
    }

    Assert.areEqual("$.at", Assert.throws(() => JsonReader.toJsonValue({ at: new Date(0) }), JsonException).path);
    Assert.areEqual("$.items.0", Assert.throws(() => JsonReader.toJsonValue({ items: [new Map([["a", 1]])] }), JsonException).path);
    Assert.areEqual("$.sample", Assert.throws(() => JsonReader.toJsonValue({ sample: new Sample() }), JsonException).path);
    Assert.areEqual("$", Assert.throws(() => JsonReader.fromValue(new Sample()), JsonException).path);
  }

  @TestMethod
  public acceptsObjectsWithoutAPrototype(): void {
    const value: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    value["name"] = "bare";

    Assert.areEqual("bare", JsonReader.fromValue({ nested: value }).readObject("nested").readString("name"));
  }

  @TestMethod
  public rejectsAnArrayHoleAtTheMissingItem(): void {
    const items: unknown[] = [1];
    items[2] = 3;

    const exception = Assert.throws(() => JsonReader.toJsonValue({ items }), JsonException);

    Assert.areEqual("$.items.1", exception.path);
  }

  @TestMethod
  public acceptsNestingUpToTheMaximumDepth(): void {
    const reader = JsonReader.parse(JsonReaderTests.nest(JsonReader.maximumDepth));

    Assert.areEqual(JsonReader.maximumDepth - 1, JsonReaderTests.measure(reader));
  }

  @TestMethod
  public rejectsNestingBeyondTheMaximumDepthWhereItIsPassed(): void {
    const exception = Assert.throws(() => JsonReader.parse(JsonReaderTests.nest(JsonReader.maximumDepth + 1)), JsonException);

    Assert.areEqual(JsonReaderTests.pathAt(JsonReader.maximumDepth), exception.path);
  }

  @TestMethod
  public rejectsVeryDeepTextWithoutOverflowingTheStack(): void {
    const exception = Assert.throws(() => JsonReader.parse(JsonReaderTests.nest(100_000)), JsonException);

    Assert.areEqual(JsonReaderTests.pathAt(JsonReader.maximumDepth), exception.path);
  }

  @TestMethod
  public reportsPresenceIncludingNull(): void {
    const reader = JsonReader.fromValue({ present: null });

    Assert.isTrue(reader.hasField("present"));
    Assert.isFalse(reader.hasField("absent"));
  }

  @TestMethod
  public readsRequiredStrings(): void {
    const reader = JsonReader.fromValue({ name: "value", empty: String.empty, count: 1, nothing: null });

    Assert.areEqual("value", reader.readString("name"));
    Assert.areEqual(String.empty, reader.readString("empty"));
    Assert.areEqual("$.count", Assert.throws(() => reader.readString("count"), JsonException).path);
    Assert.areEqual("$.nothing", Assert.throws(() => reader.readString("nothing"), JsonException).path);
    Assert.areEqual("$.missing", Assert.throws(() => reader.readString("missing"), JsonException).path);
  }

  @TestMethod
  public readsNonBlankStrings(): void {
    const reader = JsonReader.fromValue({ name: "value", empty: String.empty, blank: "  " });

    Assert.areEqual("value", reader.readNonBlankString("name"));
    Assert.isTrue(Assert.throws(() => reader.readNonBlankString("empty"), JsonException).message.includes("blank"));
    Assert.areEqual("$.blank", Assert.throws(() => reader.readNonBlankString("blank"), JsonException).path);
  }

  @TestMethod
  public distinguishesAbsentFromNullForStrings(): void {
    const reader = JsonReader.fromValue({ nothing: null, name: "value" });

    Assert.isUndefined(reader.readOptionalString("absent"));
    Assert.areEqual("value", reader.readOptionalString("name"));
    Assert.areEqual("$.nothing", Assert.throws(() => reader.readOptionalString("nothing"), JsonException).path);
    Assert.isNull(reader.readNullableString("nothing"));
    Assert.areEqual("value", reader.readNullableString("name"));
    Assert.areEqual("$.absent", Assert.throws(() => reader.readNullableString("absent"), JsonException).path);
  }

  @TestMethod
  public readsNumbersAndIntegers(): void {
    const reader = JsonReader.fromValue({ count: 3, ratio: 1.5, text: "3" });

    Assert.areEqual(3, reader.readNumber("count"));
    Assert.areEqual(1.5, reader.readNumber("ratio"));
    Assert.areEqual(3, reader.readInteger("count"));
    Assert.isTrue(Assert.throws(() => reader.readInteger("ratio"), JsonException).message.includes("integer"));
    Assert.areEqual("$.text", Assert.throws(() => reader.readNumber("text"), JsonException).path);
  }

  @TestMethod
  public readsBooleans(): void {
    const reader = JsonReader.fromValue({ yes: true, no: false, text: "true" });

    Assert.isTrue(reader.readBoolean("yes"));
    Assert.isFalse(reader.readBoolean("no"));
    Assert.isTrue(Assert.throws(() => reader.readBoolean("text"), JsonException).message.includes("boolean"));
  }

  @TestMethod
  public readsNullableIntegers(): void {
    const reader = JsonReader.fromValue({ line: 42, none: null, ratio: 1.5 });

    Assert.areEqual(42, reader.readNullableInteger("line"));
    Assert.isNull(reader.readNullableInteger("none"));
    Assert.areEqual("$.ratio", Assert.throws(() => reader.readNullableInteger("ratio"), JsonException).path);
    Assert.areEqual("$.absent", Assert.throws(() => reader.readNullableInteger("absent"), JsonException).path);
  }

  @TestMethod
  public readsStringArraysWithItemPaths(): void {
    const reader = JsonReader.fromValue({ items: ["a", "b"], empty: [], text: "a", mixed: ["a", null] });

    Assert.areEqual("a,b", reader.readStringArray("items").join(","));
    Assert.areEqual(0, reader.readStringArray("empty").length);
    Assert.isTrue(Assert.throws(() => reader.readStringArray("text"), JsonException).message.includes("array"));
    Assert.areEqual("$.mixed.1", Assert.throws(() => reader.readStringArray("mixed"), JsonException).path);
  }

  @TestMethod
  public readsNumberArraysWithItemPaths(): void {
    const reader = JsonReader.fromValue({ items: [1, 2.5, -3], empty: [], text: "a", mixed: [1, "2"], absent: null });

    Assert.areEqual("1,2.5,-3", reader.readNumberArray("items").join(","));
    Assert.areEqual(0, reader.readNumberArray("empty").length);
    Assert.isTrue(Assert.throws(() => reader.readNumberArray("text"), JsonException).message.includes("array"));
    Assert.areEqual("$.mixed.1", Assert.throws(() => reader.readNumberArray("mixed"), JsonException).path);
    Assert.areEqual("$.absent", Assert.throws(() => reader.readNumberArray("absent"), JsonException).path);
    Assert.areEqual("$.missing", Assert.throws(() => reader.readNumberArray("missing"), JsonException).path);
  }

  @TestMethod
  public readsObjectArraysWithItemPaths(): void {
    const reader = JsonReader.fromValue({ items: [{ name: "a" }, { name: "b" }], empty: [], text: "a", mixed: [{ name: "a" }, 1] });

    Assert.areEqual("b", reader.readObjectArray("items")[1]?.readString("name"));
    Assert.areEqual("$.items.1", reader.readObjectArray("items")[1]?.path);
    Assert.areEqual(0, reader.readObjectArray("empty").length);
    Assert.isTrue(Assert.throws(() => reader.readObjectArray("text"), JsonException).message.includes("array"));
    Assert.areEqual("$.mixed.1", Assert.throws(() => reader.readObjectArray("mixed"), JsonException).path);
  }

  @TestMethod
  public readsNullableObjects(): void {
    const reader = JsonReader.fromValue({ child: { name: "inner" }, none: null, text: "x" });

    Assert.areEqual("inner", reader.readNullableObject("child")?.readString("name"));
    Assert.isNull(reader.readNullableObject("none"));
    Assert.areEqual("$.text", Assert.throws(() => reader.readNullableObject("text"), JsonException).path);
  }

  @TestMethod
  public readsNestedObjectsWithTheirPath(): void {
    const reader = JsonReader.fromValue({ child: { name: "inner" }, list: [] });

    Assert.areEqual("$", reader.path);
    Assert.areEqual("$.child", reader.readObject("child").path);
    Assert.areEqual("inner", reader.readObject("child").readString("name"));
    Assert.areEqual("$.child.missing", Assert.throws(() => reader.readObject("child").readString("missing"), JsonException).path);
    Assert.areEqual("$.list", Assert.throws(() => reader.readObject("list"), JsonException).path);
  }

  @TestMethod
  public readsOneOfAcceptedValues(): void {
    const reader = JsonReader.fromValue({ kind: "request", other: "unknown" });

    Assert.areEqual("request", reader.readOneOf("kind", ["hello", "request"]));
    const exception = Assert.throws(() => reader.readOneOf("other", ["hello", "request"]), JsonException);
    Assert.areEqual("$.other", exception.path);
    Assert.isTrue(exception.message.includes("hello, request"));
  }

  @TestMethod
  public readsRawValuesIncludingNull(): void {
    const reader = JsonReader.fromValue({ nothing: null, payload: { deep: [1] } });

    Assert.isNull(reader.readValue("nothing"));
    Assert.areEqual("{\"deep\":[1]}", JSON.stringify(reader.readValue("payload")));
    Assert.areEqual("$.absent", Assert.throws(() => reader.readValue("absent"), JsonException).path);
  }

  @TestMethod
  public exposesTheNarrowedObject(): void {
    const reader = JsonReader.fromValue({ a: 1, b: undefined });

    Assert.areEqual("{\"a\":1}", JSON.stringify(reader.toJson()));
  }

  private static nest(depth: number): string {
    return `${`{"${JsonReaderTests.NESTED_FIELD}":`.repeat(depth - 1)}{}${"}".repeat(depth - 1)}`;
  }

  private static chain(innermost: object, levels: number): object {
    let current = innermost;
    for (let index = 0; index < levels; index += 1)
      current = { [JsonReaderTests.NESTED_FIELD]: current };
    return current;
  }

  private static descend(reader: JsonReader, levels: number): JsonValue {
    let current = reader;
    for (let index = 1; index < levels; index += 1)
      current = current.readObject(JsonReaderTests.NESTED_FIELD);
    return current.readValue(JsonReaderTests.NESTED_FIELD);
  }

  private static measure(reader: JsonReader): number {
    let levels = 0;
    for (let current = reader; current.hasField(JsonReaderTests.NESTED_FIELD); current = current.readObject(JsonReaderTests.NESTED_FIELD))
      levels++;
    return levels;
  }

  private static pathAt(depth: number): string {
    return `$${`.${JsonReaderTests.NESTED_FIELD}`.repeat(depth)}`;
  }
}
