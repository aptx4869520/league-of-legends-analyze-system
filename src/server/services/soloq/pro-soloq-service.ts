/**
 * 排行頁 Pro SoloQ（ADR-181）：把同步好的職業選手帳號整理成「每位選手一列」。
 * 本地與海外伺服器分開彙總；每類取牌位最高的帳號為代表，對局與常用英雄合計這一類的所有帳號。
 * 海外對局依時間與主辦伺服器對到國際賽（ADR-184），可依賽事篩選。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { getDatabase } from "@/server/db/client";
import {
  accountScope,
  eventWindows,
  inferHosts,
  rankScore,
  tagEventGames,
  type EventWindow,
  type ProSoloqRow,
  type ProSoloqScope,
} from "@/lib/domain/pro-soloq";
import {
  ProSoloqRepository,
  type ProSoloqAccountRow,
  type ProSoloqGameRow,
} from "@/server/repositories/pro-soloq-repository";

const DAY_MS = 24 * 60 * 60 * 1000;

/** 同步程式每天存的前一天牌位分數（pro-soloq-sync 的 capturePreviousScores）；沒有檔案時為空。 */
function readPreviousScores(): Map<string, number> {
  try {
    const file = path.join(process.cwd(), "data", "cache", "opgg", "pro-soloq-previous.json");
    const data = JSON.parse(readFileSync(file, "utf8")) as { scores?: Record<string, number> };
    return new Map(Object.entries(data.scores ?? {}));
  } catch {
    return new Map();
  }
}
/** 往回找幾天內的國際賽（約一年半，涵蓋上一季的 Worlds）。 */
const EVENT_LOOKBACK_DAYS = 550;

export interface ProSoloqTable {
  rows: ProSoloqRow[];
  /** 最近一次同步的時間；還沒同步時為 null。 */
  syncedAt: string | null;
  /** 對局統計的天數（依賽事篩選時改看該賽事期間，此值不適用）。 */
  days: number;
  /** 海外分類：有對到對局的國際賽，新到舊。 */
  events: EventWindow[];
  /** 海外帳號裡沒對到國際賽的選手數（Event 選單的 Other 只在大於 0 時出現）。 */
  otherCount: number;
}

/** 推定國際賽期間與主辦伺服器，並標出每場海外對局屬於哪一屆。 */
export function proSoloqEvents(
  repo: ProSoloqRepository,
  accounts: readonly ProSoloqAccountRow[],
  now: Date,
): { windows: EventWindow[]; tags: Map<string, string>; games: ProSoloqGameRow[] } {
  const since = new Date(now.getTime() - EVENT_LOOKBACK_DAYS * DAY_MS).toISOString();
  const raw = eventWindows(repo.internationalSeries(since));
  if (raw.length === 0) return { windows: [], tags: new Map(), games: [] };
  const abroad = new Map(
    accounts
      .filter((a) => accountScope(a.leagueSlug, a.platform) === "abroad")
      .map((a) => [a.puuid, a.teamId] as const),
  );
  const earliest = raw.reduce((m, w) => (w.start < m ? w.start : m), raw[0].start);
  const games = repo.games(earliest).filter((g) => abroad.has(g.puuid));
  const input = games.map((g) => ({ ...g, teamId: abroad.get(g.puuid) ?? null }));
  const windows = inferHosts(raw, input);
  return { windows, tags: tagEventGames(windows, input), games };
}

export function proSoloqTable(
  scope: ProSoloqScope,
  options: {
    days?: number;
    now?: Date;
    event?: string | null;
    /** 測試用：puuid → 前一天的 rankScore；預設讀快照檔。 */
    previousScores?: Map<string, number>;
  } = {},
): ProSoloqTable {
  const repo = new ProSoloqRepository(getDatabase());
  // 用最後一次完整同步的名單，中途失敗的同步不會把名單蓋成只剩幾人（ADR-364）。
  const syncedAt = repo.latestCompleteListedAt();
  const days = options.days ?? 30;
  const now = options.now ?? new Date();
  if (!syncedAt) return { rows: [], syncedAt: null, days, events: [], otherCount: 0 };
  // 同一次同步寫入的帳號 listed_at 相同；只顯示最新清單上的帳號。
  const all = repo.accounts(syncedAt);
  const accounts = all.filter((a) => accountScope(a.leagueSlug, a.platform) === scope);

  const ev = scope === "abroad" ? proSoloqEvents(repo, all, now) : null;
  const eventGamesByPuuid = new Map<string, ProSoloqGameRow[]>();
  for (const g of ev?.games ?? []) {
    if (!ev?.tags.has(`${g.matchId}|${g.puuid}`)) continue;
    const list = eventGamesByPuuid.get(g.puuid) ?? [];
    list.push(g);
    eventGamesByPuuid.set(g.puuid, list);
  }
  const windowByKey = new Map((ev?.windows ?? []).map((w) => [w.key, w]));
  const event = options.event ?? null;
  const previous = options.previousScores ?? readPreviousScores();

  const since = new Date(now.getTime() - days * DAY_MS).toISOString();
  const gamesByPuuid = new Map<string, ProSoloqGameRow[]>();
  for (const g of repo.games(since)) {
    const list = gamesByPuuid.get(g.puuid) ?? [];
    list.push(g);
    gamesByPuuid.set(g.puuid, list);
  }
  const groups = new Map<string, ProSoloqAccountRow[]>();
  for (const a of accounts) {
    const key = `${a.gprTeamId ?? a.teamName}|${a.playerId ?? a.playerName.toLowerCase()}`;
    const list = groups.get(key) ?? [];
    list.push(a);
    groups.set(key, list);
  }
  const rows: ProSoloqRow[] = [];
  let otherCount = 0;
  for (const list of groups.values()) {
    const ranked = [...list].sort((a, b) => rankScore(b) - rankScore(a));
    const best = ranked[0];
    // 這位選手對到的國際賽（全部存下的對局，不限 30 天）。
    const eventGames = list.flatMap((a) => eventGamesByPuuid.get(a.puuid) ?? []);
    const perEvent = new Map<string, number>();
    for (const g of eventGames) {
      const k = ev!.tags.get(`${g.matchId}|${g.puuid}`)!;
      perEvent.set(k, (perEvent.get(k) ?? 0) + 1);
    }
    // International（海外帳號）預設只列對到國際賽的選手；沒對到的（例如主辦伺服器還推不出來）放在 Other。
    const unmatched = scope === "abroad" && perEvent.size === 0;
    if (unmatched && (best.tier || list.some((a) => (gamesByPuuid.get(a.puuid)?.length ?? 0) > 0)))
      otherCount++;
    if (event === "other" ? !unmatched : unmatched) continue;
    if (event && event !== "other" && !perEvent.has(event)) continue;
    // 依賽事篩選時，英雄與場次只算該賽事期間的對局。
    const games =
      event && event !== "other"
        ? eventGames.filter((g) => ev!.tags.get(`${g.matchId}|${g.puuid}`) === event)
        : list.flatMap((a) => gamesByPuuid.get(a.puuid) ?? []);
    // 沒有牌位、期間內也沒打的選手沒有東西可看。
    if (!best.tier && games.length === 0) continue;
    const champs = new Map<string, { championId: string; games: number; wins: number }>();
    for (const g of games) {
      const c = champs.get(g.championId) ?? { championId: g.championId, games: 0, wins: 0 };
      c.games++;
      if (g.win) c.wins++;
      champs.set(g.championId, c);
    }
    const account = (a: ProSoloqAccountRow) => ({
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
      previousScore: list.reduce<number | null>((m, a) => {
        const s = previous.get(a.puuid);
        return s === undefined || (m !== null && m >= s) ? m : s;
      }, null),
      fetchedAt: list.reduce<string | null>(
        (m, a) => (a.rankFetchedAt && (!m || a.rankFetchedAt > m) ? a.rankFetchedAt : m),
        null,
      ),
      events: [...perEvent.entries()]
        .map(([key, n]) => {
          const w = windowByKey.get(key)!;
          return {
            key,
            competitionId: w.competitionId,
            name: w.name,
            code: w.code,
            year: w.year,
            host: w.host,
            games: n,
          };
        })
        .sort((a, b) => b.year - a.year || b.games - a.games),
    });
  }
  rows.sort((a, b) => rankScore(b.best) - rankScore(a.best) || b.games - a.games);
  // 選單列出所有對到對局的賽事，不受目前篩選影響。
  const used = new Set(ev?.tags.values() ?? []);
  const events = (ev?.windows ?? []).filter((w) => used.has(w.key));
  return { rows, syncedAt, days, events, otherCount };
}
