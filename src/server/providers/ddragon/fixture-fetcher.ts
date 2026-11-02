import { readFile } from "node:fs/promises";
import path from "node:path";
import { DataDragonError, type JsonFetcher } from "./client";

export const DEFAULT_FIXTURE_DIR = path.join(process.cwd(), "data", "fixtures", "ddragon");

/**
 * 以本機 fixture 模擬 Data Dragon 路徑（測試與離線 demo，AC-06）。
 *   /api/versions.json                  → versions.json
 *   /cdn/{version}/data/{locale}/{file} → {version}/{locale}/{file}
 */
export function fixtureFetcher(dir = DEFAULT_FIXTURE_DIR): JsonFetcher {
  return async (requestPath) => {
    let relative: string | null = null;
    if (requestPath === "/api/versions.json") relative = "versions.json";
    const m = requestPath.match(/^\/cdn\/([\d.]+)\/data\/([a-z]{2}_[A-Z]{2})\/([\w]+\.json)$/);
    if (m) relative = path.join(m[1], m[2], m[3]);
    if (!relative)
      throw new DataDragonError(`Unsupported fixture path ${requestPath}`, "not_found");
    try {
      return JSON.parse(await readFile(path.join(dir, relative), "utf8"));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT")
        throw new DataDragonError(`Fixture not found: ${relative}`, "not_found");
      throw new DataDragonError(`Invalid fixture ${relative}`, "schema");
    }
  };
}
