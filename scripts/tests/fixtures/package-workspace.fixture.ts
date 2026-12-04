/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { ScriptRunner } from "./script-runner.fixture.js";

export class PackageWorkspace {
  private static readonly CONFIG: string = [
    "import PackageInfo from \"./package-info.ts\";",
    "",
    "export default class Config {",
    "  static readonly VERSION = \"1.2.3\";",
    "  static readonly BUILD_FOLDER = \"_build/node\";",
    "  static readonly PACKAGES_FOLDER = \"_packages\";",
    "  static readonly PRIVATE_PACKAGES_FOLDER = \"_build/private-packages\";",
    "  static readonly PACKAGES_INFO = [",
    "    new PackageInfo(\"noldova.shown\", \"noldova.shown\", \"@noldova/shown\"),",
    "    new PackageInfo(\"noldova.hidden\", \"family/noldova.hidden\", \"@noldova/hidden\"),",
    "    new PackageInfo(\"noldova.public\", \"noldova.public\", \"@noldova/public\")",
    "  ];",
    "}",
    ""
  ].join("\n");
  private static readonly CONFIG_FILE_NAME: string = "config.ts";
  private static readonly DIRECTORY_PREFIX: string = "noldova-package-workspace-";
  private static readonly MANIFESTS: ReadonlyMap<string, object> = new Map<string, object>([
    ["noldova.shown", { name: "@noldova/shown" }],
    [path.join("family", "noldova.hidden"), { name: "@noldova/hidden", private: true }],
    ["noldova.public", { name: "@noldova/public", private: false }]
  ]);
  private static readonly MANIFEST_FILE_NAME: string = "package.json";
  private static readonly REMOVAL_RETRIES: number = 5;
  private static readonly SCRIPT_EXTENSION: string = ".ts";
  private static readonly SCRIPTS_FOLDER_NAME: string = "scripts";
  private static readonly SOURCE_FOLDER_NAME: string = "src";

  public static async runAsync(driver: string): Promise<string> {
    const directory = await mkdtemp(path.join(tmpdir(), PackageWorkspace.DIRECTORY_PREFIX));
    try {
      const scriptsFolder = path.join(directory, PackageWorkspace.SCRIPTS_FOLDER_NAME);
      await mkdir(scriptsFolder);
      for (const name of await readdir(ScriptRunner.SCRIPTS_FOLDER))
        if (name.endsWith(PackageWorkspace.SCRIPT_EXTENSION) && name !== PackageWorkspace.CONFIG_FILE_NAME)
          await copyFile(path.join(ScriptRunner.SCRIPTS_FOLDER, name), path.join(scriptsFolder, name));
      await writeFile(path.join(scriptsFolder, PackageWorkspace.CONFIG_FILE_NAME), PackageWorkspace.CONFIG);
      for (const [packagePath, manifest] of PackageWorkspace.MANIFESTS) {
        const packageFolder = path.join(directory, PackageWorkspace.SOURCE_FOLDER_NAME, packagePath);
        await mkdir(packageFolder, { recursive: true });
        await writeFile(path.join(packageFolder, PackageWorkspace.MANIFEST_FILE_NAME), JSON.stringify(manifest));
      }

      return await ScriptRunner.runAsync(driver, scriptsFolder, [directory]);
    }
    finally {
      await rm(directory, { recursive: true, force: true, maxRetries: PackageWorkspace.REMOVAL_RETRIES });
    }
  }
}
