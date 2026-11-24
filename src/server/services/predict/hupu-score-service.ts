/**
 * 虎撲評分（ADR-046）：社群評分與熱門評論，唯讀參考、不納入模型。
 * - 比賽節點在開賽時才建立、ID 依序遞增；從快照記得的最大 ID（沒有快照時用 ANCHOR）往後探測，
 *   連續 MISS_LIMIT 個不存在就停；比賽編號會跳號，所以另外從評分對象編號往後抽查、往上找到比賽（ADR-075），
 *   每 10 分鐘探測一次。第一次執行時往前補 BACKFILL 個近期比賽。
 * - 對應：開賽時間相差 3 小時內且兩隊簡稱都對上。
 * - 單場評分快取 5 分鐘（已結束 30 分鐘），存快照 `data/cache/hupu/`；連不上時沿用（ADR-043）。
 * - 選手位置由畫面依名字對應（即時分析的局內選手資料）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  fetchMatch,
  fetchParentId,
  fetchHotReplies,
  fetchMatchGames,
  hupuScoreUrl,
  type FetchLike,
  type HupuGame,
  type HupuMatch,
  type HupuReply,
} from "@/server/providers/hupu/client";

export type { HupuReply };

/** 2026 世界賽 TES 1-3 IG（2026-11-04 實測）；之後的比賽 ID 都比它大。 */
const ANCHOR = 4522;
const BACKFILL = 30;
const MISS_LIMIT = 3;
/** 評分對象（選手等）的編號：起點（TES 1-3 IG 的 Wei）與抽查間隔（一場有數十個對象）。 */
const ITEM_ANCHOR = 80473;
const ITEM_STEP = 10;
const DISCOVER_TTL = 10 * 60_000;
const SCORE_TTL = 5 * 60_000;
const SCORE_TTL_DONE = 30 * 60_000;
const ERROR_BACKOFF = 30_000;
const MATCH_WINDOW = 3 * 3_600_000;

export interface HupuPlayerScore {
  name: string;
  /** 依傳入的隊伍順序：0 或 1。 */
  team: 0 | 1;
  /**
   * 全場評分：各局平均分依評分人數加權（虎撲「根據單局選手評分綜合算出」；2026-11-04 對照 TES 1-3 IG，
   * 加權結果多數與 App 一致（369 9.52／9.5、Rookie 9.65／9.7），少數差 0.5 左右（TheShy 6.61／7.3），
   * 正式算法未公開，畫面須標示為近似值）。
   */
  score: number;
  /** 各局：局數、平均分、評分人數、KDA。 */
  /** 各局：局數、評分對象 ID（查回覆用）、平均分、評分人數、KDA、標籤（例如「節奏發動機」）。 */
  games: Array<{
    number: number;
    itemId: number;
    score: number;
    count: number;
    kda: string | null;
    label: string | null;
    /** 五顆星到一顆星的人數。 */
    distribution: [number, number, number, number, number];
  }>;
  /** 定裝照（取最近一局的圖）。 */
  image: string | null;
  /** 評分人數最多那局的熱門評論。 */
  hotComment: { text: string; likes: number } | null;
}

export interface LiveHupuScores {
  source: "hupu";
  url: string;
  /** 例如「TES 1-3 IG」。 */
  title: string;
  players: HupuPlayerScore[];
  /** 全場按讚最多的幾則評論（含教練、禁用、趣評等對象），只保留內容、按讚數與評分對象。 */
  topComments: Array<{ subject: string; text: string; likes: number }>;
  /** 目前連不上虎撲，顯示的是較早取得的資料。 */
  stale: boolean;
  fetchedAt: string;
}

interface Discovery {
  maxId: number;
  /** 已抽查到的最大評分對象編號（舊快照沒有這個欄位）。 */
  maxItemId?: number;
  matches: Record<string, HupuMatch>;
  fetchedAt: string;
}

interface Scores {
  games: HupuGame[];
  fetchedAt: string;
}

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export class HupuScoreService {
  private discovery: Discovery | null = null;
  private discoverAt = Number.NEGATIVE_INFINITY;
  private discovering: Promise<void> | null = null;
  private scores = new Map<number, { at: number; okAt: number | null; data: Scores | null }>();
  private scoring = new Map<number, Promise<void>>();
  private replyCache = new Map<number, { at: number; replies: HupuReply[]; fetchedAt: string }>();

  constructor(
    private readonly options: {
      fetchImpl?: FetchLike;
      now?: () => Date;
      env?: Readonly<Record<string, string | undefined>>;
      cacheDir?: string;
      log?: (m: string) => void;
      /** 測試用：探測起點。 */
      anchor?: number;
      /** 評分對象編號的起點（測試用）。 */
      itemAnchor?: number;
    } = {},
  ) {}

  /** 與 Polymarket、B 站共用開關：`MARKET_ODDS=on` 才對外連線。 */
  enabled() {
    return (this.options.env ?? process.env).MARKET_ODDS?.trim().toLowerCase() === "on";
  }

  private now() {
    return (this.options.now?.() ?? new Date()).getTime();
  }

  private log(m: string) {
    (this.options.log ?? console.warn)(m);
  }

  private read<T>(name: string): T | null {
    const dir = this.options.cacheDir;
    if (!dir || !existsSync(path.join(dir, name))) return null;
    try {
      return JSON.parse(readFileSync(path.join(dir, name), "utf8")) as T;
    } catch {
      return null;
    }
  }

  private write(name: string, value: unknown) {
    const dir = this.options.cacheDir;
    if (!dir) return;
    try {
      mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name);
      writeFileSync(`${file}.tmp`, JSON.stringify(value));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 寫不進去只影響重啟後的沿用。
    }
  }

  private async discover(t: number) {
    const fetchImpl = this.options.fetchImpl;
    const anchor = this.options.anchor ?? ANCHOR;
    const base: Discovery = this.discovery ?? { maxId: anchor - 1, matches: {}, fetchedAt: "" };
    const matches = { ...base.matches };
    let maxId = base.maxId;
    let maxItemId = base.maxItemId ?? this.options.itemAnchor ?? ITEM_ANCHOR;
    try {
      // 第一次：往前補近期比賽（從 ANCHOR 往回，遇到不存在就停）。
      if (!this.discovery)
        for (let id = anchor - 1; id >= anchor - BACKFILL; id--) {
          const m = await fetchMatch(id, fetchImpl);
          if (!m) break;
          matches[id] = m;
        }
      let misses = 0;
      for (let id = maxId + 1; misses < MISS_LIMIT; id++) {
        const m = await fetchMatch(id, fetchImpl);
        if (!m) {
          misses++;
          continue;
        }
        misses = 0;
        matches[id] = m;
        maxId = id;
      }
      // 比賽編號會大幅跳號（2026-11-05 實測：4522 TES 1-3 IG 的下一場是 4615 GEN 3-0 LYON），
      // 所以另外從編號密集的評分對象（選手等）往後每 ITEM_STEP 號抽查，往上找到所屬比賽。
      const boMatch = new Map<number, number | null>();
      let itemMisses = 0;
      for (let id = maxItemId + ITEM_STEP; itemMisses < MISS_LIMIT; id += ITEM_STEP) {
        const bo = await fetchParentId("lol_item", id, fetchImpl);
        if (bo === null) {
          itemMisses++;
          continue;
        }
        itemMisses = 0;
        maxItemId = id;
        if (!boMatch.has(bo)) boMatch.set(bo, await fetchParentId("lol_bo", bo, fetchImpl));
        const matchId = boMatch.get(bo);
        if (matchId && !matches[matchId]) {
          const m = await fetchMatch(matchId, fetchImpl);
          if (m) matches[matchId] = m;
        }
        if (matchId && matchId > maxId) maxId = matchId;
      }
      // 已知的未結束比賽，比分與狀態會變，重新讀一次。
      for (const m of Object.values(matches))
        if (m.status !== "COMPLETED" && t - Date.parse(m.startTime) < 2 * 24 * 3_600_000) {
          const fresh = await fetchMatch(m.id, fetchImpl);
          if (fresh) matches[m.id] = fresh;
        }
      this.discovery = { maxId, maxItemId, matches, fetchedAt: new Date(t).toISOString() };
      this.discoverAt = t;
      this.write("matches.json", this.discovery);
    } catch (e) {
      this.log(`虎撲比賽探測失敗：${(e as Error).message}`);
      // 已探測到的先留下，30 秒後再試（ADR-043）。
      if (Object.keys(matches).length)
        this.discovery = { maxId, maxItemId, matches, fetchedAt: base.fetchedAt };
      this.discoverAt = t - DISCOVER_TTL + ERROR_BACKOFF;
    }
  }

  private async matches(t: number) {
    this.discovery ??= this.read<Discovery>("matches.json");
    if (t - this.discoverAt < DISCOVER_TTL) return this.discovery;
    this.discovering ??= this.discover(t).finally(() => {
      this.discovering = null;
    });
    if (this.discovery && Object.keys(this.discovery.matches).length) return this.discovery;
    await this.discovering;
    return this.discovery;
  }

  private async refreshScores(match: HupuMatch, t: number) {
    const prev = this.scores.get(match.id);
    try {
      const games = await fetchMatchGames(match.id, this.options.fetchImpl);
      const data = { games, fetchedAt: new Date(t).toISOString() };
      this.scores.set(match.id, { at: t, okAt: t, data });
      this.write(`match-${match.id}.json`, data);
    } catch (e) {
      this.log(`虎撲評分取得失敗：${(e as Error).message}`);
      const ttl = match.status === "COMPLETED" ? SCORE_TTL_DONE : SCORE_TTL;
      this.scores.set(match.id, {
        at: t - ttl + ERROR_BACKOFF,
        okAt: prev?.okAt ?? null,
        data: prev?.data ?? null,
      });
    }
  }

  private async matchScores(match: HupuMatch, t: number) {
    if (!this.scores.has(match.id)) {
      const snap = this.read<Scores>(`match-${match.id}.json`);
      if (snap) this.scores.set(match.id, { at: 0, okAt: Date.parse(snap.fetchedAt), data: snap });
    }
    const cur = this.scores.get(match.id);
    const ttl = match.status === "COMPLETED" ? SCORE_TTL_DONE : SCORE_TTL;
    if (cur && t - cur.at < (cur.data ? ttl : ERROR_BACKOFF)) return cur;
    if (!this.scoring.has(match.id))
      this.scoring.set(
        match.id,
        this.refreshScores(match, t).finally(() => this.scoring.delete(match.id)),
      );
    if (cur?.data) return cur;
    await this.scoring.get(match.id);
    return this.scores.get(match.id) ?? null;
  }

  /**
   * 即時分析用：依開賽時間與兩隊找虎撲比賽的評分；功能關閉、還沒有評分節點或對不到時回傳 null。
   */
  async forLiveEvent(input: {
    startTime: string;
    teams: ReadonlyArray<{ code: string; name: string }>;
  }): Promise<LiveHupuScores | null> {
    if (!this.enabled() || input.teams.length !== 2) return null;
    const t = this.now();
    const found = await this.matches(t);
    if (!found) return null;
    const at = Date.parse(input.startTime);
    const is = (team: { code: string; name: string }, code: string) => {
      const k = nameKey(code);
      return nameKey(team.code) === k || nameKey(team.name) === k;
    };
    const [a, b] = input.teams;
    const match = Object.values(found.matches)
      .filter((m) => Math.abs(Date.parse(m.startTime) - at) <= MATCH_WINDOW)
      .find(
        (m) =>
          (is(a, m.home.code) && is(b, m.away.code)) || (is(a, m.away.code) && is(b, m.home.code)),
      );
    if (!match) return null;
    const scores = await this.matchScores(match, t);
    if (!scores?.data) return null;
    const teamOf = (teamId: string | null): 0 | 1 | null => {
      const code =
        teamId === match.home.teamId
          ? match.home.code
          : teamId === match.away.teamId
            ? match.away.code
            : null;
      if (!code) return null;
      return is(a, code) ? 0 : is(b, code) ? 1 : null;
    };

    // 選手：依名字合併各局。
    const byName = new Map<string, HupuPlayerScore & { best: number }>();
    const comments: LiveHupuScores["topComments"] = [];
    for (const g of scores.data.games)
      for (const item of g.items) {
        if (item.hotComment)
          comments.push({
            subject: item.name,
            text: item.hotComment.text,
            likes: item.hotComment.likes,
          });
        if (item.type !== "player" || item.scoreCount === 0) continue;
        const team = teamOf(item.teamId);
        if (team === null) continue;
        const key = `${team}:${nameKey(item.name)}`;
        const p = byName.get(key) ?? {
          name: item.name,
          team,
          score: 0,
          games: [],
          hotComment: null,
          image: null,
          best: -1,
        };
        p.games.push({
          number: g.number,
          itemId: item.id,
          score: item.scoreAvg,
          count: item.scoreCount,
          kda: item.desc?.replace(/^K\/D\/A:/, "") ?? null,
          label: item.label,
          distribution: item.distribution ?? [0, 0, 0, 0, 0],
        });
        // 各局依局數排序，最後處理的是最近一局：照片取最近的。
        p.image = item.image ?? p.image;
        if (item.scoreCount > p.best) {
          p.best = item.scoreCount;
          p.hotComment = item.hotComment;
        }
        byName.set(key, p);
      }
    const players: HupuPlayerScore[] = [...byName.values()].map((p) => ({
      name: p.name,
      team: p.team,
      score:
        p.games.reduce((s, x) => s + x.score * x.count, 0) /
        p.games.reduce((s, x) => s + x.count, 0),
      games: p.games.sort((x, y) => x.number - y.number),
      hotComment: p.hotComment,
      image: p.image,
    }));
    const okAt = scores.okAt;
    const ttl = match.status === "COMPLETED" ? SCORE_TTL_DONE : SCORE_TTL;
    return {
      source: "hupu",
      url: hupuScoreUrl("lol_match", match.id),
      title: match.name,
      players,
      topComments: comments.sort((x, y) => y.likes - x.likes).slice(0, 3),
      stale: okAt === null || t - okAt > 2 * ttl,
      fetchedAt: scores.data.fetchedAt,
    };
  }

  /**
   * 某局某位選手（評分對象）按讚最多的 20 則回覆：快取 5 分鐘並存快照，連不上時沿用（ADR-043）。
   * 回傳 stale 表示沿用的是較早取得的資料；從來沒取得過時拋出錯誤。
   */
  async replies(
    itemId: number,
  ): Promise<{ replies: HupuReply[]; fetchedAt: string; stale: boolean }> {
    const t = this.now();
    const file = `replies-${itemId}.json`;
    let cur = this.replyCache.get(itemId);
    if (!cur) {
      const snap = this.read<{ replies: HupuReply[]; fetchedAt: string }>(file);
      if (snap) cur = { at: 0, ...snap };
    }
    if (cur && t - cur.at < SCORE_TTL) return { ...cur, stale: false };
    try {
      const replies = await fetchHotReplies(itemId, 20, this.options.fetchImpl);
      const next = { at: t, replies, fetchedAt: new Date(t).toISOString() };
      this.replyCache.set(itemId, next);
      this.write(file, { replies, fetchedAt: next.fetchedAt });
      return { replies, fetchedAt: next.fetchedAt, stale: false };
    } catch (e) {
      this.log(`虎撲回覆取得失敗：${(e as Error).message}`);
      if (!cur) throw e;
      this.replyCache.set(itemId, { ...cur, at: t - SCORE_TTL + ERROR_BACKOFF });
      return { replies: cur.replies, fetchedAt: cur.fetchedAt, stale: true };
    }
  }
}

let shared: HupuScoreService | null = null;

export function getHupuScoreService(): HupuScoreService {
  shared ??= new HupuScoreService({ cacheDir: path.join(process.cwd(), "data", "cache", "hupu") });
  return shared;
}
