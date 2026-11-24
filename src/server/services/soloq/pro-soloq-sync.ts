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
import {
  accountScope,
  activeWindows,
  eventWindows,
  LEAGUE_HOME_PLATFORMS,
  OPGG_REGIONS,
  rankScore,
  type ProListedAccount,
} from "@/lib/domain/pro-soloq";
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
  /** 不在國際賽期間時，海外帳號只更新清單、不抓牌位與對局（ADR-184）。 */
  abroadPaused: number;
  /** 這次是否抓了海外帳號，以及當時進行中的國際賽。 */
  abroadActive: string[];
  gamesSaved: number;
  requests: number;
  opggFromCache: string[];
  /** 換金鑰後舊 PUUID 解不開、重新取得並換掉的帳號數（ADR-365）。 */
  repuuid?: number;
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
  /** 每個帳號抓最近幾場單排（預設 60，ADR-218：一天打很多場的選手才不會漏）。 */
  matchesPerAccount?: number;
  /** 回補：抓最近 N 天的單排（依時間範圍，最多 100 場），取代「最近幾場」。 */
  backfillDays?: number;
  /** 抓時間軸算 GD@15（每局多一次請求）；預設 true，回補時可關掉。 */
  timeline?: boolean;
  /**
   * 海外帳號：auto＝只在國際賽期間（賽程前 10 天到結束後 2 天）抓；always／never 強制。
   * 不抓時仍更新清單時間，頁面沿用上一次的牌位與對局。
   */
  abroad?: "auto" | "always" | "never";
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
    abroadPaused: 0,
    abroadActive: [],
    gamesSaved: 0,
    requests: 0,
    opggFromCache: [],
  };

  try {
    // 0. 每天第一次同步前，把目前（前一天）的牌位分數存成快照，排行頁用來算名次升降。
    mkdirSync(options.cacheDir, { recursive: true });
    capturePreviousScores(repo, options.cacheDir, now());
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

    // 2. 範圍：各一級聯賽的全部隊伍（ADR-218，每日戰況要涵蓋各聯賽）＋GPR 前 N 名＋當年參加過國際賽的隊伍。
    const top = options.top ?? 20;
    const targets = new Set(
      options.snapshot.teams
        .filter(
          (t) =>
            t.rank <= top ||
            t.international.length > 0 ||
            (!!t.league?.slug && t.league.slug in LEAGUE_HOME_PLATFORMS),
        )
        .map((t) => t.id),
    );
    const local = pairGprTeams(options.snapshot, options.teams);
    const since = `${options.year}-01-01`;
    // 國際賽期間才抓海外帳號（使用者 2026-11-08：賽事期間每天抓，非賽事不用抓）。
    const active = activeWindows(
      eventWindows(
        repo.internationalSeries(new Date(now().getTime() - 400 * 86_400_000).toISOString()),
      ),
      now(),
    );
    result.abroadActive = active.map((w) => w.key);
    const mode = options.abroad ?? "auto";
    const fetchAbroad = mode === "always" || (mode === "auto" && active.length > 0);
    log(
      fetchAbroad
        ? `海外帳號：抓取（${active.map((w) => w.key).join("、") || "強制"}）`
        : mode === "never"
          ? "海外帳號：指定不抓（--abroad never），只更新清單"
          : "海外帳號：目前沒有國際賽，只更新清單、不抓牌位與對局",
    );
    const rosters = new Map<string, RosterPlayer[]>();
    const rosterOf = (teamId: string) => {
      if (!rosters.has(teamId)) rosters.set(teamId, repo.roster(teamId, since));
      return rosters.get(teamId)!;
    };

    // 3. 帳號 → puuid → 牌位 → 最近對局。
    const fetched = new Map<
      string,
      { match: SoloqMatch; puuids: Array<string | null>; gold15?: Map<number, number> | null }
    >();
    const perAccount = options.matchesPerAccount ?? 60;
    const withTimeline = options.timeline ?? true;
    const ranks: LpSnapshot["ranks"] = {};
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
      const paused = !fetchAbroad && accountScope(gpr.league?.slug ?? null, platform) === "abroad";
      let puuid = repo.puuidOf(a.gameName, a.tagline, platform);
      const cachedPuuid = puuid;
      // 暫停的海外帳號不花請求解析新帳號；已知的帳號照樣列進最新清單，頁面才會沿用舊資料。
      if (paused && !puuid) {
        result.abroadPaused++;
        continue;
      }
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
      if (paused) {
        result.abroadPaused++;
        continue;
      }
      let rank;
      try {
        rank = await options.client.soloRank(platform, puuid);
      } catch (e) {
        // 換了不同應用程式的金鑰：舊 PUUID 解不開（400），用 Riot ID 重新取得後換掉再查（ADR-365）。
        if (!(e instanceof RiotApiError && e.status === 400 && cachedPuuid === puuid)) throw e;
        const fresh = await options.client.puuidByRiotId(a.gameName, a.tagline);
        if (!fresh || fresh === puuid) throw e;
        repo.renamePuuid(puuid, fresh);
        renamePuuidInSnapshots(options.cacheDir, puuid, fresh);
        result.repuuid = (result.repuuid ?? 0) + 1;
        puuid = fresh;
        rank = await options.client.soloRank(platform, puuid);
      }
      repo.updateRank(puuid, rank, now().toISOString());
      if (rank) {
        result.ranked++;
        ranks[puuid] = { tier: rank.tier, division: rank.division, lp: rank.lp };
      }
      // 本季沒打過單排就不抓對局。
      if (rank && rank.wins + rank.losses > 0) {
        const ids = options.backfillDays
          ? await options.client.matchIds(platform, puuid, {
              start: new Date(now().getTime() - options.backfillDays * 86_400_000),
              end: now(),
            })
          : await options.client.recentMatchIds(platform, puuid, perAccount);
        for (const id of ids) {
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
          // 對位：對面同路線那一格（ADR-218）。
          const opp = me.position
            ? match.participants.find((p) => p.teamId !== me.teamId && p.position === me.position)
            : undefined;
          if (withTimeline && opp && entry.gold15 === undefined) {
            try {
              entry.gold15 = await options.client.goldAt15(platform, id);
            } catch (e) {
              if (e instanceof RiotApiError && (e.status === 401 || e.status === 403)) throw e;
              entry.gold15 = null;
            }
          }
          const myGold = entry.gold15?.get(me.slot);
          const oppGold = opp ? entry.gold15?.get(opp.slot) : undefined;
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
            opponentChampionId: opp?.championId ?? null,
            keystone: me.runes?.keystone ?? null,
            subStyle: me.runes?.subStyle ?? null,
            goldDiff15:
              myGold !== undefined && oppGold !== undefined ? Math.round(myGold - oppGold) : null,
          });
          result.gamesSaved++;
        }
      }
      if ((i + 1) % 25 === 0)
        log(`已處理 ${i + 1}／${queue.length} 個帳號，新存 ${result.gamesSaved} 場`);
    }
    result.requests = options.client.requests;
    // 每日 LP 快照（ADR-218）：每日戰況用它算 1／3／7／14 天的 LP 變化。
    saveLpSnapshot(options.cacheDir, now(), ranks);
    provenance.finishSyncRun(runId, { status: "succeeded", itemsWritten: result.accounts });
    return result;
  } catch (e) {
    provenance.finishSyncRun(runId, { status: "failed", error: (e as Error).message });
    throw e;
  }
}

/** 換 PUUID 時一併改兩個快照檔（名次升降、每日 LP）的鍵，升降與 LP 變化才接得上（ADR-365）。 */
export function renamePuuidInSnapshots(
  cacheDir: string | undefined,
  oldPuuid: string,
  newPuuid: string,
): void {
  if (!cacheDir) return;
  const move = <T>(rec: Record<string, T>) => {
    if (!(oldPuuid in rec)) return false;
    rec[newPuuid] = rec[oldPuuid];
    delete rec[oldPuuid];
    return true;
  };
  try {
    const file = path.join(cacheDir, PREVIOUS_SCORES_FILE);
    const prev = JSON.parse(readFileSync(file, "utf8")) as PreviousScores;
    if (move(prev.scores)) writeFileSync(file, JSON.stringify(prev));
  } catch {
    // 沒有快照：略過。
  }
  const history = readLpHistory(cacheDir);
  if (history.map((s) => move(s.ranks)).some(Boolean))
    writeFileSync(path.join(cacheDir, LP_HISTORY_FILE), JSON.stringify(history));
}

/** 名次升降快照（data/cache/opgg/）：puuid → 前一天的 rankScore。不改資料表。 */
export const PREVIOUS_SCORES_FILE = "pro-soloq-previous.json";

export interface PreviousScores {
  /** 快照所屬日期（UTC，YYYY-MM-DD）：同一天重跑同步不覆寫，升降維持「與前一天比」。 */
  date: string;
  capturedAt: string;
  scores: Record<string, number>;
}

export function capturePreviousScores(repo: ProSoloqRepository, cacheDir: string, at: Date): void {
  const file = path.join(cacheDir, PREVIOUS_SCORES_FILE);
  const date = at.toISOString().slice(0, 10);
  try {
    const old = JSON.parse(readFileSync(file, "utf8")) as PreviousScores;
    if (old.date === date) return;
  } catch {
    // 沒有快照或格式不對：重新建立。
  }
  const scores: Record<string, number> = {};
  for (const a of repo.accounts("")) {
    if (a.tier) scores[a.puuid] = rankScore(a);
  }
  if (Object.keys(scores).length === 0) return;
  writeFileSync(
    file,
    JSON.stringify({ date, capturedAt: at.toISOString(), scores } satisfies PreviousScores),
  );
}

/** 每日 LP 快照（data/cache/opgg/，ADR-218）：日期 → puuid → 牌位；保留最近 15 天，不改資料表。 */
export const LP_HISTORY_FILE = "pro-soloq-lp-history.json";

export interface LpSnapshot {
  date: string;
  ranks: Record<string, { tier: string; division: string | null; lp: number }>;
}

export function readLpHistory(cacheDir: string): LpSnapshot[] {
  try {
    return JSON.parse(readFileSync(path.join(cacheDir, LP_HISTORY_FILE), "utf8")) as LpSnapshot[];
  } catch {
    return [];
  }
}

/** 同一天重跑時合併（後抓的覆蓋），超過 15 天的刪掉。 */
export function saveLpSnapshot(cacheDir: string, at: Date, ranks: LpSnapshot["ranks"]): void {
  if (Object.keys(ranks).length === 0) return;
  const date = at.toISOString().slice(0, 10);
  const history = readLpHistory(cacheDir).filter((s) => s.date !== date);
  const today = readLpHistory(cacheDir).find((s) => s.date === date);
  history.push({ date, ranks: { ...(today?.ranks ?? {}), ...ranks } });
  const keep = history.sort((a, b) => a.date.localeCompare(b.date)).slice(-15);
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(path.join(cacheDir, LP_HISTORY_FILE), JSON.stringify(keep));
}
