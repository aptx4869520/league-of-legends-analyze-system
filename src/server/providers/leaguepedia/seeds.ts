/**
 * 賽事種子序（例如世界賽「LPL #3」）：Leaguepedia 賽事主頁「Participants」段落的參賽名單表格。
 * 這份資料不在 Cargo 裡，只能解析頁面 wikitext（2026-11-04 實測 2026 世界賽頁）：
 *   | rowspan="4" |{{RegionIcon|CN}} China ||1||1|| {{team|AL CN}} || 日期 || [[LPL/2026 Season/...|...]] Champion
 *   | 3||3|| {{team|TES}} || 日期 || [[LPL/...]] Winner          ← 同賽區後續列沒有賽區欄
 * 賽區取資格來源連結的第一段（LPL、LCK…），沒有連結時用 RegionIcon 對照。
 * 同一隊出現多次（例如從 Play-In 晉級的列種子欄為「Q」）時保留有數字種子的那筆。
 * 隊伍模板的簡稱（{{team|LYON24}}）要交給 wiki 展開才知道隊伍頁名，見 parseTeamLinks。
 */

export interface SeedRow {
  /** {{team|X}} 的 X。 */
  template: string;
  league: string | null;
  seed: number | null;
}

export interface TeamSeed {
  /** Leaguepedia 隊伍頁名（與對局表的隊名相同）。 */
  page: string;
  /** 顯示名，例如 "LYON"。 */
  name: string;
  /** 簡稱，例如 "GEN"；查不到時為 null。 */
  short: string | null;
  league: string;
  seed: number;
}

/** RegionIcon 代碼 → 賽區聯賽（資格來源沒有連結時才用）。 */
const REGION_LEAGUE: Record<string, string> = {
  kr: "LCK",
  cn: "LPL",
  na: "LCS",
  emea: "LEC",
  eu: "LEC",
  apac: "LCP",
  br: "CBLOL",
  vn: "VCS",
};

/** 解析 wikitext 中「Region||Seed||…||Team」表格的每一列。 */
export function parseSeedRows(wikitext: string): SeedRow[] {
  const rows: SeedRow[] = [];
  let inTable = false;
  let region: string | null = null;
  for (const raw of wikitext.split("\n")) {
    const line = raw.trim();
    if (/^!\s*Region\s*\|\|\s*Seed\s*\|\|/i.test(line)) {
      inTable = true;
      region = null;
      continue;
    }
    if (!inTable) continue;
    if (line.startsWith("|}")) {
      inTable = false;
      continue;
    }
    if (!line.startsWith("|") || line.startsWith("|-")) continue;
    const cells = line
      .replace(/^\|/, "")
      .split("||")
      .map((c) => c.trim());
    const icon = cells[0]?.match(/\{\{\s*RegionIcon\s*\|\s*([^}|]+)/i);
    if (icon) {
      region = icon[1].trim().toLowerCase();
      cells.shift();
    }
    const teamIndex = cells.findIndex((c) => /\{\{\s*team\s*\|/i.test(c));
    if (teamIndex < 0) continue;
    const template = cells[teamIndex].match(/\{\{\s*team\s*\|\s*([^}|]+)/i)![1].trim();
    const seed = Number.parseInt(cells[0] ?? "", 10);
    const link = cells
      .slice(teamIndex + 1)
      .join("||")
      .match(/\[\[\s*([A-Za-z0-9 ]+?)\s*\//);
    rows.push({
      template,
      league: link?.[1] ?? (region ? (REGION_LEAGUE[region] ?? null) : null),
      seed: Number.isFinite(seed) ? seed : null,
    });
  }
  return rows;
}

/**
 * 從 {{team|A}}\n{{team|B}}… 展開後的 wikitext 依序取出隊伍頁名與顯示名
 * （<span class="teamname">[[頁名|顯示名]]</span>）。
 */
export function parseTeamLinks(expanded: string): Array<{ page: string; name: string }> {
  return [...expanded.matchAll(/class="teamname">\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)].map((m) => ({
    page: m[1].trim(),
    name: (m[2] ?? m[1]).trim(),
  }));
}

/** 合併列、隊伍頁名與簡稱；同一隊保留有數字種子的那筆，沒有賽區或種子的列略過。 */
export function buildTeamSeeds(
  rows: readonly SeedRow[],
  links: ReadonlyArray<{ page: string; name: string }>,
  shortByPage: ReadonlyMap<string, string>,
): TeamSeed[] {
  const byPage = new Map<string, TeamSeed>();
  rows.forEach((r, i) => {
    const link = links[i];
    if (!link || r.seed === null || !r.league || byPage.has(link.page)) return;
    byPage.set(link.page, {
      page: link.page,
      name: link.name,
      short: shortByPage.get(link.page) ?? null,
      league: r.league,
      seed: r.seed,
    });
  });
  return [...byPage.values()];
}
