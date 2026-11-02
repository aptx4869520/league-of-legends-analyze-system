import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import type { SourceProvider } from "@/lib/domain/provenance";
import {
  DataDragonClient,
  DDRAGON_FIXTURE_PROVIDER_ID,
  DDRAGON_PROVIDER_ID,
  httpFetcher,
  type JsonFetcher,
} from "@/server/providers/ddragon/client";
import { fixtureFetcher } from "@/server/providers/ddragon/fixture-fetcher";
import { selectVersion } from "@/server/providers/ddragon/versions";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";

export type CatalogSource = "ddragon" | "fixture";

const PROVIDERS: Record<CatalogSource, SourceProvider> = {
  ddragon: {
    id: DDRAGON_PROVIDER_ID,
    name: "Riot Data Dragon",
    kind: "official",
    licenseStatus: "approved",
    termsUrl: "https://developer.riotgames.com/docs/lol",
    checkedAt: "2026-11-02",
  },
  fixture: {
    id: DDRAGON_FIXTURE_PROVIDER_ID,
    name: "Data Dragon 示範資料（自製）",
    kind: "fixture",
    licenseStatus: "approved",
    termsUrl: null,
    checkedAt: "2026-11-02",
  },
};

export function fetcherFor(source: CatalogSource): JsonFetcher {
  return source === "fixture" ? fixtureFetcher() : httpFetcher();
}

export type CatalogSyncResult =
  | { ok: true; version: string; locale: string; champions: number; items: number; runId: number }
  | { ok: false; error: string; runId: number };

/**
 * 同步一個 Data Dragon 版本（C-01、C-02、AC-01）：
 * 取得版本清單 → 選版本 → 取得並驗證英雄與道具 → 單一交易寫入 → 切換 active。
 * 任何一步失敗都不會改動既有 active 版本，並留下失敗的同步紀錄。
 */
export async function syncCatalog(options: {
  db: Database.Database;
  source: CatalogSource;
  locale: string;
  version?: string;
  activate?: boolean;
  fetchJson?: JsonFetcher;
  now?: () => Date;
}): Promise<CatalogSyncResult> {
  const now = options.now ?? (() => new Date());
  const provider = PROVIDERS[options.source];
  const provenance = new ProvenanceRepository(options.db, now);
  const catalog = new CatalogRepository(options.db);
  provenance.upsertProvider(provider);
  const runId = provenance.startSyncRun(provider.id, `catalog:${options.locale}`);

  try {
    const client = new DataDragonClient(options.fetchJson ?? fetcherFor(options.source));
    const version = selectVersion(await client.versions(), options.version);
    if (!version) throw new Error(`Version ${options.version ?? "(latest)"} not available`);

    const [champions, items] = await Promise.all([
      client.champions(version, options.locale),
      client.items(version, options.locale),
    ]);
    const fetchedAt = now().toISOString();
    const contentHash = createHash("sha256")
      .update(JSON.stringify({ champions, items }))
      .digest("hex");

    catalog.replaceVersion({
      version,
      locale: options.locale,
      providerId: provider.id,
      contentHash,
      fetchedAt,
      champions,
      items,
      activate: options.activate ?? true,
    });
    provenance.recordObservation({
      providerId: provider.id,
      syncRunId: runId,
      entityType: "patch",
      entityId: `${version}:${options.locale}`,
      dataMode: "historical",
      confidence: options.source === "fixture" ? "simulated" : "authoritative",
      licenseStatus: provider.licenseStatus,
      fetchedAt,
      rawHash: contentHash,
    });
    provenance.finishSyncRun(runId, {
      status: "succeeded",
      itemsWritten: champions.length + items.length,
    });
    return {
      ok: true,
      version,
      locale: options.locale,
      champions: champions.length,
      items: items.length,
      runId,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    provenance.finishSyncRun(runId, { status: "failed", error: message });
    return { ok: false, error: message, runId };
  }
}
