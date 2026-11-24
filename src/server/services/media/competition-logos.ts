/**
 * 賽事 Logo（lolesports 首頁內嵌的賽事列表，公開網頁擷取、非官方 API，ADR-020／ADR-029 同一來源）。
 * 下載到 data/cache/media/competitions/，對應寫在 competitions.json；不寫資料庫、不改 schema。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { LOLESPORTS_LEAGUE_ALIASES } from "@/lib/config/competitions";
import path from "node:path";
import type { Competition } from "@/lib/domain/esports";
import {
  fetchLolesportsLeagues,
  LOLESPORTS_HOME_URL,
  type LolesportsLeague,
} from "@/server/providers/lolesports-gpr/client";
import { mediaDir, sniffImageType } from "./media-service";

export interface CompetitionLogoIndex {
  meta: { sourceUrl: string; fetchedAt: string; basis: "personal-noncommercial" };
  /** 本專案賽事 ID → 檔名。 */
  logos: Record<string, string>;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** lolesports 賽事 → 本專案賽事（對不到回傳 null）。 */
export function matchCompetition(
  league: LolesportsLeague,
  competitions: readonly Competition[],
): Competition | null {
  const alias = LOLESPORTS_LEAGUE_ALIASES[league.slug];
  return (
    competitions.find((c) => c.id === (alias ?? league.slug)) ??
    competitions.find(
      (c) => norm(c.code) === norm(league.name) || norm(c.name) === norm(league.name),
    ) ??
    null
  );
}

const indexFile = (dir: string) => path.join(dir, "competitions.json");

export async function syncCompetitionLogos(options: {
  competitions: readonly Competition[];
  fetchImpl?: typeof fetch;
  dir?: string;
  now?: () => Date;
  log?: (m: string) => void;
}): Promise<{ matched: number; saved: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? (() => {});
  const dir = options.dir ?? mediaDir();
  const leagues = await fetchLolesportsLeagues(fetchImpl);
  mkdirSync(path.join(dir, "competitions"), { recursive: true });
  const logos: Record<string, string> = {};
  let matched = 0;
  for (const league of leagues) {
    const c = matchCompetition(league, options.competitions);
    if (!c) continue;
    matched++;
    const res = await fetchImpl(league.image.replace(/^http:\/\//, "https://"), {
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      log(`${c.code}：下載失敗 HTTP ${res.status}`);
      continue;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const type = sniffImageType(bytes);
    if (!type) {
      log(`${c.code}：不是可辨識的圖片格式，略過`);
      continue;
    }
    const file = `${c.id.replace(/[^A-Za-z0-9_-]/g, "_")}.${type}`;
    writeFileSync(path.join(dir, "competitions", file), bytes);
    logos[c.id] = file;
    log(`${c.code}：${league.name}`);
  }
  const data: CompetitionLogoIndex = {
    meta: {
      sourceUrl: LOLESPORTS_HOME_URL,
      fetchedAt: (options.now?.() ?? new Date()).toISOString(),
      basis: "personal-noncommercial",
    },
    logos,
  };
  writeFileSync(`${indexFile(dir)}.tmp`, JSON.stringify(data));
  renameSync(`${indexFile(dir)}.tmp`, indexFile(dir));
  return { matched, saved: Object.keys(logos).length };
}

let cached: { mtimeMs: number; data: CompetitionLogoIndex } | null = null;

/** 賽事 Logo 路徑（/media/competitions/...）；尚未同步或沒有圖片時回傳 null。 */
export function competitionLogoSrc(competitionId: string): string | null {
  const file = indexFile(mediaDir());
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  const mtimeMs = statSync(/*turbopackIgnore: true*/ file).mtimeMs;
  if (cached?.mtimeMs !== mtimeMs) {
    cached = {
      mtimeMs,
      data: JSON.parse(
        readFileSync(/*turbopackIgnore: true*/ file, "utf8"),
      ) as CompetitionLogoIndex,
    };
  }
  const name = cached.data.logos[competitionId];
  return name ? `/media/competitions/${name}` : null;
}
