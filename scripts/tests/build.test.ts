/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PackageWorkspace } from "./fixtures/package-workspace.fixture.js";

@TestClass
export class BuildTests {
  private static readonly DRIVER: string = `
    const [scriptsUrl, directory] = process.argv.slice(1);
    process.chdir(directory);
    process.argv = [process.argv[0], "build.ts", "--list-copies"];
    await import(new URL("build.ts", scriptsUrl).href);
  `;

  @TestMethod
  public async listsNoCopyOfAPrivatePackageAsync(): Promise<void> {
    Assert.areEqual(
      [
        "LICENSE\t@noldova/shown\tLICENSE",
        "src/noldova.shown/src/api/index.d.ts\t@noldova/shown\tapi/index.d.ts",
        "src/noldova.shown/README.md\t@noldova/shown\tREADME.md",
        "LICENSE\t@noldova/public\tLICENSE",
        "src/noldova.public/src/api/index.d.ts\t@noldova/public\tapi/index.d.ts",
        "src/noldova.public/README.md\t@noldova/public\tREADME.md",
        "end of copies"
      ].join("\n"),
      await PackageWorkspace.runAsync(BuildTests.DRIVER));
  }
}
