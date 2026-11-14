/**
 * 下一手禁選機率（ADR-065，取代 ADR-064 的加權分數）：把職業賽出場與禁用紀錄載入記憶體一次（10 分鐘快取），
 * 依「預測時間點當天之前」的資料算出每隻候選英雄的因素分數，交給條件邏輯斯迴歸（`choice-model.ts`）算機率。
 * 因素：版本熱門（近 21 天 Fearless 禁選率：被選、被禁或被同系列前面的局鎖定）、近期勝率（近 60 天，向 50% 收縮）、隊伍習慣（同一輪禁用／選用頻率）、
 * 自家與對手選手英雄池（還沒選英雄的位置）、位置需求（選用）、對線克制（同位置對戰勝率，向 50% 收縮）、
 * 搭配與回應已選英雄（共同出現的 lift）、最強一組搭配、隊伍固定組合（ADR-136）。
 * 只用預測當天之前的資料，回測與擬合不會用到未來（AI_ANALYSIS §2.2）。
 */
import { masteryTag } from "@/lib/draft/quick-read";
import type Database from "better-sqlite3";
import {
  choiceProbabilities,
  FEATURES,
  type ChoiceModel,
  type FeatureName,
  type Observation,
  type Phase,
} from "@/lib/draft/choice-model";
import modelFile from "@/lib/draft/draft-model.json";
import type { Role } from "@/lib/domain/esports";
import {
  assignRoles,
  nextAction,
  ROLES,
  type DraftState,
  type MetaStat,
  type NextAction,
  type PlayerUsage,
} from "@/lib/draft/next-pick";
import type { DraftSide } from "@/lib/draft/rules";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";

const DAY = 86_400_000;
const META_DAYS = 21;
const WINRATE_DAYS = 60;
const ROLE_DAYS = 240;
const POOL_DAYS = 365;
const HABIT_DAYS = 240;
const MATCHUP_DAYS = 365;
/** 同隊、對隊共同出現的統計期間：版本變動後搭配也會變，看近期。 */
const PAIR_DAYS = 120;
const POOL_HALF_LIFE = 90;
const HABIT_HALF_LIFE = 60;
/** 單排練習只看開賽前這幾天（ADR-285）。 */
const SOLOQ_DAYS = 14;
/** 固定組合的先驗局數：樣本少時把比例往 0 拉。 */
const COMBO_PRIOR = 3;
/** 「針對誰」：英雄在該選手池中的份量至少是他最常用英雄的這個比例才列入。 */
const TARGET_SHARE = 0.3;
/** BP 頁英雄池面板的期間（天）：近半年的比賽紀錄。 */
const POOL_VIEW_DAYS = 180;
/** 英雄池面板每位選手最多列出的英雄數。 */
const POOL_VIEW_LIMIT = 20;

interface PickRow {
  gameId: string;
  playerId: string;
  handle: string;
  teamId: string;
  role: Role;
  championId: string;
  won: boolean | null;
  at: number;
  /** 系列賽與局序：算 Fearless 鎖定用（沒有時不算鎖定）。 */
  seriesId?: string;
  ordinal?: number;
  /**
   * 賽事（判斷「這個賽事只有他用過」用，ADR-287）：聯賽＋年份，例如「worlds|2026」。
   * competition_id 本身是歷屆共用（worlds 是所有世界賽），只用它會變成「歷屆只有他用過」。
   */
  competitionId?: string;
  /** K/D/A（判斷「亂殺」用，ADR-294）；舊資料沒有時省略。 */
  kda?: [number, number, number];
}

/** 某一局被同系列前面的局選走而鎖定的英雄（Fearless）。 */
interface LockRow {
  gameId: string;
  champions: string[];
  at: number;
}

interface SoloqRow {
  playerId: string;
  championId: string;
  role: Role;
  at: number;
}

/** Riot 單排位置 → 本專案位置。 */
const SOLOQ_ROLE: Record<string, Role> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "mid",
  BOTTOM: "bot",
  UTILITY: "support",
};

interface BanRow {
  gameId: string;
  teamId: string;
  bans: string[];
  at: number;
}

/** 同一局同位置的對位（a 對 b，a 是否贏）。 */
interface PairRow {
  role: Role;
  a: string;
  b: string;
  won: boolean;
  at: number;
}

export interface Candidate {
  championId: string;
  probability: number;
  /** 各因素對這隻英雄的加減分（w·z，正值讓機率變高）。 */
  factors: Array<{ name: FeatureName; value: number }>;
  /** 禁用：被針對的對手選手；選用：預計使用的本隊選手。 */
  player: string | null;
  /**
   * 所有相關選手（份量由高到低）：禁用＝英雄池有這隻的對手、選用＝英雄池有這隻的本隊選手，只算還沒選的位置
   *（使用者 2026-11-06：比照別人的模擬標「Doran／Faker」）。
   */
  targets: string[];
  /** 目前賽事只有這位相關選手用過（金框，ADR-287）：選手名稱。 */
  exclusive?: string | null;
}

/** BP 頁英雄池面板的一位選手。 */
export interface PoolPlayer {
  playerId: string;
  handle: string;
  role: Role;
  /**
   * 依場數由多到少；unique＝這場雙方十位選手中只有他用過（金框）；
   * mastery＝招牌（呼吸光）或常用（陣營色外框），近一年，和即時對位同一套算法。
   */
  champions: Array<{
    championId: string;
    games: number;
    wins: number;
    unique: boolean;
    mastery: "Signature" | "Main" | null;
  }>;
}

export interface NextPrediction {
  next: NextAction;
  phase: Phase;
  /** 機率最高的幾隻；`others` 為其餘英雄的機率合計。 */
  candidates: Candidate[];
  others: number;
  basis: { games: number; from: string; to: string };
  model: { version: string; top5: number | null; logLoss: number | null };
  /** 奇招提示：單排本位置在練、近 3 年職業賽幾乎沒用過的英雄（ADR-286、294）。 */
  practice: PracticeHint[];
  /** 不在版本的絕活（ADR-294）。 */
  signature: SignatureHint[];
  /** 傳入 `actual` 時：實際英雄在全部可選英雄中的名次（1 起算）與機率；不在可選名單時為 null（ADR-238）。 */
  actual?: { rank: number; probability: number } | null;
}

export { nextAction, type DraftState, type NextAction };

const lowerBound = <T extends { at: number }>(rows: readonly T[], at: number) => {
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

/** 向 50% 收縮的勝率差：(勝 + k) ÷ (場 + 2k) − 0.5。 */
const shrunk = (wins: number, games: number, k: number) => (wins + k) / (games + 2 * k) - 0.5;

/** 奇招提示的一隻英雄（ADR-286）。 */
export interface PracticeHint {
  championId: string;
  playerId: string;
  handle: string;
  role: Role;
  /** 開賽前 14 天本位置單排場數。 */
  games: number;
  /** 最後一次在本位置單排玩的時間。 */
  lastAt: string;
  /**
   * 跟著學（綠框，使用者 2026-11-09，ADR-294）：本屆同一路別人才剛拿出這隻冷門英雄打贏（本屆同一路被選 ≤ 2 次，
   * 贏的那場在 14 天內），他馬上在單排練。重點是猜到版本外驚奇角色的樂趣；只看勝負，不看 K/D/A。
   */
  follow: { handle: string; at: string; won: boolean | null } | null;
  /**
   * 本屆賽事所有隊伍都沒用過＝全新奇招（金框，使用者 2026-11-09，ADR-291）。
   * 和預測候選的金框（本賽事只有他用過）意思不同：提示列都是他職業英雄池外的英雄，不會是「只有他用過」。
   * 找不到目前賽事時為 false，不把每隻都標成金框。
   */
  unseen: boolean;
}

/** 不在版本的絕活（ADR-294）：選手生涯拿手、這個賽事幾乎沒人選、近期還拿出來過且表現好。 */
export interface SignatureHint {
  championId: string;
  playerId: string;
  handle: string;
  role: Role;
  /** 近 3 年同位置職業賽場數與勝場。 */
  games: number;
  wins: number;
  /** 佔他近 3 年同位置場數的比例（排序用：越高越像他的招牌）。 */
  share: number;
  /** 他最近一次用這隻的時間、賽事、勝負與 K/D/A。 */
  last: {
    at: string;
    competition: string | null;
    won: boolean | null;
    kda: [number, number, number] | null;
  };
  /** 本屆同一路被別人選的次數（0 或 1）。 */
  othersInEvent: number;
  /** 近 14 天本位置單排也在練的場數（0＝沒練）。 */
  soloq: number;
}

/** 絕活與新招的門檻（ADR-294）。 */
const CAREER_DAYS = 3 * 365;
const SIGNATURE_MIN_GAMES = 8;
const SIGNATURE_MIN_WR = 0.55;
const SIGNATURE_RECENT_DAYS = 270;
const SIGNATURE_MAX_OTHERS = 1;
/** 新招：近 3 年同位置職業賽少於這個場數。 */
const POCKET_MAX_CAREER = 3;
/** 跟著學：本屆同一路被別人選不超過幾次才算冷門（多了就是版本內，不算驚奇）。 */
const FOLLOW_MAX_EVENT = 2;

export interface FeatureContext {
  phase: Phase;
  acting: readonly PlayerUsage[];
  opposing: readonly PlayerUsage[];
  actingPicks: readonly string[];
  opposingPicks: readonly string[];
  unavailable: ReadonlySet<string>;
  actingTeam: string | null;
  opposingTeam: string | null;
  before: number;
}

export class DraftPredictor {
  private readonly picks: PickRow[];
  private readonly bans: BanRow[];
  private readonly pairs: PairRow[];
  private readonly locks: LockRow[] = [];
  private readonly picksByPlayer = new Map<string, PickRow[]>();
  private readonly picksByTeam = new Map<string, PickRow[]>();
  private readonly bansByTeam = new Map<string, BanRow[]>();
  private readonly bansByGame = new Map<string, BanRow[]>();
  private readonly dayCache = new Map<number, ReturnType<DraftPredictor["buildDay"]>>();
  private readonly memo = new Map<string, unknown>();
  /** 選手 → 單排場次（時間排序）；只有核對過本機選手的帳號（ADR-285）。 */
  private readonly soloq = new Map<string, SoloqRow[]>();

  constructor(picks: PickRow[], bans: BanRow[], soloq: SoloqRow[] = []) {
    for (const r of soloq.sort((a, b) => a.at - b.at)) {
      const list = this.soloq.get(r.playerId) ?? [];
      list.push(r);
      this.soloq.set(r.playerId, list);
    }
    this.picks = picks.sort((a, b) => a.at - b.at);
    this.bans = bans.sort((a, b) => a.at - b.at);
    const byGameRole = new Map<string, PickRow[]>();
    for (const p of this.picks) {
      for (const [map, key] of [
        [this.picksByPlayer, p.playerId],
        [this.picksByTeam, p.teamId],
      ] as const) {
        const list = map.get(key) ?? [];
        list.push(p);
        map.set(key, list);
      }
      const k = `${p.gameId}|${p.role}`;
      byGameRole.set(k, [...(byGameRole.get(k) ?? []), p]);
    }
    for (const b of this.bans) {
      const list = this.bansByTeam.get(b.teamId) ?? [];
      list.push(b);
      this.bansByTeam.set(b.teamId, list);
      const inGame = this.bansByGame.get(b.gameId) ?? [];
      inGame.push(b);
      this.bansByGame.set(b.gameId, inGame);
    }
    this.pairs = [];
    for (const list of byGameRole.values()) {
      if (list.length !== 2 || list[0].teamId === list[1].teamId || list[0].won === null) continue;
      const [x, y] = list;
      this.pairs.push({ role: x.role, a: x.championId, b: y.championId, won: !!x.won, at: x.at });
      this.pairs.push({ role: y.role, a: y.championId, b: x.championId, won: !!y.won, at: y.at });
    }
    this.pairs.sort((a, b) => a.at - b.at);
    // Fearless 鎖定（使用者 2026-11-08：比賽 BP 統計一律用無懼選角條件）：同系列前面的局選過的英雄，
    // 在後面的局也算「出場」。整個系列有同一隻英雄被選兩次就不是 Fearless，不算鎖定。
    const bySeries = new Map<
      string,
      Map<number, { gameId: string; at: number; picks: string[] }>
    >();
    for (const p of this.picks) {
      if (p.seriesId === undefined || p.ordinal === undefined) continue;
      const games = bySeries.get(p.seriesId) ?? new Map();
      const g = games.get(p.ordinal) ?? { gameId: p.gameId, at: p.at, picks: [] };
      g.picks.push(p.championId);
      games.set(p.ordinal, g);
      bySeries.set(p.seriesId, games);
    }
    for (const games of bySeries.values()) {
      const ordered = [...games.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
      const all = ordered.flatMap((g) => g.picks);
      if (ordered.length < 2 || new Set(all).size !== all.length) continue;
      const used: string[] = [];
      for (const g of ordered) {
        if (used.length > 0) this.locks.push({ gameId: g.gameId, champions: [...used], at: g.at });
        used.push(...g.picks);
      }
    }
    this.locks.sort((a, b) => a.at - b.at);
  }

  static load(db: Database.Database): DraftPredictor {
    const picks = (
      db
        .prepare(
          `SELECT gp.game_id, gp.player_id, p.handle, gp.team_id, gp.role, gp.champion_id,
             s.scheduled_at, g.winner_team_id, g.status, g.series_id, g.ordinal, s.competition_id,
             gp.kills, gp.deaths, gp.assists
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
           JOIN player p ON p.id = gp.player_id
           WHERE gp.champion_id IS NOT NULL AND gp.role IN ('top','jungle','mid','bot','support')`,
        )
        .all() as Array<Record<string, string | null>>
    ).map((r) => ({
      gameId: r.game_id!,
      playerId: r.player_id!,
      handle: r.handle!,
      teamId: r.team_id!,
      role: r.role as Role,
      championId: r.champion_id!,
      won: r.status === "completed" && r.winner_team_id ? r.winner_team_id === r.team_id : null,
      at: Date.parse(r.scheduled_at!),
      seriesId: r.series_id!,
      ordinal: Number(r.ordinal),
      competitionId: r.competition_id
        ? `${r.competition_id}|${r.scheduled_at!.slice(0, 4)}`
        : undefined,
      kda:
        r.kills !== null && r.deaths !== null && r.assists !== null
          ? ([Number(r.kills), Number(r.deaths), Number(r.assists)] as [number, number, number])
          : undefined,
    }));
    const bans = (
      db
        .prepare(
          `SELECT t.game_id, t.team_id, t.bans_json, s.scheduled_at
           FROM game_team_stat t JOIN game g ON g.id = t.game_id JOIN series s ON s.id = g.series_id
           WHERE t.bans_json != '[]'`,
        )
        .all() as Array<Record<string, string>>
    ).map((r) => ({
      gameId: r.game_id,
      teamId: r.team_id,
      bans: JSON.parse(r.bans_json) as string[],
      at: Date.parse(r.scheduled_at),
    }));
    // 單排練習（ADR-285）：設 DRAFT_SOLOQ=off 可整個關掉（前後比較用）。補位的場次不算，所以要有位置。
    const soloq =
      process.env.DRAFT_SOLOQ === "off"
        ? []
        : (
            db
              .prepare(
                `SELECT a.player_id, s.champion_id, s.position, s.game_start
                 FROM pro_soloq_game s JOIN pro_soloq_account a ON a.puuid = s.puuid
                 WHERE a.player_id IS NOT NULL AND s.position IN ('TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY')`,
              )
              .all() as Array<Record<string, string>>
          ).map((r) => ({
            playerId: r.player_id,
            championId: r.champion_id,
            role: SOLOQ_ROLE[r.position],
            at: Date.parse(r.game_start),
          }));
    return new DraftPredictor(picks, bans, soloq);
  }

  /**
   * 選手開賽前 SOLOQ_DAYS 天、在自己職業位置上的單排英雄佔比（ADR-285）。
   * 補位場次不算（使用者 2026-11-09：中路選手補打野玩的雷葛爾不是中路的練習），分母也只用本位置的場次。
   */
  soloqPractice(playerId: string, role: Role, before: number): Map<string, number> {
    const d = DraftPredictor.dayOf(before);
    return this.cached(`sq|${playerId}|${role}|${d}`, () => {
      const games = this.soloqGames(playerId, role, before);
      let n = 0;
      for (const g of games.values()) n += g.games;
      return new Map([...games].map(([id, g]) => [id, g.games / n]));
    });
  }

  /** 本位置單排（開賽前 SOLOQ_DAYS 天）每隻英雄的場數與最後一次時間。 */
  private soloqGames(playerId: string, role: Role, before: number) {
    const d = DraftPredictor.dayOf(before);
    return this.cached(`sqg|${playerId}|${role}|${d}`, () => {
      const rows = this.soloq.get(playerId) ?? [];
      const out = new Map<string, { games: number; last: number }>();
      for (let i = lowerBound(rows, d - SOLOQ_DAYS * DAY); i < lowerBound(rows, d); i++) {
        if (rows[i].role !== role) continue;
        const g = out.get(rows[i].championId) ?? { games: 0, last: 0 };
        g.games++;
        g.last = Math.max(g.last, rows[i].at);
        out.set(rows[i].championId, g);
      }
      return out;
    });
  }

  /**
   * 目前賽事每隻英雄被哪些選手用過（ADR-287、291）；找不到目前賽事時為 null。
   * 目前賽事＝雙方隊伍在這個時間點之前最近一局的賽事（聯賽＋年份）。
   */
  private competitionUsers(ctx: FeatureContext): Map<string, Set<string>> | null {
    const rows = this.competitionPicks(ctx);
    if (!rows) return null;
    const d = DraftPredictor.dayOf(ctx.before);
    return this.cached(`users|${this.currentCompetition(ctx)}|${d}`, () => {
      const users = new Map<string, Set<string>>();
      for (const r of rows)
        users.set(r.championId, (users.get(r.championId) ?? new Set()).add(r.playerId));
      return users;
    });
  }

  /** 目前賽事（聯賽＋年份）：雙方隊伍在這天之前最近一局的賽事；都沒有時為 null。 */
  private currentCompetition(ctx: FeatureContext): string | null {
    const d = DraftPredictor.dayOf(ctx.before);
    let latest: PickRow | null = null;
    for (const team of [ctx.actingTeam, ctx.opposingTeam]) {
      if (!team) continue;
      const rows = this.picksByTeam.get(team) ?? [];
      const last = rows[lowerBound(rows, d) - 1];
      if (last && (!latest || last.at > latest.at)) latest = last;
    }
    return latest?.competitionId ?? null;
  }

  /** 目前賽事在這天之前的所有選用（時間排序）；找不到賽事時為 null。 */
  private competitionPicks(ctx: FeatureContext): PickRow[] | null {
    const comp = this.currentCompetition(ctx);
    if (!comp) return null;
    const d = DraftPredictor.dayOf(ctx.before);
    return this.cached(`comp|${comp}|${d}`, () => {
      const out: PickRow[] = [];
      for (let i = 0; i < lowerBound(this.picks, d); i++)
        if (this.picks[i].competitionId === comp) out.push(this.picks[i]);
      return out;
    });
  }

  /** 目前賽事「只有一位選手用過」的英雄 → 選手 ID（預測候選的金框）。 */
  private competitionOwners(ctx: FeatureContext): Map<string, string> {
    const out = new Map<string, string>();
    for (const [id, set] of this.competitionUsers(ctx) ?? [])
      if (set.size === 1) out.set(id, [...set][0]);
    return out;
  }

  /**
   * 奇招提示（使用者 2026-11-09，ADR-286）：選手開賽前 SOLOQ_DAYS 天在本位置單排練、職業英雄池（近一年）沒有的英雄。
   * 賽前準備或看到別隊用得好跟著學都會先在單排出現，所以另外列出、不混進機率。
   * 選用看己方還沒選的位置、禁用看對手；同期職業賽有人用過的標出來（可能是跟著學）。每人最多 3 隻、依場數排序。
   */
  practiceHints(ctx: FeatureContext, perPlayer = 3): PracticeHint[] {
    const players = ctx.phase === "pick" ? ctx.acting : ctx.opposing;
    const open = this.openRoles(ctx);
    const d = DraftPredictor.dayOf(ctx.before);
    const users = this.competitionUsers(ctx);
    // 跟著學：本屆同一路別人用過這隻的場次；冷門（≤ FOLLOW_MAX_EVENT 次）而且最近 14 天內才有人拿出來。
    const event = this.competitionPicks(ctx) ?? [];
    const out: PracticeHint[] = [];
    for (const p of players) {
      if (!p.playerId || !open.has(p.role)) continue;
      const career = this.careerByChampion(p.playerId, p.role, ctx.before);
      const list = [...this.soloqGames(p.playerId, p.role, ctx.before)]
        // 只玩過 1 場多半是隨手玩；近 3 年職業賽用過 3 場以上的是拿手英雄，交給絕活列與主預測（ADR-294）。
        .filter(
          ([id, g]) =>
            g.games >= 2 &&
            (career.get(id)?.games ?? 0) < POCKET_MAX_CAREER &&
            !ctx.unavailable.has(id),
        )
        .sort((a, b) => b[1].games - a[1].games || b[1].last - a[1].last)
        .slice(0, perPlayer);
      for (const [championId, g] of list) {
        const byOthers = event.filter(
          (r) => r.championId === championId && r.role === p.role && r.playerId !== p.playerId,
        );
        // 冷門（本屆同一路別人選 ≤ 2 次）、14 天內才拿出來、而且那一場打贏：
        // 大賽會繼續拿出來的冷門英雄，通常是上次打出好結果（使用者 2026-11-09）；只看勝負，不看 K/D/A。
        const latestWin = byOthers.filter((r) => r.won === true).at(-1);
        const fresh =
          latestWin && byOthers.length <= FOLLOW_MAX_EVENT && latestWin.at >= d - SOLOQ_DAYS * DAY
            ? latestWin
            : null;
        out.push({
          championId,
          playerId: p.playerId,
          handle: p.handle,
          role: p.role,
          games: g.games,
          lastAt: new Date(g.last).toISOString(),
          follow: fresh
            ? { handle: fresh.handle, at: new Date(fresh.at).toISOString(), won: fresh.won }
            : null,
          unseen: users !== null && !users.has(championId),
        });
      }
    }
    return out;
  }

  /**
   * 不在版本的絕活（使用者 2026-11-09，ADR-294）：版本主流在幾隻之間輪替時，某位選手有大家都知道的絕活，
   * 不在版本所以沒人選，但他近期才拿出來而且表現好，看到他就會想到他可能選。
   * 條件：近 3 年同位置 ≥ 8 場、勝率 ≥ 55%、270 天內用過、本屆同一路被別人選 ≤ 1 次、他本屆自己還沒拿出來。
   * 單排近期也在練的排前面，其餘依佔他場數的比例；每人最多 perPlayer 隻。
   */
  signatureHints(ctx: FeatureContext, perPlayer = 2): SignatureHint[] {
    const players = ctx.phase === "pick" ? ctx.acting : ctx.opposing;
    const open = this.openRoles(ctx);
    const d = DraftPredictor.dayOf(ctx.before);
    const event = this.competitionPicks(ctx);
    const out: SignatureHint[] = [];
    for (const p of players) {
      if (!p.playerId || !open.has(p.role)) continue;
      const career = this.careerByChampion(p.playerId, p.role, ctx.before);
      let total = 0;
      for (const c of career.values()) total += c.games;
      const practice = this.soloqGames(p.playerId, p.role, ctx.before);
      const list = [...career]
        .filter(([id, c]) => {
          if (ctx.unavailable.has(id)) return false;
          if (c.games < SIGNATURE_MIN_GAMES || c.wins / c.games < SIGNATURE_MIN_WR) return false;
          if (c.last.at < d - SIGNATURE_RECENT_DAYS * DAY) return false;
          // 找不到目前賽事時無法判斷「不在版本」，不列。
          if (!event) return false;
          // 他本屆自己已經拿出來過：大家都看到了，不算驚奇，交給主預測的英雄池。
          if (event.some((r) => r.championId === id && r.playerId === p.playerId)) return false;
          const others = event.filter(
            (r) => r.championId === id && r.role === p.role && r.playerId !== p.playerId,
          ).length;
          return others <= SIGNATURE_MAX_OTHERS;
        })
        .map(([id, c]) => ({ id, c, soloq: practice.get(id)?.games ?? 0 }))
        .sort((a, b) => (b.soloq > 0 ? 1 : 0) - (a.soloq > 0 ? 1 : 0) || b.c.games - a.c.games)
        .slice(0, perPlayer);
      for (const { id, c, soloq } of list)
        out.push({
          championId: id,
          playerId: p.playerId,
          handle: p.handle,
          role: p.role,
          games: c.games,
          wins: c.wins,
          share: total > 0 ? c.games / total : 0,
          last: {
            at: new Date(c.last.at).toISOString(),
            competition: c.last.competitionId ?? null,
            won: c.last.won,
            kda: c.last.kda ?? null,
          },
          othersInEvent: event!.filter(
            (r) => r.championId === id && r.role === p.role && r.playerId !== p.playerId,
          ).length,
          soloq,
        });
    }
    return out;
  }

  /** 選手近 3 年同位置職業賽：英雄 → 場數、勝場、最近一場。 */
  private careerByChampion(playerId: string, role: Role, before: number) {
    const d = DraftPredictor.dayOf(before);
    return this.cached(`career|${playerId}|${role}|${d}`, () => {
      const rows = this.picksByPlayer.get(playerId) ?? [];
      const out = new Map<string, { games: number; wins: number; last: PickRow }>();
      for (let i = lowerBound(rows, d - CAREER_DAYS * DAY); i < lowerBound(rows, d); i++) {
        const r = rows[i];
        if (r.role !== role) continue;
        const c = out.get(r.championId) ?? { games: 0, wins: 0, last: r };
        c.games++;
        if (r.won) c.wins++;
        c.last = r;
        out.set(r.championId, c);
      }
      return out;
    });
  }

  /** 還沒選的位置（選用看本隊、禁用看對手）：和機率因素同一套推算（已選英雄依版本位置分配）。 */
  private openRoles(ctx: FeatureContext): Set<Role> {
    const { meta } = this.day(ctx.before);
    const filled = assignRoles(ctx.phase === "pick" ? ctx.actingPicks : ctx.opposingPicks, meta);
    return new Set(ROLES.filter((r) => ![...filled.values()].includes(r)));
  }

  /** 預測時間點的「當天開始」：同一天的資料都不用，也讓快取以天為單位。 */
  static dayOf(at: number) {
    return Math.floor(at / DAY) * DAY;
  }

  private cached<T>(key: string, make: () => T): T {
    if (!this.memo.has(key)) {
      if (this.memo.size > 20_000) this.memo.clear();
      this.memo.set(key, make());
    }
    return this.memo.get(key) as T;
  }

  /** 某天之前的全域統計：版本熱門、勝率、位置比例、同位置對戰。 */
  private buildDay(before: number) {
    const meta = new Map<string, MetaStat>();
    const present = new Map<string, Set<string>>();
    const games = new Set<string>();
    const wr = new Map<string, { g: number; w: number }>();
    const roleCounts = new Map<string, Map<Role, number>>();
    const to = lowerBound(this.picks, before);
    for (let i = lowerBound(this.picks, before - ROLE_DAYS * DAY); i < to; i++) {
      const p = this.picks[i];
      const rc = roleCounts.get(p.championId) ?? new Map<Role, number>();
      rc.set(p.role, (rc.get(p.role) ?? 0) + 1);
      roleCounts.set(p.championId, rc);
      if (p.at >= before - WINRATE_DAYS * DAY && p.won !== null) {
        const s = wr.get(p.championId) ?? { g: 0, w: 0 };
        s.g++;
        if (p.won) s.w++;
        wr.set(p.championId, s);
      }
      if (p.at < before - META_DAYS * DAY) continue;
      games.add(p.gameId);
      present.set(p.championId, (present.get(p.championId) ?? new Set()).add(p.gameId));
    }
    for (
      let i = lowerBound(this.bans, before - META_DAYS * DAY);
      i < lowerBound(this.bans, before);
      i++
    ) {
      const b = this.bans[i];
      games.add(b.gameId);
      for (const id of b.bans) present.set(id, (present.get(id) ?? new Set()).add(b.gameId));
    }
    const locked = new Map<string, number>();
    for (
      let i = lowerBound(this.locks, before - META_DAYS * DAY);
      i < lowerBound(this.locks, before);
      i++
    ) {
      // 被鎖定的局這隻英雄根本不能選：fearlessPresence 從它的分母扣掉＝「可選的局裡被選或被禁的比例」。
      // 不把鎖定算成出場：預測時鎖定的英雄已排除在候選外，算進去會高估（2026-11-08 重訓實測三階段都變差或持平）。
      const l = this.locks[i];
      for (const id of l.champions) locked.set(id, (locked.get(id) ?? 0) + 1);
    }
    for (const id of new Set([...roleCounts.keys(), ...present.keys()])) {
      const rc = roleCounts.get(id);
      const total = rc ? [...rc.values()].reduce((a, b) => a + b, 0) : 0;
      const roles: MetaStat["roles"] = {};
      for (const r of ROLES) if (rc?.get(r)) roles[r] = rc.get(r)! / total;
      const n = present.get(id)?.size ?? 0;
      const available = games.size - (locked.get(id) ?? 0);
      meta.set(id, {
        presence: games.size ? n / games.size : 0,
        fearlessPresence: available > 0 ? Math.min(1, n / available) : 0,
        roles,
      });
    }
    const matchups = new Map<string, { g: number; w: number }>();
    for (
      let i = lowerBound(this.pairs, before - MATCHUP_DAYS * DAY);
      i < lowerBound(this.pairs, before);
      i++
    ) {
      const p = this.pairs[i];
      const k = `${p.role}|${p.a}|${p.b}`;
      const s = matchups.get(k) ?? { g: 0, w: 0 };
      s.g++;
      if (p.won) s.w++;
      matchups.set(k, s);
    }
    // 英雄共同出現：同隊（搭配）與對隊（回應）。lift＝實際次數 ÷ 隨機預期，看得出「選了 A 之後更常選 B」。
    const teamGames = new Map<string, string[]>();
    for (let i = lowerBound(this.picks, before - PAIR_DAYS * DAY); i < to; i++) {
      const p = this.picks[i];
      const k = `${p.gameId}|${p.teamId}`;
      const list = teamGames.get(k);
      if (list) list.push(p.championId);
      else teamGames.set(k, [p.championId]);
    }
    const seen = new Map<string, number>();
    const ally = new Map<string, number>();
    const enemy = new Map<string, number>();
    const byGame = new Map<string, string[][]>();
    for (const [k, list] of teamGames) {
      const g = k.slice(0, k.lastIndexOf("|"));
      byGame.set(g, [...(byGame.get(g) ?? []), list]);
      for (const c of list) seen.set(c, (seen.get(c) ?? 0) + 1);
      for (let a = 0; a < list.length; a++)
        for (let b = a + 1; b < list.length; b++) {
          const key = list[a] < list[b] ? `${list[a]}|${list[b]}` : `${list[b]}|${list[a]}`;
          ally.set(key, (ally.get(key) ?? 0) + 1);
        }
    }
    for (const sides of byGame.values()) {
      if (sides.length !== 2) continue;
      for (const x of sides[0])
        for (const y of sides[1]) {
          const key = x < y ? `${x}|${y}` : `${y}|${x}`;
          enemy.set(key, (enemy.get(key) ?? 0) + 1);
        }
    }
    const pairs = { seen, ally, enemy, total: teamGames.size };
    return { meta, games: games.size, wr, matchups, pairs };
  }

  day(before: number) {
    const d = DraftPredictor.dayOf(before);
    let v = this.dayCache.get(d);
    if (!v) {
      if (this.dayCache.size > 400) this.dayCache.clear();
      v = this.buildDay(d);
      this.dayCache.set(d, v);
    }
    return v;
  }

  /** 選手近一年的英雄池（越近權重越高）；位置取近期最常打的位置。 */
  usage(playerId: string, before: number, role?: Role): PlayerUsage | null {
    const d = DraftPredictor.dayOf(before);
    const base = this.cached(`u|${playerId}|${d}`, () => {
      const rows = this.picksByPlayer.get(playerId) ?? [];
      const from = lowerBound(rows, d - POOL_DAYS * DAY);
      const to = lowerBound(rows, d);
      if (to <= from) return null;
      const champions = new Map<string, number>();
      const roles = new Map<Role, number>();
      for (let i = from; i < to; i++) {
        const w = 0.5 ** ((d - rows[i].at) / DAY / POOL_HALF_LIFE);
        champions.set(rows[i].championId, (champions.get(rows[i].championId) ?? 0) + w);
        roles.set(rows[i].role, (roles.get(rows[i].role) ?? 0) + w);
      }
      const mainRole = [...roles.entries()].sort((a, b) => b[1] - a[1])[0][0];
      return { playerId, handle: rows[to - 1].handle, role: mainRole, champions };
    });
    return base ? { ...base, role: role ?? base.role } : null;
  }

  /** 隊伍習慣：禁用看同一輪（前 3 禁／後 2 禁），選用看隊伍選過的英雄；越近權重越高。 */
  teamHabit(teamId: string, phase: Phase, before: number): Map<string, number> {
    const d = DraftPredictor.dayOf(before);
    return this.cached(`h|${teamId}|${phase}|${d}`, () => {
      const out = new Map<string, number>();
      const weight = (at: number) => 0.5 ** ((d - at) / DAY / HABIT_HALF_LIFE);
      if (phase === "pick") {
        const rows = this.picksByTeam.get(teamId) ?? [];
        for (let i = lowerBound(rows, d - HABIT_DAYS * DAY); i < lowerBound(rows, d); i++)
          out.set(rows[i].championId, (out.get(rows[i].championId) ?? 0) + weight(rows[i].at));
        return out;
      }
      const rows = this.bansByTeam.get(teamId) ?? [];
      for (let i = lowerBound(rows, d - HABIT_DAYS * DAY); i < lowerBound(rows, d); i++)
        rows[i].bans.forEach((id, idx) => {
          if ((idx < 3 ? "ban1" : "ban2") === phase)
            out.set(id, (out.get(id) ?? 0) + weight(rows[i].at));
        });
      return out;
    });
  }

  /**
   * 隊伍的固定組合（使用者 2026-11-07：某隊選了 A 就很常配 B）：這支隊近期每局同時選過的英雄對，越近權重越高。
   * 只看當天之前的比賽，回測不會偷看結果。
   */
  teamCombos(teamId: string, before: number) {
    const d = DraftPredictor.dayOf(before);
    return this.cached(`c|${teamId}|${d}`, () => {
      const rows = this.picksByTeam.get(teamId) ?? [];
      const byGame = new Map<string, { w: number; champions: string[] }>();
      for (let i = lowerBound(rows, d - HABIT_DAYS * DAY); i < lowerBound(rows, d); i++) {
        const g = byGame.get(rows[i].gameId) ?? {
          w: 0.5 ** ((d - rows[i].at) / DAY / HABIT_HALF_LIFE),
          champions: [],
        };
        g.champions.push(rows[i].championId);
        byGame.set(rows[i].gameId, g);
      }
      const games = new Map<string, number>();
      const together = new Map<string, number>();
      for (const { w, champions } of byGame.values())
        for (const a of champions) {
          games.set(a, (games.get(a) ?? 0) + w);
          for (const b of champions)
            if (a !== b) together.set(`${a}|${b}`, (together.get(`${a}|${b}`) ?? 0) + w);
        }
      return { games, together };
    });
  }

  /** 每隻可選英雄的因素分數（順序同 FEATURES）與相關選手。 */
  features(
    ctx: FeatureContext,
  ): Array<{ championId: string; x: number[]; player: string | null; targets: string[] }> {
    const { meta, wr, matchups, pairs } = this.day(ctx.before);
    /** 候選英雄和一組已選英雄的平均 lift（取對數）；沒有已選英雄為 0。 */
    /** 和已選英雄中搭配最強的一組的 lift（平均會把一組很強的組合沖淡）；沒有已選英雄為 0。 */
    const bestLift = (id: string, others: readonly string[]) => {
      if (others.length === 0 || pairs.total === 0) return 0;
      let best = -Infinity;
      for (const o of others) {
        const key = id < o ? `${id}|${o}` : `${o}|${id}`;
        const expected = ((pairs.seen.get(id) ?? 0) * (pairs.seen.get(o) ?? 0)) / pairs.total;
        best = Math.max(best, Math.log(((pairs.ally.get(key) ?? 0) + 1) / (expected + 1)));
      }
      return best;
    };
    const lift = (id: string, others: readonly string[], table: ReadonlyMap<string, number>) => {
      if (others.length === 0 || pairs.total === 0) return 0;
      let sum = 0;
      for (const o of others) {
        const key = id < o ? `${id}|${o}` : `${o}|${id}`;
        const expected = ((pairs.seen.get(id) ?? 0) * (pairs.seen.get(o) ?? 0)) / pairs.total;
        sum += Math.log(((table.get(key) ?? 0) + 1) / (expected + 1));
      }
      return sum / others.length;
    };
    /**
     * 固定組合：選了已選英雄後，這支隊有多常配這隻，取已選英雄中最強的一組（平均會把一組很強的組合沖淡）。
     * 分母加上先驗 COMBO_PRIOR，只同時選過一兩次的不會被當成固定組合；還沒選英雄時所有候選同值，不影響機率。
     */
    const combo = (id: string, teamId: string | null, others: readonly string[]) => {
      let best = 0;
      if (teamId) {
        const { games, together } = this.teamCombos(teamId, ctx.before);
        for (const o of others)
          best = Math.max(
            best,
            (together.get(`${o}|${id}`) ?? 0) / ((games.get(o) ?? 0) + COMBO_PRIOR),
          );
      }
      return Math.log(best + 0.02);
    };
    const habit = ctx.actingTeam
      ? this.teamHabit(ctx.actingTeam, ctx.phase, ctx.before)
      : new Map();
    const habitMax = Math.max(1e-9, ...habit.values());
    const actingRoles = assignRoles(ctx.actingPicks, meta);
    const opposingRoles = assignRoles(ctx.opposingPicks, meta);
    const actingOpen = ROLES.filter((r) => ![...actingRoles.values()].includes(r));
    const opposingOpen = ROLES.filter((r) => ![...opposingRoles.values()].includes(r));
    const champAt = (roles: Map<string, Role>, role: Role) =>
      [...roles.entries()].find(([, r]) => r === role)?.[0] ?? null;
    const tops = new Map<PlayerUsage, number>();
    const topOf = (p: PlayerUsage) => {
      let top = tops.get(p);
      if (top === undefined) {
        top = 0;
        for (const [id, w] of p.champions) if (w > top && !ctx.unavailable.has(id)) top = w;
        tops.set(p, top);
      }
      return top;
    };
    const share = (p: PlayerUsage, id: string) => {
      const top = topOf(p);
      return top > 0 ? (p.champions.get(id) ?? 0) / top : 0;
    };
    const related = (players: readonly PlayerUsage[], open: readonly Role[], id: string) =>
      players
        .filter((p) => open.includes(p.role))
        .map((p) => ({ handle: p.handle, s: share(p, id) }))
        .filter((x) => x.s >= TARGET_SHARE)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.handle);
    const bestPool = (players: readonly PlayerUsage[], open: readonly Role[], id: string) => {
      let best = 0;
      let who: string | null = null;
      for (const p of players) {
        if (!open.includes(p.role)) continue;
        const s = share(p, id);
        if (s > best) {
          best = s;
          who = p.handle;
        }
      }
      return { best, who };
    };
    // 選手在還能選的英雄裡佔幾成，取對數（ADR-121）：拿手英雄被禁或被選走後，他其他英雄的份額會上升，
    // 別路選手不受影響。機率模型本身只會讓所有候選等比例放大，做不到這點。
    const poolSum = new Map<PlayerUsage, number>();
    const sumOf = (p: PlayerUsage) => {
      let v = poolSum.get(p);
      if (v === undefined) {
        v = 0;
        for (const [id, w] of p.champions) if (!ctx.unavailable.has(id)) v += w;
        poolSum.set(p, v);
      }
      return v;
    };
    const logPool = (players: readonly PlayerUsage[], open: readonly Role[], id: string) => {
      let best = 0;
      for (const p of players) {
        if (!open.includes(p.role)) continue;
        const sum = sumOf(p);
        if (sum > 0) best = Math.max(best, (p.champions.get(id) ?? 0) / sum);
      }
      return Math.log(best + 0.01);
    };
    const advantage = (role: Role, a: string, b: string | null) => {
      if (!b) return 0;
      const s = matchups.get(`${role}|${a}|${b}`);
      return s ? shrunk(s.w, s.g, 3) : 0;
    };

    // 候選：近 21 天有禁選、在任一方選手英雄池或隊伍習慣裡的英雄；其餘英雄機率視為 0（擬合與預測一致）。
    const ids = new Set<string>();
    for (const [id, m] of meta) if (m.presence > 0) ids.add(id);
    for (const p of [...ctx.acting, ...ctx.opposing])
      for (const id of p.champions.keys()) ids.add(id);
    for (const id of habit.keys()) ids.add(id);
    // 單排本位置練過的英雄也是候選（ADR-285）：奇招常常職業賽沒用過、版本也不熱門，不加就永遠是 0。
    const practice = (players: readonly PlayerUsage[], open: readonly Role[]) =>
      players
        .filter((p) => p.playerId && open.includes(p.role))
        .map((p) => this.soloqPractice(p.playerId!, p.role, ctx.before));
    const actingPractice = practice(ctx.acting, actingOpen);
    const opposingPractice = practice(ctx.opposing, opposingOpen);
    for (const m of [...actingPractice, ...opposingPractice])
      for (const id of m.keys()) ids.add(id);
    for (const id of ctx.unavailable) ids.delete(id);
    const bestPractice = (list: ReadonlyArray<Map<string, number>>, id: string) =>
      Math.max(0, ...list.map((m) => m.get(id) ?? 0));

    return [...ids].map((id) => {
      const m = meta.get(id);
      const w = wr.get(id);
      const own = bestPool(ctx.acting, actingOpen, id);
      const opp = bestPool(ctx.opposing, opposingOpen, id);
      // 位置需求：英雄能打本隊（選用）／對手（禁用）還沒選的位置的程度。
      const open = ctx.phase === "pick" ? actingOpen : opposingOpen;
      const fitRole = open.reduce<Role | null>(
        (best, r) => ((m?.roles[r] ?? 0) > (best ? (m?.roles[best] ?? 0) : 0) ? r : best),
        null,
      );
      const roleFit = fitRole ? (m?.roles[fitRole] ?? 0) : 0;
      // 克制：選用＝這隻對上對手同位置已選英雄的勝率差；禁用＝這隻（對手可能選）對上我方同位置已選英雄的勝率差。
      const counter = fitRole
        ? ctx.phase === "pick"
          ? advantage(fitRole, id, champAt(opposingRoles, fitRole))
          : advantage(fitRole, id, champAt(actingRoles, fitRole))
        : 0;
      const x: Record<FeatureName, number> = {
        // 選用用 Fearless 可選局比例，禁用用一般禁選率（2026-11-08 重訓各自較準）。
        meta: Math.log(
          ((ctx.phase === "pick" ? m?.fearlessPresence : undefined) ?? m?.presence ?? 0) + 0.01,
        ),
        winRate: w ? shrunk(w.w, w.g, 5) : 0,
        teamHabit: Math.log1p(((habit.get(id) ?? 0) / habitMax) * 10),
        ownPool: logPool(ctx.acting, actingOpen, id),
        oppPool: logPool(ctx.opposing, opposingOpen, id),
        roleFit: Math.log(roleFit + 0.02),
        counter,
        // 選用：這隻搭不搭自家已選、會不會拿來回應對手已選。禁用是搶對手可能要的，所以兩邊反過來看。
        synergy:
          ctx.phase === "pick"
            ? lift(id, ctx.actingPicks, pairs.ally)
            : lift(id, ctx.opposingPicks, pairs.ally),
        response:
          ctx.phase === "pick"
            ? lift(id, ctx.opposingPicks, pairs.enemy)
            : lift(id, ctx.actingPicks, pairs.enemy),
        // 選用看自家的固定組合；禁用是搶對手要配的那一隻，看對手的。
        teamCombo:
          ctx.phase === "pick"
            ? combo(id, ctx.actingTeam, ctx.actingPicks)
            : combo(id, ctx.opposingTeam, ctx.opposingPicks),
        comboBest:
          ctx.phase === "pick" ? bestLift(id, ctx.actingPicks) : bestLift(id, ctx.opposingPicks),
        // 選用看自家還沒選的位置、禁用看對手的；沒單排資料或沒練過都是 0，不會倒扣。
        soloq: Math.log1p(
          bestPractice(ctx.phase === "pick" ? actingPractice : opposingPractice, id) * 20,
        ),
      };
      return {
        championId: id,
        x: FEATURES.map((f) => x[f]),
        player: ctx.phase === "pick" ? own.who : opp.who,
        targets:
          ctx.phase === "pick"
            ? related(ctx.acting, actingOpen, id)
            : related(ctx.opposing, opposingOpen, id),
      };
    });
  }

  /** 由 BP 狀態算出下一手的階段與因素。 */
  context(options: {
    state: DraftState;
    players: Record<DraftSide, ReadonlyArray<{ playerId: string; role?: Role }>>;
    teams: Record<DraftSide, string | null>;
    before: number;
    unavailable?: readonly string[];
  }): { next: NextAction; ctx: FeatureContext } | null {
    const next = nextAction(options.state);
    if (!next) return null;
    const { state, before } = options;
    const other: DraftSide = next.side === "blue" ? "red" : "blue";
    const usageOf = (side: DraftSide) =>
      options.players[side]
        .map((p) => this.usage(p.playerId, before, p.role))
        .filter((u): u is PlayerUsage => u !== null);
    const phase: Phase = next.type === "pick" ? "pick" : next.seq <= 6 ? "ban1" : "ban2";
    return {
      next,
      ctx: {
        phase,
        acting: usageOf(next.side),
        opposing: usageOf(other),
        actingPicks: state[next.side].picks,
        opposingPicks: state[other].picks,
        unavailable: new Set([
          ...state.blue.bans,
          ...state.blue.picks,
          ...state.red.bans,
          ...state.red.picks,
          ...(options.unavailable ?? []),
        ]),
        actingTeam: options.teams[next.side],
        opposingTeam: options.teams[other],
        before,
      },
    };
  }

  predict(
    options: Parameters<DraftPredictor["context"]>[0] & {
      limit?: number;
      model?: ChoiceModel;
      /** 實際選出的英雄：回傳它的名次與機率（重播自評用）。 */
      actual?: string;
    },
  ): NextPrediction | null {
    const c = this.context(options);
    if (!c) return null;
    const model = options.model ?? (modelFile as unknown as ChoiceModel);
    const rows = this.features(c.ctx);
    const probs = choiceProbabilities(
      rows.map((r) => r.x),
      model.phases[c.ctx.phase],
    );
    const ranked = rows
      .map((r, i) => ({ ...r, ...probs[i] }))
      .sort((a, b) => b.p - a.p || a.championId.localeCompare(b.championId));
    // 預設前 10 名（使用者 2026-11-07：試過 12 隻後決定維持 10 隻）。
    const limit = options.limit ?? 10;
    const top = ranked.slice(0, limit);
    const evaluation = model.evaluation?.[c.ctx.phase];
    const { games } = this.day(options.before);
    // 金框：目前賽事只有一位相關選手用過（選用看本隊、禁用看對手，和「針對誰」同一邊）。
    const owners = this.competitionOwners(c.ctx);
    const relevant = c.ctx.phase === "pick" ? c.ctx.acting : c.ctx.opposing;
    const exclusiveOf = (id: string) => {
      const owner = owners.get(id);
      return owner ? (relevant.find((p) => p.playerId === owner)?.handle ?? null) : null;
    };
    return {
      next: c.next,
      practice: this.practiceHints(c.ctx),
      signature: this.signatureHints(c.ctx),
      phase: c.ctx.phase,
      candidates: top.map((r) => ({
        championId: r.championId,
        probability: r.p,
        factors: FEATURES.map((name, k) => ({ name, value: r.contributions[k] })).filter(
          (f) => Math.abs(f.value) >= 0.05,
        ),
        player: r.player,
        targets: r.targets,
        exclusive: exclusiveOf(r.championId),
      })),
      others: Math.max(0, 1 - top.reduce((s, r) => s + r.p, 0)),
      basis: {
        games,
        from: new Date(DraftPredictor.dayOf(options.before) - META_DAYS * DAY)
          .toISOString()
          .slice(0, 10),
        to: new Date(options.before).toISOString().slice(0, 10),
      },
      model: {
        version: model.version,
        top5: evaluation?.top5 ?? null,
        logLoss: evaluation?.logLoss ?? null,
      },
      ...(options.actual !== undefined && {
        actual: (() => {
          const i = ranked.findIndex((r) => r.championId === options.actual);
          return i < 0 ? null : { rank: i + 1, probability: ranked[i].p };
        })(),
      }),
    };
  }

  /**
   * BP 頁英雄池面板（使用者 2026-11-06，參考別人的模擬）：先發每位選手近 POOL_VIEW_DAYS 天的比賽英雄
   * 場數與勝場，依場數排序；標出「雙方所有選手中只有他用過」的英雄（禁了只影響他，不會順便幫對手省一個選擇）。
   * 傳入雙方全部選手一起比較。只比同隊太寬鬆（英雄多半綁位置，同隊其他人本來就不碰）；跟整個職業圈比又太嚴
   *（多賽區合計，單一選手佔某英雄總場數最多約三成，2026-11-06 實測）。
   */
  pools(
    players: ReadonlyArray<{ playerId: string; handle: string; role: Role }>,
    before: number,
    /** 每人最多幾隻；前瞻頁角色池對比要完整英雄池才分得準（傳 Infinity）。 */
    limit = POOL_VIEW_LIMIT,
    /** 只算這個賽事（聯賽＋年份，例如「worlds|2026」）開賽前的選用，不限半年（前瞻頁切換，ADR-454）。 */
    competition?: string,
  ): PoolPlayer[] {
    const from = competition ? -Infinity : before - POOL_VIEW_DAYS * DAY;
    const counted = players.map((p) => {
      const rows = this.picksByPlayer.get(p.playerId) ?? [];
      const stat = new Map<string, { games: number; wins: number; last: number }>();
      for (let i = lowerBound(rows, from); i < lowerBound(rows, before); i++) {
        const r = rows[i];
        if (competition && r.competitionId !== competition) continue;
        const s = stat.get(r.championId) ?? { games: 0, wins: 0, last: 0 };
        s.games++;
        if (r.won) s.wins++;
        s.last = Math.max(s.last, r.at);
        stat.set(r.championId, s);
      }
      return { ...p, stat };
    });
    return counted.map((p) => {
      const year = this.yearStat(p.playerId, before);
      return {
        playerId: p.playerId,
        handle: p.handle,
        role: p.role,
        champions: [...p.stat.entries()]
          .sort((a, b) => b[1].games - a[1].games || b[1].last - a[1].last)
          .slice(0, limit)
          .map(([championId, s]) => ({
            championId,
            games: s.games,
            wins: s.wins,
            unique: counted.every((o) => o.playerId === p.playerId || !o.stat.has(championId)),
            mastery: masteryOf(year, championId),
          })),
      };
    });
  }

  /** 選手近一年每隻英雄的場數與勝場，以及用最多局的英雄。 */
  private yearStat(playerId: string, before: number) {
    const rows = this.picksByPlayer.get(playerId) ?? [];
    const stat = new Map<string, { games: number; wins: number }>();
    for (let i = lowerBound(rows, before - POOL_DAYS * DAY); i < lowerBound(rows, before); i++) {
      const s = stat.get(rows[i].championId) ?? { games: 0, wins: 0 };
      s.games++;
      if (rows[i].won) s.wins++;
      stat.set(rows[i].championId, s);
    }
    let most: string | null = null;
    // 同局數取勝場多的，同分取代稱排序較前的，和 DraftStatStore.mostPlayed 一致。
    for (const id of [...stat.keys()].sort()) {
      const s = stat.get(id)!;
      const m = most ? stat.get(most)! : null;
      if (!m || s.games > m.games || (s.games === m.games && s.wins > m.wins)) most = id;
    }
    let games = 0;
    let wins = 0;
    for (const s of stat.values()) {
      games += s.games;
      wins += s.wins;
    }
    return { stat, most, winRate: games > 0 ? wins / games : null };
  }

  /** 這支隊伍的比賽中，對手禁用這隻英雄的次數（近一年）。 */
  bannedAgainst(teamId: string, championId: string, before: number): number {
    const rows = this.picksByTeam.get(teamId) ?? [];
    const games = new Set<string>();
    for (let i = lowerBound(rows, before - POOL_DAYS * DAY); i < lowerBound(rows, before); i++)
      games.add(rows[i].gameId);
    let count = 0;
    for (const gameId of games)
      for (const b of this.bansByGame.get(gameId) ?? [])
        if (b.teamId !== teamId && b.bans.includes(championId)) count++;
    return count;
  }

  /** 這位選手最後一次代表這支隊伍上場的時間；沒有紀錄為 -1。 */
  lastPlayedFor(teamId: string, playerId: string): number {
    const rows = this.picksByTeam.get(teamId) ?? [];
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].playerId === playerId) return rows[i].at;
    return -1;
  }

  /** 擬合用的觀察：一手實際禁選＝從當下可選英雄中挑中的那一隻。 */
  observation(ctx: FeatureContext, chosen: string): Observation | null {
    const rows = this.features(ctx);
    const idx = rows.findIndex((r) => r.championId === chosen);
    return idx < 0 ? null : { x: rows.map((r) => r.x), chosen: idx };
  }
}

/** 招牌或常用；Rare 和沒有標籤都不畫外框。 */
function masteryOf(
  year: {
    stat: ReadonlyMap<string, { games: number; wins: number }>;
    most: string | null;
    winRate: number | null;
  },
  championId: string,
): "Signature" | "Main" | null {
  const s = year.stat.get(championId);
  if (!s) return null;
  const tag = masteryTag(s.games, s.wins, year.most === championId, year.winRate);
  return tag === "Signature" || tag === "Main" ? tag : null;
}

let cache: { at: number; predictor: DraftPredictor } | null = null;

export function getDraftPredictor(now = Date.now()): DraftPredictor {
  if (!cache || now - cache.at > 10 * 60_000)
    cache = { at: now, predictor: DraftPredictor.load(getDatabase()) };
  return cache.predictor;
}

/**
 * 每個位置只留一位：名單常把替補登記在同位置（使用者 2026-11-06：預測列出不是本賽的 Sharvel），
 * 取最近實際代表這支隊上場的那位。
 */
export function startersOf<T extends { playerId: string; role: Role }>(
  entries: readonly T[],
  lastPlayed: (playerId: string) => number,
): T[] {
  const best = new Map<Role, T>();
  for (const e of entries) {
    const cur = best.get(e.role);
    if (!cur || lastPlayed(e.playerId) > lastPlayed(cur.playerId)) best.set(e.role, e);
  }
  return ROLES.flatMap((r) => {
    const e = best.get(r);
    return e ? [e] : [];
  });
}

/** 目前先發（不含教練與替補）當作預測用的選手；位置用名單登記的位置。 */
export function currentLineup(
  teamId: string,
  today = new Date().toISOString().slice(0, 10),
): Array<{ playerId: string; role?: Role }> {
  return currentLineupWithHandles(teamId, today).map(({ playerId, role }) => ({ playerId, role }));
}

/** 目前先發附選手名稱（英雄池面板用）。 */
export function currentLineupWithHandles(
  teamId: string,
  today = new Date().toISOString().slice(0, 10),
): Array<{ playerId: string; handle: string; role: Role }> {
  const predictor = getDraftPredictor();
  const entries = new EsportsRepository(getDatabase())
    .roster(teamId, today)
    .filter((r) => (ROLES as readonly string[]).includes(r.role))
    .map((r) => ({ playerId: r.playerId, handle: r.player.handle, role: r.role as Role }));
  return startersOf(entries, (id) => predictor.lastPlayedFor(teamId, id));
}

/** 近一年有出賽的隊伍（BP 頁隊名對應用）。 */
export function activeTeams(now = new Date()): Array<{ id: string; code: string; name: string }> {
  const since = new Date(now.getTime() - 365 * DAY).toISOString();
  return getDatabase()
    .prepare(
      `SELECT DISTINCT t.id, t.code, t.name FROM team t
       JOIN game g ON g.blue_team_id = t.id OR g.red_team_id = t.id
       JOIN series s ON s.id = g.series_id
       WHERE s.scheduled_at >= ? ORDER BY t.code`,
    )
    .all(since) as Array<{ id: string; code: string; name: string }>;
}
