import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { createTierList, tierListSchema, type TierList } from "@/lib/tier/tier-list";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { TierListRepository } from "@/server/repositories/tier-list-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";

export type SaveResult = { ok: true; updatedAt: string } | { ok: false; error: string };

export class TierService {
  private readonly repo: TierListRepository;
  private readonly catalog: CatalogRepository;

  constructor(
    db: Database.Database,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = () => randomUUID().slice(0, 8),
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.repo = new TierListRepository(db);
    this.catalog = new CatalogRepository(db);
  }

  list() {
    return this.repo.list();
  }

  get(id: string): TierList | null {
    return this.repo.get(id);
  }

  create(name: string): TierList {
    const version = this.catalog.activePatch(this.locale)?.version ?? null;
    const list = createTierList(
      this.newId(),
      name.trim() || "我的 Tier 表",
      version,
      this.now().toISOString(),
    );
    this.repo.save(list);
    return list;
  }

  /** 儲存既有 Tier 表；輸入一律重新驗證（Server Function 可被直接呼叫）。 */
  save(input: unknown): SaveResult {
    const parsed = tierListSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "格式錯誤" };
    if (!this.repo.get(parsed.data.id)) return { ok: false, error: "找不到這份 Tier 表" };
    const updatedAt = this.now().toISOString();
    this.repo.save({ ...parsed.data, updatedAt });
    return { ok: true, updatedAt };
  }

  /** 匯入為新的一份（不覆蓋既有資料）。 */
  importAsNew(input: unknown): { ok: true; id: string } | { ok: false; error: string } {
    const parsed = tierListSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "格式錯誤" };
    const id = this.newId();
    this.repo.save({
      ...parsed.data,
      id,
      name: `${parsed.data.name}（匯入）`.slice(0, 40),
      updatedAt: this.now().toISOString(),
    });
    return { ok: true, id };
  }

  remove(id: string): boolean {
    return this.repo.delete(id);
  }
}

export function getTierService(): TierService {
  return new TierService(getDatabase());
}
