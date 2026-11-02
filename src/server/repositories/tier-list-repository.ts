import type Database from "better-sqlite3";
import { tierListSchema, type TierList } from "@/lib/tier/tier-list";

interface Row {
  id: string;
  name: string;
  filters_json: string;
  tiers_json: string;
  updated_at: string;
}

function toTierList(r: Row): TierList {
  // 讀取時再驗證一次：資料庫被手動修改時寧可報錯，也不顯示損壞資料。
  return tierListSchema.parse({
    id: r.id,
    name: r.name,
    filters: JSON.parse(r.filters_json),
    tiers: JSON.parse(r.tiers_json),
    updatedAt: r.updated_at,
  });
}

export class TierListRepository {
  constructor(private readonly db: Database.Database) {}

  list(): Array<Pick<TierList, "id" | "name" | "updatedAt">> {
    return (
      this.db
        .prepare("SELECT id, name, updated_at FROM tier_list ORDER BY updated_at DESC")
        .all() as Row[]
    ).map((r) => ({ id: r.id, name: r.name, updatedAt: r.updated_at }));
  }

  get(id: string): TierList | null {
    const r = this.db.prepare("SELECT * FROM tier_list WHERE id = ?").get(id) as Row | undefined;
    return r ? toTierList(r) : null;
  }

  save(list: TierList): void {
    this.db
      .prepare(
        `INSERT INTO tier_list (id, name, filters_json, tiers_json, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, filters_json = excluded.filters_json,
           tiers_json = excluded.tiers_json, updated_at = excluded.updated_at`,
      )
      .run(
        list.id,
        list.name,
        JSON.stringify(list.filters),
        JSON.stringify(list.tiers),
        list.updatedAt,
      );
  }

  delete(id: string): boolean {
    return this.db.prepare("DELETE FROM tier_list WHERE id = ?").run(id).changes === 1;
  }
}
