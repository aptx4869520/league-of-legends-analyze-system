/**
 * 排行頁 Pro SoloQ（ADR-181）：把同步好的職業選手帳號整理成「每位選手一列」。
 * 本地與賽事當地伺服器分開彙總；每類取牌位最高的帳號為代表，對局與常用英雄合計這一類的所有帳號。
 */
import { getDatabase } from "@/server/db/client";
import {
  accountScope,
  rankScore,
  type ProSoloqRow,
  type ProSoloqScope,
} from "@/lib/domain/pro-soloq";
import { ProSoloqRepository } from "@/server/repositories/pro-soloq-repository";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ProSoloqTable {
  rows: ProSoloqRow[];
  /** 最近一次同步的時間；還沒同步時為 null。 */
  syncedAt: string | null;
  /** 對局統計的天數。 */
  days: number;
}

export function proSoloqTable(
  scope: ProSoloqScope,
  options: { days?: number; now?: Date } = {},
): ProSoloqTable {
  const repo = new ProSoloqRepository(getDatabase());
  const syncedAt = repo.latestListedAt();
  const days = options.days ?? 30;
  if (!syncedAt) return { rows: [], syncedAt: null, days };
  // 同一次同步寫入的帳號 listed_at 相同；只顯示最新清單上的帳號。
  const accounts = repo
    .accounts(syncedAt)
    .filter((a) => accountScope(a.leagueSlug, a.platform) === scope);
  const since = new Date((options.now ?? new Date()).getTime() - days * DAY_MS).toISOString();
  const gamesByPuuid = new Map<string, ReturnType<typeof repo.games>>();
  for (const g of repo.games(since)) {
    const list = gamesByPuuid.get(g.puuid) ?? [];
    list.push(g);
    gamesByPuuid.set(g.puuid, list);
  }
  const groups = new Map<string, typeof accounts>();
  for (const a of accounts) {
    const key = `${a.gprTeamId ?? a.teamName}|${a.playerId ?? a.playerName.toLowerCase()}`;
    const list = groups.get(key) ?? [];
    list.push(a);
    groups.set(key, list);
  }
  const rows: ProSoloqRow[] = [];
  for (const list of groups.values()) {
    const ranked = [...list].sort((a, b) => rankScore(b) - rankScore(a));
    const best = ranked[0];
    const games = list.flatMap((a) => gamesByPuuid.get(a.puuid) ?? []);
    // 沒有牌位、期間內也沒打的選手沒有東西可看。
    if (!best.tier && games.length === 0) continue;
    const champs = new Map<string, { championId: string; games: number; wins: number }>();
    for (const g of games) {
      const c = champs.get(g.championId) ?? { championId: g.championId, games: 0, wins: 0 };
      c.games++;
      if (g.win) c.wins++;
      champs.set(g.championId, c);
    }
    const account = (a: (typeof list)[number]) => ({
      gameName: a.gameName,
      tagline: a.tagline,
      platform: a.platform,
      tier: a.tier,
      division: a.division,
      lp: a.lp,
      wins: a.wins ?? 0,
      losses: a.losses ?? 0,
    });
    rows.push({
      playerName: best.playerName,
      teamName: best.teamName,
      playerId: best.playerId,
      teamId: best.teamId,
      gprTeamId: best.gprTeamId,
      leagueSlug: best.leagueSlug,
      position: best.position,
      best: account(best),
      accounts: ranked.map(account),
      games: games.length,
      gameWins: games.filter((g) => g.win).length,
      champions: [...champs.values()].sort((a, b) => b.games - a.games || b.wins - a.wins),
      lastPlayed: games.reduce<string | null>(
        (m, g) => (m && m > g.gameStart ? m : g.gameStart),
        null,
      ),
      fetchedAt: list.reduce<string | null>(
        (m, a) => (a.rankFetchedAt && (!m || a.rankFetchedAt > m) ? a.rankFetchedAt : m),
        null,
      ),
    });
  }
  rows.sort((a, b) => rankScore(b.best) - rankScore(a.best) || b.games - a.games);
  return { rows, syncedAt, days };
}
