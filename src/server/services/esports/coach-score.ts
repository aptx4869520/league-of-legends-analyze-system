/**
 * 教練評分（使用者 2026-11-26，比照選手評分、主教練時期權重較高）：
 *
 * 1. 賽段表現：當年各賽段（S1／S2／S3、FST、MSI、世界賽，切法同選手評分 segmentRanges）裡，
 *    他執教的隊伍的單局勝率換成標準分數 z＝(勝率−0.5)／0.15；聯賽再加賽區強度（同選手評分），國際賽加 0.5。
 * 2. 職位權重：主教練（含代理主教練）時期 1.0，其他教練（助理、策略、定位教練等）0.5——z 乘上權重，
 *    所以助理教練時期的好壞都只算一半，往平均靠。
 * 3. 加權：S1 15%、S2 25%、S3 40%、FST 8%、MSI 15%、世界賽 25%，只計有執教的賽段再重新分配（同選手）。
 * 4. 局數少往平均拉：z×局數／(局數＋12)。
 * 5. 換成 0～100 的分數（ratingOf，同選手評分；50＝平均）。
 * 成就加分另外算、不混進評分（同選手）：執教期間的國際賽名次，以屆折舊，分數再乘職位權重。
 * 任期與職位來自 Leaguepedia（coach-tenures），隊名用名稱、別名、改名紀錄對回本站隊伍。
 */
import type Database from "better-sqlite3";
import type { Team } from "@/lib/domain/esports";
import { teamNameKey } from "@/lib/esports/placements";
import { getDatabase } from "@/server/db/client";
import { memoByStamp } from "@/server/db/change-stamp";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { readCoachTenures } from "./coach-careers";
import { expandTeamNames, readResults } from "./tournament-results";
import {
  achievement,
  INTL_POINTS,
  ratingOf,
  SEGMENT_WEIGHTS,
  segmentRanges,
  transferScores,
  type Segment,
} from "./transfer-score";

/** 主教練（含代理）1.0，其他教練 0.5。 */
export const roleWeight = (role: string) => (/head coach/i.test(role) ? 1 : 0.5);
const SHRINK = 12;

export interface CoachScore {
  year: number;
  /** 教練評分（0～100）。 */
  base: number;
  /** 成就加分（國際賽名次折舊後，乘職位權重）。 */
  intl: number;
  /** 各賽段的表現分（同評分刻度，已含職位權重）。 */
  segments: Partial<Record<Segment, number>>;
  /** 計入的局數。 */
  games: number;
  /** 當年是否當過主教練。 */
  head: boolean;
  /**
   * 聯賽分數與國際分數（使用者 2026-11-26：和選手一樣分開）：只用聯賽賽段（S1／S2／S3）或國際賽賽段
   * （FST／MSI／世界賽）依權重加權，同樣往平均收斂；沒有該類賽段時為 null。
   */
  league: number | null;
  international: number | null;
}

export function coachScores(
  year: number,
  db: Database.Database = getDatabase(),
): Map<string, CoachScore> {
  const tenures = readCoachTenures();
  return memoByStamp(db, `coachScores:v3:${year}:${tenures?.fetchedAt ?? "none"}`, () =>
    compute(year, db),
  );
}

function compute(year: number, db: Database.Database): Map<string, CoachScore> {
  const out = new Map<string, CoachScore>();
  const tenures = readCoachTenures();
  if (!tenures) return out;
  const repo = new EsportsRepository(db);
  const cache = new Map<string, ReturnType<EsportsRepository["listSeries"]>>();
  const seriesOf = (id: string) => {
    if (!cache.has(id)) cache.set(id, repo.listSeries({ competitionIds: [id] }));
    return cache.get(id)!;
  };
  const ranges = segmentRanges(year, seriesOf);
  const strength = transferScores(year, db).leagueStrength;
  const results = readResults();
  const teams = repo.teams();
  const keysById = new Map(
    teams.map((t) => [t.id, new Set(expandTeamNames([t.name, ...t.aliases], results.renames))]),
  );
  // 先找名稱或別名完全相同的隊伍，找不到才用改名紀錄展開（使用者 2026-11-26：「DN SOOPers」展開後
  // 也對到 DN Freecs、Kwangdong Freecs，先對到沒有 2026 比賽的 DN Freecs，Ggoong 就沒有分數）。
  const exactById = new Map(
    teams.map((t) => [t.id, new Set([t.name, ...t.aliases].map(teamNameKey))]),
  );
  const idOfName = (name: string) => {
    const k = teamNameKey(name);
    for (const [id, keys] of exactById) if (keys.has(k)) return id;
    for (const [id, keys] of keysById) if (keys.has(k)) return id;
    return null;
  };

  // 各賽段、各隊的單局勝負（附日期，之後依任期切）。
  const segGames = ranges.map((r) => {
    const byTeam = new Map<string, Array<{ day: string; wins: number; losses: number }>>();
    for (const s of seriesOf(r.competitionId)) {
      if (s.status !== "completed" || s.team1Score === null || s.team2Score === null) continue;
      if (s.scheduledAt < r.from || s.scheduledAt >= r.to) continue;
      for (const [t, w, l] of [
        [s.team1, s.team1Score, s.team2Score],
        [s.team2, s.team2Score, s.team1Score],
      ] as const) {
        if (!t) continue;
        byTeam.set(t.id, [
          ...(byTeam.get(t.id) ?? []),
          { day: s.scheduledAt.slice(0, 10), wins: w, losses: l },
        ]);
      }
    }
    const level = r.competitionId in strength ? strength[r.competitionId] : 0.5;
    return { ...r, byTeam, level };
  });

  // 國際賽各屆（成就折舊用）。
  const editions = new Map<string, number[]>();
  for (const r of results.rows) {
    if (!(r.competitionId in INTL_POINTS)) continue;
    const y = Number(r.dateStart.slice(0, 4));
    if (y > year) continue;
    const ys = editions.get(r.competitionId) ?? [];
    if (!ys.includes(y)) editions.set(r.competitionId, [...ys, y]);
  }
  for (const [k, ys] of editions)
    editions.set(
      k,
      ys.sort((a, b) => b - a),
    );
  const decisive = results.rows.filter((r) => r.decisive && r.competitionId in INTL_POINTS);

  for (const [playerId, stints] of Object.entries(tenures.coaches)) {
    const segZ: Partial<Record<Segment, { z: number; games: number }>> = {};
    let head = false;
    for (const st of stints) {
      const teamId = idOfName(st.team);
      if (!teamId) continue;
      const end = st.to ?? "9999-12-31";
      const w = roleWeight(st.role);
      for (const r of segGames) {
        const list = (r.byTeam.get(teamId) ?? []).filter((g) => g.day >= st.from && g.day < end);
        if (list.length === 0) continue;
        const wins = list.reduce((a, g) => a + g.wins, 0);
        const games = list.reduce((a, g) => a + g.wins + g.losses, 0);
        if (games === 0) continue;
        if (w === 1) head = true;
        const z = ((wins / games - 0.5) / 0.15 + r.level) * w;
        const cur = segZ[r.seg];
        // 同一賽段換過隊伍或職位時，依局數加權合併。
        segZ[r.seg] = cur
          ? { z: (cur.z * cur.games + z * games) / (cur.games + games), games: cur.games + games }
          : { z, games };
      }
    }
    const segs = Object.entries(segZ) as Array<[Segment, { z: number; games: number }]>;
    if (segs.length === 0) continue;
    const weightSum = segs.reduce((a, [k]) => a + SEGMENT_WEIGHTS[k], 0);
    const games = segs.reduce((a, [, v]) => a + v.games, 0);
    const zRaw = segs.reduce((a, [k, v]) => a + v.z * SEGMENT_WEIGHTS[k], 0) / weightSum;
    const z = (zRaw * games) / (games + SHRINK);
    // 只取某一類賽段的分數（聯賽／國際賽），算法同上。
    const partial = (keys: readonly Segment[]) => {
      const part = segs.filter(([k]) => keys.includes(k));
      if (part.length === 0) return null;
      const w = part.reduce((a, [k]) => a + SEGMENT_WEIGHTS[k], 0);
      const g = part.reduce((a, [, v]) => a + v.games, 0);
      const zz = part.reduce((a, [k, v]) => a + v.z * SEGMENT_WEIGHTS[k], 0) / w;
      return Math.round(ratingOf((zz * g) / (g + SHRINK)) * 10) / 10;
    };

    // 成就：執教期間的國際賽名次，分數乘職位權重。
    const events: Parameters<typeof achievement>[0][number][] = [];
    for (const st of stints) {
      const end = st.to ?? "9999-12-31";
      const teamId = idOfName(st.team);
      const keys = new Set([teamNameKey(st.team), ...(teamId ? (keysById.get(teamId) ?? []) : [])]);
      for (const r of decisive) {
        const y = Number(r.dateStart.slice(0, 4));
        if (y > year || r.dateStart < st.from || r.dateStart >= end) continue;
        if (![r.team, r.teamPage ?? ""].some((n) => keys.has(teamNameKey(n)))) continue;
        const rule = INTL_POINTS[r.competitionId];
        const pl = r.placeNumber;
        const points = pl !== null && pl <= rule.top.length ? rule.top[pl - 1] : rule.join;
        // 同一屆只取一筆（最好的）。
        const dup = events.findIndex((e) => e.competitionId === r.competitionId && e.year === y);
        const ev = {
          competitionId: r.competitionId,
          year: y,
          place: r.place,
          placement: pl,
          points: points * roleWeight(st.role),
        };
        if (dup < 0) events.push(ev);
        else if (events[dup].points < ev.points) events[dup] = ev;
      }
    }
    const { total: intl } = achievement(events, editions);
    out.set(playerId, {
      year,
      base: Math.round(ratingOf(z) * 10) / 10,
      intl,
      segments: Object.fromEntries(
        segs.map(([k, v]) => [k, Math.round(ratingOf(v.z) * 10) / 10]),
      ) as CoachScore["segments"],
      games,
      head,
      league: partial(["S1", "S2", "S3"]),
      international: partial(["F", "M", "W"]),
    });
  }
  return out;
}

/**
 * 某位教練最近一個有分數的年份（使用者 2026-11-26：休息後回鍋的 Roach 沒有分數）：
 * 從 year 往回找，最多回看 LOOKBACK 年；找不到回 null。呼叫端用回傳的 year 標示分數是哪一年的。
 */
const LOOKBACK = 4;
export function latestCoachScore(
  playerId: string,
  year: number,
  db: Database.Database = getDatabase(),
): CoachScore | null {
  for (let y = year; y >= year - LOOKBACK; y--) {
    const s = coachScores(y, db).get(playerId);
    if (s) return s;
  }
  return null;
}

/**
 * 國際分數最高的現役教練（使用者 2026-11-26，排行頁 Players 分頁右欄的教練榜，取代國際賽勝率）：
 * 當年教練評分裡國際賽賽段（FST、MSI、世界賽）的分數，依賽段權重加權平均（已含主教練／其他教練的職位權重）；
 * 今年沒有國際賽的人不列。只列目前在名單上的教練。
 */
export function topCoachesByIntlScore(
  year: number,
  limit = 5,
  db: Database.Database = getDatabase(),
): Array<{
  playerId: string;
  handle: string;
  team: Team | null;
  score: number;
  parts: Partial<Record<"F" | "M" | "W", number>>;
}> {
  const scores = coachScores(year, db);
  const repo = new EsportsRepository(db);
  const current = db
    .prepare(
      `SELECT player_id AS playerId, team_id AS teamId FROM roster_membership
       WHERE role = 'coach' AND end_date IS NULL ORDER BY start_date DESC`,
    )
    .all() as Array<{ playerId: string; teamId: string }>;
  const seen = new Set<string>();
  const out: ReturnType<typeof topCoachesByIntlScore> = [];
  for (const c of current) {
    if (seen.has(c.playerId)) continue;
    seen.add(c.playerId);
    const s = scores.get(c.playerId);
    if (!s) continue;
    const parts = Object.fromEntries(
      (["F", "M", "W"] as const).flatMap((k) =>
        s.segments[k] !== undefined ? [[k, s.segments[k]!]] : [],
      ),
    ) as Partial<Record<"F" | "M" | "W", number>>;
    // 和隊伍頁教練卡的「國際」同一個數字（CoachScore.international，先合併再換算、含局數收斂）。
    if (s.international === null) continue;
    const score = s.international;
    const player = repo.player(c.playerId);
    if (!player) continue;
    out.push({
      playerId: c.playerId,
      handle: player.handle,
      team: repo.team(c.teamId),
      score: Math.round(score * 10) / 10,
      parts,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
