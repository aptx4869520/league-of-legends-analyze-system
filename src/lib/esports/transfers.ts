/**
 * 轉會頁的陣容推算（ADR-055）：依 Leaguepedia 名單異動（加入／離隊，依日期）推出某隊在休賽季的新陣容。
 * - 同一天同人「離隊＋加入」視為續約（Leaguepedia 的續約就是這樣記）。
 * - 同一天先處理離隊再處理加入，避免續約被算成離隊。
 * - 只看五個位置與總教練；分析師、經理等其他職位不列入。
 */

export const TRANSFER_ROLES = ["top", "jungle", "mid", "bot", "support", "coach"] as const;
export type TransferRole = (typeof TRANSFER_ROLES)[number];

export interface RosterChangeLike {
  date: string;
  player: string;
  direction: "join" | "leave";
  role: string;
}

/** Leaguepedia 職位文字 → 位置；不是五個位置或總教練時回傳 null。 */
export function transferRole(raw: string): TransferRole | null {
  const r = raw.trim().toLowerCase();
  if (r === "top") return "top";
  if (r === "jungle") return "jungle";
  if (r === "mid") return "mid";
  if (r === "bot" || r === "adc") return "bot";
  if (r === "support") return "support";
  if (r === "head coach" || r === "coach") return "coach";
  return null;
}

/** 選手頁名去掉括號消歧義（"PerfecT (Lee Seung-min)" → "PerfecT"）。 */
export const displayName = (page: string) => page.replace(/\s*\([^)]*\)\s*$/, "").trim();

/** 比對用：只留小寫英數。 */
export const nameKey = (s: string) =>
  displayName(s)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export interface NextSlot {
  /** Leaguepedia 選手頁名。 */
  player: string;
  date: string;
  /** 續約（同一天離隊又加入）。 */
  renewed: boolean;
}

export interface NextRoster {
  /** 每個位置目前在隊上的人（依加入時間新到舊）。 */
  slots: Record<TransferRole, NextSlot[]>;
  /** 離隊且沒有再加入的人（頁名比對鍵）。 */
  left: Set<string>;
}

/** 依異動推出新陣容（只傳本隊、休賽季開始後的異動）。 */
export function nextRoster(changes: readonly RosterChangeLike[]): NextRoster {
  const slots = Object.fromEntries(TRANSFER_ROLES.map((r) => [r, [] as NextSlot[]])) as Record<
    TransferRole,
    NextSlot[]
  >;
  const left = new Set<string>();
  const leftOn = new Map<string, string>();
  const ordered = [...changes].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.direction === b.direction ? 0 : a.direction === "leave" ? -1 : 1),
  );
  for (const c of ordered) {
    const role = transferRole(c.role);
    if (!role) continue;
    const key = nameKey(c.player);
    if (c.direction === "leave") {
      slots[role] = slots[role].filter((s) => nameKey(s.player) !== key);
      left.add(key);
      leftOn.set(key, c.date);
    } else {
      slots[role] = [
        { player: c.player, date: c.date, renewed: leftOn.get(key) === c.date },
        ...slots[role].filter((s) => nameKey(s.player) !== key),
      ];
      left.delete(key);
    }
  }
  return { slots, left };
}

export type TransferStatus = "renewed" | "same" | "new" | "left" | "unknown";

/** 一個位置的上季→新賽季狀態。 */
export function slotStatus(
  prev: string | null,
  next: NextSlot | null,
  roster: NextRoster,
): TransferStatus {
  if (next) {
    if (prev && nameKey(next.player) === nameKey(prev)) return next.renewed ? "renewed" : "same";
    return "new";
  }
  if (prev && roster.left.has(nameKey(prev))) return "left";
  return "unknown";
}
