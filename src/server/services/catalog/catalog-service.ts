import type Database from "better-sqlite3";
import { diffChampion, diffItem, type ChampionDiff, type ItemDiff } from "@/lib/catalog/diff";
import { parseItemText } from "@/lib/catalog/item-text";
import type { Champion, Item, PatchInfo } from "@/lib/domain/catalog";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";

export const DEFAULT_LOCALE = process.env.DDRAGON_LOCALE?.trim() || "zh_TW";

export interface CatalogStatus {
  locale: string;
  activePatch: PatchInfo | null;
  patches: PatchInfo[];
  lastSuccessAt: string | null;
  lastAttempt: { status: string; at: string; error: string | null } | null;
  /** 最近一次嘗試失敗，畫面上的資料仍是較舊的成功版本。 */
  stale: boolean;
}

/** 解析要顯示的版本；要求的版本不存在時明示 fallback，不靜默替換（AC-07）。 */
export interface VersionResolution {
  version: string | null;
  requested: string | null;
  fallback: boolean;
}

export class CatalogService {
  private readonly catalog: CatalogRepository;
  private readonly provenance: ProvenanceRepository;

  constructor(
    db: Database.Database,
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.catalog = new CatalogRepository(db);
    this.provenance = new ProvenanceRepository(db);
  }

  status(): CatalogStatus {
    const resource = `catalog:${this.locale}`;
    const lastSuccess = this.provenance.lastSuccessfulSync({ resource });
    const attempts = [
      this.provenance.latestSyncRun("riot-data-dragon", resource),
      this.provenance.latestSyncRun("ddragon-fixture", resource),
    ].filter((r) => r !== null);
    const latest = attempts.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] ?? null;
    return {
      locale: this.locale,
      activePatch: this.catalog.activePatch(this.locale),
      patches: this.catalog.patches(this.locale),
      lastSuccessAt: lastSuccess?.finishedAt ?? null,
      lastAttempt: latest
        ? { status: latest.status, at: latest.finishedAt ?? latest.startedAt, error: latest.error }
        : null,
      stale: latest?.status === "failed" && lastSuccess !== null,
    };
  }

  resolveVersion(requested?: string | null): VersionResolution {
    const active = this.catalog.activePatch(this.locale)?.version ?? null;
    if (!requested) return { version: active, requested: null, fallback: false };
    if (this.catalog.hasPatch(requested, this.locale)) {
      return { version: requested, requested, fallback: false };
    }
    return { version: active, requested, fallback: true };
  }

  champions(version: string): Champion[] {
    return this.catalog.champions(version, this.locale);
  }

  /** 英雄 ID → 英文名稱等（統計頁一律用英文名稱，同選手頁、賽事頁；使用者 2026-11-08）。 */
  championNamesEnglish(
    version: string,
  ): Map<string, { name: string; slug: string; image: string }> {
    return this.catalog.championNamesEnglish(version, this.locale);
  }

  champion(slug: string, version: string): Champion | null {
    return this.catalog.championBySlug(slug, version, this.locale);
  }

  /** 與前一個已同步版本比較；沒有前一版時回傳 null（不可假裝沒有變更）。 */
  championChanges(
    slug: string,
    version: string,
  ): { fromVersion: string; diff: ChampionDiff } | null {
    const patches = this.catalog.patches(this.locale).map((p) => p.version);
    const older = patches.filter((v) => v.localeCompare(version, undefined, { numeric: true }) < 0);
    const fromVersion = older[0];
    if (!fromVersion) return null;
    const prev = this.catalog.championBySlug(slug, fromVersion, this.locale);
    const curr = this.catalog.championBySlug(slug, version, this.locale);
    if (!prev || !curr) return null;
    return { fromVersion, diff: diffChampion(prev, curr) };
  }

  /** 裝備與前一個已同步版本比較；沒有前一版或任一版沒有這件裝備時回傳 null。 */
  itemChanges(id: string, version: string): { fromVersion: string; diff: ItemDiff } | null {
    const patches = this.catalog.patches(this.locale).map((p) => p.version);
    const older = patches.filter((v) => v.localeCompare(version, undefined, { numeric: true }) < 0);
    const fromVersion = older[0];
    if (!fromVersion) return null;
    const prev = this.catalog.itemById(id, fromVersion, this.locale);
    const curr = this.catalog.itemById(id, version, this.locale);
    if (!prev || !curr) return null;
    const shape = (i: Item) => {
      const t = parseItemText(i.description);
      return { gold: i.gold, from: i.from, stats: t.stats, effects: JSON.stringify(t.effects) };
    };
    return { fromVersion, diff: diffItem(shape(prev), shape(curr)) };
  }

  items(version: string): Item[] {
    return this.catalog.items(version, this.locale);
  }

  item(id: string, version: string): Item | null {
    return this.catalog.itemById(id, version, this.locale);
  }
}

/** UI 與 route 的入口。 */
export function getCatalogService(): CatalogService {
  return new CatalogService(getDatabase());
}
