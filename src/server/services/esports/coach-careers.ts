/**
 * 教練生涯（使用者 2026-11-25：隊伍頁三位教練都顯示生涯勝率與最好的三項成績；轉會頁主教練用近兩年勝率＋生涯成績）。
 * - 任期：Leaguepedia RosterChanges（Join／Leave＋Role），只取職位含 coach 的異動（Coach、Head Coach、Assistant Coach、
 *   Strategic Coach、Support/Coach…），選手時期與分析師、Influencer 不算。`npm run sync:coach-tenures` 寫入
 *   data/cache/coach-tenures.json（不改資料表）。同隊同一天換職位（Coach → Head Coach）視為連續任期。
 * - 勝率：任期內那支隊伍在本機資料（2015 年起）的每一局勝負加總。
 * - 最好的三項成績：任期內那支隊伍的決勝賽事名次，國際賽依名次分數（Worlds 冠軍 10…）、國內依名次乘賽區權重排序。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { countsForStats, SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { teamNameKey } from "@/lib/esports/placements";
import { getDatabase } from "@/server/db/client";
import { memoByStamp } from "@/server/db/change-stamp";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import {
  CAREER_INTL,
  countedDomesticPages,
  leagueWeight,
  scoreCareer,
  splitLabel,
  type CareerHonors,
  type CareerRecord,
} from "./career-honors";
import { expandTeamNames, readResults } from "./tournament-results";
import { INTL_POINTS } from "./transfer-score";
import { readStaffTitles } from "./staff-titles";

export interface CoachStint {
  /** Leaguepedia 隊伍頁名。 */
  team: string;
  from: string;
  /** 還在任為 null。 */
  to: string | null;
  /** 任期內最後一個職位（Head Coach、Coach…）。 */
  role: string;
}

interface CoachTenureFile {
  fetchedAt: string;
  coaches: Record<string, CoachStint[]>;
}

const file = () => path.join(process.cwd(), "data", "cache", "coach-tenures.json");
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const isCoachRole = (role: string) => /coach/i.test(role);

/** 同一隊的教練異動 → 任期：同一天先算加入再算離開，開著的職位數從 0 變正數是開始、回到 0 是結束。 */
export function buildStints(
  events: ReadonlyArray<{ team: string; date: string; direction: string; role: string }>,
): CoachStint[] {
  const byTeam = new Map<string, typeof events extends ReadonlyArray<infer E> ? E[] : never>();
  for (const e of events) {
    if (!isCoachRole(e.role)) continue;
    byTeam.set(e.team, [...(byTeam.get(e.team) ?? []), e]);
  }
  const out: CoachStint[] = [];
  for (const [team, list] of byTeam) {
    list.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.direction === b.direction ? 0 : a.direction === "Join" ? -1 : 1),
    );
    let open = 0;
    let from = "";
    let role = "";
    for (const e of list) {
      if (e.direction === "Join") {
        if (open === 0) from = e.date;
        open++;
        role = e.role;
      } else if (open > 0) {
        open--;
        if (open === 0) out.push({ team, from, to: e.date, role });
      }
    }
    if (open > 0) out.push({ team, from, to: null, role });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** 本機沒有這位教練（或沒有 Leaguepedia 對應）時，任期檔用的索引：`name:<小寫名字>`。 */
export const coachNameKey = (name: string) => `name:${name.trim().toLowerCase()}`;

/**
 * 一位教練在任期檔裡的索引（使用者 2026-11-26：沒分數的教練也要補）：依序試
 * 1. 本站選手 ID；2. 名字對到 Leaguepedia 頁名的本站選手（同名有兩筆、名字找不到代號時，例如 Mithy、Sephis）；
 * 3. coachNameKey（本站沒有這個人）。都沒有任期時回傳 personId。
 */
export function coachTenureKey(
  personId: string | null,
  name: string | null,
  db: Database.Database = getDatabase(),
): string | null {
  const coaches = readCoachTenures()?.coaches ?? {};
  if (personId && coaches[personId]) return personId;
  if (name) {
    const row = db
      .prepare(
        `SELECT internal_id AS id FROM external_identity
          WHERE provider_id = 'leaguepedia' AND entity_type = 'player' AND lower(external_id) = ?`,
      )
      .get(`lp:player:${name.trim().toLowerCase()}`) as { id: string } | undefined;
    if (row && coaches[row.id]) return row.id;
    if (coaches[coachNameKey(name)]) return coachNameKey(name);
  }
  return personId;
}

/**
 * 下載目前所有教練（本機名單 role＝coach）在 Leaguepedia 的歷年教練任期。
 * extra：名單以外要一起查的人（轉會看板上新賽季的教練人選，使用者 2026-11-26：其他沒分數的教練也比照）；
 * page 是 Leaguepedia 頁名（通常就是名字），key 是寫進任期檔的索引（本站選手 ID 或 coachNameKey）。
 */
export async function syncCoachTenures(options: {
  db?: Database.Database;
  client: Pick<LeaguepediaClient, "query">;
  log?: (m: string) => void;
  extra?: ReadonlyArray<{ key: string; page: string }>;
}): Promise<{ coaches: number; stints: number }> {
  const db = options.db ?? getDatabase();
  const log = options.log ?? (() => {});
  const rows = db
    .prepare(
      `SELECT DISTINCT e.external_id AS ext, e.internal_id AS id
         FROM roster_membership rm
         JOIN external_identity e ON e.internal_id = rm.player_id
        WHERE rm.role = 'coach' AND e.entity_type = 'player' AND e.external_id LIKE 'lp:player:%'`,
    )
    .all() as Array<{ ext: string; id: string }>;
  const idByPage = new Map(rows.map((r) => [r.ext.slice("lp:player:".length).toLowerCase(), r.id]));
  for (const x of options.extra ?? []) {
    if (!idByPage.has(x.page.toLowerCase())) idByPage.set(x.page.toLowerCase(), x.key);
  }
  const pages = [
    ...new Set([
      ...rows.map((r) => r.ext.slice("lp:player:".length)),
      ...(options.extra ?? []).map((x) => x.page),
    ]),
  ];
  const events = new Map<
    string,
    Array<{ team: string; date: string; direction: string; role: string }>
  >();
  for (let i = 0; i < pages.length; i += 40) {
    const batch = pages.slice(i, i + 40);
    const res = await options.client.query({
      tables: "RosterChanges=RC",
      fields: "RC.Player=Player,RC.Team=Team,RC.Date_Sort=Date,RC.Direction=Direction,RC.Role=Role",
      where: `RC.Player IN (${batch.map(quote).join(",")})`,
    });
    for (const r of res) {
      const id = idByPage.get((r.Player ?? "").toLowerCase());
      if (!id || !r.Team || !r.Date || !r.Direction) continue;
      events.set(id, [
        ...(events.get(id) ?? []),
        { team: r.Team, date: r.Date.slice(0, 10), direction: r.Direction, role: r.Role ?? "" },
      ]);
    }
    log(`已查 ${Math.min(i + 40, pages.length)}／${pages.length} 位教練`);
  }
  const coaches: CoachTenureFile["coaches"] = {};
  for (const [id, list] of events) {
    const stints = buildStints(list);
    if (stints.length > 0) coaches[id] = stints;
  }
  mkdirSync(path.dirname(file()), { recursive: true });
  writeFileSync(
    file(),
    `${JSON.stringify({ fetchedAt: new Date().toISOString(), coaches } satisfies CoachTenureFile)}\n`,
  );
  const stints = Object.values(coaches).reduce((s, l) => s + l.length, 0);
  return { coaches: Object.keys(coaches).length, stints };
}

export function readCoachTenures(): CoachTenureFile | null {
  if (!existsSync(file())) return null;
  try {
    return JSON.parse(readFileSync(file(), "utf8")) as CoachTenureFile;
  } catch {
    return null;
  }
}

export interface CoachCareer {
  games: number;
  wins: number;
  rate: number | null;
  /** 近兩年（今年＋去年）的勝場與局數（轉會頁用）。 */
  recent: { games: number; wins: number; rate: number | null };
  /**
   * 國內、國際分開的勝率（使用者 2026-11-26：各頁面依內容選用——排行頁教練榜只算國際賽、
   * 隊伍頁看國內聯賽時用國內、看國際賽分段時用國際；轉會頁用國內近兩年）。
   */
  domestic: { games: number; wins: number; rate: number | null };
  international: { games: number; wins: number; rate: number | null };
  domesticRecent: { games: number; wins: number; rate: number | null };
  /** 最好的三項成績（新到舊不重要，依成績高到低）。 */
  best: Array<{
    competitionId: string;
    year: number;
    split: string | null;
    place: string;
    value: number;
  }>;
  /** 第一次擔任教練的日期。 */
  since: string | null;
  /** 執教期間的全部決勝成績（依份量高到低；教練頁用，使用者 2026-11-26）。 */
  honors: CoachCareer["best"];
}

const INTL = ["worlds", "msi", "first-stand", "ewc"];
const LEAGUES = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map((c) => c.id);

/** 一個決勝名次的份量：國際賽用名次分數，國內冠軍 3、亞軍 1.5、四強 0.8，乘賽區權重。 */
function resultValue(competitionId: string, placement: number | null): number {
  if (placement === null) return 0;
  const intl = INTL_POINTS[competitionId];
  if (intl) return placement <= intl.top.length ? intl.top[placement - 1] : intl.join * 0.5;
  if (competitionId === "ewc")
    return placement === 1 ? 4 : placement === 2 ? 2 : placement <= 4 ? 1 : 0.3;
  if (!LEAGUES.includes(competitionId)) return 0;
  const base = placement === 1 ? 3 : placement === 2 ? 1.5 : placement <= 4 ? 0.8 : 0.2;
  return base * leagueWeight(competitionId);
}

/**
 * Leaguepedia 隊名 → 本機隊伍 ID：先找名稱或別名完全相同的隊伍，找不到才用改名紀錄展開
 * （DN SOOPers 不能對到 DN Freecs）。教練頁、生涯數據共用。
 */
export function teamIdResolver(
  repo: EsportsRepository,
  renames: ReturnType<typeof readResults>["renames"],
) {
  const teams = repo.teams();
  const keysById = new Map(
    teams.map((t) => [t.id, new Set(expandTeamNames([t.name, ...t.aliases], renames))]),
  );
  const exactById = new Map(
    teams.map((t) => [t.id, new Set([t.name, ...t.aliases].map(teamNameKey))]),
  );
  return {
    keysById,
    idOfName: (name: string) => {
      const k = teamNameKey(name);
      for (const [id, keys] of exactById) if (keys.has(k)) return id;
      for (const [id, keys] of keysById) if (keys.has(k)) return id;
      return null;
    },
  };
}

/** 全部有任期資料的教練生涯數據（選手 ID → 生涯）。依資料庫變更戳記快取。 */
export function coachCareers(db: Database.Database = getDatabase()): Map<string, CoachCareer> {
  const tenures = readCoachTenures();
  return memoByStamp(db, `coachCareers:v5:${tenures?.fetchedAt ?? "none"}`, () => {
    const out = new Map<string, CoachCareer>();
    if (!tenures) return out;
    const repo = new EsportsRepository(db);
    const results = readResults();
    const decisive = results.rows.filter((r) => r.decisive);
    // Leaguepedia 隊名 → 本機隊伍 ID（名稱＋別名＋改名紀錄）。
    const { keysById, idOfName } = teamIdResolver(repo, results.renames);
    // 每支隊伍完成的系列賽（局數勝負），依時間。
    const games = new Map<
      string,
      Array<{ at: string; wins: number; losses: number; intl: boolean }>
    >();
    for (const s of repo.listSeries({ finished: true })) {
      // 盃賽不算進教練勝率（使用者 2026-11-25）。
      if (!countsForStats(s.competition.id)) continue;
      if (s.team1Score === null || s.team2Score === null) continue;
      for (const [t, w, l] of [
        [s.team1, s.team1Score, s.team2Score],
        [s.team2, s.team2Score, s.team1Score],
      ] as const) {
        if (!t) continue;
        games.set(t.id, [
          ...(games.get(t.id) ?? []),
          {
            at: s.scheduledAt,
            wins: w,
            losses: l,
            intl: s.competition.kind === "international",
          },
        ]);
      }
    }
    const thisYear = new Date().getFullYear();
    const recentFrom = `${thisYear - 1}-01-01`;
    for (const [playerId, stints] of Object.entries(tenures.coaches)) {
      let wins = 0;
      let total = 0;
      let rWins = 0;
      let rTotal = 0;
      const dom = { wins: 0, games: 0 };
      const intl = { wins: 0, games: 0 };
      const domRecent = { wins: 0, games: 0 };
      const best: CoachCareer["best"] = [];
      for (const st of stints) {
        const teamId = idOfName(st.team);
        const end = st.to ?? "9999-12-31";
        if (teamId) {
          for (const g of games.get(teamId) ?? []) {
            const day = g.at.slice(0, 10);
            if (day < st.from || day >= end) continue;
            wins += g.wins;
            total += g.wins + g.losses;
            if (day >= recentFrom) {
              rWins += g.wins;
              rTotal += g.wins + g.losses;
            }
            const bucket = g.intl ? intl : dom;
            bucket.wins += g.wins;
            bucket.games += g.wins + g.losses;
            if (!g.intl && day >= recentFrom) {
              domRecent.wins += g.wins;
              domRecent.games += g.wins + g.losses;
            }
          }
        }
        const keys = new Set([
          teamNameKey(st.team),
          ...(teamId ? (keysById.get(teamId) ?? []) : []),
        ]);
        for (const r of decisive) {
          if (r.dateStart < st.from || r.dateStart >= end) continue;
          if (
            ![r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((n) =>
              keys.has(teamNameKey(n)),
            )
          )
            continue;
          const value = resultValue(r.competitionId, r.placeNumber);
          if (value <= 0 || !r.place) continue;
          best.push({
            competitionId: r.competitionId,
            year: Number(r.dateStart.slice(0, 4)),
            split: INTL.includes(r.competitionId) ? null : (r.split ?? null),
            place: r.place,
            value,
          });
        }
      }
      best.sort((a, b) => b.value - a.value || b.year - a.year);
      out.set(playerId, {
        games: total,
        wins,
        rate: total > 0 ? wins / total : null,
        recent: { games: rTotal, wins: rWins, rate: rTotal > 0 ? rWins / rTotal : null },
        domestic: { ...dom, rate: dom.games > 0 ? dom.wins / dom.games : null },
        international: { ...intl, rate: intl.games > 0 ? intl.wins / intl.games : null },
        domesticRecent: {
          ...domRecent,
          rate: domRecent.games > 0 ? domRecent.wins / domRecent.games : null,
        },
        best: best.slice(0, 3),
        honors: best,
        since: stints[0]?.from ?? null,
      });
    }
    return out;
  });
}

/**
 * 教練職稱（畫面用）：以 staff-titles.json 為底，現任教練改用任期資料（RosterChanges 的 Role）裡目前在任的職稱。
 * 使用者 2026-11-25：GEN 主教練 Ryu 被標成 Coach、28 支隊伍沒有總教練——staff 同步取的是 Leaguepedia 選手頁的
 * 通用職位（多半只寫 Coach），任期資料才分得出 Head Coach。
 */
export function effectiveStaffTitles(): Record<string, string> {
  const titles = { ...readStaffTitles() };
  const tenures = readCoachTenures();
  if (!tenures) return titles;
  const current = new Map<string, string>();
  for (const [playerId, stints] of Object.entries(tenures.coaches)) {
    const open = stints.filter((s) => s.to === null).at(-1);
    if (open?.role) current.set(playerId, open.role);
  }
  for (const key of Object.keys(titles)) {
    const role = current.get(key.slice(key.indexOf("|") + 1));
    if (role) titles[key] = role;
  }
  return titles;
}

/** 某位教練在某一天的職稱（任期資料裡涵蓋那天的那一段）；沒有任期資料或那天不在任時為 null。 */
export function coachRoleOn(playerId: string, date: string): string | null {
  const stints = readCoachTenures()?.coaches[playerId] ?? [];
  const hit = stints.filter((s) => s.from <= date && (s.to === null || date < s.to)).at(-1);
  return hit?.role ?? null;
}

/**
 * 教練的生涯成就（使用者 2026-11-28：教練也比照選手算榮譽分數）：計分規則與選手完全相同（`scoreCareer`，
 * 國際賽名次分數、國內季後賽冠亞軍乘賽區權重、連冠加成、飽和換算 0～100），差別只在成績的來源——
 * 選手看自己的出場紀錄，教練看任期內（Leaguepedia 任期，所有教練職稱都算、不分主教練）執教隊伍的名次。
 * 任期重疊或同隊多段任期時，同一個賽事只算一次。依資料庫變更戳記快取。
 */
export function coachCareerHonors(
  db: Database.Database = getDatabase(),
): Map<string, CareerHonors> {
  const tenures = readCoachTenures();
  return memoByStamp(db, `coachCareerHonors:v1:${tenures?.fetchedAt ?? "none"}`, () => {
    if (!tenures) return new Map();
    const repo = new EsportsRepository(db);
    const results = readResults();
    const decisive = results.rows.filter((r) => r.decisive);
    const { keysById, idOfName } = teamIdResolver(repo, results.renames);
    const intlIds = CAREER_INTL as readonly string[];
    const counted = countedDomesticPages(decisive.filter((r) => LEAGUES.includes(r.competitionId)));
    const countedPage = new Map<string, { page: string; date: string }>();
    for (const pages of counted.values()) for (const x of pages) countedPage.set(x.page, x);
    // 屆次：國內是算進來的賽事頁（日期|頁名），國際賽是有成績的年份；舊到新，連冠判斷用。
    const editions = new Map<string, string[]>();
    for (const [k, pages] of counted) {
      const comp = k.split("|")[0];
      editions.set(comp, [
        ...(editions.get(comp) ?? []),
        ...pages.map((x) => `${x.date}|${x.page}`),
      ]);
    }
    for (const id of intlIds)
      editions.set(id, [
        ...new Set(
          decisive.filter((r) => r.competitionId === id).map((r) => r.dateStart.slice(0, 4)),
        ),
      ]);
    for (const list of editions.values()) list.sort();

    const records: CareerRecord[] = [];
    for (const [playerId, stints] of Object.entries(tenures.coaches)) {
      const seen = new Set<string>();
      for (const st of stints) {
        const teamId = idOfName(st.team);
        const end = st.to ?? "9999-12-31";
        const keys = new Set([
          teamNameKey(st.team),
          ...(teamId ? (keysById.get(teamId) ?? []) : []),
        ]);
        for (const r of decisive) {
          if (r.dateStart < st.from || r.dateStart >= end) continue;
          const intl = intlIds.includes(r.competitionId);
          if (!intl && !LEAGUES.includes(r.competitionId)) continue;
          if (
            ![r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((n) =>
              keys.has(teamNameKey(n)),
            )
          )
            continue;
          const year = Number(r.dateStart.slice(0, 4));
          if (intl) {
            const k = `${r.competitionId}|${year}`;
            if (seen.has(k)) continue;
            seen.add(k);
            records.push({
              playerId,
              competitionId: r.competitionId,
              kind: "intl",
              edition: String(year),
              year,
              split: null,
              place: r.place ?? null,
              placement: r.placeNumber,
            });
            continue;
          }
          const hit = countedPage.get(r.page);
          if (!hit || (r.placeNumber !== 1 && r.placeNumber !== 2) || seen.has(r.page)) continue;
          seen.add(r.page);
          records.push({
            playerId,
            competitionId: r.competitionId,
            kind: "domestic",
            edition: `${hit.date}|${hit.page}`,
            year,
            split: splitLabel(r.page, r.split ?? null),
            place: r.place ?? null,
            placement: r.placeNumber,
          });
        }
      }
    }
    return scoreCareer(records, editions);
  });
}
