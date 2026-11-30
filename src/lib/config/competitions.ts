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
  /**
   * cup＝盃賽（KeSPA Cup、德瑪西亞盃、亞運、LCK Season Opening…，使用者 2026-11-25）：只列賽程、比分與名次，
   * 不算進任何統計（評分、成就、戰績、Elo、教練勝率）；判斷一律用 countsForStats()。
   */
  kind: "league" | "international" | "cup" | "showmatch";
  region: string | null;
  /** 盃賽存進資料庫時的類別（資料表只接受 league／international，不改 schema）：國內盃 league、跨國盃 international。 */
  dbKind?: "league" | "international";
  /** 盃賽：Leaguepedia 賽事頁名稱的比對規則（sync:cups 用來找賽事頁，只收正賽、不收資格賽）。 */
  leaguepediaPages?: RegExp;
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
  // 盃賽（使用者 2026-11-25）：一線隊伍參加、有冠軍的盃賽，只列賽程與名次、不算統計；從 2023 年回補。
  {
    id: "kespa-cup",
    name: "LoL KeSPA Cup",
    code: "KeSPA",
    kind: "cup",
    dbKind: "league",
    region: "KR",
    featured: false,
    leaguepediaPages: /^\d{4} LoL KeSPA Cup$/,
  },
  {
    id: "demacia-cup",
    name: "Demacia Cup",
    code: "Demacia",
    kind: "cup",
    dbKind: "league",
    region: "CN",
    featured: false,
    leaguepediaPages: /^(Demacia Cup \d{4}|\d{4} Demacia Cup Global Invitational)$/,
  },
  {
    id: "asian-games",
    name: "Asian Games",
    code: "AG",
    kind: "cup",
    dbKind: "international",
    region: null,
    featured: false,
    leaguepediaPages: /^\d{4} Asian Games$/,
  },
  {
    id: "lck-opening",
    name: "LCK Season Opening",
    code: "Opening",
    kind: "cup",
    dbKind: "league",
    region: "KR",
    featured: false,
    leaguepediaPages: /^LCK \d{4} Season Opening$/,
  },
  // 表演賽（使用者 2026-11-25：歸成第二類 Showmatch，只放在賽程裡）：全明星、Classic Showmatch、
  // 亞運國家隊評估賽、Red Bull 活動、傳奇選手賽。不列名次、不進 Events 清單、不算統計。
  {
    id: "showmatch",
    name: "Showmatch",
    code: "Show",
    kind: "showmatch",
    dbKind: "international",
    region: null,
    featured: false,
    // 只收 LCK、LPL 與國際賽相關的表演賽（其他賽區的 Classic Showmatch 不收）。
    leaguepediaPages:
      /^(KOREA Pre Evaluation for \d{4} Asian Games|LPL All-Star \d{4}|\d{4} Red Bull League of Its Own|\d{4} T1 Red Bull PC Bang TAKE OVER|LOL Legends Match on CHZZK|(LCK|LPL)\/.+\/(Classic )?Showmatch|\d{4} (Mid-Season Invitational|Season World Championship)\/.*Showmatch)$/,
  },
];

/** 表演賽（只放在賽程裡）。 */
export const SHOWMATCH_COMPETITIONS: readonly CompetitionConfig[] = SUPPORTED_COMPETITIONS.filter(
  (c) => c.kind === "showmatch",
);

/** 盃賽（只列賽程與名次、不算統計）。 */
export const CUP_COMPETITIONS: readonly CompetitionConfig[] = SUPPORTED_COMPETITIONS.filter(
  (c) => c.kind === "cup",
);

/**
 * 這個賽事算不算進統計（評分、成就、戰績、Elo、教練勝率、對戰紀錄）：盃賽不算，其餘都算。
 * 新增統計時，凡是不靠 competitionIds 明確指定賽事的查詢，都要用這個過濾（使用者 2026-11-25）。
 */
export function countsForStats(competitionId: string): boolean {
  const kind = SUPPORTED_COMPETITIONS.find((c) => c.id === competitionId)?.kind;
  return kind !== "cup" && kind !== "showmatch";
}

/** 不算統計的賽事（盃賽＋表演賽）：隊伍戰績、Elo 等查詢排除用。 */
export const NO_STATS_COMPETITION_IDS: readonly string[] = SUPPORTED_COMPETITIONS.filter(
  (c) => !countsForStats(c.id),
).map((c) => c.id);

/** 存進資料庫的類別：盃賽用 dbKind（資料表只接受 league／international）。 */
export function dbKindOf(c: CompetitionConfig): "league" | "international" {
  return c.kind === "cup" || c.kind === "showmatch" ? (c.dbKind ?? "league") : c.kind;
}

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
