/**
 * 教練頁資料（使用者 2026-11-26：教練點進去不該是選手頁，改成教練版面）：
 * 執教經歷（每段任期的隊伍、職稱、戰績）、逐年教練分數、成績、帶過的選手。
 * 任期來自 Leaguepedia（coach-tenures），戰績與選手來自本機比賽資料（盃賽不算，同教練勝率）。
 */
import type Database from "better-sqlite3";
import { countsForStats } from "@/lib/config/competitions";
import type { Role, Team } from "@/lib/domain/esports";
import { getDatabase } from "@/server/db/client";
import { memoByStamp } from "@/server/db/change-stamp";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import {
  coachCareerHonors,
  coachCareers,
  readCoachTenures,
  teamIdResolver,
  type CoachCareer,
} from "./coach-careers";
import { careerHonors } from "./career-honors";
import { careerView, eventName, type PlayerRating } from "./player-profile-extras";
import { transferScores } from "./transfer-score";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { coachScores, roleWeight, type CoachScore } from "./coach-score";
import { readResults } from "./tournament-results";

export interface CoachStintView {
  /** Leaguepedia 上的隊名（當時的名字）。 */
  team: string;
  /** 對得到本機隊伍時才有（Logo、連結）。 */
  teamRef: Team | null;
  from: string;
  to: string | null;
  role: string;
  head: boolean;
  /** 任期內那支隊伍的局數勝負（國內聯賽、國際賽）；本站沒有這支隊伍的比賽時為 0 局。 */
  domestic: { wins: number; games: number };
  international: { wins: number; games: number };
  /** 任期內各位置出賽最多的選手（帶過的選手）。 */
  starters: Array<{
    role: Role;
    playerId: string;
    handle: string;
    games: number;
    /** 任期內各年的選手評分（使用者 2026-11-28：懸停改看共事期間的表現，取代幾乎都一樣的局數）。 */
    ratings: Array<{ year: number; rating: number }>;
    /** 任期內和這位教練一起拿到的成績（雙方生涯成就都有的同一屆賽事）。 */
    shared: Array<{
      year: number;
      event: string;
      logo: string | null;
      split: string | null;
      place: string | null;
    }>;
  }>;
}

export interface CoachProfileView {
  /** 目前的職稱與隊伍（最後一段還沒結束的任期）；沒有在任時為 null。 */
  current: { role: string; team: string; teamRef: Team | null; from: string } | null;
  since: string;
  /** 執教總月數、其中主教練的月數。 */
  months: number;
  headMonths: number;
  /** 新到舊。 */
  stints: CoachStintView[];
  /** 第一段任期那年到今年，每年一筆；沒執教的年份 score 為 null。 */
  years: Array<{
    year: number;
    score: CoachScore | null;
    coached: boolean;
    /** 當年執教隊伍打的聯賽（S1–S3 顯示該聯賽 Logo 用，使用者 2026-11-28）；沒有比賽資料為 null。 */
    league: string | null;
  }>;
  record: {
    domestic: { wins: number; games: number };
    international: { wins: number; games: number };
  };
  honors: CoachCareer["best"];
  /** 生涯成就（和選手同一套計分，使用者 2026-11-28）；沒有任何成績為 null。 */
  career: PlayerRating["career"];
}

/** 本站比賽資料（Oracle's Elixir）從 2015 年起。 */
const DATA_FROM_YEAR = 2015;

const monthsOf = (from: string, to: string) => {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1));
};

export function coachProfile(
  key: string,
  db: Database.Database = getDatabase(),
): CoachProfileView | null {
  const tenures = readCoachTenures();
  const stints = tenures?.coaches[key];
  if (!stints || stints.length === 0) return null;
  return memoByStamp(db, `coachProfile:v7:${key}:${tenures!.fetchedAt}`, () =>
    build(key, stints, db),
  );
}

function build(
  key: string,
  stints: NonNullable<ReturnType<typeof readCoachTenures>>["coaches"][string],
  db: Database.Database,
): CoachProfileView {
  const repo = new EsportsRepository(db);
  const { idOfName } = teamIdResolver(repo, readResults().renames);
  const today = new Date().toISOString().slice(0, 10);
  const startersStmt = db.prepare(
    `SELECT gp.role AS role, gp.player_id AS playerId, p.handle AS handle, COUNT(*) AS games
       FROM game_participant gp
       JOIN game g ON g.id = gp.game_id
       JOIN series s ON s.id = g.series_id
       JOIN player p ON p.id = gp.player_id
      WHERE gp.team_id = ? AND s.scheduled_at >= ? AND s.scheduled_at < ?
      GROUP BY gp.role, gp.player_id
      ORDER BY games DESC`,
  );
  const seriesCache = new Map<string, ReturnType<EsportsRepository["seriesOfTeam"]>>();
  const seriesOf = (teamId: string) => {
    if (!seriesCache.has(teamId))
      seriesCache.set(
        teamId,
        repo.seriesOfTeam(teamId).filter((s) => s.status === "completed"),
      );
    return seriesCache.get(teamId)!;
  };

  // 每段任期各自算戰績與出賽（空窗期的比賽不算進來）。
  const ORDER: Role[] = ["top", "jungle", "mid", "bot", "support"];
  type Raw = CoachStintView & { rows: CoachStintView["starters"] };
  const raw: Raw[] = stints.map((st) => {
    const teamId = idOfName(st.team);
    const end = st.to ?? "9999-12-31";
    const domestic = { wins: 0, games: 0 };
    const international = { wins: 0, games: 0 };
    let rows: CoachStintView["starters"] = [];
    if (teamId) {
      for (const s of seriesOf(teamId)) {
        if (!countsForStats(s.competition.id)) continue;
        if (s.team1Score === null || s.team2Score === null) continue;
        const day = s.scheduledAt.slice(0, 10);
        if (day < st.from || day >= end) continue;
        const mine = s.team1?.id === teamId;
        const w = mine ? s.team1Score : s.team2Score;
        const l = mine ? s.team2Score : s.team1Score;
        const bucket = s.competition.kind === "international" ? international : domestic;
        bucket.wins += w;
        bucket.games += w + l;
      }
      rows = startersStmt.all(teamId, st.from, end) as CoachStintView["starters"];
    }
    return {
      team: st.team,
      teamRef: teamId ? repo.team(teamId) : null,
      from: st.from,
      to: st.to,
      role: st.role,
      head: roleWeight(st.role) === 1,
      domestic,
      international,
      starters: [],
      rows,
    };
  });
  // 顯示時把同隊、同職稱、間隔 120 天內的任期合併成一段（Leaguepedia 常在休賽期拆成好幾筆，
  // 例如 Roach 在 T1 的三段 Coach）；戰績與出賽是各段加總，空窗期不算。
  const merged: Raw[] = [];
  for (const v of raw) {
    const last = merged.at(-1);
    const near = last?.to && (Date.parse(v.from) - Date.parse(last.to)) / 86_400_000 <= 120;
    if (last && near && last.team === v.team && last.role === v.role) {
      last.to = v.to;
      last.domestic = {
        wins: last.domestic.wins + v.domestic.wins,
        games: last.domestic.games + v.domestic.games,
      };
      last.international = {
        wins: last.international.wins + v.international.wins,
        games: last.international.games + v.international.games,
      };
      last.rows = [...last.rows, ...v.rows];
    } else merged.push({ ...v });
  }
  // 帶過的選手：各位置出賽最多的一人。
  const views: CoachStintView[] = merged.map(({ rows, ...v }) => {
    const total = new Map<string, CoachStintView["starters"][number]>();
    for (const r of rows) {
      const k = `${r.role}|${r.playerId}`;
      const cur = total.get(k);
      total.set(k, cur ? { ...cur, games: cur.games + r.games } : { ...r });
    }
    const fromY = Number(v.from.slice(0, 4));
    const toY = Number((v.to ?? today).slice(0, 4));
    const inStint = (year: number) => year >= fromY && year <= toY;
    const coachItems = coachCareerHonors(db).get(key)?.items ?? [];
    const coachEditions = new Set(coachItems.map((i) => `${i.competitionId}|${i.edition}`));
    const starters = ORDER.flatMap((role) => {
      const best = [...total.values()]
        .filter((r) => r.role === role)
        .sort((a, b) => b.games - a.games)[0];
      if (!best) return [];
      const ratings: Array<{ year: number; rating: number }> = [];
      for (let y = Math.max(fromY, DATA_FROM_YEAR); y <= toY; y++) {
        const me = transferScores(y, db).players.get(best.playerId);
        if (me) ratings.push({ year: y, rating: Math.round(me.base * 10) / 10 });
      }
      const shared = (careerHonors(db).get(best.playerId)?.items ?? [])
        .filter((i) => inStint(i.year) && coachEditions.has(`${i.competitionId}|${i.edition}`))
        .sort((a, b) => b.year - a.year || b.points - a.points)
        .map((i) => ({
          year: i.year,
          event: eventName(i.competitionId),
          logo: competitionLogoSrc(i.competitionId),
          split: i.kind === "domestic" ? i.split : null,
          place: i.place,
        }));
      return [{ ...best, ratings, shared }];
    });
    return { ...v, starters };
  });

  const open = [...views].reverse().find((v) => v.to === null) ?? null;
  const months = views.reduce((a, v) => a + monthsOf(v.from, v.to ?? today), 0);
  const headMonths = views
    .filter((v) => v.head)
    .reduce((a, v) => a + monthsOf(v.from, v.to ?? today), 0);
  // 逐年分數從本站比賽資料的起始年（2015）列起，更早的年份一定沒有資料，只會佔位置。
  const firstYear = Math.max(Number(views[0].from.slice(0, 4)), DATA_FROM_YEAR);
  // 列到最後一次執教那年（早已卸任的教練不必列一排「未執教」）。
  const lastYear = Math.max(...views.map((v) => Number((v.to ?? today).slice(0, 4))));
  const years: CoachProfileView["years"] = [];
  for (let y = lastYear; y >= firstYear; y--) {
    const coached = views.some(
      (v) => v.from.slice(0, 4) <= String(y) && (v.to ?? today).slice(0, 4) >= String(y),
    );
    // 當年任期內執教隊伍最常出現的聯賽（國際賽、盃賽不算）。
    const tally = new Map<string, number>();
    for (const v of views) {
      if (!v.teamRef || v.from.slice(0, 4) > String(y) || (v.to ?? today).slice(0, 4) < String(y))
        continue;
      for (const s of seriesOf(v.teamRef.id)) {
        if (!s.scheduledAt.startsWith(String(y)) || s.competition.kind !== "league") continue;
        if (!countsForStats(s.competition.id)) continue;
        const day = s.scheduledAt.slice(0, 10);
        if (day < v.from || day >= (v.to ?? "9999-12-31")) continue;
        tally.set(s.competition.id, (tally.get(s.competition.id) ?? 0) + 1);
      }
    }
    const league = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    years.push({ year: y, score: coachScores(y, db).get(key) ?? null, coached, league });
  }
  const sum = (k: "domestic" | "international") =>
    views.reduce((a, v) => ({ wins: a.wins + v[k].wins, games: a.games + v[k].games }), {
      wins: 0,
      games: 0,
    });
  return {
    current: open
      ? { role: open.role, team: open.team, teamRef: open.teamRef, from: open.from }
      : null,
    since: views[0].from,
    months,
    headMonths,
    stints: [...views].reverse(),
    years,
    record: { domestic: sum("domestic"), international: sum("international") },
    honors: coachCareers(db).get(key)?.honors ?? [],
    career: careerView(coachCareerHonors(db).get(key), coachCareerHonors(db)),
  };
}
