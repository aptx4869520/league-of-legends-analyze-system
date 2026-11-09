/**
 * 即時分析頁的資料形狀與分析規則（ADR-035）。資料來自 LoL Esports 網站，一律是延遲資料；
 * 分析只做數據對照（經濟、物件、對位），不是勝率模型。
 */
import { DRAGON_LABELS, type DragonType, type GoldPoint } from "@/lib/match/events";
import { localImage } from "@/lib/media/lolesports-image";

export type LiveSide = "blue" | "red";

export interface LiveScheduleItem {
  eventId: string;
  startTime: string;
  state: "unstarted" | "inProgress" | "completed";
  leagueSlug: string;
  blockName: string | null;
  bestOf: number | null;
  teams: Array<{ code: string; name: string; image: string | null; gameWins: number }>;
  games: Array<{ number: number; state: string; hasId: boolean }>;
  /** 對到的本機系列賽（可連到系列賽頁、取賽前勝率）。 */
  localSeriesId: string | null;
}

/**
 * 畫面上用的賽事狀態（使用者 2026-11-08：倒數還有 5 分鐘就跳成 LIVE）。LoL Esports 在轉播開始時就把整場標成
 * 進行中，BP 一開始第一局也會標成進行中；開賽前 15 分鐘內、還沒有局打完就仍當作未開始，倒數照常走完。
 * 更早就標成進行中的是真的提前開打（前一場提早結束），照來源顯示。
 */
const PRESHOW_MS = 15 * 60_000;
export function displayState(
  event: {
    state: LiveScheduleItem["state"];
    startTime: string;
    games: ReadonlyArray<{ state: string }>;
    teams: ReadonlyArray<{ gameWins: number }>;
  },
  now = Date.now(),
): LiveScheduleItem["state"] {
  if (event.state !== "inProgress") return event.state;
  const left = Date.parse(event.startTime) - now;
  const preshow = left > 0 && left <= PRESHOW_MS;
  const noneDone = event.games.every((g) => g.state !== "completed");
  const noWins = event.teams.every((t) => t.gameWins === 0);
  return preshow && noneDone && noWins ? "unstarted" : event.state;
}

export interface LiveTeamState {
  side: LiveSide;
  /** 這一局在這一方的隊伍（lolesports 代碼與名稱）。 */
  code: string;
  name: string;
  /** 隊伍 Logo（lolesports，已轉 https）；沒有時為 null 或省略。 */
  image?: string | null;
  gold: number;
  kills: number;
  towers: number;
  inhibitors: number;
  barons: number;
  dragons: string[];
}

export interface LivePlayerState {
  participantId: number;
  side: LiveSide;
  role: string;
  name: string;
  /** Data Dragon 英雄代稱（例如 "Gnar"）。 */
  champion: string;
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  health: number;
  maxHealth: number;
  items: number[];
  killParticipation: number | null;
  /** 隊內傷害佔比（同一方五人相加約為 1）。 */
  damageShare: number | null;
  wardsPlaced: number | null;
  wardsDestroyed: number | null;
  stats: LivePlayerStats | null;
  runes: LiveRunes | null;
  /** 技能升級順序（每升一級一筆，例如 ["Q","W","E","Q"]）。 */
  skills: string[];
}

export interface LivePlayerStats {
  attackDamage: number;
  abilityPower: number;
  armor: number;
  magicResistance: number;
  /** 來源單位：100＝每秒 1.00 次。 */
  attackSpeed: number;
  criticalChance: number;
  lifeSteal: number;
  tenacity: number;
}

export interface LiveRunes {
  /** 主系、副系（8000 精密等）。 */
  style: number;
  subStyle: number;
  /** 依序：基石、主系 3 個、副系 2 個、屬性碎片 3 個。 */
  perks: number[];
}

/** 某一時間點兩隊的累計數字（物件時間由前後兩筆相減推算）。 */
export interface LiveTeamCounts {
  gold: number;
  kills: number;
  towers: number;
  inhibitors: number;
  barons: number;
  dragons: string[];
}

export interface LiveSnapshot {
  gameTimeMs: number;
  blue: LiveTeamCounts;
  red: LiveTeamCounts;
}

export type LiveObjective = "dragon" | "baron" | "tower" | "inhibitor";

export interface LiveEvent {
  /** 第一次看到變化的時間。 */
  gameTimeMs: number;
  /** 前一筆資料的時間：實際發生在兩者之間（逐秒資料時相差約 1 秒，補齊的走勢約 1 分鐘）。 */
  sinceMs: number;
  side: LiveSide;
  kind: LiveObjective;
  /** 小龍種類（infernal 等）。 */
  dragon?: string;
}

export type LiveGameState = "unstarted" | "in_game" | "paused" | "finished";

export interface LiveGameView {
  eventId: string;
  gameNumber: number;
  state: LiveGameState;
  /** 最後一筆資料的時間（來源時間，非取得時間）。 */
  frameAt: string | null;
  fetchedAt: string;
  /** 從第一筆到最後一筆的經過時間（含暫停）。 */
  elapsedMs: number;
  patch: string | null;
  blue: LiveTeamState | null;
  red: LiveTeamState | null;
  /** 來源只給開頭影格：陣容可信，局內數字不是即時的。 */
  statsFrozen?: boolean;
  players: LivePlayerState[];
  gold: GoldPoint[];
  /** 小龍、巴龍、推塔、兵營的時間（由累計數字的變化推算）。 */
  events: LiveEvent[];
  notes: LiveNote[];
}

/**
 * 本機已匯入的賽後資料（Leaguepedia 等），補即時來源沒有的欄位：預示者、虛空幼蟲、禁用、傷害總量。
 * 依藍紅方對應（本機對局記錄的藍紅方即實際藍紅方）。沒有匯入時整筆為 null。
 */
export interface LivePostGameExtra {
  gameNumber: number;
  /** 比賽分鐘數（本機對局的開始與結束時間）；沒有時為 null。 */
  minutes?: number | null;
  winner: LiveSide | null;
  blue: LiveSideExtra;
  red: LiveSideExtra;
}

export interface LiveSideExtra {
  heralds: number | null;
  grubs: number | null;
  bans: Array<{ name: string; image: string | null }>;
  /** Data Dragon 英雄代稱 → 對英雄傷害。 */
  damageByChampion: Record<string, number>;
  /** Data Dragon 英雄代稱 → 召喚師技能（數字 key，ADR-041）；舊資料沒有時不列。 */
  spellsByChampion: Record<string, string[]>;
  /** 以下三項是匯入賽後資料後才有（Leaguepedia／Oracle's Elixir），比賽中為空。 */
  visionByChampion?: Record<string, number>;
  gd15ByChampion?: Record<string, number>;
  firstBloodByChampion?: Record<string, LiveFirstBlood>;
  /** 每分鐘承受傷害（Oracle's Elixir 隔天更新；Leaguepedia 與即時來源都沒有）。 */
  dtpmByChampion?: Record<string, number>;
}

export type LiveFirstBlood = "kill" | "assist" | "victim" | "none";

export interface LiveNote {
  /** 對哪一方有利；中性為 null。 */
  favors: LiveSide | null;
  /** 類型（UI 用對應的遊戲圖示呈現）。 */
  kind: "gold" | "swing" | "towers" | "soul" | "baron" | "lane";
  /** 圖示旁的精簡數值（例如「+6.3k」「8」「龍魂」）；完整句子在 text（懸停說明、螢幕閱讀器）。 */
  value: string;
  /** lane：對位的位置與領先選手。 */
  role?: string;
  player?: string;
  /** soul：龍魂的元素（Data Dragon 小龍代稱，例如 "infernal"）。 */
  element?: string;
  text: string;
  /** 句中要強調的片段（數字、選手名），UI 以暗黃色標示；隊名另以隊伍色標示。 */
  emphasis?: string[];
}

export const ROLE_ORDER = ["top", "jungle", "mid", "bottom", "support"] as const;

const k = (n: number) => `${(Math.abs(n) / 1000).toFixed(1)}k`;

/** 金幣差在某時間點（取該時間以前最後一筆）。 */
export function goldAt(points: GoldPoint[], t: number): number | null {
  let v: number | null = null;
  for (const p of points) if (p.gameTimeMs <= t) v = p.diff;
  return v;
}

/** 規則式分析：經濟領先與近 5 分鐘變化、物件差、小龍數、對位經濟差最大的一路。 */
export function analyzeLive(
  view: Pick<LiveGameView, "blue" | "red" | "players" | "gold">,
): LiveNote[] {
  const { blue, red } = view;
  if (!blue || !red) return [];
  const notes: LiveNote[] = [];
  const name = (s: LiveSide) => (s === "blue" ? blue.code : red.code);
  const diff = blue.gold - red.gold;
  const leader: LiveSide = diff >= 0 ? "blue" : "red";
  if (Math.abs(diff) < 1000)
    notes.push({
      favors: null,
      kind: "gold",
      value: `±${k(diff)}`,
      text: `經濟接近（差 ${k(diff)}）`,
    });
  else
    notes.push({
      favors: leader,
      kind: "gold",
      value: `+${k(diff)}`,
      text: `${name(leader)} 經濟領先 ${k(diff)}`,
      emphasis: [k(diff)],
    });

  const last = view.gold.at(-1);
  if (last) {
    const before = goldAt(view.gold, last.gameTimeMs - 5 * 60_000);
    if (before !== null && last.gameTimeMs >= 5 * 60_000) {
      const swing = last.diff - before;
      if (Math.abs(swing) >= 1500)
        notes.push({
          favors: swing > 0 ? "blue" : "red",
          kind: "swing",
          value: `+${k(swing)}`,
          text: `近 5 分鐘經濟差往 ${name(swing > 0 ? "blue" : "red")} 移動 ${k(swing)}`,
          emphasis: [k(swing)],
        });
    }
  }

  const towers = blue.towers - red.towers;
  if (towers !== 0)
    notes.push({
      favors: towers > 0 ? "blue" : "red",
      kind: "towers",
      value: `+${Math.abs(towers)}`,
      text: `${name(towers > 0 ? "blue" : "red")} 多推 ${Math.abs(towers)} 座塔`,
      emphasis: [`${Math.abs(towers)} 座塔`],
    });
  // 龍魂：第 3 條龍起都是同一種元素（龍魂峽谷），取得第 4 條即拿到該元素的龍魂；遠古龍不算。
  for (const t of [blue, red]) {
    const list = t.dragons.filter((d) => d !== "elder");
    const element = list[3] ?? list[2];
    const soul =
      element && element in DRAGON_LABELS ? `${DRAGON_LABELS[element as DragonType]}魂` : "龍魂";
    if (list.length >= 4)
      notes.push({
        favors: t.side,
        kind: "soul",
        value: soul,
        element,
        text: `${t.code} 已取得${soul}`,
        emphasis: [soul],
      });
    else if (list.length === 3)
      notes.push({
        favors: t.side,
        kind: "soul",
        value: "聽牌",
        element,
        text: `${t.code} 再一條龍拿${soul}`,
        emphasis: [soul],
      });
  }
  if (blue.barons !== red.barons)
    notes.push({
      favors: blue.barons > red.barons ? "blue" : "red",
      kind: "baron",
      value: `×${Math.max(blue.barons, red.barons)}`,
      text: `${name(blue.barons > red.barons ? "blue" : "red")} 巴龍 ${Math.max(blue.barons, red.barons)} 次`,
      emphasis: [`${Math.max(blue.barons, red.barons)} 次`],
    });

  // 對位經濟差：同位置兩邊相減，取差距最大的一路。
  let widest: { role: string; d: number } | null = null;
  for (const role of ROLE_ORDER) {
    const b = view.players.find((p) => p.side === "blue" && p.role === role);
    const r = view.players.find((p) => p.side === "red" && p.role === role);
    if (!b || !r) continue;
    const d = b.gold - r.gold;
    if (!widest || Math.abs(d) > Math.abs(widest.d)) widest = { role, d };
  }
  if (widest && Math.abs(widest.d) >= 1000) {
    const side: LiveSide = widest.d > 0 ? "blue" : "red";
    const p = view.players.find((x) => x.side === side && x.role === widest.role)!;
    notes.push({
      favors: side,
      kind: "lane",
      value: `+${k(widest.d)}`,
      role: widest.role,
      player: p.name,
      text: `${ROLE_NAME_ZH[widest.role] ?? widest.role}對位 ${p.name} 領先 ${k(widest.d)}`,
      emphasis: [p.name, k(widest.d)],
    });
  }
  return notes;
}

/** 由逐筆累計數字推算物件事件；資料依時間排序後兩兩相減。 */
export function objectiveEvents(snapshots: readonly LiveSnapshot[]): LiveEvent[] {
  const sorted = [...snapshots].sort((a, b) => a.gameTimeMs - b.gameTimeMs);
  const out: LiveEvent[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    for (const side of ["blue", "red"] as const) {
      const a = prev[side];
      const b = cur[side];
      const base = { gameTimeMs: cur.gameTimeMs, sinceMs: prev.gameTimeMs, side };
      for (const dragon of b.dragons.slice(a.dragons.length))
        out.push({ ...base, kind: "dragon", dragon });
      for (const [kind, n] of [
        ["baron", b.barons - a.barons],
        ["tower", b.towers - a.towers],
        ["inhibitor", b.inhibitors - a.inhibitors],
      ] as const)
        for (let j = 0; j < n; j++) out.push({ ...base, kind });
    }
  }
  return out;
}

/** 技能主升順序：Q、W、E 依目前等級由高到低，同級時先升到該等級者在前；另回傳各技能等級。 */
export function skillOrder(abilities: readonly string[]): {
  order: Array<"Q" | "W" | "E">;
  levels: Record<"Q" | "W" | "E" | "R", number>;
} {
  const levels = { Q: 0, W: 0, E: 0, R: 0 };
  const reached = { Q: Infinity, W: Infinity, E: Infinity };
  abilities.forEach((a, i) => {
    if (!(a in levels)) return;
    levels[a as keyof typeof levels]++;
    if (a !== "R") reached[a as keyof typeof reached] = i;
  });
  const order = (["Q", "W", "E"] as const)
    .filter((x) => levels[x] > 0)
    .sort((a, b) => levels[b] - levels[a] || reached[a] - reached[b]);
  return { order, levels };
}

/**
 * 隊內傷轉比：隊內傷害佔比 ÷ 隊內經濟佔比（1.3＝打出的傷害比例比拿到的經濟比例高三成）。
 * 只適合同一隊五人互相比較；沒有傷害佔比或全隊經濟為 0 時回傳 null。
 */
export function teamConversion(
  p: Pick<LivePlayerState, "side" | "gold" | "damageShare">,
  players: readonly Pick<LivePlayerState, "side" | "gold">[],
): number | null {
  if (p.damageShare === null) return null;
  const teamGold = players.filter((x) => x.side === p.side).reduce((a, x) => a + x.gold, 0);
  if (teamGold <= 0 || p.gold <= 0) return null;
  return p.damageShare / (p.gold / teamGold);
}

/** 傷轉率（標準定義）：對英雄傷害 ÷ 經濟；任一缺值或經濟為 0 回傳 null。 */
export function damagePerGold(damage: number | null, gold: number | null): number | null {
  return damage === null || gold === null || gold <= 0 ? null : damage / gold;
}

/**
 * 對位雷達的六個軸（順時針，從上方開始）。即時來源沒有承傷，以經濟代替。
 * 每一軸都是越大越好（使用者 2026-11-09：死亡是負面的，雷達圖要呈現正面的比較）：原本的死亡改成 KDA
 *（(擊殺＋助攻)÷死亡），死得多 KDA 就低，死亡的影響仍在裡面。試過視野（插眼＋排眼），輔助是其他位置的 3–5 倍，
 * 其他四路的軸都很短，不採用。
 */
export const RADAR_AXES = [
  { key: "conversion", label: "DMG/Gold" },
  { key: "killParticipation", label: "KP" },
  { key: "gold", label: "Gold" },
  { key: "kda", label: "KDA" },
  { key: "cs", label: "CS" },
  { key: "damageShare", label: "DMG" },
] as const;

/** KDA：(擊殺＋助攻) ÷ 死亡（零死亡時除以 1）。 */
export const kdaOf = (p: Pick<LivePlayerState, "kills" | "deaths" | "assists">) =>
  (p.kills + p.assists) / Math.max(1, p.deaths);

export type RadarAxis = (typeof RADAR_AXES)[number]["key"];

export interface LaneRadar {
  role: (typeof ROLE_ORDER)[number];
  blue: LivePlayerState | null;
  red: LivePlayerState | null;
  /** 依 RADAR_AXES 順序的原始值與 0–1 正規化值（以全場十人各軸最大值為 1）。 */
  values: Record<LiveSide, { raw: Array<number | null>; norm: number[] } | null>;
}

/** 五路對位雷達：每軸以全場十人的最大值正規化，各路之間的形狀可以互相比較。 */
export function laneRadars(players: readonly LivePlayerState[]): LaneRadar[] {
  const raw = (p: LivePlayerState): Array<number | null> =>
    RADAR_AXES.map(({ key }) =>
      key === "conversion" ? teamConversion(p, players) : key === "kda" ? kdaOf(p) : p[key],
    );
  const max = RADAR_AXES.map((_, i) => Math.max(0, ...players.map((p) => raw(p)[i] ?? 0)));
  const valuesOf = (p: LivePlayerState | null) => {
    if (!p) return null;
    const r = raw(p);
    return { raw: r, norm: r.map((v, i) => (max[i] > 0 && v !== null ? v / max[i] : 0)) };
  };
  return ROLE_ORDER.map((role) => {
    const blue = players.find((p) => p.side === "blue" && p.role === role) ?? null;
    const red = players.find((p) => p.side === "red" && p.role === role) ?? null;
    return { role, blue, red, values: { blue: valuesOf(blue), red: valuesOf(red) } };
  });
}

export const ROLE_LABEL: Record<string, string> = {
  // 標籤用英文（使用者 2026-11-06；UI_DESIGN 第 36 條），完整句子裡用 ROLE_NAME_ZH。
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bottom: "Bot",
  support: "Support",
};
const ROLE_NAME_ZH: Record<string, string> = {
  top: "上路",
  jungle: "打野",
  mid: "中路",
  bottom: "下路",
  support: "輔助",
};

/** lolesports 的圖片網址有些是 http，改成 https 避免混合內容。 */
/** 圖片網址：http 改 https，lolesports 官方圖改走本機快取（`localImage`）。 */
export const httpsImage = (src: string | null) => localImage(src);

/** 對英雄傷害表的一格。 */
export interface DamageCell {
  champion: string;
  /** 顯示的文字：賽後 14.4K；進行中 28%。 */
  label: string;
  /** 比例條長度（0–1），相對全場最高。 */
  ratio: number;
  /** 同隊最高（暗黃色）。 */
  top: boolean;
}

/**
 * 對英雄傷害表（使用者 2026-11-07，參考轉播）。即時來源只有隊內傷害佔比，每隊各自加總 100%，兩隊不能直接比；
 * 匯入賽後資料後才有絕對傷害。有人缺資料時整張退回佔比，不混用兩種單位。都沒有資料回傳 null。
 */
export function championDamageRows(
  players: readonly LivePlayerState[],
  extra: LivePostGameExtra | null,
): {
  mode: "absolute" | "share";
  rows: Array<{
    role: (typeof ROLE_ORDER)[number];
    blue: DamageCell | null;
    red: DamageCell | null;
  }>;
} | null {
  const absolute = (p: LivePlayerState) => extra?.[p.side].damageByChampion[p.champion] ?? null;
  const mode =
    players.length > 0 && players.every((p) => absolute(p) !== null) ? "absolute" : "share";
  const valueOf = (p: LivePlayerState) => (mode === "absolute" ? absolute(p) : p.damageShare);
  const values = players.flatMap((p) => valueOf(p) ?? []);
  if (values.length === 0) return null;
  const max = Math.max(...values, 1e-9);
  const teamTop = (side: LiveSide) =>
    Math.max(0, ...players.filter((p) => p.side === side).map((p) => valueOf(p) ?? 0));
  const cell = (side: LiveSide, role: (typeof ROLE_ORDER)[number]): DamageCell | null => {
    const p = players.find((x) => x.side === side && x.role === role);
    const v = p ? valueOf(p) : null;
    if (!p || v === null) return null;
    return {
      champion: p.champion,
      label: mode === "absolute" ? `${(v / 1000).toFixed(1)}K` : `${Math.round(v * 100)}%`,
      ratio: v / max,
      top: v > 0 && v === teamTop(side),
    };
  };
  return {
    mode,
    rows: ROLE_ORDER.map((role) => ({ role, blue: cell("blue", role), red: cell("red", role) })),
  };
}

/** 選手的每分鐘承受傷害（Oracle's Elixir 匯入後才有）。 */
export const damageTakenPerMinute = (
  p: Pick<LivePlayerState, "side" | "champion">,
  extra: LivePostGameExtra | null,
): number | null => extra?.[p.side].dtpmByChampion?.[p.champion] ?? null;

/** 承傷率：承受傷害佔全隊的比例（同一局各人分鐘數相同，直接用每分鐘承傷相除）。缺任一隊友時為 null。 */
export function damageTakenShare(
  p: LivePlayerState,
  players: readonly LivePlayerState[],
  extra: LivePostGameExtra | null,
): number | null {
  const mine = damageTakenPerMinute(p, extra);
  if (mine === null) return null;
  let total = 0;
  for (const x of players) {
    if (x.side !== p.side) continue;
    const v = damageTakenPerMinute(x, extra);
    if (v === null) return null;
    total += v;
  }
  return total > 0 ? mine / total : null;
}

/**
 * 承受傷害表（使用者 2026-11-09，比照對英雄傷害）：每分鐘承傷 × 局內時間＝承傷總量。
 * 來源只有 Oracle's Elixir（隔天更新），即時來源與 Leaguepedia 都沒有；有人缺資料或沒有局內時間時回傳 null，整塊不顯示。
 */
export function damageTakenRows(
  players: readonly LivePlayerState[],
  extra: LivePostGameExtra | null,
  minutes: number,
): Array<{
  role: (typeof ROLE_ORDER)[number];
  blue: DamageCell | null;
  red: DamageCell | null;
}> | null {
  if (players.length === 0 || !(minutes > 0)) return null;
  if (players.some((p) => damageTakenPerMinute(p, extra) === null)) return null;
  const total = (p: LivePlayerState) => damageTakenPerMinute(p, extra)! * minutes;
  const max = Math.max(...players.map(total), 1e-9);
  const teamTop = (side: LiveSide) =>
    Math.max(0, ...players.filter((p) => p.side === side).map(total));
  const cell = (side: LiveSide, role: (typeof ROLE_ORDER)[number]): DamageCell | null => {
    const p = players.find((x) => x.side === side && x.role === role);
    if (!p) return null;
    const v = total(p);
    return {
      champion: p.champion,
      label: `${(v / 1000).toFixed(1)}K`,
      ratio: v / max,
      top: v > 0 && v === teamTop(side),
    };
  };
  return ROLE_ORDER.map((role) => ({ role, blue: cell("blue", role), red: cell("red", role) }));
}
