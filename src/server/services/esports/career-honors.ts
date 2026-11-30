/**
 * 生涯成就（使用者 2026-11-25，DECISIONS.md 最後幾條）：選手頁 Honors 卡用，和轉會頁的近期成就加分
 * （`transfer-score.ts` 的 intl，近三屆折舊，用來預測）分開。這裡衡量的是整個生涯拿過什麼：
 * - 國際賽（Worlds、MSI、First Stand）：名次分數沿用 INTL_POINTS，不折舊、全部屆次都算。
 * - 國內：只算季後賽（Cup 等不算）；一個聯賽一年有 3 個以上季後賽（LEC 2023 起、LPL 2025 起）只算最後一個，
 *   兩個以下全算（保留 Spring／Summer 雙冠；使用者 2026-11-25 選 B3，取代原本的年度分攤，Caps 不再被算成 18 座）。
 *   冠軍 3、亞軍 1，乘固定賽區權重。
 * - 同一項目連續奪冠（國際賽連續兩屆、國內連續兩個算進來的季後賽）：第二座起每座 ×1.25。
 * - 換算：100 ×（1 − e^(−原始分 ÷ K)），K 固定，最高者約 93 分、不會滿分，也不隨年份重算。
 * 資料缺口：國際賽從 2014 年、國內聯賽的出場資料從 2016 年開始（選手所屬隊伍靠出場紀錄判斷），
 * 所以 2015 年以前的國內冠軍與 2013 年以前的國際賽還算不到（例如 Faker 2013–2015 年的冠軍）。
 */
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS, CUP_COMPETITIONS } from "@/lib/config/competitions";
import { teamNameKey } from "@/lib/esports/placements";
import { getDatabase } from "@/server/db/client";
import { memoByStamp } from "@/server/db/change-stamp";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { expandTeamNames, readResults } from "./tournament-results";
import { INTL_POINTS } from "./transfer-score";

export const CAREER_INTL = ["worlds", "msi", "first-stand"] as const;
/** 國內季後賽冠亞軍的分數（乘賽區權重前）。 */
export const DOMESTIC_POINTS: Record<number, number> = { 1: 3, 2: 1 };
/** 固定賽區權重：LCK 永遠最高，不用逐年強度（2014–2015 年資料不足、2019–2020 年 LPL 高於 LCK）。 */
export const LEAGUE_WEIGHTS: Record<string, number> = { lck: 1, lpl: 0.85, lec: 0.4, lcs: 0.3 };
export const OTHER_LEAGUE_WEIGHT = 0.2;
/** 同一項目連續奪冠，第二座起每座的加成。 */
export const CAREER_STREAK = 1.25;
/**
 * 飽和換算的 K：讓目前最高的 Faker（2026-11-25 原始分約 149）約 93 分（149 ÷ ln(1 ÷ 0.07) ≈ 56）。
 * 固定不重算，之後有人超越或補了舊資料（例如 2015 年以前的冠軍），分數會自然變動而不是每年重新歸一。
 */
export const CAREER_K = 56;

const LEAGUES = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map((c) => c.id);

export const leagueWeight = (competitionId: string) =>
  LEAGUE_WEIGHTS[competitionId] ?? OTHER_LEAGUE_WEIGHT;

/** 原始分換算成 0～100（不會到 100）。 */
export const careerScore = (raw: number, k = CAREER_K) => 100 * (1 - Math.exp(-raw / k));

/** 一筆成績：國際賽一屆的名次，或國內一個決勝賽事的冠亞軍。 */
export interface CareerRecord {
  playerId: string;
  competitionId: string;
  kind: "intl" | "domestic";
  /** 屆次排序鍵（國際賽是年份，國內是「開賽日期|賽事頁」）。 */
  edition: string;
  year: number;
  /** 國內賽事分段（Spring、Summer、Season Finals…）；國際賽為 null。 */
  split: string | null;
  place: string | null;
  placement: number | null;
}

export interface CareerHonors {
  raw: number;
  /** 0～100，整數。 */
  score: number;
  /** 各賽事冠軍數：國際賽在前，國內依賽區權重高到低。 */
  titles: Array<{ competitionId: string; kind: "intl" | "domestic"; count: number }>;
  /** 有加分的明細，依加分高到低。 */
  items: Array<{
    competitionId: string;
    kind: "intl" | "domestic";
    /** 屆次排序鍵（同 CareerRecord.edition），同年多個賽段時排序用。 */
    edition: string;
    year: number;
    split: string | null;
    place: string | null;
    points: number;
    streak: boolean;
  }>;
}

/** 一筆成績的基本分（連冠加成前）。 */
export function recordPoints(r: CareerRecord): number {
  if (r.kind === "intl") {
    const rule = INTL_POINTS[r.competitionId];
    if (!rule) return 0;
    return r.placement !== null && r.placement <= rule.top.length
      ? rule.top[r.placement - 1]
      : rule.join;
  }
  const base = r.placement === null ? 0 : (DOMESTIC_POINTS[r.placement] ?? 0);
  return base * leagueWeight(r.competitionId);
}

/**
 * 純計算：把每位選手的成績加總成生涯成就。editions 是每項賽事全部的屆次（排序鍵，舊到新），
 * 用來判斷「上一屆」是否也奪冠（連冠）。
 */
export function scoreCareer(
  records: readonly CareerRecord[],
  editions: ReadonlyMap<string, readonly string[]>,
  k = CAREER_K,
): Map<string, CareerHonors> {
  const byPlayer = new Map<string, CareerRecord[]>();
  for (const r of records) byPlayer.set(r.playerId, [...(byPlayer.get(r.playerId) ?? []), r]);
  const out = new Map<string, CareerHonors>();
  for (const [playerId, mine] of byPlayer) {
    const won = new Set(
      mine.filter((r) => r.placement === 1).map((r) => `${r.competitionId}|${r.edition}`),
    );
    const titleCount = new Map<string, { kind: "intl" | "domestic"; count: number }>();
    const items: CareerHonors["items"] = [];
    let raw = 0;
    for (const r of mine) {
      let points = recordPoints(r);
      let streak = false;
      if (r.placement === 1) {
        const list = editions.get(r.competitionId) ?? [];
        const prev = list[list.indexOf(r.edition) - 1];
        if (prev !== undefined && won.has(`${r.competitionId}|${prev}`)) {
          points *= CAREER_STREAK;
          streak = true;
        }
        const t = titleCount.get(r.competitionId) ?? { kind: r.kind, count: 0 };
        t.count++;
        titleCount.set(r.competitionId, t);
      }
      if (points <= 0) continue;
      raw += points;
      items.push({
        competitionId: r.competitionId,
        kind: r.kind,
        edition: r.edition,
        year: r.year,
        split: r.split,
        place: r.place,
        points: Math.round(points * 10) / 10,
        streak,
      });
    }
    items.sort((a, b) => b.points - a.points || b.year - a.year);
    const intlOrder = (id: string) => CAREER_INTL.indexOf(id as (typeof CAREER_INTL)[number]);
    const titles = [...titleCount]
      .map(([competitionId, t]) => ({ competitionId, ...t }))
      .sort((a, b) =>
        a.kind !== b.kind
          ? a.kind === "intl"
            ? -1
            : 1
          : a.kind === "intl"
            ? intlOrder(a.competitionId) - intlOrder(b.competitionId)
            : leagueWeight(b.competitionId) - leagueWeight(a.competitionId) || b.count - a.count,
      );
    out.set(playerId, {
      raw: Math.round(raw * 10) / 10,
      score: Math.round(careerScore(raw, k)),
      titles,
      items,
    });
  }
  return out;
}

/** 一個聯賽一年有幾個以上的季後賽時，只算最後一個（使用者 2026-11-25，B3）。 */
export const MANY_PLAYOFFS = 3;

/**
 * 各聯賽每年算進生涯成就的國內賽事頁（`${聯賽}|${年}` → 賽事頁，依開賽日期舊到新）：
 * 只看季後賽（isPlayoffs）；一年有 MANY_PLAYOFFS 個以上（LEC 2023 起、LPL 2025 起）只算最後一個，
 * 兩個以下全算（保留傳統 Spring／Summer 雙冠）。MSI 資格賽（Road to MSI）不算；LCK Cup、LCS Lock-In 視為季後賽。那年沒有季後賽標記（例如 2014 年的 Champions）時改看全部決勝賽事。
 * 傳入的應是 decisive 的結果列。
 */
/** MSI 資格賽的賽事頁名稱。 */
const MSI_QUALIFIER = /road to msi|msi qualif/i;
/** 整個賽事放在一頁的盃賽（LCK Cup、LCS Lock-In）：頁名最後一段是 Cup 或 Lock-In（使用者 2026-11-25）。 */
const CUP = /\/(Cup|Lock-In)$/i;

export function countedDomesticPages(
  rows: ReadonlyArray<{
    competitionId: string;
    page: string;
    dateStart: string;
    isPlayoffs: boolean;
  }>,
): Map<string, Array<{ page: string; date: string }>> {
  const byYear = new Map<string, Map<string, { page: string; date: string; playoffs: boolean }>>();
  for (const r of rows) {
    // MSI 資格賽（LCK Road to MSI 等）只決定 MSI 種子，不是冠軍頭銜，成績已反映在 MSI，不算（使用者 2026-11-25）。
    if (MSI_QUALIFIER.test(r.page)) continue;
    const k = `${r.competitionId}|${r.dateStart.slice(0, 4)}`;
    const pages = byYear.get(k) ?? new Map();
    const cur = pages.get(r.page);
    // 季後賽標記取自 Leaguepedia IsPlayoffs（只表示「這頁是季後賽階段」）；LCK Cup 整個賽事放在一頁、標成 0，
    // 但它是正式冠軍頭銜，當作季後賽計入（使用者 2026-11-25）。
    const playoffs = r.isPlayoffs || CUP.test(r.page);
    if (!cur || r.dateStart < cur.date)
      pages.set(r.page, { page: r.page, date: r.dateStart, playoffs });
    byYear.set(k, pages);
  }
  const out = new Map<string, Array<{ page: string; date: string }>>();
  for (const [k, pages] of byYear) {
    const all = [...pages.values()];
    const playoffs = all.filter((x) => x.playoffs);
    const pool = (playoffs.length > 0 ? playoffs : all).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    const kept = pool.length >= MANY_PLAYOFFS ? pool.slice(-1) : pool;
    out.set(
      k,
      kept.map(({ page, date }) => ({ page, date })),
    );
  }
  return out;
}

/**
 * 國內賽段名稱：用賽事頁最後一段（使用者 2026-11-25：資料的 split 欄位在 LCK 2025 起是「Rounds 1-2」
 * 「Rounds 3-5」，其實是 Road to MSI 與 Season Playoffs）。去掉「Playoffs」字尾（Spring Playoffs → Spring），
 * 但「Season Playoffs」保留全名；頁名沒有分段時退回 split 欄位。
 */
export function splitLabel(page: string, split: string | null): string | null {
  const tail = page.split("/").pop()?.trim() ?? "";
  if (!tail || /^\d{4} Season$/.test(tail)) return split;
  if (tail === "Season Playoffs") return tail;
  return tail.replace(/\s+Playoffs$/i, "") || split;
}

/** 全部選手的生涯成就（選手 ID → 成就）。依資料庫變更戳記快取。 */
export function careerHonors(db: Database.Database = getDatabase()): Map<string, CareerHonors> {
  return memoByStamp(db, "careerHonors:v7", () => compute(db));
}

/** 隊伍的比對鍵（名稱＋別名＋改名紀錄，例如 SK Telecom T1 → T1），同 transfer-score 的 teamEventResults。 */
function teamMatcher(repo: EsportsRepository, results: ReturnType<typeof readResults>) {
  const keyCache = new Map<string, Set<string>>();
  const keysOf = (teamId: string) => {
    if (!keyCache.has(teamId)) {
      const team = repo.team(teamId);
      keyCache.set(
        teamId,
        new Set(team ? expandTeamNames([team.name, ...team.aliases], results.renames) : []),
      );
    }
    return keyCache.get(teamId)!;
  };
  const matches = (r: (typeof results.rows)[number], keys: Set<string>) =>
    [r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((n) =>
      keys.has(teamNameKey(n)),
    );
  return { keysOf, matches };
}

/** 當年成績的一筆：選手所屬隊伍在某個決勝賽事的最終名次。 */
export interface SeasonResult {
  competitionId: string;
  /** cup＝盃賽（KeSPA Cup 等）：只列出、不計分（使用者 2026-11-25）。 */
  kind: "intl" | "domestic" | "cup";
  /** 國內賽段（同 splitLabel）；國際賽為 null。 */
  split: string | null;
  place: string;
  placement: number | null;
  /** 開賽日期（排序用）。 */
  date: string;
}

const CORE_ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);

/** 當年成績列的國際賽順序（EWC 也列，雖然不算進生涯成就）。 */
const SEASON_INTL = ["worlds", "msi", "first-stand", "ewc"];
/** 不列的賽事：全明星賽、排位賽（沒有名次意義）。 */
const SEASON_SKIP = /all-star|placements/i;

/**
 * 選手某一年的各賽事成績（使用者 2026-11-25 選 C：選手頁 Honors 卡大字是生涯成就，下面的清單改成當年成績，
 * 和頁面的年份篩選一致）：每個參加的決勝賽事列一筆名次，國際賽在前（Worlds、MSI、First Stand、EWC），
 * 國內新到舊。不只冠亞軍，所以那年有比賽就有內容。依資料庫變更戳記快取（每年一份）。
 */
export function seasonResults(
  year: number,
  db: Database.Database = getDatabase(),
): Map<string, SeasonResult[]> {
  return memoByStamp(db, `seasonResults:v2:${year}`, () => {
    const repo = new EsportsRepository(db);
    const results = readResults();
    const { keysOf, matches } = teamMatcher(repo, results);
    const rows = results.rows.filter(
      (r) => r.decisive && r.dateStart.startsWith(String(year)) && !SEASON_SKIP.test(r.page),
    );
    const out = new Map<string, SeasonResult[]>();
    for (const p of repo.eventParticipations([...SEASON_INTL, ...LEAGUES])) {
      if (p.year !== year) continue;
      const keys = keysOf(p.teamId);
      const intl = SEASON_INTL.includes(p.competitionId);
      const seen = new Set<string>();
      for (const r of rows) {
        if (r.competitionId !== p.competitionId || !matches(r, keys) || seen.has(r.page)) continue;
        if (!r.place) continue;
        seen.add(r.page);
        out.set(p.playerId, [
          ...(out.get(p.playerId) ?? []),
          {
            competitionId: r.competitionId,
            kind: intl ? "intl" : "domestic",
            split: intl ? null : splitLabel(r.page, r.split),
            place: r.place,
            placement: r.placeNumber,
            date: r.dateStart,
          },
        ]);
      }
    }
    // 盃賽（使用者 2026-11-25：不算但可以列出）：沒有單局資料，看不出誰上場，改用比賽當天的隊伍名單
    // （先發五個位置）對應選手。國家隊（亞運）等本機沒有名單的隊伍略過。
    const cupIds = new Set(CUP_COMPETITIONS.map((c) => c.id));
    const teamIdOf = new Map<string, string>();
    for (const t of repo.teams())
      for (const k of expandTeamNames([t.name, ...t.aliases], results.renames))
        teamIdOf.set(k, t.id);
    const seenCup = new Set<string>();
    for (const r of rows) {
      if (!cupIds.has(r.competitionId) || !r.place) continue;
      const teamId = [r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""]
        .map((n) => teamIdOf.get(teamNameKey(n)))
        .find(Boolean);
      if (!teamId) continue;
      for (const m of repo.roster(teamId, r.dateStart.slice(0, 10))) {
        if (!CORE_ROLES.has(m.role)) continue;
        const k = `${m.playerId}|${r.page}`;
        if (seenCup.has(k)) continue;
        seenCup.add(k);
        out.set(m.playerId, [
          ...(out.get(m.playerId) ?? []),
          {
            competitionId: r.competitionId,
            kind: "cup",
            split: null,
            place: r.place,
            placement: r.placeNumber,
            date: r.dateStart,
          },
        ]);
      }
    }
    // 排序：國際賽（固定順序）→ 國內（新到舊）→ 盃賽（新到舊）。
    const kindRank = { intl: 0, domestic: 1, cup: 2 } as const;
    for (const list of out.values())
      list.sort((a, b) => {
        if (a.kind !== b.kind) return kindRank[a.kind] - kindRank[b.kind];
        if (a.kind === "intl")
          return SEASON_INTL.indexOf(a.competitionId) - SEASON_INTL.indexOf(b.competitionId);
        return b.date.localeCompare(a.date);
      });
    return out;
  });
}

function compute(db: Database.Database): Map<string, CareerHonors> {
  const repo = new EsportsRepository(db);
  const results = readResults();
  const decisive = results.rows.filter((r) => r.decisive);
  const { keysOf, matches } = teamMatcher(repo, results);

  const counted = countedDomesticPages(decisive.filter((r) => LEAGUES.includes(r.competitionId)));
  // 國內屆次：算進來的賽事頁依日期排成一列（Spring → Summer → 下一年 Spring 都算「連續」）。
  const editionOf = (date: string, page: string) => `${date}|${page}`;
  const editions = new Map<string, string[]>();
  for (const [k, pages] of counted) {
    const comp = k.split("|")[0];
    editions.set(comp, [
      ...(editions.get(comp) ?? []),
      ...pages.map((x) => editionOf(x.date, x.page)),
    ]);
  }

  const records: CareerRecord[] = [];
  const intlYears = new Map<string, Set<number>>();
  for (const p of repo.eventParticipations([...CAREER_INTL, ...LEAGUES])) {
    const keys = keysOf(p.teamId);
    const rows = decisive.filter(
      (r) =>
        r.competitionId === p.competitionId &&
        r.dateStart.startsWith(String(p.year)) &&
        matches(r, keys),
    );
    if ((CAREER_INTL as readonly string[]).includes(p.competitionId)) {
      intlYears.set(p.competitionId, (intlYears.get(p.competitionId) ?? new Set()).add(p.year));
      const row = rows[0];
      records.push({
        playerId: p.playerId,
        competitionId: p.competitionId,
        kind: "intl",
        edition: String(p.year),
        year: p.year,
        split: null,
        place: row?.place ?? null,
        placement: row?.placeNumber ?? null,
      });
      continue;
    }
    const pages = counted.get(`${p.competitionId}|${p.year}`) ?? [];
    for (const r of rows) {
      const hit = pages.find((x) => x.page === r.page);
      if (!hit || (r.placeNumber !== 1 && r.placeNumber !== 2)) continue;
      records.push({
        playerId: p.playerId,
        competitionId: p.competitionId,
        kind: "domestic",
        edition: editionOf(hit.date, hit.page),
        year: p.year,
        split: splitLabel(r.page, r.split),
        place: r.place,
        placement: r.placeNumber,
      });
    }
  }
  for (const [id, ys] of intlYears) editions.set(id, [...ys].sort((a, b) => a - b).map(String));
  for (const list of editions.values()) list.sort();
  return scoreCareer(records, editions);
}
