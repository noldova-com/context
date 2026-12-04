/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";

import Config from "./config.ts";
import type PackageInfo from "./package-info.ts";

export default class PackageArchive {
  private static readonly MANIFEST_ENCODING: BufferEncoding = "utf8";
  private static readonly PACKAGE_MANIFEST_FILE_NAME: string = "package.json";
  private static readonly PRIVATE_FIELD: "private" = "private";
  private static readonly SOURCE_DIRECTORY_NAME: string = "src";

  public static async folderAsync(packageInfo: PackageInfo): Promise<string> {
    return await PackageArchive.isPrivateAsync(packageInfo) ? Config.PRIVATE_PACKAGES_FOLDER : Config.PACKAGES_FOLDER;
  }

  public static async isPrivateAsync(packageInfo: PackageInfo): Promise<boolean> {
    const manifestPath = `${PackageArchive.SOURCE_DIRECTORY_NAME}/${packageInfo.path}/${PackageArchive.PACKAGE_MANIFEST_FILE_NAME}`;
    const manifest: unknown = JSON.parse(await readFile(manifestPath, PackageArchive.MANIFEST_ENCODING));
    return typeof manifest === "object" && manifest !== null && PackageArchive.PRIVATE_FIELD in manifest && manifest[PackageArchive.PRIVATE_FIELD] === true;
  }
}
