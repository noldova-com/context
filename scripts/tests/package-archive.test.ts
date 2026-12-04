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
export class PackageArchiveTests {
  private static readonly DRIVER: string = `
    const [scriptsUrl, directory] = process.argv.slice(1);
    process.chdir(directory);
    const { default: Config } = await import(new URL("config.ts", scriptsUrl).href);
    const { default: PackageArchive } = await import(new URL("package-archive.ts", scriptsUrl).href);
    for (const packageInfo of Config.PACKAGES_INFO)
      console.log(packageInfo.packageName + " " + await PackageArchive.folderAsync(packageInfo));
  `;

  @TestMethod
  public async packsOnlyAPackageMarkedPrivateApartFromTheReleasedOnesAsync(): Promise<void> {
    Assert.areEqual(
      ["@noldova/shown _packages", "@noldova/hidden _build/private-packages", "@noldova/public _packages"].join("\n"),
      await PackageWorkspace.runAsync(PackageArchiveTests.DRIVER));
  }
}
