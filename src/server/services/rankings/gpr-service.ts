/**
 * 全球排行榜（LoL Esports GPR，ADR-029）：每年一個快取檔 data/cache/gpr/{年}.json，不改資料庫 schema。
 * 檔案內含來源、取得時間與使用依據（AGENTS 第 5 條）。
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { GprSnapshot, GprTeam } from "@/lib/domain/gpr";
import { fetchGprSnapshot, gprPageUrl } from "@/server/providers/lolesports-gpr/client";

export interface GprCacheMeta {
  sourceUrl: string;
  fetchedAt: string;
  basis: "personal-noncommercial";
}

export interface GprCacheFile {
  meta: GprCacheMeta;
  snapshot: GprSnapshot;
}

const defaultDir = () => path.join(process.cwd(), "data", "cache", "gpr");

export async function syncGpr(
  year: number,
  options: { fetchImpl?: typeof fetch; dir?: string; now?: () => Date } = {},
): Promise<GprCacheFile> {
  // 解析失敗會在寫檔前丟出錯誤，舊快取保持不變。
  const snapshot = await fetchGprSnapshot(year, options.fetchImpl);
  const data: GprCacheFile = {
    meta: {
      sourceUrl: gprPageUrl(year),
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
    },
    snapshot,
  };
  const dir = options.dir ?? defaultDir();
  const file = path.join(dir, `${year}.json`);
  mkdirSync(dir, { recursive: true });
  // 先寫暫存檔再改名，避免頁面讀到寫一半的檔案。
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
  return data;
}

const cache = new Map<string, { mtimeMs: number; data: GprCacheFile }>();

/** 讀某年的快取；尚未同步回傳 null。檔案沒變就用記憶體中的版本。 */
export function readGpr(year: number, dir = defaultDir()): GprCacheFile | null {
  const file = path.join(dir, `${year}.json`);
  if (!existsSync(file)) return null;
  const mtimeMs = statSync(file).mtimeMs;
  const hit = cache.get(file);
  if (hit?.mtimeMs === mtimeMs) return hit.data;
  const data = JSON.parse(readFileSync(file, "utf8")) as GprCacheFile;
  cache.set(file, { mtimeMs, data });
  return data;
}

/** 已同步的年份（新到舊）。 */
export function gprYears(dir = defaultDir()): number[] {
  // 執行期讀本機快取資料夾，不需要建置時追蹤（避免 Turbopack 把整個專案打包進伺服器輸出）。
  if (!existsSync(/*turbopackIgnore: true*/ dir)) return [];
  return readdirSync(/*turbopackIgnore: true*/ dir)
    .map((f) => /^(\d{4})\.json$/.exec(f)?.[1])
    .filter((y): y is string => !!y)
    .map(Number)
    .sort((a, b) => b - a);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * 本專案隊伍對應到 GPR 隊伍：兩邊 ID 不同，先比簡稱、再比名稱（忽略大小寫與符號）。
 * 簡稱重複時（不同賽區同簡稱）必須名稱也相近才採用；最後才用唯一的名稱前綴比對（贊助商改名常見）。
 */
export function findGprTeam(
  snapshot: GprSnapshot,
  team: { code: string | null; name: string },
): GprTeam | null {
  const name = norm(team.name);
  const byName = snapshot.teams.find((t) => norm(t.name) === name);
  if (byName) return byName;
  // 只接受「GPR 名稱＝本機名稱＋後綴」（贊助商冠名），反過來會把二軍（Karmine Corp Blue）配給一軍。
  const base = norm(team.name.replace(/\s*\(.*\)\s*$/, ""));
  const similar = (t: GprTeam) => base.length >= 4 && norm(t.name).startsWith(base);
  if (team.code) {
    const code = norm(team.code);
    const byCode = snapshot.teams.filter((t) => norm(t.code) === code);
    if (byCode.length === 1) return byCode[0];
    const hit = byCode.find(similar);
    if (hit) return hit;
  }
  // 名稱前綴相同且唯一（例如 Team Liquid ↔ Team Liquid Alienware、LYON ↔ LYON (2024 American Team)）。
  const byPrefix = snapshot.teams.filter(similar);
  return byPrefix.length === 1 ? byPrefix[0] : null;
}

/** 本專案隊伍 ID → GPR 名次；對不上的隊伍不會出現。teams 在前面的優先配對，所以現役隊伍要先傳。 */
export function gprRankByTeamId<T extends { id: string; code: string | null; name: string }>(
  snapshot: GprSnapshot | null,
  teams: readonly T[],
): Map<string, number> {
  const out = new Map<string, number>();
  if (!snapshot) return out;
  const paired = pairGprTeams(snapshot, teams);
  for (const g of snapshot.teams) {
    const team = paired.get(g.id);
    if (team) out.set(team.id, g.rank);
  }
  return out;
}

/** 依 GPR 名次由高到低；沒有名次的排在後面，彼此依隊名排序（ADR-103）。 */
export function compareByGprRank(ranks: ReadonlyMap<string, number>) {
  return (a: { id: string; name: string }, b: { id: string; name: string }) => {
    const ra = ranks.get(a.id) ?? Number.POSITIVE_INFINITY;
    const rb = ranks.get(b.id) ?? Number.POSITIVE_INFINITY;
    return ra === rb ? a.name.localeCompare(b.name) : ra - rb;
  };
}

/** GPR 隊伍 ID → 本專案隊伍（排行榜連到隊伍頁、顯示本機 Logo 用）。 */
export function pairGprTeams<T extends { code: string | null; name: string }>(
  snapshot: GprSnapshot,
  teams: readonly T[],
): Map<string, T> {
  const out = new Map<string, T>();
  // 兩輪（使用者 2026-11-26：GPR 的 TT＝ThunderTalk Gaming 被同簡稱的 Team TheShy 先搶走）：
  // 先配名稱完全相同的，剩下的 GPR 隊伍才用簡稱、名稱前綴配，避免名單前面的同簡稱隊伍佔走位置。
  const paired = new Set<T>();
  for (const team of teams) {
    const name = norm(team.name);
    const g = snapshot.teams.find((t) => norm(t.name) === name);
    if (g && !out.has(g.id)) {
      out.set(g.id, team);
      paired.add(team);
    }
  }
  for (const team of teams) {
    if (paired.has(team)) continue;
    const g = findGprTeam(snapshot, team);
    if (g && !out.has(g.id)) out.set(g.id, team);
  }
  return out;
}
