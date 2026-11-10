/**
 * 即時分析頁（ADR-035）：LoL Esports 網站的賽程＋單局逐筆資料（livestats），全部是延遲資料。
 * - 賽程只列本專案支援的賽事，並對應本機系列賽（可取賽前勝率、連到系列賽頁）。
 * - 單局資料以「現在減 1 分鐘」的時間點查詢（來源需要時間產生資料），每局結果快取 10 秒。
 * - 兩隊累計數字（經濟差走勢、物件時間）存在記憶體；第一次查看某局時以每分鐘一個時間點補齊，不寫資料庫。
 */
import { displayState } from "@/lib/live/live-game";
import { LOLESPORTS_LEAGUE_ALIASES, SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import type { GoldPoint } from "@/lib/match/events";
import {
  analyzeLive,
  httpsImage,
  objectiveEvents,
  type LiveGameState,
  type LiveGameView,
  type LivePlayerState,
  type LiveScheduleItem,
  type LiveSide,
  type LiveSnapshot,
  type LiveTeamCounts,
  type LiveTeamState,
} from "@/lib/live/live-game";
import { getDatabase } from "@/server/db/client";
import type { FetchLike, LolesportsEvent } from "@/server/providers/lolesports-live/client";
import {
  fetchDetails,
  fetchWindow,
  type LiveWindow,
  type LiveWindowFrame,
} from "@/server/providers/lolesports-live/livestats";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { getLiveScoreService, matchEvents, type LiveScoreService } from "./live-score-service";
import { readArchive } from "./match-archive-store";

const SUPPORTED = new Set(SUPPORTED_COMPETITIONS.map((c) => c.id));
const LAG = 60_000;
/** 帶時間的查詢回 404 時，往前（每次 10 秒）再試的次數。 */
const WINDOW_RETRIES = 5;
const GAME_TTL = 10_000;
const BACKFILL_STEP = 60_000;
const BACKFILL_MAX = 90;

export function competitionIdForLeague(slug: string): string | null {
  const id = LOLESPORTS_LEAGUE_ALIASES[slug] ?? slug;
  return SUPPORTED.has(id) ? id : null;
}

/** 依 lolesports 的 gameState 與賽事狀態判斷這一局的狀態。 */
function gameState(frame: LiveWindowFrame | undefined, gameDone: boolean): LiveGameState {
  if (!frame) return "unstarted";
  if (gameDone || frame.gameState === "finished") return "finished";
  return frame.gameState === "paused" ? "paused" : "in_game";
}

function teamState(
  side: LiveSide,
  t: LiveWindowFrame["blueTeam"],
  info: { code: string; name: string; image?: string | null },
): LiveTeamState {
  return {
    side,
    code: info.code,
    name: info.name,
    image: httpsImage(info.image ?? null),
    gold: t.totalGold,
    kills: t.totalKills,
    towers: t.towers,
    inhibitors: t.inhibitors,
    barons: t.barons,
    dragons: t.dragons,
  };
}

export interface LiveGameSummary {
  number: number;
  /** "unstarted" 只用在介面上未開賽時的佔位欄，服務本身不會回傳。 */
  state: "completed" | "inProgress" | "unstarted";
  /** 勝方隊伍代碼；進行中或推斷不出為 null。 */
  winner: string | null;
  /** 隊伍代碼 → 擊殺數。 */
  kills: Record<string, number>;
}

/** 判斷哪一隊在藍方：用 lolesports 隊伍代碼比對選手名稱前綴（例如「BLG Bin」）。 */
function sideTeams(event: LolesportsEvent, window: LiveWindow) {
  const prefix = (m: LiveWindow["gameMetadata"]["blueTeamMetadata"]) =>
    m.participantMetadata[0]?.summonerName.split(" ")[0]?.toLowerCase() ?? "";
  const [t0, t1] = event.teams;
  const blueIsFirst = prefix(window.gameMetadata.blueTeamMetadata) !== t1.code.toLowerCase();
  return { blue: blueIsFirst ? t0 : t1, red: blueIsFirst ? t1 : t0 };
}

/**
 * 由最後一筆資料推斷勝方（來源沒有勝負欄位）：只有一方摧毀至少 5 座塔與 1 座兵營時才判定，
 * 否則回傳 null（不顯示，避免猜錯）。
 */
export function inferWinner(frame: LiveWindowFrame): LiveSide | null {
  const done = (t: LiveWindowFrame["blueTeam"]) => t.towers >= 5 && t.inhibitors >= 1;
  const b = done(frame.blueTeam);
  const r = done(frame.redTeam);
  return b === r ? null : b ? "blue" : "red";
}

interface GoldTrack {
  start: number;
  /** 局內時間 → 兩隊累計數字（經濟差走勢與物件時間都由此推算）。 */
  points: Map<number, Pick<LiveSnapshot, "blue" | "red">>;
  backfilled: boolean;
}

const counts = (t: LiveWindowFrame["blueTeam"]): LiveTeamCounts => ({
  gold: t.totalGold,
  kills: t.totalKills,
  towers: t.towers,
  inhibitors: t.inhibitors,
  barons: t.barons,
  dragons: t.dragons,
});

export class LiveGameService {
  private readonly games = new Map<string, { at: number; view: LiveGameView }>();
  /** 背景更新中的局（`stale` 模式先回舊資料時用，同一局不重複抓）。 */
  private readonly gameRefreshing = new Map<string, Promise<unknown>>();
  private readonly gold = new Map<string, GoldTrack>();
  /** 已打完的局 → 勝方隊伍代碼（推斷不出為 null）與兩隊擊殺。 */
  private readonly finished = new Map<string, Pick<LiveGameSummary, "winner" | "kills">>();
  /** 每局最後一次成功取得的選手細節；某次請求失敗時沿用，避免出裝、符文等整欄閃空。 */
  private readonly lastDetails = new Map<
    string,
    NonNullable<Awaited<ReturnType<typeof fetchDetails>>>
  >();

  constructor(
    private readonly scores: LiveScoreService = getLiveScoreService(),
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      localSeries?: () => ReturnType<EsportsRepository["listSeries"]>;
    } = {},
  ) {}

  private now() {
    return this.options.now?.() ?? new Date();
  }

  private localSeries(from: string, to: string) {
    return (
      this.options.localSeries?.() ?? new EsportsRepository(getDatabase()).listSeries({ from, to })
    );
  }

  /** 支援賽事的賽程；來源取不到時回傳 null。 */
  async schedule(): Promise<{ items: LiveScheduleItem[]; fetchedAt: string } | null> {
    const result = await this.scores.schedule();
    if (!result) return null;
    const events = result.events.filter((e) => competitionIdForLeague(e.leagueSlug));
    const t = this.now().getTime();
    const local = this.localSeries(
      // 比 lolesports 賽程（前 3 天到後 10 天）各多一天，對得到本機系列賽。
      new Date(t - 4 * 86_400_000).toISOString(),
      new Date(t + 11 * 86_400_000).toISOString(),
    );
    const byEvent = new Map<string, string>();
    for (const [seriesId, m] of matchEvents(local, events)) byEvent.set(m.event.id, seriesId);
    const items = events
      .map((e) => ({
        eventId: e.id,
        startTime: e.startTime,
        state: displayState(e),
        leagueSlug: e.leagueSlug,
        blockName: e.blockName,
        bestOf: e.bestOf,
        teams: e.teams,
        games: e.games.map((g) => ({ number: g.number, state: g.state, hasId: !!g.id })),
        localSeriesId: byEvent.get(e.id) ?? null,
      }))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return { items, fetchedAt: result.fetchedAt };
  }

  /**
   * 各局摘要：已打完的局用最後一筆資料記下兩隊擊殺與推斷勝方（每局只查一次、永久記在記憶體）；
   * 進行中的局用單局資料（快取 10 秒）；未開始的局不列。擊殺以隊伍代碼為鍵。
   */
  /** `stale`：進行中的局快取過期時先回舊資料、背景更新（見 `game`）。 */
  async gameSummaries(eventId: string, { stale = false } = {}): Promise<LiveGameSummary[]> {
    const event = await this.event(eventId);
    // 掉出賽程時間窗的舊賽事改讀賽後存檔（ADR-072）。
    if (!event) return readArchive(eventId)?.summaries ?? [];
    const out: LiveGameSummary[] = [];
    for (const g of event.games) {
      if (!g.id) continue;
      if (g.state === "completed") {
        if (!this.finished.has(g.id)) {
          // 查詢時間超過比賽結束時，來源回傳最後幾筆。
          const window = await fetchWindow(
            g.id,
            new Date(this.now().getTime() - LAG),
            this.options.fetchImpl,
          ).catch(() => null);
          const frame = window?.frames.at(-1);
          if (!window || !frame) continue;
          const teams = sideTeams(event, window);
          const side = inferWinner(frame);
          this.finished.set(g.id, {
            winner: side ? teams[side].code : null,
            kills: {
              [teams.blue.code]: frame.blueTeam.totalKills,
              [teams.red.code]: frame.redTeam.totalKills,
            },
          });
        }
        const f = this.finished.get(g.id)!;
        out.push({ number: g.number, state: "completed", ...f });
      } else if (g.state === "inProgress") {
        const view = await this.game(eventId, g.number, { stale }).catch(() => null);
        const kills: Record<string, number> = {};
        if (view?.blue && view.red) {
          kills[view.blue.code] = view.blue.kills;
          kills[view.red.code] = view.red.kills;
        }
        out.push({ number: g.number, state: "inProgress", winner: null, kills });
      }
    }
    return out;
  }

  /** 已打完各局的勝方隊伍代碼（推斷不出時不列）。 */
  async gameWinners(eventId: string): Promise<Record<number, string>> {
    const out: Record<number, string> = {};
    for (const g of await this.gameSummaries(eventId)) if (g.winner) out[g.number] = g.winner;
    return out;
  }

  /** 賽程時間窗以外、由存檔服務另外查到的賽事（ADR-072）。 */
  private readonly extraEvents = new Map<string, LolesportsEvent>();

  /** 登記一個賽程時間窗以外的賽事，之後 game()／gameSummaries() 也能補抓它的資料。 */
  registerEvent(event: LolesportsEvent) {
    this.extraEvents.set(event.id, event);
  }

  private async event(eventId: string): Promise<LolesportsEvent | null> {
    const result = await this.scores.schedule();
    return result?.events.find((e) => e.id === eventId) ?? this.extraEvents.get(eventId) ?? null;
  }

  /** 選定賽事的某一局（未指定時：進行中的局，否則最後一局已打完的）。 */
  async game(
    eventId: string,
    gameNumber?: number | null,
    options: {
      /**
       * 快取過期時先回舊資料、背景更新（LIVE 頁伺服器端渲染用，使用者 2026-11-09：頁面每分鐘重新整理不必等來源）。
       * 瀏覽器端輪詢（API）不用：要拿最新的一筆。
       */
      stale?: boolean;
    } = {},
  ): Promise<LiveGameView | null> {
    const event = await this.event(eventId);
    if (!event) {
      // 掉出賽程時間窗的舊賽事改讀賽後存檔（ADR-072）：指定局，否則最後一局。
      const archived = readArchive(eventId);
      if (!archived) return null;
      const numbers = Object.keys(archived.games)
        .map(Number)
        .sort((a, b) => a - b);
      const n = gameNumber && archived.games[gameNumber] ? gameNumber : numbers.at(-1);
      return n ? archived.games[n] : null;
    }
    const played = event.games.filter(
      (g) => g.id && g.state !== "unstarted" && g.state !== "unneeded",
    );
    const game =
      (gameNumber ? event.games.find((g) => g.number === gameNumber) : null) ??
      played.find((g) => g.state === "inProgress") ??
      played.at(-1) ??
      event.games[0];
    if (!game) return null;
    const nowDate = this.now();
    const now = nowDate.getTime();
    const key = `${eventId}:${game.number}`;
    const cached = this.games.get(key);
    // 已結束的局不會再變，快取較久。
    if (cached && now - cached.at < (cached.view.state === "finished" ? 10 * GAME_TTL : GAME_TTL))
      return cached.view;
    if (options.stale && cached?.view.blue) {
      if (!this.gameRefreshing.has(key))
        this.gameRefreshing.set(
          key,
          this.game(eventId, game.number)
            .catch(() => null)
            .finally(() => this.gameRefreshing.delete(key)),
        );
      return cached.view;
    }

    const empty: LiveGameView = {
      eventId,
      gameNumber: game.number,
      state: "unstarted",
      frameAt: null,
      fetchedAt: nowDate.toISOString(),
      elapsedMs: 0,
      patch: null,
      blue: null,
      red: null,
      players: [],
      gold: [],
      events: [],
      notes: [],
    };
    if (!game.id || game.state === "unstarted" || game.state === "unneeded") {
      this.games.set(key, { at: now, view: empty });
      return empty;
    }

    const fetchImpl = this.options.fetchImpl;
    let at = new Date(now - LAG);
    let window: Awaited<ReturnType<typeof fetchWindow>>;
    let fresh: Awaited<ReturnType<typeof fetchDetails>> | null;
    try {
      [window, fresh] = await Promise.all([
        fetchWindow(game.id, at, fetchImpl),
        fetchDetails(game.id, at, fetchImpl).catch(() => null),
      ]);
      // 來源對部分時間點回 404、前後的時間點卻有資料（2026-11-09 T1 vs BLG G1 實測）：
      // 往前每次退 10 秒再試，最多 WINDOW_RETRIES 次，才退回開頭影格。
      for (let i = 1; !window && i <= WINDOW_RETRIES; i++) {
        const earlier = new Date(now - LAG - i * 10_000);
        window = await fetchWindow(game.id, earlier, fetchImpl);
        if (window) {
          at = earlier;
          fresh ??= await fetchDetails(game.id, earlier, fetchImpl).catch(() => null);
        }
      }
    } catch (err) {
      // 連不上時沿用上一次的畫面（ADR-043；view.fetchedAt 仍是原本的取得時間），下次請求再試。
      if (cached && cached.view.state !== "unstarted") return cached.view;
      throw err;
    }
    // 有些局帶時間的查詢一直回 404（Stats are disabled），不帶時間的開頭影格卻有陣容（2026-11-07 T1 vs KC 實測）。
    // 退回開頭影格，至少有 10 隻英雄與路線；statsFrozen 讓畫面標示數字不是即時的（ADR-126）。
    let statsFrozen = false;
    if (!window) {
      // 已經有真正進度的畫面時，不用開頭影格蓋掉它（否則面板會以為剛開局、顯示等待數據）；
      // 快取時間不更新，下次請求再試。
      if (
        cached &&
        cached.view.state !== "unstarted" &&
        !cached.view.statsFrozen &&
        cached.view.elapsedMs > 0
      )
        return cached.view;
      window = await fetchWindow(game.id, undefined, fetchImpl).catch(() => null);
      statsFrozen = !!window;
    }
    if (fresh) this.lastDetails.set(game.id, fresh);
    const details = fresh ?? this.lastDetails.get(game.id) ?? null;
    if (!window) {
      // 沒有新影格（例如暫時回空）時也不要蓋掉已有的畫面。
      if (cached && cached.view.state !== "unstarted") return cached.view;
      this.games.set(key, { at: now, view: empty });
      return empty;
    }
    const track = await this.goldTrack(game.id, window, at);
    const frame = window.frames.at(-1)!;
    const view = this.buildView(
      event,
      game.number,
      window,
      frame,
      details,
      track,
      game.state === "completed",
    );
    view.fetchedAt = nowDate.toISOString();
    view.statsFrozen = statsFrozen;
    this.games.set(key, { at: now, view });
    return view;
  }

  /** 經濟差走勢：記錄每次取到的資料；第一次查看時每分鐘補一個點。 */
  private async goldTrack(gameId: string, window: LiveWindow, at: Date): Promise<GoldTrack> {
    let track = this.gold.get(gameId);
    if (!track) {
      const first = await fetchWindow(gameId, undefined, this.options.fetchImpl);
      const start = Date.parse((first ?? window).frames[0].rfc460Timestamp);
      track = { start, points: new Map(), backfilled: false };
      this.gold.set(gameId, track);
    }
    const add = (w: LiveWindow | null) => {
      for (const f of w?.frames ?? [])
        track!.points.set(Date.parse(f.rfc460Timestamp) - track!.start, {
          blue: counts(f.blueTeam),
          red: counts(f.redTeam),
        });
    };
    add(window);
    if (!track.backfilled) {
      track.backfilled = true;
      const end = Math.min(at.getTime(), Date.parse(window.frames.at(-1)!.rfc460Timestamp));
      const times: Date[] = [];
      for (
        let t = track.start + BACKFILL_STEP;
        t < end && times.length < BACKFILL_MAX;
        t += BACKFILL_STEP
      )
        times.push(new Date(t));
      // 4 個一組，避免同時對來源發出大量請求。
      for (let i = 0; i < times.length; i += 4) {
        const batch = await Promise.all(
          times
            .slice(i, i + 4)
            .map((t) => fetchWindow(gameId, t, this.options.fetchImpl).catch(() => null)),
        );
        batch.forEach(add);
      }
    }
    return track;
  }

  private buildView(
    event: LolesportsEvent,
    gameNumber: number,
    window: LiveWindow,
    frame: LiveWindowFrame,
    details: Awaited<ReturnType<typeof fetchDetails>>,
    track: GoldTrack,
    gameDone: boolean,
  ): LiveGameView {
    const meta = window.gameMetadata;
    const { blue: blueInfo, red: redInfo } = sideTeams(event, window);
    const detailById = new Map((details?.participants ?? []).map((p) => [p.participantId, p]));
    const players: LivePlayerState[] = [];
    for (const [side, m, t] of [
      ["blue", meta.blueTeamMetadata, frame.blueTeam],
      ["red", meta.redTeamMetadata, frame.redTeam],
    ] as const) {
      for (const pm of m.participantMetadata) {
        const s = t.participants.find((p) => p.participantId === pm.participantId);
        const d = detailById.get(pm.participantId);
        const parts = pm.summonerName.split(" ");
        players.push({
          participantId: pm.participantId,
          side,
          role: pm.role,
          name: parts.length > 1 ? parts.slice(1).join(" ") : pm.summonerName,
          champion: pm.championId,
          level: s?.level ?? 0,
          kills: s?.kills ?? 0,
          deaths: s?.deaths ?? 0,
          assists: s?.assists ?? 0,
          cs: s?.creepScore ?? 0,
          gold: s?.totalGold ?? 0,
          health: s?.currentHealth ?? 0,
          maxHealth: s?.maxHealth ?? 0,
          items: d?.items ?? [],
          killParticipation: d?.killParticipation ?? null,
          damageShare: d?.championDamageShare ?? null,
          wardsPlaced: d?.wardsPlaced ?? null,
          wardsDestroyed: d?.wardsDestroyed ?? null,
          stats:
            d && d.attackDamage != null
              ? {
                  attackDamage: d.attackDamage,
                  abilityPower: d.abilityPower ?? 0,
                  armor: d.armor ?? 0,
                  magicResistance: d.magicResistance ?? 0,
                  attackSpeed: d.attackSpeed ?? 0,
                  criticalChance: d.criticalChance ?? 0,
                  lifeSteal: d.lifeSteal ?? 0,
                  tenacity: d.tenacity ?? 0,
                }
              : null,
          runes: d?.perkMetadata
            ? {
                style: d.perkMetadata.styleId,
                subStyle: d.perkMetadata.subStyleId,
                perks: d.perkMetadata.perks,
              }
            : null,
          skills: d?.abilities ?? [],
        });
      }
    }
    // 來源每秒一筆；每 10 秒取最後一筆，減少傳給瀏覽器的資料量。
    const snapshots: LiveSnapshot[] = [...track.points]
      .map(([t, v]) => ({ gameTimeMs: Math.max(0, t), ...v }))
      .sort((a, b) => a.gameTimeMs - b.gameTimeMs);
    const buckets = new Map<number, GoldPoint>();
    for (const x of snapshots)
      buckets.set(Math.floor(x.gameTimeMs / 10_000), {
        gameTimeMs: x.gameTimeMs,
        diff: x.blue.gold - x.red.gold,
      });
    const gold = [...buckets.values()];
    const blue = teamState("blue", frame.blueTeam, blueInfo);
    const red = teamState("red", frame.redTeam, redInfo);
    return {
      eventId: event.id,
      gameNumber,
      state: gameState(frame, gameDone),
      frameAt: frame.rfc460Timestamp,
      fetchedAt: "",
      elapsedMs: Math.max(0, Date.parse(frame.rfc460Timestamp) - track.start),
      patch: meta.patchVersion ?? null,
      blue,
      red,
      players,
      gold,
      events: objectiveEvents(snapshots),
      notes: analyzeLive({ blue, red, players, gold }),
    };
  }
}

let shared: LiveGameService | null = null;

/** 共用一個實例，讓逐筆資料與快取跨請求保留。 */
export function getLiveGameService(): LiveGameService {
  shared ??= new LiveGameService();
  return shared;
}
