/**
 * BP 模擬（ADR-035）：不綁定比賽的禁選排列。純函式，狀態由 UI 存在瀏覽器。
 * - pro：依職業賽 20 步順序（rules.ts 的 standard-v1）自動填入下一格；
 * - free：選哪一格就填哪一格。
 * 兩種模式都可以拖曳交換任兩格、清除單格。
 */
import type { Role } from "@/lib/domain/esports";
import { ROLES } from "./next-pick";
import { getRuleset, type DraftSide, type DraftType } from "./rules";

export type SlotKey = `${DraftSide}-${DraftType}-${number}`;
export type Slots = Partial<Record<SlotKey, string>>;
export type SimMode = "pro" | "free";

export const SLOT_COUNT = 5;

/** BP 頁的排列存在瀏覽器的這個鍵；即時分析的「帶進 BP」也寫這裡。 */
export const BP_STORAGE_KEY = "lolas.bp-simulator.v1";

/** 依序把雙方選用填進選用格 0–4（空字串略過）；禁用留空。 */
export function picksToSlots(blue: readonly string[], red: readonly string[]): Slots {
  const out: Slots = {};
  for (const [side, list] of [
    ["blue", blue],
    ["red", red],
  ] as const)
    list.slice(0, SLOT_COUNT).forEach((id, i) => {
      if (id) out[slotKey(side, "pick", i)] = id;
    });
  return out;
}

export const slotKey = (side: DraftSide, type: DraftType, i: number): SlotKey =>
  `${side}-${type}-${i}`;

/** 職業賽順序對應到的格子（每方禁用、選用各依出現順序編號 0–4）。 */
export const PRO_ORDER: readonly SlotKey[] = (() => {
  const counts = new Map<string, number>();
  return getRuleset("standard-v1")!.steps.map((s) => {
    const k = `${s.side}-${s.type}`;
    const i = counts.get(k) ?? 0;
    counts.set(k, i + 1);
    return slotKey(s.side, s.type, i);
  });
})();

export function parseSlot(key: SlotKey): { side: DraftSide; type: DraftType; index: number } {
  const [side, type, i] = key.split("-");
  return { side: side as DraftSide, type: type as DraftType, index: Number(i) };
}

/** pro 模式的 20 步格子順序；紅方先手時整個換邊（藍方第 n 格 ↔ 紅方第 n 格）。 */
export function proOrder(first: DraftSide = "blue"): readonly SlotKey[] {
  if (first === "blue") return PRO_ORDER;
  return PRO_ORDER.map((k) => {
    const s = parseSlot(k);
    return slotKey(s.side === "blue" ? "red" : "blue", s.type, s.index);
  });
}

/** 依階段分組的格子順序（禁 6、選 6、禁 4、選 4），進度條用。 */
export function proPhases(first: DraftSide = "blue"): SlotKey[][] {
  const phases: SlotKey[][] = [];
  let type: DraftType | null = null;
  for (const key of proOrder(first)) {
    const t = parseSlot(key).type;
    if (t !== type) phases.push([]);
    phases[phases.length - 1]!.push(key);
    type = t;
  }
  return phases;
}

/** pro 模式下一個要填的格子（依順序第一個空格）；全部填滿回傳 null。 */
export function nextProSlot(
  slots: Slots,
  first: DraftSide = "blue",
): { key: SlotKey; step: number } | null {
  const order = proOrder(first);
  const step = order.findIndex((k) => !slots[k]);
  return step < 0 ? null : { key: order[step], step: step + 1 };
}

/**
 * 由雙方已禁、已選的數量推斷先手方（使用者 2026-11-07）。2026 年起 First Selection 把選邊與先後選分開，
 * 紅方也可能先手，不能看位置判斷。職業賽順序下，選用第 1、5、9 手後先手方多一隻，第 3、7 手後後手方多一隻；
 * 禁用前 6 手奇數時先手方多一隻，第 7、9 手後後手方多一隻。數量相同（或差距不合規則）時分不出來，回傳 null。
 * 選用優先：第二輪禁用之後的禁用資訊較晚，而且選用才是使用者看的。
 */
export function inferFirstSide(counts: {
  blue: { bans: number; picks: number };
  red: { bans: number; picks: number };
}): DraftSide | null {
  const read = (a: number, b: number, firstAhead: (total: number) => boolean) => {
    const total = a + b;
    if (Math.abs(a - b) !== 1) return null;
    const ahead: DraftSide = a > b ? "blue" : "red";
    const behind: DraftSide = a > b ? "red" : "blue";
    return firstAhead(total) ? ahead : behind;
  };
  return (
    read(counts.blue.picks, counts.red.picks, (k) => k === 1 || k === 5 || k === 9) ??
    read(counts.blue.bans, counts.red.bans, (k) => k <= 5)
  );
}

/** 英雄所在的格子。 */
export function slotOf(slots: Slots, championId: string): SlotKey | null {
  for (const [k, v] of Object.entries(slots)) if (v === championId) return k as SlotKey;
  return null;
}

/** 把英雄放進格子；英雄若已在別格，原格清空（同一英雄只出現一次）。 */
export function place(slots: Slots, key: SlotKey, championId: string): Slots {
  const next: Slots = { ...slots };
  const from = slotOf(slots, championId);
  if (from) delete next[from];
  next[key] = championId;
  return next;
}

/** 交換兩格內容（可以有一格是空的）。 */
export function swap(slots: Slots, a: SlotKey, b: SlotKey): Slots {
  if (a === b) return slots;
  const next: Slots = { ...slots };
  const va = slots[a];
  const vb = slots[b];
  if (vb) next[a] = vb;
  else delete next[a];
  if (va) next[b] = va;
  else delete next[b];
  return next;
}

export function clear(slots: Slots, key: SlotKey): Slots {
  const next: Slots = { ...slots };
  delete next[key];
  return next;
}

/** 藍紅方對調（隊名由 UI 另外對調）。 */
export function swapSides(slots: Slots): Slots {
  const next: Slots = {};
  for (const [k, v] of Object.entries(slots)) {
    const { side, type, index } = parseSlot(k as SlotKey);
    next[slotKey(side === "blue" ? "red" : "blue", type, index)] = v;
  }
  return next;
}

/** 從瀏覽器讀回的資料可能是舊版或被改過：只保留合法格子與存在的英雄。 */
export function sanitizeSlots(raw: unknown, known: (id: string) => boolean): Slots {
  const out: Slots = {};
  if (!raw || typeof raw !== "object") return out;
  const seen = new Set<string>();
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^(blue|red)-(ban|pick)-[0-4]$/.test(k) || typeof v !== "string") continue;
    if (!known(v) || seen.has(v)) continue;
    seen.add(v);
    out[k as SlotKey] = v;
  }
  return out;
}

/** LoL Wiki（Meraki）位置代碼 → 本專案位置。Wiki 的輔助是 SUPPORT（Riot 對局資料才是 UTILITY）。 */
const WIKI_ROLE: Record<string, Role> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "mid",
  BOTTOM: "bot",
  SUPPORT: "support",
};

/** 全部 120 種位置排列（5 個位置）。 */
const ROLE_PERMUTATIONS: readonly Role[][] = (() => {
  const out: Role[][] = [];
  const walk = (left: Role[], acc: Role[]) => {
    if (left.length === 0) out.push(acc);
    left.forEach((r, i) => walk([...left.slice(0, i), ...left.slice(i + 1)], [...acc, r]));
  };
  walk([...ROLES], []);
  return out;
})();

/**
 * 依英雄推測每個選用格的位置（使用者 2026-11-06：BP 結束前英雄依選的順序排，第 1 格不一定是上路）。
 * 窮舉 120 種排法，取「每隻英雄盡量排到它的主要位置」的那一種：Wiki 位置清單第 1 個得 3 分、第 2 個 2 分、
 * 其餘 1 分，不在清單內 0 分；空格不計分（之後填入剩下的位置）。同分時取越接近格子原順序的排法。
 */
export function inferPickRoles(
  picks: ReadonlyArray<string | null | undefined>,
  positionsOf: (championId: string) => readonly string[],
): Role[] {
  const prefs = picks.map((id) => (id ? positionsOf(id).map((p) => WIKI_ROLE[p]) : null));
  let best = ROLE_PERMUTATIONS[0];
  let bestScore = -1;
  for (const perm of ROLE_PERMUTATIONS) {
    let score = 0;
    perm.forEach((role, i) => {
      const pref = prefs[i];
      if (!pref) return;
      const k = pref.indexOf(role);
      score += k < 0 ? 0 : Math.max(1, 3 - k);
    });
    if (score > bestScore) {
      bestScore = score;
      best = perm;
    }
  }
  return [...best];
}

/**
 * BP 結束後的換位（使用者 2026-11-06）：轉播畫面每一格固定對應一位選手，換位後英雄移到該選手的格子，
 * 格子順序就是真正的位置（上、野、中、下、輔）。只有「5 格都填滿、英雄組合完全相同、只是順序不同」才算，
 * 辨識漏讀一格不會被誤判成換位。
 */
export function isPickReorder(
  current: ReadonlyArray<string | null | undefined>,
  recognized: ReadonlyArray<string | null | undefined>,
): boolean {
  if (current.length !== SLOT_COUNT || recognized.length !== SLOT_COUNT) return false;
  if (current.some((v) => !v) || recognized.some((v) => !v)) return false;
  const a = [...current].sort();
  const b = [...recognized].sort();
  return a.every((v, i) => v === b[i]) && current.some((v, i) => v !== recognized[i]);
}

/**
 * 這張畫面的選用格可不可信（使用者 2026-11-10，ADR-297）：換位動畫中卡片在移動，同一隻英雄會被認到好幾格
 *（實測 GEN 對 LYON G2：尾選維克特進來時藍方讀成「嘉文、艾希、賽恩、賽恩、維克特」）。看板每放一格都會把英雄
 * 從原本的格子搬過去，重複的英雄就把其他英雄擠掉。真實 BP 同一隊、兩隊之間都不會重複，所以有重複的那一隊
 * 這一張不採用選用格，等畫面穩定再說。回傳不可信的那幾方。
 */
export function unreliablePickSides(
  picks: Record<"blue" | "red", ReadonlyArray<string | null | undefined>>,
): Set<"blue" | "red"> {
  const out = new Set<"blue" | "red">();
  const ids = (s: "blue" | "red") => picks[s].filter((v): v is string => !!v);
  for (const s of ["blue", "red"] as const) {
    const list = ids(s);
    if (new Set(list).size !== list.length) out.add(s);
  }
  const red = new Set(ids("red"));
  if (ids("blue").some((id) => red.has(id))) {
    out.add("blue");
    out.add("red");
  }
  return out;
}

/** 每方最後新出現的英雄（不看格子位置）。 */
export interface LastPicks {
  seen: Record<"blue" | "red", readonly string[]>;
  last: Record<"blue" | "red", string | null>;
}

/**
 * 記下每方最近一手（使用者 2026-11-07：尾選在換位時才認到，最近一手沒更新）。換位後最右邊那格不一定是最後選的，
 * 所以看「哪隻是新出現的」：只換順序不算新的；同時出現多隻取最右邊；沒有變化回傳同一個物件。
 */
export function nextLastPicks(
  prev: LastPicks | null,
  current: Record<"blue" | "red", readonly string[]>,
): LastPicks {
  if (!prev)
    return {
      seen: current,
      last: { blue: current.blue.at(-1) ?? null, red: current.red.at(-1) ?? null },
    };
  const lastOf = (side: "blue" | "red") => {
    const added = current[side].filter((id) => !prev.seen[side].includes(id));
    const kept = prev.last[side];
    return (
      added.at(-1) ?? (kept && current[side].includes(kept) ? kept : (current[side].at(-1) ?? null))
    );
  };
  const last = { blue: lastOf("blue"), red: lastOf("red") };
  const same = (side: "blue" | "red") =>
    last[side] === prev.last[side] && current[side].join() === prev.seen[side].join();
  return same("blue") && same("red") ? prev : { seen: current, last };
}

/** 開賽後局內資料整理出的最終 BP：雙方隊伍代碼與依位置（上、野、中、下、輔）排好的英雄 ID。 */
export interface FinalDraft {
  blue: { code: string; picks: readonly string[] };
  red: { code: string; picks: readonly string[] };
}

/**
 * 用最終 BP 校正一局的存檔（使用者 2026-11-06：BP 結束後選手換位，存下的是選的順序）：選用改成真正的位置並標記
 * 已確認，隊名改成實際藍紅方。禁用不動：LIVE 的格子依畫面位置辨識（左邊就是藍方），錯的只會是隊名。
 */
export function applyFinalDraft(
  saved: { slots?: Slots },
  final: FinalDraft,
): { slots: Slots; blueName: string; redName: string; confirmed: { blue: true; red: true } } {
  let slots: Slots = { ...(saved.slots ?? {}) };
  for (const side of ["blue", "red"] as const)
    final[side].picks.forEach((id, i) => (slots = { ...slots, [slotKey(side, "pick", i)]: id }));
  return {
    slots,
    blueName: final.blue.code,
    redName: final.red.code,
    confirmed: { blue: true, red: true },
  };
}

/** 系列賽頁 BP 紀錄的一局：伺服器資料（本機賽後資料、賽後存檔）。選用依位置排序，沒有時為空陣列。 */
export interface SeriesDraftGame {
  number: number;
  /** 本機對局 ID（BP 分析用當時的時間與名單）；只有賽後存檔時為 null。 */
  gameId: string | null;
  names: { blue: string; red: string };
  bans: { blue: string[]; red: string[] };
  picks: { blue: string[]; red: string[] };
  winner: string | null;
  patch: string | null;
}

/**
 * 組出一局要顯示的格子：伺服器資料最準（選用含真正位置），缺的部分才用瀏覽器裡 LIVE 頁存下的辨識結果補。
 * rolesKnown＝選用的順序就是上、野、中、下、輔（伺服器資料，或存檔已確認換位）。
 */
export function mergeSeriesDraft(
  server: SeriesDraftGame | null,
  saved: {
    slots?: Slots;
    blueName?: string;
    redName?: string;
    confirmed?: Partial<Record<DraftSide, boolean>>;
  } | null,
): { slots: Slots; names: { blue: string; red: string }; rolesKnown: Record<DraftSide, boolean> } {
  const slots: Slots = {};
  const rolesKnown = { blue: false, red: false };
  for (const side of ["blue", "red"] as const) {
    for (const type of ["ban", "pick"] as const) {
      const list = type === "ban" ? server?.bans[side] : server?.picks[side];
      for (let i = 0; i < SLOT_COUNT; i++) {
        const key = slotKey(side, type, i);
        const id = list?.length ? list[i] : saved?.slots?.[key];
        if (id) slots[key] = id;
      }
    }
    rolesKnown[side] = !!server?.picks[side].length || saved?.confirmed?.[side] === true;
  }
  return {
    slots,
    names: {
      blue: server?.names.blue ?? saved?.blueName ?? "Blue",
      red: server?.names.red ?? saved?.redName ?? "Red",
    },
    rolesKnown,
  };
}

/**
 * Series Ban 依路線分組。一隊一局的 5 隻英雄各走一路：已確認位置的直接照格子順序（上、野、中、下、輔），
 * 其他用 inferPickRoles 推算（Wiki 位置清單的第一個不是主要路線，單看它會全擠到同一路）。
 * 五路一律回傳、順序固定，版面才不跳動；同一路裡依傳入順序排，所以每一列是同一局。
 */
export function seriesBanByRole(
  teams: ReadonlyArray<{
    picks: ReadonlyArray<string | null | undefined>;
    rolesKnown?: boolean;
  }>,
  positionsOf: (championId: string) => readonly string[],
): Array<{ role: Role; ids: string[] }> {
  const groups = ROLES.map((role) => ({ role, ids: [] as string[] }));
  for (const { picks, rolesKnown } of teams) {
    const roles = rolesKnown ? ROLES : inferPickRoles(picks, positionsOf);
    picks.forEach((id, i) => {
      if (id) groups.find((g) => g.role === roles[i])?.ids.push(id);
    });
  }
  return groups;
}

/**
 * Series Ban：這一局之前雙方選過的英雄。整個系列有英雄重複選過就不是 Fearless（舊賽制），回傳空陣列。
 */
export function seriesBanOf(
  picksByGame: ReadonlyArray<readonly string[]>,
  index: number,
): string[] {
  const all = picksByGame.flat();
  if (new Set(all).size !== all.length) return [];
  return picksByGame.slice(0, index).flat();
}

/**
 * 開賽後來源給的 10 隻英雄與路線（ADR-126）轉成棋盤順序（上、野、中、下、輔）。
 * 英雄對不到、路線缺漏就回 null：寧可不校正，也不要蓋掉畫面辨識的結果。
 */
export function lineupFromLive(
  players: ReadonlyArray<{ side: DraftSide; role: string; champion: string }>,
  idOfSlug: (slug: string) => string | undefined,
): Record<DraftSide, string[]> | null {
  const roleOf = (r: string) => (r.toLowerCase() === "bottom" ? "bot" : r.toLowerCase());
  const side = (s: DraftSide) =>
    ROLES.map((role) => {
      const p = players.find((x) => x.side === s && roleOf(x.role) === role);
      return p ? idOfSlug(p.champion) : undefined;
    });
  const blue = side("blue");
  const red = side("red");
  if ([...blue, ...red].some((v) => !v)) return null;
  return { blue: blue as string[], red: red as string[] };
}
