/**
 * 職業選手個人單排同步（ADR-181）：
 * OP.GG 職業選手清單（帳號對應）→ 對到 GPR 隊伍（前 N 名＋當年參加過國際賽）→ 用今年出賽名單核對 →
 * Riot API：Riot ID → puuid、單排牌位、最近單排對局（只抓對局、不抓時間軸）。
 * OP.GG 取不到（403、限流、人機驗證）時沿用快取，不繞過。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { RiotPlatform } from "@/lib/config/riot";
import type { Team } from "@/lib/domain/esports";
import type { GprSnapshot } from "@/lib/domain/gpr";
import type { SourceProvider } from "@/lib/domain/provenance";
import { OPGG_REGIONS, type ProListedAccount } from "@/lib/domain/pro-soloq";
import type { SoloqMatch } from "@/lib/domain/soloq";
import {
  fetchProListHtml,
  OpggBlockedError,
  parseProList,
  type FetchLike,
} from "@/server/providers/opgg/pro-gamers";
import { RiotApiClient, RiotApiError } from "@/server/providers/riot/client";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { ProSoloqRepository, type RosterPlayer } from "@/server/repositories/pro-soloq-repository";
import { findGprTeam, pairGprTeams } from "@/server/services/rankings/gpr-service";
import { RIOT_PROVIDER } from "./soloq-crawl";

export const OPGG_PROVIDER: SourceProvider = {
  id: "opgg-pro-list",
  name: "OP.GG 職業選手清單（公開網頁擷取，ADR-181）",
  kind: "third_party",
  // ADR-020：個人非商用的公開資料不需事前授權審查。
  licenseStatus: "approved",
  termsUrl: "https://op.gg",
  checkedAt: null,
};

interface CachedList {
  fetchedAt: string;
  accounts: ProListedAccount[];
}

/** 名稱比對：忽略大小寫、空白與符號。 */
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export interface ProSoloqSyncResult {
  listed: number;
  stale: number;
  unresolved: number;
  accounts: number;
  ranked: number;
  gamesSaved: number;
  requests: number;
  opggFromCache: string[];
}

export async function syncProSoloq(options: {
  db: Database.Database;
  client: RiotApiClient;
  snapshot: GprSnapshot;
  year: number;
  teams: readonly Team[];
  cacheDir: string;
  regions?: readonly string[];
  /** GPR 前幾名（另外加上當年參加過國際賽的隊伍）。 */
  top?: number;
  /** 試跑用：最多處理幾個帳號。 */
  maxAccounts?: number;
  /** 每個帳號抓最近幾場單排。 */
  matchesPerAccount?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<ProSoloqSyncResult> {
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => {});
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const repo = new ProSoloqRepository(options.db);
  const provenance = new ProvenanceRepository(options.db, now);
  provenance.upsertProvider(OPGG_PROVIDER);
  provenance.upsertProvider(RIOT_PROVIDER);
  const runId = provenance.startSyncRun(RIOT_PROVIDER.id, "pro-soloq");
  const listedAt = now().toISOString();
  const result: ProSoloqSyncResult = {
    listed: 0,
    stale: 0,
    unresolved: 0,
    accounts: 0,
    ranked: 0,
    gamesSaved: 0,
    requests: 0,
    opggFromCache: [],
  };

  try {
    // 1. OP.GG 清單：每個伺服器一頁，間隔 2 秒；被擋就用快取。
    mkdirSync(options.cacheDir, { recursive: true });
    const listed: ProListedAccount[] = [];
    for (const [i, region] of (options.regions ?? Object.keys(OPGG_REGIONS)).entries()) {
      const file = path.join(options.cacheDir, `pro-${region}.json`);
      if (i > 0) await sleep(2000);
      try {
        const accounts = parseProList(await fetchProListHtml(region, options.fetchImpl), region);
        if (accounts.length === 0) throw new OpggBlockedError(200);
        writeFileSync(file, JSON.stringify({ fetchedAt: listedAt, accounts } satisfies CachedList));
        listed.push(...accounts);
        log(`OP.GG ${region}：${accounts.length} 個帳號`);
      } catch (e) {
        try {
          const cached = JSON.parse(readFileSync(file, "utf8")) as CachedList;
          listed.push(...cached.accounts);
          result.opggFromCache.push(region);
          log(`OP.GG ${region} 取不到（${(e as Error).message}），用 ${cached.fetchedAt} 的快取`);
        } catch {
          log(`OP.GG ${region} 取不到，也沒有快取，略過`);
        }
      }
    }
    result.listed = listed.length;

    // 2. 範圍：GPR 前 N 名＋當年參加過國際賽的隊伍。
    const top = options.top ?? 20;
    const targets = new Set(
      options.snapshot.teams
        .filter((t) => t.rank <= top || t.international.length > 0)
        .map((t) => t.id),
    );
    const local = pairGprTeams(options.snapshot, options.teams);
    const since = `${options.year}-01-01`;
    const rosters = new Map<string, RosterPlayer[]>();
    const rosterOf = (teamId: string) => {
      if (!rosters.has(teamId)) rosters.set(teamId, repo.roster(teamId, since));
      return rosters.get(teamId)!;
    };

    // 3. 帳號 → puuid → 牌位 → 最近對局。
    const fetched = new Map<string, { match: SoloqMatch; puuids: Array<string | null> }>();
    const perAccount = options.matchesPerAccount ?? 20;
    const queue = listed
      .filter((a) => {
        const g = findGprTeam(options.snapshot, { code: a.teamShort, name: a.teamName });
        return !!g && targets.has(g.id);
      })
      .slice(0, options.maxAccounts ?? Infinity);
    log(`範圍內 ${queue.length} 個帳號（${targets.size} 隊）`);
    for (const [i, a] of queue.entries()) {
      const gpr = findGprTeam(options.snapshot, { code: a.teamShort, name: a.teamName })!;
      const team = local.get(gpr.id) ?? null;
      // 名單核對：本機今年有出賽紀錄時，OP.GG 名單上但今年沒替這隊出賽的人視為過時。
      let player: RosterPlayer | null = null;
      if (team) {
        const roster = rosterOf(team.id);
        const key = norm(a.playerName);
        player =
          roster.find((p) => norm(p.handle) === key || p.aliases.some((x) => norm(x) === key)) ??
          null;
        if (roster.length > 0 && !player) {
          result.stale++;
          continue;
        }
      }
      const platform = a.platform as RiotPlatform;
      let puuid = repo.puuidOf(a.gameName, a.tagline, platform);
      if (!puuid) puuid = await options.client.puuidByRiotId(a.gameName, a.tagline);
      if (!puuid) {
        result.unresolved++;
        continue;
      }
      repo.upsertAccount(
        {
          puuid,
          gameName: a.gameName,
          tagline: a.tagline,
          platform,
          playerName: player?.handle ?? a.playerName,
          teamName: team?.name ?? gpr.name,
          playerId: player?.id ?? null,
          teamId: team?.id ?? null,
          gprTeamId: gpr.id,
          leagueSlug: gpr.league?.slug ?? null,
          position: player?.role ?? a.position?.toLowerCase() ?? null,
          listedAt,
        },
        OPGG_PROVIDER.id,
      );
      result.accounts++;
      const rank = await options.client.soloRank(platform, puuid);
      repo.updateRank(puuid, rank, now().toISOString());
      if (rank) result.ranked++;
      // 本季沒打過單排就不抓對局。
      if (rank && rank.wins + rank.losses > 0) {
        for (const id of await options.client.recentMatchIds(platform, puuid, perAccount)) {
          if (repo.hasGame(id, puuid)) continue;
          let entry = fetched.get(id);
          if (!entry) {
            try {
              entry = await options.client.matchWithPuuids(platform, id);
            } catch (e) {
              if (e instanceof RiotApiError && (e.status === 401 || e.status === 403)) throw e;
              log(`略過 ${id}：${(e as Error).message}`);
              continue;
            }
            fetched.set(id, entry);
          }
          const { match, puuids } = entry;
          const me = match.participants.find((p) => puuids[p.slot] === puuid);
          if (!me || match.queueId !== 420) continue;
          repo.saveGame({
            matchId: id,
            puuid,
            platform,
            gameStart: match.gameStart,
            durationS: match.durationS,
            championId: me.championId,
            position: me.position,
            win: me.win,
            kills: me.kills ?? null,
            deaths: me.deaths ?? null,
            assists: me.assists ?? null,
            fetchedAt: now().toISOString(),
          });
          result.gamesSaved++;
        }
      }
      if ((i + 1) % 25 === 0)
        log(`已處理 ${i + 1}／${queue.length} 個帳號，新存 ${result.gamesSaved} 場`);
    }
    result.requests = options.client.requests;
    provenance.finishSyncRun(runId, { status: "succeeded", itemsWritten: result.accounts });
    return result;
  } catch (e) {
    provenance.finishSyncRun(runId, { status: "failed", error: (e as Error).message });
    throw e;
  }
}
