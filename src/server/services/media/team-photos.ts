/**
 * 隊伍合照（使用者 2026-11-06：隊伍頁背景改用選手合照，半透明）：Leaguepedia Cargo `TeamRosterPhotos`
 * （FileName、Team、Tournament、Hide；SortDate 多為空，2026-11-06 實測）。每隊挑最新一張下載到
 * `data/cache/media/team-photos/`（規則 11：靜態圖下載到本機），索引存 `team-photos.json`，經 `/media/team-photos/` 提供。
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { mediaDir, sniffImageType } from "./media-service";

export interface TeamPhotoRow {
  file: string;
  team: string;
  tournament: string;
}

interface TeamPhotoIndex {
  fetchedAt: string;
  /** 內部隊伍 ID → 本機檔名與來源（主圖）；more 是同一年其他賽事的合照，背景輪播用（使用者 2026-11-25）。 */
  files: Record<
    string,
    {
      file: string;
      source: string;
      tournament: string;
      more?: Array<{ file: string; source: string; tournament: string }>;
    }
  >;
}

const dir = () => path.join(mediaDir(), "team-photos");
const indexFile = () => path.join(dir(), "index.json");
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 讀取指定隊伍（Leaguepedia 隊伍頁名）的合照列表，排除隱藏的；每 40 隊一批。 */
export async function fetchTeamRosterPhotos(
  client: Pick<LeaguepediaClient, "query">,
  teams: readonly string[],
): Promise<TeamPhotoRow[]> {
  const out: TeamPhotoRow[] = [];
  for (let i = 0; i < teams.length; i += 40) {
    const rows = await client.query({
      tables: "TeamRosterPhotos=TRP",
      fields: "TRP.FileName=FileTitle,TRP.Team=TeamName,TRP.Tournament=Event,TRP.Hide=Hidden",
      where: `TRP.Team IN (${teams
        .slice(i, i + 40)
        .map(quote)
        .join(",")})`,
    });
    for (const r of rows)
      if ((r.Hidden ?? "") !== "1" && r.FileTitle && r.TeamName)
        out.push({
          file: r.FileTitle.trim(),
          team: r.TeamName.trim(),
          tournament: (r.Event ?? "").trim(),
        });
  }
  return out;
}

/** 同一年的優先順序：世界賽 > EWC > MSI > 其他（聯賽、盃賽）。 */
// 世界賽只比對 World Championship／Worlds：Esports World Cup 名稱裡也有 World（2026-11-06 誤判 T1）。
const EVENT_RANK = [/world championship|worlds/i, /esports world cup|ewc/i, /mid-season|msi/i];
const yearOf = (r: TeamPhotoRow) =>
  Math.max(0, ...[r.tournament, r.file].flatMap((t) => (t.match(/20\d\d/g) ?? []).map(Number)));
const rankOf = (r: TeamPhotoRow) => {
  const i = EVENT_RANK.findIndex((re) => re.test(`${r.tournament} ${r.file}`));
  return i < 0 ? EVENT_RANK.length : i;
};

/** 挑一張最新的合照：年份大的優先，同年依賽事順序；沒有年份的排最後。 */
export function pickTeamPhoto(rows: readonly TeamPhotoRow[]): TeamPhotoRow | null {
  return [...rows].sort((a, b) => yearOf(b) - yearOf(a) || rankOf(a) - rankOf(b))[0] ?? null;
}

/** 背景輪播最多幾張。 */
export const MAX_TEAM_PHOTOS = 4;

/**
 * 挑輪播用的合照（使用者 2026-11-25：背景可以輪播不同樣式）：只取最新一年（陣容相同），
 * 依 pickTeamPhoto 的順序排，最多 MAX_TEAM_PHOTOS 張；第一張就是 pickTeamPhoto 的結果。
 */
export function pickTeamPhotos(
  rows: readonly TeamPhotoRow[],
  max = MAX_TEAM_PHOTOS,
): TeamPhotoRow[] {
  const best = pickTeamPhoto(rows);
  if (!best) return [];
  const year = yearOf(best);
  const seen = new Set<string>();
  return [...rows]
    .filter((r) => yearOf(r) === year)
    .sort((a, b) => rankOf(a) - rankOf(b))
    .filter((r) => !seen.has(r.file) && seen.add(r.file))
    .slice(0, max);
}

export function readTeamPhotoIndex(): TeamPhotoIndex | null {
  const file = indexFile();
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as TeamPhotoIndex;
  } catch {
    return null;
  }
}

/** 隊伍合照網址（帶索引時間當版本）；沒同步或沒有合照時為 null。 */
export function teamPhotoSrc(teamId: string): string | null {
  return teamPhotoSrcs(teamId)[0] ?? null;
}

/** 隊伍全部合照網址（主圖在前，背景輪播用）；缺檔的略過。 */
export function teamPhotoSrcs(teamId: string): string[] {
  const index = readTeamPhotoIndex();
  const hit = index?.files[teamId];
  if (!hit) return [];
  const v = statSync(indexFile()).mtimeMs.toString(36);
  return [hit.file, ...(hit.more ?? []).map((m) => m.file)]
    .filter((f) => existsSync(path.join(dir(), f)))
    .map((f) => `/media/team-photos/${f}?v=${v}`);
}

/**
 * 下載每隊挑出的合照：先以 MediaWiki imageinfo 取得 Fandom CDN 縮圖網址（寬 1600，Special:FilePath 會回 403，
 * 2026-11-06 實測），再依實際格式存檔；已存在且來源相同的略過。
 * `teams`：內部隊伍 ID → 該隊的 Leaguepedia 隊伍頁名。
 */
export async function syncTeamPhotos(options: {
  client: Pick<LeaguepediaClient, "query" | "imageUrls">;
  teams: Map<string, string[]>;
  log?: (m: string) => void;
  delayMs?: number;
}): Promise<{ saved: number; total: number }> {
  const log = options.log ?? (() => {});
  mkdirSync(dir(), { recursive: true });
  const byName = new Map<string, string>();
  for (const [id, names] of options.teams) for (const n of names) byName.set(n, id);
  const rows = await fetchTeamRosterPhotos(options.client, [...byName.keys()]);
  const grouped = new Map<string, TeamPhotoRow[]>();
  for (const r of rows) {
    const id = byName.get(r.team);
    if (id) grouped.set(id, [...(grouped.get(id) ?? []), r]);
  }
  const picks = new Map(
    [...grouped].flatMap(([id, list]) => {
      const chosen = pickTeamPhotos(list);
      return chosen.length > 0 ? [[id, chosen] as const] : [];
    }),
  );
  const urls = await options.client.imageUrls(
    [...picks.values()].flatMap((list) => list.map((b) => b.file)),
    1600,
  );
  const prev = readTeamPhotoIndex();
  const prevBySource = new Map<string, string>();
  for (const f of Object.values(prev?.files ?? {}))
    for (const x of [f, ...(f.more ?? [])]) prevBySource.set(x.source, x.file);
  const files: TeamPhotoIndex["files"] = {};
  let saved = 0;
  for (const [id, list] of picks) {
    const got: Array<{ file: string; source: string; tournament: string }> = [];
    for (const [n, row] of list.entries()) {
      const file0 = `${id.replace(/[^A-Za-z0-9_-]/g, "_")}${n === 0 ? "" : `-${n}`}`;
      const old = prevBySource.get(row.file);
      // 同一張來源已下載過（檔名可能是別的序號）：沿用，不重抓。
      if (old && existsSync(path.join(dir(), old))) {
        got.push({ file: old, source: row.file, tournament: row.tournament });
        continue;
      }
      const url = urls.get(row.file);
      if (!url) {
        log(`略過 ${id}：找不到圖檔 ${row.file}`);
        continue;
      }
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) {
        log(`略過 ${id}：${res.status}`);
        continue;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const ext = sniffImageType(bytes);
      if (!ext) {
        log(`略過 ${id}：不是圖片`);
        continue;
      }
      // 序號檔名可能被舊的另一張佔用：用來源雜湊區分，避免覆蓋仍在用的檔案。
      const taken = new Set(got.map((g) => g.file));
      let file = `${file0}.${ext}`;
      if (taken.has(file) || [...prevBySource.values()].includes(file))
        file = `${file0}-${Buffer.from(row.file).toString("base64url").slice(0, 8)}.${ext}`;
      writeFileSync(path.join(dir(), file), bytes);
      got.push({ file, source: row.file, tournament: row.tournament });
      saved += 1;
      log(`已存 ${file}（${row.file}）`);
      await new Promise((r) => setTimeout(r, options.delayMs ?? 600));
    }
    if (got.length > 0) files[id] = { ...got[0], more: got.slice(1) };
  }
  writeFileSync(
    indexFile(),
    `${JSON.stringify({ fetchedAt: new Date().toISOString(), files } satisfies TeamPhotoIndex)}\n`,
  );
  return { saved, total: Object.keys(files).length };
}
