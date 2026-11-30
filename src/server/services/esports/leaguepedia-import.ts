import path from "node:path";
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS, dbKindOf } from "@/lib/config/competitions";
import type { Item } from "@/lib/domain/catalog";
import type { SourceProvider } from "@/lib/domain/provenance";
import { DataDragonClient, httpFetcher } from "@/server/providers/ddragon/client";
import {
  convertLeaguepedia,
  LEAGUEPEDIA_PROVIDER_ID,
  type LeaguepediaConvertResult,
  type LeaguepediaTables,
} from "@/server/providers/leaguepedia/adapter";
import { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import {
  buildTeamSeeds,
  parseSeedRows,
  parseTeamLinks,
  type TeamSeed,
} from "@/server/providers/leaguepedia/seeds";
import { championResolver } from "@/server/providers/oracles-elixir/adapter";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { SecretStore } from "@/server/secrets/secret-store";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { applyImport, previewImport, type ImportPreview } from "./import-service";

/** ADR-020：個人非商用、免事前授權審查；資料庫的授權狀態欄位沿用 review-required。 */
export const LP_PROVIDER: SourceProvider = {
  id: LEAGUEPEDIA_PROVIDER_ID,
  name: "Leaguepedia（個人非商用，ADR-020）",
  kind: "third_party",
  licenseStatus: "review-required",
  termsUrl: "https://lol.fandom.com/wiki/Leaguepedia:About",
  checkedAt: null,
};

/** Cargo where 字串中的單引號跳脫。 */
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 建立客戶端：有 Bot Password 就登入（額度較高），回應快取在 data/cache/leaguepedia。 */
export function createLeaguepediaClient(
  options: { cache?: boolean; log?: (m: string) => void } = {},
): LeaguepediaClient {
  const store = new SecretStore();
  const username = store.get("LEAGUEPEDIA_BOT_USER");
  const password = store.get("LEAGUEPEDIA_BOT_PASSWORD");
  return new LeaguepediaClient({
    credentials: username && password ? { username, password } : null,
    cacheDir:
      options.cache === false ? null : path.join(process.cwd(), "data", "cache", "leaguepedia"),
    log: options.log,
  });
}

/**
 * 讀取某個賽事頁（及其子頁，例如 /Play-In、/Main Event）的賽程、單局、選手與隊伍。
 * exclude：頁面名稱含這些字串的子頁不讀（例如 "Showmatch" 表演賽不應算進戰績與 Elo）。
 */
export async function fetchLeaguepediaTables(
  client: LeaguepediaClient,
  page: string,
  exclude: readonly string[] = [],
  /** 只讀賽程與系列賽比分，不讀單局、選手數據（盃賽用：只列賽程、不算統計，使用者 2026-11-25）。 */
  options: { scheduleOnly?: boolean } = {},
): Promise<LeaguepediaTables> {
  const where = [
    `OverviewPage LIKE ${quote(`${page}%`)}`,
    ...exclude.map((e) => `OverviewPage NOT LIKE ${quote(`%${e}%`)}`),
  ].join(" AND ");
  const schedule = await client.query({
    tables: "MatchSchedule",
    fields:
      "MatchId,DateTime_UTC,BestOf,Team1,Team2,Team1Score,Team2Score,Winner,Round,Tab,OverviewPage",
    where,
    orderBy: "DateTime_UTC",
  });
  const games = options.scheduleOnly
    ? []
    : await client.query({
        tables: "ScoreboardGames",
        fields:
          "MatchId,GameId,N_GameInMatch,DateTime_UTC,Gamelength_Number,Team1,Team2,Winner,Patch," +
          "Team1Kills,Team2Kills,Team1Towers,Team2Towers,Team1Inhibitors,Team2Inhibitors," +
          "Team1Dragons,Team2Dragons,Team1Barons,Team2Barons,Team1RiftHeralds,Team2RiftHeralds," +
          "Team1VoidGrubs,Team2VoidGrubs,Team1Gold,Team2Gold,Team1Bans,Team2Bans",
        where,
      });
  const players = options.scheduleOnly
    ? []
    : await client.query({
        tables: "ScoreboardPlayers",
        fields:
          "GameId,Name,Link,Team,Role,Champion,Kills,Deaths,Assists,CS,Gold,DamageToChampions,VisionScore,Items,SummonerSpells",
        where,
      });
  const names = [
    ...new Set(
      [...schedule, ...games].flatMap((r) => [r.Team1, r.Team2]).filter((n): n is string => !!n),
    ),
  ].filter((n) => !/^tbd$/i.test(n));
  const teams =
    names.length === 0
      ? []
      : await client.query({
          tables: "Teams",
          // 對局表的隊名是隊伍頁面名（"LYON (2024 American Team)"），Teams.Name 是顯示名（"LYON"），兩者都比對。
          fields: "Name,Short,OverviewPage",
          where: `Name IN (${names.map(quote).join(",")}) OR OverviewPage IN (${names.map(quote).join(",")})`,
        });
  return { schedule, games, players, teams };
}

/**
 * 賽事主頁參賽名單的種子序（例如世界賽「LPL #3」）。共 3 次請求：頁面 wikitext、展開隊伍模板、
 * Teams 簡稱；頁面沒有名單表格時回傳空陣列。
 */
export async function fetchTeamSeeds(client: LeaguepediaClient, page: string): Promise<TeamSeed[]> {
  const rows = parseSeedRows(await client.wikitext(page));
  if (rows.length === 0) return [];
  const links = parseTeamLinks(
    await client.expandTemplates(rows.map((r) => `{{team|${r.template}}}`).join("\n")),
  );
  const pages = [...new Set(links.map((l) => l.page))];
  const teams = await client.query({
    tables: "Teams",
    fields: "Short,OverviewPage",
    where: `OverviewPage IN (${pages.map(quote).join(",")})`,
  });
  const shortByPage = new Map(
    teams.flatMap((t) => (t.OverviewPage && t.Short ? [[t.OverviewPage, t.Short] as const] : [])),
  );
  return buildTeamSeeds(rows, links, shortByPage);
}

/** 名稱正規化：小寫、去掉標點與空白（"Zhonya's Hourglass" → "zhonyashourglass"）。 */
function itemKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Leaguepedia 舊名 → Data Dragon 目前名稱（2026-11-03 實測：LCP 對局仍記 "Luden's Companion"）。
 * "Shattered Armguard"（2421）是商店買不到的轉換物品，同步時已排除，對不到屬預期。
 */
const ITEM_NAME_ALIASES: Record<string, string> = {
  ludenscompanion: "ludensecho",
};

/**
 * 英文裝備名稱 → Data Dragon 裝備 ID。同名多個編號（其他模式的變體，例如 3003／323003）時，
 * 取編號最短、數值最小者，也就是召喚峽谷的版本。
 */
export function itemResolver(items: readonly Item[]): (name: string) => string | null {
  const byName = new Map<string, Item>();
  for (const item of items) {
    const key = itemKey(item.name);
    const current = byName.get(key);
    const better =
      !current ||
      item.id.length < current.id.length ||
      (item.id.length === current.id.length && Number(item.id) < Number(current.id));
    if (key && better) byName.set(key, item);
  }
  return (name) => {
    const key = itemKey(name);
    return byName.get(ITEM_NAME_ALIASES[key] ?? key)?.id ?? null;
  };
}

/** 取目前版本的英文裝備清單建立解析器（Leaguepedia 的出裝是英文名稱）。 */
export async function fetchItemResolver(version: string) {
  const items = await new DataDragonClient(httpFetcher()).items(version, "en_US");
  return itemResolver(items);
}

export interface LeaguepediaPreview {
  convert: LeaguepediaConvertResult;
  preview: ImportPreview;
}

export function previewLeaguepedia(
  db: Database.Database,
  tables: LeaguepediaTables,
  options: {
    competitionId: string;
    season: string;
    page?: string;
    locale?: string;
    resolveItem?: (name: string) => string | null;
  },
): LeaguepediaPreview {
  const competition = SUPPORTED_COMPETITIONS.find((c) => c.id === options.competitionId);
  if (!competition) throw new Error(`不支援的賽事：${options.competitionId}`);
  const catalog = new CatalogRepository(db);
  const locale = options.locale ?? DEFAULT_LOCALE;
  const version = catalog.activePatch(locale)?.version;
  const champions = version
    ? catalog.champions(version, locale).map((c) => ({ id: c.id, slug: c.slug }))
    : [];
  const convert = convertLeaguepedia(tables, {
    competition: { ...competition, kind: dbKindOf(competition) },
    season: options.season,
    page: options.page,
    resolveChampion: championResolver(champions),
    resolveItem: options.resolveItem,
  });
  if (!version)
    convert.warnings.unshift(
      "尚未同步英雄資料，所有出賽英雄將留空（請先執行 npm run sync:catalog）",
    );
  return { convert, preview: previewImport(db, convert.bundle, LEAGUEPEDIA_PROVIDER_ID) };
}

export function applyLeaguepediaPreview(db: Database.Database, preview: ImportPreview) {
  return applyImport(db, preview, () => new Date(), LP_PROVIDER);
}
