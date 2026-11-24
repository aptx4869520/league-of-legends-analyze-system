/**
 * 支援的賽事（ADR-024，取代 ADR-010 的範圍）。
 * - featured：使用者常看的賽事（LCK、LPL、世界賽、MSI、First Stand、EWC，ADR-106），英雄數據、首頁賽程預設只看這些。
 * - 其他一級聯賽與國際賽只匯入供 Elo 等跨賽區計算使用，英雄數據可切換「全部賽區」納入。
 * 新增賽事時在此加入一筆設定即可，不得在 feature 程式中寫死賽事代碼。
 */
export interface CompetitionConfig {
  /** 內部穩定 ID，不得變更。 */
  id: string;
  /** 顯示用英文名稱。 */
  name: string;
  /** 顯示用縮寫。 */
  code: string;
  kind: "league" | "international";
  region: string | null;
  /** 常看的賽事（預設顯示範圍）。 */
  featured: boolean;
  /** 預設 BP 規則（`src/lib/draft/rules.ts`）；可在 BP 看板開始前切換。 */
  rulesetId?: string;
  /** 各資料來源的賽事代碼（例如 Oracle's Elixir 的 league 欄位）。 */
  sourceCodes?: Record<string, string[]>;
}

// 順序就是全站的顯示順序：依賽事規模，國際賽在前（使用者 2026-11-06）。
export const SUPPORTED_COMPETITIONS: readonly CompetitionConfig[] = [
  {
    id: "worlds",
    name: "World Championship",
    code: "Worlds",
    kind: "international",
    region: null,
    featured: true,
    sourceCodes: { "oracles-elixir": ["WLDs", "Worlds"] },
  },
  {
    id: "msi",
    name: "Mid-Season Invitational",
    code: "MSI",
    kind: "international",
    region: null,
    featured: true,
  },
  {
    id: "ewc",
    name: "Esports World Cup",
    code: "EWC",
    kind: "international",
    region: null,
    featured: true,
  },
  {
    id: "first-stand",
    name: "First Stand",
    code: "FST",
    kind: "international",
    region: null,
    featured: true,
  },
  {
    id: "lck",
    name: "League of Legends Champions Korea",
    code: "LCK",
    kind: "league",
    region: "KR",
    featured: true,
    sourceCodes: { "oracles-elixir": ["LCK"] },
  },
  {
    id: "lpl",
    name: "League of Legends Pro League",
    code: "LPL",
    kind: "league",
    region: "CN",
    featured: true,
    sourceCodes: { "oracles-elixir": ["LPL"] },
  },
  {
    id: "lec",
    name: "LoL EMEA Championship",
    code: "LEC",
    kind: "league",
    region: "EMEA",
    featured: false,
  },
  {
    id: "lcs",
    name: "League of Legends Championship Series",
    code: "LCS",
    kind: "league",
    region: "NA",
    featured: false,
  },
  {
    id: "lcp",
    name: "League of Legends Championship Pacific",
    code: "LCP",
    kind: "league",
    region: "APAC",
    featured: false,
  },
  {
    id: "cblol",
    name: "Circuit Brazilian League of Legends",
    code: "CBLOL",
    kind: "league",
    region: "BR",
    featured: false,
  },
];

export const FEATURED_COMPETITION_IDS: readonly string[] = SUPPORTED_COMPETITIONS.filter(
  (c) => c.featured,
).map((c) => c.id);

/** `?comp=all`：全部賽區（含非常看）。 */
export const ALL_COMPETITIONS = "all";

/**
 * 解析賽事篩選參數：未指定 → 常看賽事（key 為 null）；"all" → 全部（ids 為 undefined，不篩選）；
 * 已知賽事 ID → 該賽事；其他值視為未指定。
 */
export function resolveCompetitionFilter(comp: unknown): {
  key: string | null;
  ids: string[] | undefined;
} {
  if (comp === ALL_COMPETITIONS) return { key: ALL_COMPETITIONS, ids: undefined };
  if (typeof comp === "string" && SUPPORTED_COMPETITIONS.some((c) => c.id === comp))
    return { key: comp, ids: [comp] };
  return { key: null, ids: [...FEATURED_COMPETITION_IDS] };
}

export function competitionLabel(key: string | null): string {
  if (key === null) return "主賽區";
  if (key === ALL_COMPETITIONS) return "全部賽區";
  return SUPPORTED_COMPETITIONS.find((c) => c.id === key)?.code ?? key;
}

/** lolesports 聯盟代稱與本專案賽事 ID 不一致的對照；其餘代稱與賽事 ID 相同。 */
export const LOLESPORTS_LEAGUE_ALIASES: Readonly<Record<string, string>> = {
  first_stand: "first-stand",
  ewc_lol: "ewc",
  "cblol-brazil": "cblol",
};
