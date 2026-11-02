import type { Champion, Item } from "@/lib/domain/catalog";
import { normalizeChampions, normalizeItems } from "./normalize";
import { championFullSchema, itemSchema, versionsSchema } from "./schemas";

export const DDRAGON_PROVIDER_ID = "riot-data-dragon";
export const DDRAGON_FIXTURE_PROVIDER_ID = "ddragon-fixture";
export const DDRAGON_BASE_URL = "https://ddragon.leagueoflegends.com";

/** 取得 JSON 的函式；正式環境用 HTTP，測試與 demo 用本機 fixture。 */
export type JsonFetcher = (path: string) => Promise<unknown>;

export class DataDragonError extends Error {
  constructor(
    message: string,
    readonly kind: "network" | "http" | "schema" | "not_found",
  ) {
    super(message);
    this.name = "DataDragonError";
  }
}

export function httpFetcher(
  baseUrl = DDRAGON_BASE_URL,
  fetchImpl: typeof fetch = fetch,
): JsonFetcher {
  return async (path) => {
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, { signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      throw new DataDragonError(
        `Network error for ${path}: ${error instanceof Error ? error.message : String(error)}`,
        "network",
      );
    }
    if (!res.ok) throw new DataDragonError(`HTTP ${res.status} for ${path}`, "http");
    try {
      return await res.json();
    } catch {
      throw new DataDragonError(`Invalid JSON for ${path}`, "schema");
    }
  };
}

/** Data Dragon adapter：只負責取得、驗證與正規化，不寫資料庫（A-02）。 */
export class DataDragonClient {
  constructor(private readonly fetchJson: JsonFetcher) {}

  async versions(): Promise<string[]> {
    return this.parse(versionsSchema, await this.fetchJson("/api/versions.json"), "versions");
  }

  async champions(version: string, locale: string): Promise<Champion[]> {
    const raw = await this.fetchJson(`/cdn/${version}/data/${locale}/championFull.json`);
    const parsed = this.parse(championFullSchema, raw, "championFull");
    this.assertVersion(parsed.version, version);
    const champions = normalizeChampions(parsed, locale);
    if (champions.length === 0) throw new DataDragonError("No champions in response", "schema");
    return champions;
  }

  async items(version: string, locale: string): Promise<Item[]> {
    const raw = await this.fetchJson(`/cdn/${version}/data/${locale}/item.json`);
    const parsed = this.parse(itemSchema, raw, "item");
    this.assertVersion(parsed.version, version);
    const items = normalizeItems(parsed, locale);
    if (items.length === 0) throw new DataDragonError("No items in response", "schema");
    return items;
  }

  private parse<T>(
    schema: {
      safeParse: (
        v: unknown,
      ) => { success: true; data: T } | { success: false; error: { message: string } };
    },
    raw: unknown,
    label: string,
  ): T {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new DataDragonError(`Invalid ${label} response: ${result.error.message}`, "schema");
    }
    return result.data;
  }

  private assertVersion(actual: string, expected: string) {
    if (actual !== expected) {
      throw new DataDragonError(`Version mismatch: expected ${expected}, got ${actual}`, "schema");
    }
  }
}
