/**
 * 積分排位（單雙排）的段位規則與段位分布（使用者 2026-11-11：地圖頁的 Rank 分頁，ADR-390）。
 * 規則以 Riot 官方支援頁為準（2026-05 版），只放查得到原文的事實；Wiki 或媒體說法沒有官方原文的不列。
 * 段位分布 Riot 沒有公開，用第三方快照（LoLValue，經 ExpCarry 整理），標來源與日期，手動更新。
 * 頂尖段位的實際門檻每天變，由 `npm run sync:apex-cutoffs` 從 Riot API 抓（apex-cutoffs-service）。
 */

export type RankedTier =
  | "iron"
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "emerald"
  | "diamond"
  | "master"
  | "grandmaster"
  | "challenger";

export interface TierInfo {
  id: RankedTier;
  name: string;
  /** 有 IV–I 四個分級；Apex（大師以上）沒有分級。 */
  divisions: boolean;
  /** 該段位玩家占比（%，第三方快照）。 */
  share: number;
  /** 該段位以上的累計占比（%）＝「前 X%」。 */
  topShare: number;
  /** 占比是推估（大師以上，Riot API 每區最多回傳 1 萬筆）。 */
  estimated?: boolean;
}

/** 由低到高。 */
export const TIERS: readonly TierInfo[] = [
  { id: "iron", name: "Iron", divisions: true, share: 3.7, topShare: 100 },
  { id: "bronze", name: "Bronze", divisions: true, share: 15.7, topShare: 96.3 },
  { id: "silver", name: "Silver", divisions: true, share: 20.6, topShare: 80.5 },
  { id: "gold", name: "Gold", divisions: true, share: 23.3, topShare: 59.9 },
  { id: "platinum", name: "Platinum", divisions: true, share: 18.4, topShare: 36.6 },
  { id: "emerald", name: "Emerald", divisions: true, share: 13.5, topShare: 18.2 },
  { id: "diamond", name: "Diamond", divisions: true, share: 3.9, topShare: 4.7 },
  { id: "master", name: "Master", divisions: false, share: 0.68, topShare: 0.74, estimated: true },
  {
    id: "grandmaster",
    name: "Grandmaster",
    divisions: false,
    share: 0.041,
    topShare: 0.058,
    estimated: true,
  },
  {
    id: "challenger",
    name: "Challenger",
    divisions: false,
    share: 0.017,
    topShare: 0.017,
    estimated: true,
  },
];

export const DISTRIBUTION_SOURCE = {
  name: "LoLValue（ExpCarry 整理）",
  url: "https://expcarry.com/lol-rank-distribution",
  /** 資料日期（快照）。 */
  asOf: "2026-10-27",
  scope: "單雙排、15 個伺服器合計 16,886,712 名有段位的玩家（不含未定位）",
  basis: "personal-noncommercial",
  dataMode: "historical",
} as const;

export const RULES_SOURCE = {
  name: "Riot 官方支援頁",
  urls: [
    "https://support.riotgames.com/en-us/league-of-legends/gameplay/placements-promotions-series-demotions-and-decay",
    "https://support.riotgames.com/en-us/league-of-legends/gameplay/master-grandmaster-and-challenger-the-apex-tiers",
    "https://support.riotgames.com/en-us/league-of-legends/rewards/ranked-years-seasons-and-end-of-season-rewards",
  ],
  verifiedAt: "2026-11-11",
  basis: "personal-noncommercial",
  dataMode: "manual",
} as const;

/** 晉級、降級、定位：一行一條（Riot 原文整理）。 */
export const LADDER_RULES: ReadonlyArray<{ label: string; text: string }> = [
  { label: "LP", text: "每個分級 100 LP；勝負加減多少看隱藏分（MMR）和目前段位的差距。" },
  {
    label: "Promotion",
    text: "到 100 LP 直接升一級，多的 LP 帶過去；分級 I 滿 100 升到下一段位的 IV。沒有晉級賽。",
  },
  {
    label: "Demotion",
    text: "LP 掉到 0 以下降一級，例如 Silver III 5 LP 輸 20 變 Silver IV 85 LP。跨段位降級有保護，降下去後依實力落在 25／50／75 LP。",
  },
  {
    label: "Placement",
    text: "每個排位佇列 5 場定位賽，定位賽輸了不扣分；最高只能定到 Diamond III。",
  },
  { label: "Master", text: "Diamond I 滿 100 LP 升大師；剛升上的前 3 場有降級保護。" },
];

/** 掉分（只有 Diamond 以上）：每打一場存的天數、上限、存天數用完後每天扣的 LP。 */
export const DECAY_RULES: ReadonlyArray<{
  tiers: RankedTier[];
  label: string;
  daysPerGame: number;
  maxDays: number;
  lpPerDay: number;
}> = [
  { tiers: ["diamond"], label: "Diamond", daysPerGame: 7, maxDays: 28, lpPerDay: 50 },
  {
    tiers: ["master", "grandmaster", "challenger"],
    label: "Master+",
    daysPerGame: 1,
    maxDays: 14,
    lpPerDay: 75,
  },
];

export const DECAY_NOTE =
  "存的天數每天少 1，用完才開始扣 LP；扣到 0 會降級，大師以上掉出後回到 Diamond II。賽季最後一天 23:45 還會扣一次，結算前要多留一天。";

/** 宗師、菁英的最低 LP：除了排名要在名額內，LP 也要到這個數字。 */
export const APEX_MIN_LP = { grandmaster: 400, challenger: 800 } as const;

/** 單雙排名額上限（Riot 官方表）；表上沒列的伺服器留空。 */
export const APEX_SEATS: Partial<Record<string, { grandmaster: number; challenger: number }>> = {
  kr: { grandmaster: 700, challenger: 300 },
  na1: { grandmaster: 700, challenger: 300 },
  euw1: { grandmaster: 700, challenger: 300 },
  br1: { grandmaster: 500, challenger: 200 },
  jp1: { grandmaster: 100, challenger: 50 },
};

export const APEX_NOTE =
  "宗師、菁英要同時滿足兩個條件：LP 到最低門檻，而且比該區最後一名高。名單每天當地午夜重算一次，所以實際門檻每天變。";

/** 本季賽制：只列 Riot 官方頁查得到的。 */
export const SEASON_RULES: ReadonlyArray<{ label: string; text: string }> = [
  {
    label: "Seasons",
    text: "一年分三個賽季，1 月、4 月、8 月開始；賽季之間段位延續，不重置。",
  },
  {
    label: "Reset",
    text: "新年度才重置：起始大約比去年最後段位低一整個段位，最高從 Emerald I 開始。",
  },
  {
    label: "Apex LP",
    text: `宗師至少 ${APEX_MIN_LP.grandmaster} LP、菁英至少 ${APEX_MIN_LP.challenger} LP，低於門檻就掉回去。`,
  },
];

export const SEASON_NOTE =
  "媒體報導的 2026 改制（大師以上閃退算整場輸、補位保護 Aegis of Valor 的細節等）在 Riot 支援頁查不到原文，先不列。";

/**
 * 段位的金屬色（取自官方徽章的主色，ADR-394）：卡片外框與分布長條的漸層用，[亮, 暗]。
 * 菁英是金＋藍兩色，外框用金、長條加藍色高光。
 */
export const TIER_COLORS: Record<RankedTier, readonly [string, string]> = {
  iron: ["#8f7f7a", "#3b302d"],
  bronze: ["#c98a66", "#5e3524"],
  silver: ["#b9c6d6", "#4f5d70"],
  gold: ["#e6b65a", "#7a5418"],
  platinum: ["#6ec4c8", "#1f5e63"],
  emerald: ["#3fd19e", "#11583f"],
  diamond: ["#8a96ff", "#2a2f8f"],
  master: ["#c27bff", "#5a1f8f"],
  grandmaster: ["#ff6a4f", "#7a1610"],
  challenger: ["#f4d27a", "#2f6fa8"],
};

/**
 * 段位詳情區的規則摘要（ADR-396）：只從上面已查證的規則組成，不另寫行銷式介紹。
 * 頂尖段位的實際門檻由畫面另外帶入（各伺服器每天不同）。
 */
export function tierFacts(tier: RankedTier): string[] {
  const order = TIERS.map((t) => t.id);
  const i = order.indexOf(tier);
  const next = TIERS[i + 1]?.name;
  const prev = TIERS[i - 1]?.name;
  const facts: string[] = [];
  const info = TIERS[i];
  if (info.divisions) {
    facts.push(
      next === "Master"
        ? "分 IV、III、II、I 四級，每級 100 LP；Diamond I 滿 100 LP 升 Master。"
        : `分 IV、III、II、I 四級，每級 100 LP；I 滿 100 LP 升 ${next} IV。`,
    );
    if (prev) facts.push(`IV 掉到 0 LP 以下會降到 ${prev} I，跨段位降級有保護，降下去落在 25／50／75 LP。`);
    else facts.push("最低段位，IV 不會再往下降。");
  }
  if (tier === "emerald") facts.push("新年度重置時起始段位最高到 Emerald I。");
  if (tier === "diamond") {
    facts.push("定位賽最高只能定到 Diamond III。");
    const d = DECAY_RULES[0];
    facts.push(
      `會掉分：每打一場存 ${d.daysPerGame} 天（上限 ${d.maxDays} 天），存的天數用完後每天扣 ${d.lpPerDay} LP。`,
    );
  }
  if (tier === "master" || tier === "grandmaster" || tier === "challenger") {
    const d = DECAY_RULES[1];
    if (tier === "master") facts.push("不分級，依 LP 排名；剛升上的前 3 場有降級保護。");
    if (tier === "grandmaster")
      facts.push(
        `至少 ${APEX_MIN_LP.grandmaster} LP，而且要比該區最後一名宗師高；名單每天當地午夜重算。`,
      );
    if (tier === "challenger")
      facts.push(
        `至少 ${APEX_MIN_LP.challenger} LP，而且要比該區最後一名菁英高；名額最少，名單每天當地午夜重算。`,
      );
    facts.push(
      `會掉分：每打一場存 ${d.daysPerGame} 天（上限 ${d.maxDays} 天），用完後每天扣 ${d.lpPerDay} LP，掉出後回到 Diamond II。`,
    );
  }
  return facts;
}
