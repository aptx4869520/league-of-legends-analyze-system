/**
 * 教練排行（使用者 2026-11-28：排行頁 Coach Rating 分頁，A 表格＋C 今年／生涯切換＋D 右欄各賽區前五）。
 * Season：某一年的教練評分（coachScores，和教練頁逐年分數、隊伍頁教練卡同一個數字），聯賽／國際分欄。
 * Career：生涯成就分（coachCareerHonors，和教練頁 Career Honors 同一個分數，依原始分排名）。
 * 隊伍取那一年任期內最後所在的隊伍（Career 取最後一段任期），賽區由隊伍查本站的聯賽分組。
 */
import type Database from "better-sqlite3";
import type { Team } from "@/lib/domain/esports";
import { getDatabase } from "@/server/db/client";
import { memoByStamp } from "@/server/db/change-stamp";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import {
  coachCareerHonors,
  coachCareers,
  readCoachTenures,
  teamIdResolver,
  type CoachStint,
} from "./coach-careers";
import { coachScores } from "./coach-score";
import { getTeamService } from "./team-service";
import { readResults } from "./tournament-results";

export interface CoachRankRow {
  rank: number;
  key: string;
  /** 本站有這位教練的人物頁時才有（連結用）。 */
  playerId: string | null;
  name: string;
  team: Team | null;
  /** 隊伍所在的聯賽（賽區 Logo 與右欄分組用）；查不到為 null。 */
  league: string | null;
  role: string | null;
  head: boolean;
  /** Season：教練評分；Career：生涯成就分（0～100）。 */
  score: number;
  /** Season：聯賽／國際分數；Career 為 null。 */
  leagueScore: number | null;
  intlScore: number | null;
  /** Season：當年計入的局數；Career：生涯局數。 */
  games: number;
  /** 生涯勝負（coachCareers，國內＋國際）。 */
  wins: number;
  played: number;
  /** Career：冠軍數（國際／國內合計）。 */
  titles: number;
}

const yearOf = (d: string) => Number(d.slice(0, 4));

function context(db: Database.Database) {
  const repo = new EsportsRepository(db);
  const { idOfName } = teamIdResolver(repo, readResults().renames);
  const leagueOf = new Map<string, string>();
  for (const g of getTeamService().teamsByLeague())
    if (g.competitionId)
      for (const e of [...g.active, ...g.past]) leagueOf.set(e.team.id, g.competitionId);
  const tenures = readCoachTenures()?.coaches ?? {};
  const careers = coachCareers(db);
  const person = (key: string) => {
    const p = key.startsWith("name:") ? null : repo.player(key);
    return { playerId: p?.id ?? null, name: p?.handle ?? key.replace(/^name:/, "") };
  };
  const teamFor = (stint: CoachStint | undefined) => {
    if (!stint) return { team: null, league: null, role: null };
    const id = idOfName(stint.team);
    const team = id ? repo.team(id) : null;
    return { team, league: id ? (leagueOf.get(id) ?? null) : null, role: stint.role };
  };
  return { tenures, careers, person, teamFor };
}

export function coachSeasonRankings(
  year: number,
  db: Database.Database = getDatabase(),
): CoachRankRow[] {
  const tenures = readCoachTenures();
  return memoByStamp(db, `coachSeasonRankings:v1:${year}:${tenures?.fetchedAt ?? "none"}`, () => {
    const ctx = context(db);
    const today = new Date().toISOString().slice(0, 10);
    const rows = [...coachScores(year, db)].map(([key, s]) => {
      const stint = (ctx.tenures[key] ?? [])
        .filter((t) => yearOf(t.from) <= year && yearOf(t.to ?? today) >= year)
        .sort((a, b) => (b.to ?? today).localeCompare(a.to ?? today))[0];
      const c = ctx.careers.get(key);
      return {
        rank: 0,
        key,
        ...ctx.person(key),
        ...ctx.teamFor(stint),
        head: s.head,
        score: Math.round(s.base * 10) / 10,
        leagueScore: s.league === null ? null : Math.round(s.league * 10) / 10,
        intlScore: s.international === null ? null : Math.round(s.international * 10) / 10,
        games: s.games,
        wins: c?.wins ?? 0,
        played: c?.games ?? 0,
        titles: 0,
      } satisfies CoachRankRow;
    });
    return rows.sort((a, b) => b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
  });
}

export function coachCareerRankings(db: Database.Database = getDatabase()): CoachRankRow[] {
  const tenures = readCoachTenures();
  return memoByStamp(db, `coachCareerRankings:v1:${tenures?.fetchedAt ?? "none"}`, () => {
    const ctx = context(db);
    const rows = [...coachCareerHonors(db)]
      .filter(([, h]) => h.raw > 0)
      .map(([key, h]) => {
        const last = [...(ctx.tenures[key] ?? [])].sort((a, b) =>
          (b.to ?? "9999").localeCompare(a.to ?? "9999"),
        )[0];
        const c = ctx.careers.get(key);
        return {
          rank: 0,
          key,
          ...ctx.person(key),
          ...ctx.teamFor(last),
          head: /head/i.test(last?.role ?? ""),
          score: h.score,
          raw: h.raw,
          leagueScore: null,
          intlScore: null,
          games: c?.games ?? 0,
          wins: c?.wins ?? 0,
          played: c?.games ?? 0,
          titles: h.titles.reduce((a, t) => a + t.count, 0),
        };
      });
    // 原始分排名（換算後的整數同分很多），同原始分同名次。
    rows.sort((a, b) => b.raw - a.raw);
    return rows.map(({ raw, ...r }) => ({
      ...r,
      rank: rows.filter((x) => x.raw > raw).length + 1,
    }));
  });
}

/**
 * 年份選單（新到舊）：本站比賽資料 2015 年起到今年。不逐年檢查有沒有分數（冷啟動要算 12 年的教練分數、約 27 秒），
 * 沒有分數的年份表格會是空的。
 */
export function coachRatingYears(): number[] {
  const out: number[] = [];
  for (let y = new Date().getFullYear(); y >= 2015; y--) out.push(y);
  return out;
}
