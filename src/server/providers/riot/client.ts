import { z } from "zod";
import type { RiotPlatform } from "@/lib/config/riot";
import type { SoloqMatch, SoloqParticipant, SoloqRunes } from "@/lib/domain/soloq";

/**
 * Riot API 最小 client（F-01 起點）。金鑰一律由呼叫端傳入；本檔不讀環境變數或檔案。
 * 錯誤訊息只描述狀態碼，不包含金鑰或回應內容。
 */
export interface RiotCheckResult {
  ok: boolean;
  status: number | null;
  message: string;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;

/** 以平台狀態端點驗證金鑰（只需合法金鑰、不涉及玩家資料）。 */
export async function checkRiotKey(
  key: string,
  platform: RiotPlatform,
  fetchImpl: FetchLike = fetch,
): Promise<RiotCheckResult> {
  const url = `https://${platform}.api.riotgames.com/lol/status/v4/platform-data`;
  try {
    const res = await fetchImpl(url, {
      headers: { "X-Riot-Token": key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    return { ok: res.ok, status: res.status, message: describeStatus(res.status, res.headers) };
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return {
      ok: false,
      status: null,
      message: timeout ? "連線逾時，請確認網路後再試" : "無法連線到 Riot API，請確認網路或防火牆",
    };
  }
}

export function describeStatus(status: number, headers?: Headers): string {
  switch (status) {
    case 200:
      return "金鑰有效";
    case 400:
      return "請求格式錯誤（400）";
    case 401:
      return "未提供金鑰或格式不符（401）";
    case 403:
      return "金鑰無效或已過期（403）；開發用金鑰每 24 小時需到 Riot 開發者網站重新產生";
    case 429: {
      const retry = headers?.get("retry-after");
      return `請求過於頻繁（429）${retry ? `，請 ${retry} 秒後再試` : ""}`;
    }
    default:
      return status >= 500 ? `Riot 伺服器暫時異常（${status}）` : `未預期的回應（${status}）`;
  }
}

/** 平台 → match-v5 的區域路由（2026-11-03 依 Riot 文件：KR／JP 屬 asia，TW／VN 屬 sea）。 */
export const RIOT_REGIONS: Record<RiotPlatform, "asia" | "sea" | "americas" | "europe"> = {
  kr: "asia",
  jp1: "asia",
  tw2: "sea",
  vn2: "sea",
  na1: "americas",
  br1: "americas",
  euw1: "europe",
};

/** league-v4 的單排牌位（RANKED_SOLO_5x5）；沒有單排紀錄時為 null。 */
export interface RiotSoloRank {
  tier: string;
  division: string | null;
  lp: number;
  wins: number;
  losses: number;
}

export type RiotTier = "challenger" | "grandmaster" | "master";

/** 連線失敗時的重試間隔（秒）：最多 5 次，合計約 6.5 分鐘（ADR-383）。 */
export const NETWORK_RETRY_SECONDS = [10, 30, 60, 120, 180] as const;

export class RiotApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "RiotApiError";
  }
}

export interface RiotApiOptions {
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  /** 請求間隔；個人金鑰 100 次／2 分鐘，1.25 秒約 96 次（ADR-026）。 */
  minIntervalMs?: number;
  maxRetries?: number;
  log?: (message: string) => void;
}

const matchSchema = z.object({
  metadata: z.object({ matchId: z.string() }),
  info: z.object({
    gameStartTimestamp: z.number(),
    gameDuration: z.number().nullish(),
    gameVersion: z.string().nullish(),
    queueId: z.number(),
    platformId: z.string(),
    teams: z.array(
      z.object({ teamId: z.number(), bans: z.array(z.object({ championId: z.number() })) }),
    ),
    participants: z.array(
      z
        .object({
          teamId: z.number(),
          teamPosition: z.string().nullish(),
          championId: z.number(),
          win: z.boolean(),
        })
        .passthrough(),
    ),
  }),
});

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** perks → 符文；格式不符時回傳 null（不猜測）。 */
function parseRunes(perks: unknown): SoloqRunes | null {
  const p = perks as {
    statPerks?: { offense?: number; flex?: number; defense?: number };
    styles?: Array<{ description?: string; style?: number; selections?: Array<{ perk?: number }> }>;
  } | null;
  const primary = p?.styles?.find((s) => s.description === "primaryStyle");
  const sub = p?.styles?.find((s) => s.description === "subStyle");
  const primaryPerks = (primary?.selections ?? [])
    .map((x) => x.perk)
    .filter((x): x is number => !!x);
  if (!primary?.style || !sub?.style || primaryPerks.length === 0) return null;
  return {
    primaryStyle: primary.style,
    keystone: primaryPerks[0],
    primary: primaryPerks.slice(1),
    subStyle: sub.style,
    sub: (sub.selections ?? []).map((x) => x.perk).filter((x): x is number => !!x),
    shards: [p?.statPerks?.offense, p?.statPerks?.flex, p?.statPerks?.defense].filter(
      (x): x is number => !!x,
    ),
  };
}

/** match-v5 回應 → 單排對局；出裝取 item0–item5（item6 為飾品格），去掉空格位 0。 */
export function normalizeMatch(raw: unknown): SoloqMatch {
  const parsed = matchSchema.safeParse(raw);
  if (!parsed.success) throw new RiotApiError("對局資料格式不符", null);
  const { metadata, info } = parsed.data;
  const patch = info.gameVersion?.split(".").slice(0, 2).join(".") ?? null;
  return {
    id: metadata.matchId,
    platform: info.platformId.toLowerCase(),
    queueId: info.queueId,
    gameStart: new Date(info.gameStartTimestamp).toISOString(),
    durationS: info.gameDuration ?? null,
    patch: patch || null,
    bans: info.teams.flatMap((t) =>
      t.bans.filter((b) => b.championId > 0).map((b) => String(b.championId)),
    ),
    participants: info.participants.map((p, slot) => {
      const raw = p as Record<string, unknown>;
      const items = [0, 1, 2, 3, 4, 5]
        .map((i) => raw[`item${i}`])
        .filter((v): v is number => typeof v === "number" && v > 0)
        .map(String);
      const spells = [raw.summoner1Id, raw.summoner2Id]
        .filter((v): v is number => typeof v === "number" && v > 0)
        .map(String)
        .sort();
      const participant: SoloqParticipant = {
        slot,
        teamId: p.teamId === 200 ? 200 : 100,
        position: p.teamPosition || null,
        championId: String(p.championId),
        win: p.win,
        items,
        kills: num(raw.kills),
        deaths: num(raw.deaths),
        assists: num(raw.assists),
        gold: num(raw.goldEarned),
        damage: num(raw.totalDamageDealtToChampions),
        runes: parseRunes(raw.perks),
        spells: spells.length === 2 ? spells : null,
      };
      return participant;
    }),
  };
}

const SKILL_KEYS = ["", "Q", "W", "E", "R"];

/**
 * match-v5 timeline → 每位玩家（slot 0–9）的購買紀錄與技能加點順序。
 * ITEM_UNDO 會撤銷最後一筆同裝備的購買；技能只計 levelUpType NORMAL（排除進化等）。
 */
export function normalizeTimeline(
  raw: unknown,
): Map<number, { purchases: Array<[string, number]>; skills: string }> {
  const frames =
    (raw as { info?: { frames?: Array<{ events?: Array<Record<string, unknown>> }> } })?.info
      ?.frames ?? [];
  const out = new Map<number, { purchases: Array<[string, number]>; skills: string }>();
  const get = (participantId: unknown) => {
    const slot = typeof participantId === "number" ? participantId - 1 : -1;
    if (slot < 0 || slot > 9) return null;
    if (!out.has(slot)) out.set(slot, { purchases: [], skills: "" });
    return out.get(slot)!;
  };
  for (const frame of frames)
    for (const e of frame.events ?? []) {
      const p = get(e.participantId);
      if (!p) continue;
      const sec = Math.round((num(e.timestamp) ?? 0) / 1000);
      if (e.type === "ITEM_PURCHASED" && num(e.itemId)) p.purchases.push([String(e.itemId), sec]);
      else if (e.type === "ITEM_UNDO" && num(e.beforeId)) {
        const id = String(e.beforeId);
        const i = p.purchases.findLastIndex(([item]) => item === id);
        if (i >= 0) p.purchases.splice(i, 1);
      } else if (e.type === "SKILL_LEVEL_UP" && e.levelUpType === "NORMAL") {
        p.skills += SKILL_KEYS[num(e.skillSlot) ?? 0] ?? "";
      }
    }
  return out;
}

/** 時間軸第 N 分鐘各格（slot 0–9）的總金錢；那一分鐘不存在（提早結束）時為空。 */
export function goldAtMinute(raw: unknown, minute: number): Map<number, number> {
  const frames =
    (
      raw as {
        info?: { frames?: Array<{ participantFrames?: Record<string, { totalGold?: unknown }> }> };
      }
    )?.info?.frames ?? [];
  const out = new Map<number, number>();
  const frame = frames[minute];
  for (const [id, f] of Object.entries(frame?.participantFrames ?? {})) {
    const gold = num(f.totalGold);
    if (gold !== null && gold !== undefined) out.set(Number(id) - 1, gold);
  }
  return out;
}

/** 單排爬取用的 Riot API client：限速、429 依 Retry-After 重試；金鑰不出現在錯誤或日誌。 */
export class RiotApiClient {
  private lastRequestAt = 0;
  requests = 0;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly log: (message: string) => void;

  constructor(
    private readonly key: string,
    options: RiotApiOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.minIntervalMs = options.minIntervalMs ?? 1250;
    this.maxRetries = options.maxRetries ?? 3;
    this.log = options.log ?? (() => {});
  }

  private async get(url: string): Promise<unknown> {
    let networkFailures = 0;
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastRequestAt + this.minIntervalMs - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = Date.now();
      this.requests++;
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          headers: { "X-Riot-Token": this.key },
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        // 連線失敗（斷網、逾時）也重試，間隔逐漸拉長；同步一次要跑好幾小時，
        // 網路閃一下不該讓整次白跑（使用者 2026-11-11，ADR-383）。真的長時間斷線才放棄。
        const wait = NETWORK_RETRY_SECONDS[networkFailures];
        if (wait !== undefined) {
          networkFailures++;
          this.log(`連不上 Riot API，${wait} 秒後重試（第 ${networkFailures} 次）`);
          await this.sleep(wait * 1000);
          attempt--;
          continue;
        }
        throw new RiotApiError("無法連線到 Riot API，請確認網路", null);
      }
      if (res.status === 429 && attempt < this.maxRetries) {
        const seconds = Number(res.headers.get("retry-after")) || 10;
        this.log(`被限流，${seconds} 秒後重試`);
        await this.sleep(seconds * 1000);
        continue;
      }
      if (res.status >= 500 && attempt < this.maxRetries) {
        await this.sleep(5000);
        continue;
      }
      if (!res.ok) throw new RiotApiError(describeStatus(res.status, res.headers), res.status);
      return res.json();
    }
  }

  /** 菁英榜玩家的 puuid（只在記憶體中使用，不存檔）。 */
  async leaguePuuids(platform: RiotPlatform, tier: RiotTier): Promise<string[]> {
    const body = (await this.get(
      `https://${platform}.api.riotgames.com/lol/league/v4/${tier}leagues/by-queue/RANKED_SOLO_5x5`,
    )) as { entries?: Array<{ puuid?: string }> };
    return (body.entries ?? []).map((e) => e.puuid).filter((p): p is string => !!p);
  }

  /** 菁英榜每位玩家的 LP（只取數字，算頂尖段位門檻用，ADR-390）。 */
  async leagueLp(platform: RiotPlatform, tier: RiotTier): Promise<number[]> {
    const body = (await this.get(
      `https://${platform}.api.riotgames.com/lol/league/v4/${tier}leagues/by-queue/RANKED_SOLO_5x5`,
    )) as { entries?: Array<{ leaguePoints?: number }> };
    return (body.entries ?? [])
      .map((e) => e.leaguePoints)
      .filter((lp): lp is number => typeof lp === "number");
  }

  /** 某玩家在時間範圍內的單排（queue 420）對局 ID。 */
  async matchIds(
    platform: RiotPlatform,
    puuid: string,
    range: { start: Date; end: Date },
  ): Promise<string[]> {
    const params = new URLSearchParams({
      queue: "420",
      type: "ranked",
      startTime: String(Math.floor(range.start.getTime() / 1000)),
      endTime: String(Math.floor(range.end.getTime() / 1000)),
      count: "100",
    });
    return (await this.get(
      `https://${RIOT_REGIONS[platform]}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?${params}`,
    )) as string[];
  }

  /** 對局加時間軸（購買紀錄、技能加點）；細節版本 2。 */
  async matchWithTimeline(platform: RiotPlatform, matchId: string): Promise<SoloqMatch> {
    const match = await this.match(platform, matchId);
    const timeline = normalizeTimeline(
      await this.get(
        `https://${RIOT_REGIONS[platform]}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}/timeline`,
      ),
    );
    return {
      ...match,
      detailVersion: 2,
      participants: match.participants.map((p) => ({
        ...p,
        purchases: timeline.get(p.slot)?.purchases ?? null,
        skills: timeline.get(p.slot)?.skills ?? null,
      })),
    };
  }

  /** 第 15 分鐘各格的總金錢（每日戰況的 GD@15，ADR-218）：另外抓一次時間軸。 */
  async goldAt15(platform: RiotPlatform, matchId: string): Promise<Map<number, number>> {
    return goldAtMinute(
      await this.get(
        `https://${RIOT_REGIONS[platform]}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}/timeline`,
      ),
      15,
    );
  }

  /** Riot ID → puuid（account-v1，任何區域路由都查得到全球帳號）；查無此人回傳 null。 */
  async puuidByRiotId(gameName: string, tagline: string): Promise<string | null> {
    try {
      const body = (await this.get(
        `https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagline)}`,
      )) as { puuid?: string };
      return body.puuid ?? null;
    } catch (e) {
      if (e instanceof RiotApiError && e.status === 404) return null;
      throw e;
    }
  }

  /** 某帳號在該伺服器的單排牌位（league-v4 entries by puuid）。 */
  async soloRank(platform: RiotPlatform, puuid: string): Promise<RiotSoloRank | null> {
    const body = (await this.get(
      `https://${platform}.api.riotgames.com/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`,
    )) as Array<{
      queueType?: string;
      tier?: string;
      rank?: string;
      leaguePoints?: number;
      wins?: number;
      losses?: number;
    }>;
    const solo = body.find((e) => e.queueType === "RANKED_SOLO_5x5");
    if (!solo?.tier) return null;
    return {
      tier: solo.tier,
      // 大師以上沒有分級，Riot 仍回傳 "I"。
      division: ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(solo.tier)
        ? null
        : (solo.rank ?? null),
      lp: solo.leaguePoints ?? 0,
      wins: solo.wins ?? 0,
      losses: solo.losses ?? 0,
    };
  }

  /** 某帳號最近的單排（queue 420）對局 ID，新到舊。 */
  async recentMatchIds(platform: RiotPlatform, puuid: string, count: number): Promise<string[]> {
    const params = new URLSearchParams({ queue: "420", type: "ranked", count: String(count) });
    return (await this.get(
      `https://${RIOT_REGIONS[platform]}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?${params}`,
    )) as string[];
  }

  /**
   * 對局加上各格（slot 0–9）的 puuid（ADR-181）：只給職業選手同步找出本人那一格。
   * 匿名的 normalizeMatch 刻意不帶 puuid（ADR-026），所以分開回傳。
   */
  async matchWithPuuids(
    platform: RiotPlatform,
    matchId: string,
  ): Promise<{ match: SoloqMatch; puuids: Array<string | null> }> {
    const raw = await this.get(
      `https://${RIOT_REGIONS[platform]}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
    );
    const participants =
      (raw as { info?: { participants?: Array<{ puuid?: unknown }> } }).info?.participants ?? [];
    return {
      match: normalizeMatch(raw),
      puuids: participants.map((p) => (typeof p.puuid === "string" ? p.puuid : null)),
    };
  }

  async match(platform: RiotPlatform, matchId: string): Promise<SoloqMatch> {
    return normalizeMatch(
      await this.get(
        `https://${RIOT_REGIONS[platform]}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
      ),
    );
  }
}
