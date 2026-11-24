import { shortChampionName } from "@/lib/catalog/labels";
import type Database from "better-sqlite3";
import type { Ability, Champion, Item, PatchInfo } from "@/lib/domain/catalog";

interface ChampionRow {
  champion_id: string;
  version: string;
  locale: string;
  slug: string;
  name: string;
  title: string;
  tags_json: string;
  stats_json: string;
  spells_json: string;
  passive_json: string;
  image: string;
}

interface ItemRow {
  item_id: string;
  version: string;
  locale: string;
  name: string;
  description: string;
  plaintext: string;
  gold_json: string;
  stats_json: string;
  tags_json: string;
  from_json: string;
  into_json: string;
  maps_json: string;
  image: string;
}

function toChampion(r: ChampionRow): Champion {
  const passive = JSON.parse(r.passive_json) as Ability;
  const spells = JSON.parse(r.spells_json) as Ability[];
  return {
    id: r.champion_id,
    slug: r.slug,
    version: r.version,
    locale: r.locale,
    name: shortChampionName(r.name),
    fullName: r.name,
    title: r.title,
    tags: JSON.parse(r.tags_json) as string[],
    stats: JSON.parse(r.stats_json) as Record<string, number>,
    abilities: [passive, ...spells],
    image: r.image,
  };
}

function toItem(r: ItemRow): Item {
  return {
    id: r.item_id,
    version: r.version,
    locale: r.locale,
    name: r.name,
    description: r.description,
    plaintext: r.plaintext,
    gold: JSON.parse(r.gold_json) as Item["gold"],
    stats: JSON.parse(r.stats_json) as Record<string, number>,
    tags: JSON.parse(r.tags_json) as string[],
    from: JSON.parse(r.from_json) as string[],
    into: JSON.parse(r.into_json) as string[],
    maps: JSON.parse(r.maps_json) as string[],
    image: r.image,
  };
}

/** 版本化英雄／道具資料（ADR-003：外部 key 已正規化為穩定 ID）。 */
export class CatalogRepository {
  constructor(private readonly db: Database.Database) {}

  /**
   * 在單一交易中寫入一個版本的全部資料；完成後才切換 active（AC-01）。
   * 同版本重新同步會整批取代，不會留下半新半舊的資料。
   */
  replaceVersion(input: {
    version: string;
    locale: string;
    providerId: string;
    contentHash: string;
    fetchedAt: string;
    champions: Champion[];
    items: Item[];
    activate: boolean;
  }): void {
    const { version, locale } = input;
    this.db.transaction(() => {
      const wasActive =
        (
          this.db
            .prepare("SELECT is_active FROM patch WHERE version = ? AND locale = ?")
            .get(version, locale) as { is_active: number } | undefined
        )?.is_active === 1;
      this.db.prepare("DELETE FROM patch WHERE version = ? AND locale = ?").run(version, locale);
      this.db
        .prepare(
          `INSERT INTO patch (version, locale, provider_id, content_hash, fetched_at, is_active)
           VALUES (?, ?, ?, ?, ?, 0)`,
        )
        .run(version, locale, input.providerId, input.contentHash, input.fetchedAt);

      const insertChampion = this.db.prepare(
        `INSERT INTO champion_version (champion_id, version, locale, slug, name, title, tags_json,
           stats_json, spells_json, passive_json, image)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const c of input.champions) {
        const [passive, ...spells] = c.abilities;
        insertChampion.run(
          c.id,
          version,
          locale,
          c.slug,
          c.name,
          c.title,
          JSON.stringify(c.tags),
          JSON.stringify(c.stats),
          JSON.stringify(spells),
          JSON.stringify(passive),
          c.image,
        );
      }

      const insertItem = this.db.prepare(
        `INSERT INTO item_version (item_id, version, locale, name, description, plaintext, gold_json,
           stats_json, tags_json, from_json, into_json, maps_json, image)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const it of input.items) {
        insertItem.run(
          it.id,
          version,
          locale,
          it.name,
          it.description,
          it.plaintext,
          JSON.stringify(it.gold),
          JSON.stringify(it.stats),
          JSON.stringify(it.tags),
          JSON.stringify(it.from),
          JSON.stringify(it.into),
          JSON.stringify(it.maps),
          it.image,
        );
      }

      if (input.activate || wasActive) this.activate(version, locale);
    })();
  }

  activate(version: string, locale: string): void {
    this.db.transaction(() => {
      const exists = this.db
        .prepare("SELECT 1 FROM patch WHERE version = ? AND locale = ?")
        .get(version, locale);
      if (!exists) throw new Error(`Patch ${version}/${locale} not found`);
      this.db.prepare("UPDATE patch SET is_active = 0 WHERE locale = ?").run(locale);
      this.db
        .prepare("UPDATE patch SET is_active = 1 WHERE version = ? AND locale = ?")
        .run(version, locale);
    })();
  }

  activePatch(locale: string): PatchInfo | null {
    const row = this.db
      .prepare("SELECT version, locale, fetched_at FROM patch WHERE locale = ? AND is_active = 1")
      .get(locale) as { version: string; locale: string; fetched_at: string } | undefined;
    return row
      ? { version: row.version, locale: row.locale, fetchedAt: row.fetched_at, isActive: true }
      : null;
  }

  patches(locale: string): PatchInfo[] {
    return (
      this.db
        .prepare("SELECT version, locale, fetched_at, is_active FROM patch WHERE locale = ?")
        .all(locale) as Array<{
        version: string;
        locale: string;
        fetched_at: string;
        is_active: number;
      }>
    )
      .map((r) => ({
        version: r.version,
        locale: r.locale,
        fetchedAt: r.fetched_at,
        isActive: r.is_active === 1,
      }))
      .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  }

  hasPatch(version: string, locale: string): boolean {
    return !!this.db
      .prepare("SELECT 1 FROM patch WHERE version = ? AND locale = ?")
      .get(version, locale);
  }

  champions(version: string, locale: string): Champion[] {
    return (
      this.db
        .prepare("SELECT * FROM champion_version WHERE version = ? AND locale = ? ORDER BY slug")
        .all(version, locale) as ChampionRow[]
    ).map(toChampion);
  }

  championBySlug(slug: string, version: string, locale: string): Champion | null {
    const row = this.db
      .prepare(
        "SELECT * FROM champion_version WHERE slug = ? COLLATE NOCASE AND version = ? AND locale = ?",
      )
      .get(slug, version, locale) as ChampionRow | undefined;
    return row ? toChampion(row) : null;
  }

  championNames(
    version: string,
    locale: string,
  ): Map<string, { name: string; slug: string; image: string }> {
    const rows = this.db
      .prepare(
        "SELECT champion_id, name, slug, image FROM champion_version WHERE version = ? AND locale = ?",
      )
      .all(version, locale) as Array<{
      champion_id: string;
      name: string;
      slug: string;
      image: string;
    }>;
    return new Map(
      rows.map((r) => [
        r.champion_id,
        { name: shortChampionName(r.name), slug: r.slug, image: r.image },
      ]),
    );
  }

  /**
   * 統計頁用的英雄名稱（使用者 2026-11-05：選手、賽事、對戰等統計頁的英雄名改英文，英雄頁與 BP 不變）：
   * 圖片與代稱仍取 locale 版，名稱換成英文（en_US 同版本，沒有時用 en_US 目前版本）；英文資料缺漏時保留原名稱。
   * 英文資料由 `npm run sync:catalog -- --locale en_US` 同步。
   */
  championNamesEnglish(
    version: string,
    locale: string,
  ): Map<string, { name: string; slug: string; image: string }> {
    const names = this.championNames(version, locale);
    const enVersion = this.hasPatch(version, "en_US")
      ? version
      : (this.activePatch("en_US")?.version ?? null);
    if (!enVersion) return names;
    const en = this.championNames(enVersion, "en_US");
    return new Map([...names].map(([id, c]) => [id, { ...c, name: en.get(id)?.name ?? c.name }]));
  }

  items(version: string, locale: string): Item[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM item_version WHERE version = ? AND locale = ? ORDER BY CAST(item_id AS INTEGER)",
        )
        .all(version, locale) as ItemRow[]
    ).map(toItem);
  }

  itemById(id: string, version: string, locale: string): Item | null {
    const row = this.db
      .prepare("SELECT * FROM item_version WHERE item_id = ? AND version = ? AND locale = ?")
      .get(id, version, locale) as ItemRow | undefined;
    return row ? toItem(row) : null;
  }
}
