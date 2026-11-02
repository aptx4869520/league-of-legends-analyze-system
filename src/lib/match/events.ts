import { z } from "zod";

/** 單局事件（E-01）。payload 依 type 驗證；side 為藍／紅方。 */
export const SIDES = ["blue", "red"] as const;
export type Side = (typeof SIDES)[number];

export const DRAGON_TYPES = [
  "infernal",
  "ocean",
  "mountain",
  "cloud",
  "hextech",
  "chemtech",
  "elder",
] as const;
export type DragonType = (typeof DRAGON_TYPES)[number];
export const DRAGON_LABELS: Record<DragonType, string> = {
  infernal: "火龍",
  ocean: "水龍",
  mountain: "土龍",
  cloud: "風龍",
  hextech: "海克斯龍",
  chemtech: "化學龍",
  elder: "遠古龍",
};

const side = z.enum(SIDES);
export const gameEventPayloadSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("kill"), side }),
  z.object({ type: z.literal("tower"), side }),
  z.object({ type: z.literal("inhibitor"), side }),
  z.object({ type: z.literal("dragon"), side, dragon: z.enum(DRAGON_TYPES) }),
  z.object({ type: z.literal("herald"), side }),
  z.object({ type: z.literal("grubs"), side, count: z.number().int().min(1).max(6) }),
  z.object({ type: z.literal("baron"), side }),
  /** 經濟差（藍方 − 紅方）。 */
  z.object({ type: z.literal("gold"), diff: z.number().int().min(-100000).max(100000) }),
  z.object({ type: z.literal("end"), winner: side }),
]);
export type GameEventPayload = z.infer<typeof gameEventPayloadSchema>;
export type GameEventType = GameEventPayload["type"];

export const EVENT_LABELS: Record<GameEventType, string> = {
  kill: "擊殺",
  tower: "推塔",
  inhibitor: "兵營",
  dragon: "小龍",
  herald: "預示者",
  grubs: "虛空幼蟲",
  baron: "巴龍",
  gold: "經濟差",
  end: "勝利",
};

export interface GameEventRecord {
  id: number;
  clientEventId: string;
  gameTimeMs: number | null;
  observedAt: string;
  payload: GameEventPayload;
  voided: boolean;
}

export interface SideState {
  kills: number;
  towers: number;
  inhibitors: number;
  dragons: DragonType[];
  heralds: number;
  grubs: number;
  barons: number;
}

export interface Scoreboard {
  blue: SideState;
  red: SideState;
  /** 最近一次記錄的經濟差（藍 − 紅）；未記錄為 null，不可當 0。 */
  goldDiff: number | null;
  winner: Side | null;
  /** 最後一筆事件的遊戲時間。 */
  gameTimeMs: number | null;
  eventCount: number;
}

const emptySide = (): SideState => ({
  kills: 0,
  towers: 0,
  inhibitors: 0,
  dragons: [],
  heralds: 0,
  grubs: 0,
  barons: 0,
});

/** 由事件推導比分（作廢事件不計）。手動輸入與模擬重播共用。 */
export function buildScoreboard(
  events: ReadonlyArray<Pick<GameEventRecord, "payload" | "voided" | "gameTimeMs">>,
): Scoreboard {
  const board: Scoreboard = {
    blue: emptySide(),
    red: emptySide(),
    goldDiff: null,
    winner: null,
    gameTimeMs: null,
    eventCount: 0,
  };
  for (const e of events) {
    if (e.voided) continue;
    board.eventCount++;
    if (e.gameTimeMs !== null) board.gameTimeMs = Math.max(board.gameTimeMs ?? 0, e.gameTimeMs);
    const p = e.payload;
    switch (p.type) {
      case "kill":
        board[p.side].kills++;
        break;
      case "tower":
        board[p.side].towers++;
        break;
      case "inhibitor":
        board[p.side].inhibitors++;
        break;
      case "dragon":
        board[p.side].dragons.push(p.dragon);
        break;
      case "herald":
        board[p.side].heralds++;
        break;
      case "grubs":
        board[p.side].grubs += p.count;
        break;
      case "baron":
        board[p.side].barons++;
        break;
      case "gold":
        board.goldDiff = p.diff;
        break;
      case "end":
        board.winner = p.winner;
        break;
    }
  }
  return board;
}

export interface GoldPoint {
  gameTimeMs: number;
  /** 藍 − 紅。 */
  diff: number;
}

/**
 * 經濟差時間序列：只取有遊戲時間、未作廢的經濟差事件，依時間排序。
 * 同一時間多筆時以最後一筆為準；開場一律從 0 起算（雙方起始經濟相同）。
 * 沒有任何經濟差紀錄時回傳空陣列（不可畫成一條 0 的線）。
 */
export function goldTimeline(
  events: ReadonlyArray<Pick<GameEventRecord, "payload" | "voided" | "gameTimeMs">>,
): GoldPoint[] {
  const byTime = new Map<number, number>();
  for (const e of events) {
    if (e.voided || e.gameTimeMs === null || e.payload.type !== "gold") continue;
    byTime.set(e.gameTimeMs, e.payload.diff);
  }
  if (byTime.size === 0) return [];
  const points = [...byTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([gameTimeMs, diff]) => ({ gameTimeMs, diff }));
  return points[0].gameTimeMs === 0 ? points : [{ gameTimeMs: 0, diff: 0 }, ...points];
}

/** "12:34" → 毫秒；空字串為 null；格式錯誤丟例外。 */
export function parseGameClock(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,3}):([0-5]\d)$/);
  if (!m) throw new Error("時間格式應為 分:秒，例如 12:34");
  return (Number(m[1]) * 60 + Number(m[2])) * 1000;
}

export function formatGameClock(ms: number | null): string {
  if (ms === null) return "--:--";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function describeEvent(p: GameEventPayload, sideName: (s: Side) => string): string {
  switch (p.type) {
    case "gold":
      return p.diff === 0
        ? "經濟持平"
        : `經濟差 ${sideName(p.diff > 0 ? "blue" : "red")} +${Math.abs(p.diff).toLocaleString("en-US")}`;
    case "end":
      return `${sideName(p.winner)} 獲勝`;
    case "dragon":
      return `${sideName(p.side)} ${DRAGON_LABELS[p.dragon]}`;
    case "grubs":
      return `${sideName(p.side)} 虛空幼蟲 ×${p.count}`;
    default:
      return `${sideName(p.side)} ${EVENT_LABELS[p.type]}`;
  }
}
