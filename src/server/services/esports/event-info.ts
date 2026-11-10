/**
 * 賽事的主辦國與獎金（使用者 2026-11-10：賽事加上比賽的國家以及獎金）。本機檔 data/event-info.json（不進版控），
 * 由 `npm run sync:event-info` 寫入：
 * - 國際賽（世界賽、MSI、First Stand、EWC）：Liquipedia 該年頁面的地點（國家＋城市）與總獎金（美元）。
 * - 其餘與缺漏：Leaguepedia 該年一級賽事最常見的國家；聯賽各分段獎金來源不齊，不顯示。
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { competitionForLeague } from "@/lib/esports/placements";
import type { TournamentCountryRow } from "@/server/providers/leaguepedia/event-countries";
import type { LiquipediaEvent } from "@/server/providers/liquipedia/event-info";

export interface EventInfo {
  /** 不重複的國家（依出現順序）。 */
  countries: string[];
  /** 城市（依 infobox 順序）；只有 Liquipedia 有。 */
  cities: string[];
  prizeUsd: number | null;
  source: "liquipedia" | "leaguepedia";
  /** 來源頁名（Liquipedia）；Leaguepedia 為 null。 */
  page: string | null;
}

export interface EventInfoFile {
  fetchedAt: string;
  /** 鍵為 `${competitionId}|${year}`。 */
  events: Record<string, EventInfo>;
}

/** Liquipedia 的年度頁名（只有國際賽有單一年度頁）。 */
export const LIQUIPEDIA_PAGES: Record<string, (year: number) => string> = {
  worlds: (y) => `World_Championship/${y}`,
  msi: (y) => `Mid-Season_Invitational/${y}`,
  "first-stand": (y) => `First_Stand_Tournament/${y}`,
  ewc: (y) => `Esports_World_Cup/${y}`,
};

export const eventKey = (competitionId: string, year: number | string) =>
  `${competitionId}|${year}`;

/** Leaguepedia 各賽事各年最常見的國家（以賽事段數計）。 */
export function countriesByEvent(rows: readonly TournamentCountryRow[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const year = Number(r.dateStart.slice(0, 4));
    const id = competitionForLeague(r.league, r.region, year);
    if (!id) continue;
    const key = eventKey(id, year);
    const m = counts.get(key) ?? new Map<string, number>();
    m.set(r.country, (m.get(r.country) ?? 0) + 1);
    counts.set(key, m);
  }
  return new Map(
    [...counts].map(([key, m]) => [key, [...m].sort((a, b) => b[1] - a[1])[0][0]] as const),
  );
}

/** 合併兩個來源：Liquipedia 有地點或獎金的優先，國家缺的補 Leaguepedia。 */
export function mergeEventInfo(
  liquipedia: ReadonlyMap<string, LiquipediaEvent>,
  leaguepedia: ReadonlyMap<string, string>,
): Record<string, EventInfo> {
  const out: Record<string, EventInfo> = {};
  for (const [key, country] of leaguepedia) {
    out[key] = {
      countries: [country],
      cities: [],
      prizeUsd: null,
      source: "leaguepedia",
      page: null,
    };
  }
  for (const [key, e] of liquipedia) {
    const countries = [...new Set(e.locations.map((l) => l.country))];
    out[key] = {
      countries: countries.length > 0 ? countries : (out[key]?.countries ?? []),
      cities: e.locations.flatMap((l) => (l.city ? [l.city] : [])),
      prizeUsd: e.prizeUsd,
      source: "liquipedia",
      page: e.page,
    };
  }
  return out;
}

const defaultFile = () => path.join(process.cwd(), "data", "event-info.json");
let cache: { mtime: number; data: EventInfoFile | null } | null = null;

export function readEventInfo(file = defaultFile()): EventInfoFile | null {
  if (!existsSync(file)) return null;
  try {
    const { mtimeMs } = statSync(file);
    if (cache && cache.mtime === mtimeMs) return cache.data;
    const data = JSON.parse(readFileSync(file, "utf8")) as EventInfoFile;
    cache = { mtime: mtimeMs, data };
    return data;
  } catch {
    return null;
  }
}

export function writeEventInfo(data: EventInfoFile, file = defaultFile()) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(data)}\n`);
  cache = null;
}

export type EventInfoView = EventInfo & { fetchedAt: string };

/** 國際賽還沒公布獎金時，每隔幾天重抓一次（Liquipedia 規定能快取就快取，不重複請求）。 */
export const PRIZE_RECHECK_MS = 3 * 86_400_000;

/**
 * 每日匯入後要不要重抓主辦國與獎金（使用者 2026-11-10：偵測到新的賽事自動跑更新）。
 * 有賽事年度還沒有資料 → 要；國際賽還沒有獎金、而且距離上次抓超過 3 天 → 要。回傳原因，不需要時為空陣列。
 */
export function eventInfoRefreshReasons(
  keys: readonly string[],
  file: EventInfoFile | null,
  now: Date,
): string[] {
  const reasons: string[] = [];
  const missing = keys.filter((k) => !file?.events[k]);
  if (missing.length > 0) reasons.push(`新的賽事年度：${missing.join("、")}`);
  const old = !file || now.getTime() - Date.parse(file.fetchedAt) > PRIZE_RECHECK_MS;
  const noPrize = keys.filter(
    (k) =>
      file?.events[k] && k.split("|")[0] in LIQUIPEDIA_PAGES && file.events[k].prizeUsd === null,
  );
  if (old && noPrize.length > 0) reasons.push(`國際賽還沒有獎金：${noPrize.join("、")}`);
  return reasons;
}

/** 某賽事某年的主辦國與獎金，附取得時間；沒有資料為 null。 */
export function eventInfoFor(
  competitionId: string,
  year: number | string | null | undefined,
): EventInfoView | null {
  if (year === null || year === undefined) return null;
  const file = readEventInfo();
  const info = file?.events[eventKey(competitionId, year)];
  return file && info ? { ...info, fetchedAt: file.fetchedAt } : null;
}
