/**
 * LoL Esports Global Power Rankings 頁面擷取（ADR-029，ADR-020 個人非商用）。
 * 資料來自公開網頁內嵌的 Apollo SSR 快取（`ApolloSSRDataTransport`），不是公開文件化的官方 API；
 * 只負責取得、解析與正規化，不寫檔案（快取由 service 處理）。2026-11-03 實測 2025、2026 年皆可解析。
 */
import { z } from "zod";
import type {
  GprInternational,
  GprLeague,
  GprLeagueStrength,
  GprSnapshot,
  GprTeam,
} from "@/lib/domain/gpr";

export const gprPageUrl = (year: number) => `https://lolesports.com/zh-TW/gpr/${year}/current`;

export class GprError extends Error {}

const winLoss = z.object({ wins: z.number(), losses: z.number() });
const gpr = z.object({
  gprScore: z.number(),
  rank: z.number(),
  dateCalculated: z.string(),
});
const league = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  image: z.string().nullish(),
});
const tournament = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  state: z.string(),
  league: z.object({ name: z.string(), regionSlug: z.string().nullish() }),
  standings: z.array(z.object({ team: z.object({ id: z.string() }), placement: z.number() })),
});
const teamGpr = z.object({
  averageOpponentGPR: z.number().nullish(),
  teamMatchRecord: winLoss,
  teamGameRecord: winLoss,
  currentTeamGPR: gpr,
  previousTeamGPR: gpr.nullish(),
  teamGPRHistory: z.array(gpr).nullish(),
  team: z.object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
    slug: z.string(),
    image: z.string().nullish(),
    homeLeague: league.nullish(),
  }),
  tournaments: z.array(z.object({ tournamentRecord: winLoss, tournament })).nullish(),
});
const leagueElo = z.object({
  leagueElo: z.number(),
  league,
  currentYearRecord: winLoss,
  previousYearRecord: winLoss,
});

const TRANSPORT = '(window[Symbol.for("ApolloSSRDataTransport")] ??= []).push(';

/** 取出頁面中所有 Apollo 查詢結果（rehydrate 與串流事件兩種形式都可能出現）。 */
export function apolloResults(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let pos = 0;
  for (;;) {
    const start = html.indexOf(TRANSPORT, pos);
    if (start < 0) break;
    const end = html.indexOf("</script>", start);
    if (end < 0) break;
    pos = end;
    // 內容是 JS 物件字面值：結尾有 `)`，值可能是 undefined；換成 JSON 後再解析。
    const body = html
      .slice(start + TRANSPORT.length, end)
      .trim()
      .replace(/\)\s*;?\s*$/, "")
      .replace(/(?<=[:,[])undefined(?=[,}\]])/g, "null");
    let block: {
      rehydrate?: Record<string, { data?: Record<string, unknown> }>;
      events?: Array<{ value?: { data?: Record<string, unknown> } }>;
    };
    try {
      block = JSON.parse(body);
    } catch {
      continue;
    }
    for (const r of Object.values(block.rehydrate ?? {})) if (r.data) out.push(r.data);
    for (const e of block.events ?? []) if (e.value?.data) out.push(e.value.data);
  }
  return out;
}

const toLeague = (l: z.infer<typeof league>): GprLeague => ({
  id: l.id,
  name: l.name,
  slug: l.slug,
  image: l.image ?? null,
});

function eventOf(slug: string): GprInternational["event"] {
  if (slug.startsWith("first_stand")) return "first_stand";
  if (slug.startsWith("msi")) return "msi";
  if (slug.startsWith("worlds")) return "worlds";
  return "other";
}

/** 解析 GPR 頁面；頁面格式改變、找不到隊伍時丟出 GprError（呼叫端保留舊快取）。 */
export function parseGprPage(html: string, year: number): GprSnapshot {
  const teams = new Map<string, GprTeam>();
  const leagues = new Map<string, GprLeagueStrength>();
  for (const data of apolloResults(html)) {
    for (const raw of (data.teamGPR as unknown[] | undefined) ?? []) {
      const p = teamGpr.safeParse(raw);
      if (!p.success) throw new GprError(`隊伍格式不符：${p.error.issues[0]?.message}`);
      const t = p.data;
      const international = (t.tournaments ?? [])
        .filter((r) => r.tournament.league.regionSlug === "intl")
        .map((r) => ({
          event: eventOf(r.tournament.slug),
          name: r.tournament.league.name,
          state: r.tournament.state,
          placement:
            r.tournament.state === "completed"
              ? (r.tournament.standings.find((s) => s.team.id === t.team.id)?.placement ?? null)
              : null,
          record: { wins: r.tournamentRecord.wins, losses: r.tournamentRecord.losses },
        }));
      teams.set(t.team.id, {
        id: t.team.id,
        code: t.team.code,
        name: t.team.name,
        slug: t.team.slug,
        image: t.team.image ?? null,
        league: t.team.homeLeague ? toLeague(t.team.homeLeague) : null,
        rank: t.currentTeamGPR.rank,
        score: t.currentTeamGPR.gprScore,
        previousRank: t.previousTeamGPR?.rank ?? null,
        previousScore: t.previousTeamGPR?.gprScore ?? null,
        matchRecord: { wins: t.teamMatchRecord.wins, losses: t.teamMatchRecord.losses },
        gameRecord: { wins: t.teamGameRecord.wins, losses: t.teamGameRecord.losses },
        averageOpponentScore: t.averageOpponentGPR ?? null,
        history: (t.teamGPRHistory ?? [])
          .map((h) => ({ date: h.dateCalculated, rank: h.rank, score: h.gprScore }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        international,
      });
    }
    for (const raw of (data.leagueELO as unknown[] | undefined) ?? []) {
      const p = leagueElo.safeParse(raw);
      if (!p.success) throw new GprError(`賽區格式不符：${p.error.issues[0]?.message}`);
      leagues.set(p.data.league.id, {
        league: toLeague(p.data.league),
        score: p.data.leagueElo,
        currentYear: p.data.currentYearRecord,
        previousYear: p.data.previousYearRecord,
      });
    }
  }
  if (teams.size === 0) throw new GprError("頁面中找不到 GPR 隊伍資料（頁面格式可能已改變）");
  const sorted = [...teams.values()].sort((a, b) => a.rank - b.rank || b.score - a.score);
  const dates = sorted.flatMap((t) => t.history.map((h) => h.date));
  return {
    year,
    calculatedAt: dates.length > 0 ? dates.reduce((a, b) => (a > b ? a : b)) : null,
    teams: sorted,
    leagues: [...leagues.values()].sort((a, b) => b.score - a.score),
  };
}

export async function fetchGprSnapshot(
  year: number,
  fetchImpl: typeof fetch = fetch,
): Promise<GprSnapshot> {
  const res = await fetchImpl(gprPageUrl(year), {
    headers: { "user-agent": "Mozilla/5.0 (personal non-commercial; Wardlight)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new GprError(`HTTP ${res.status}`);
  return parseGprPage(await res.text(), year);
}

/** lolesports 首頁（內嵌所有賽事的名稱、代稱與 Logo；2026-11-03 實測含 Worlds、MSI、First Stand、EWC 與各賽區）。 */
export const LOLESPORTS_HOME_URL = "https://lolesports.com/zh-TW";

export interface LolesportsLeague {
  id: string;
  name: string;
  slug: string;
  image: string;
}

const leagueWithImage = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  image: z.string().min(1),
});

/** 解析頁面中所有 `leagues` 查詢結果（同一賽事只留一筆）。 */
export function parseLolesportsLeagues(html: string): LolesportsLeague[] {
  const out = new Map<string, LolesportsLeague>();
  for (const data of apolloResults(html)) {
    for (const raw of (data.leagues as unknown[] | undefined) ?? []) {
      const p = leagueWithImage.safeParse(raw);
      if (p.success) out.set(p.data.id, p.data);
    }
  }
  if (out.size === 0) throw new GprError("頁面中找不到賽事列表（頁面格式可能已改變）");
  return [...out.values()];
}

export async function fetchLolesportsLeagues(
  fetchImpl: typeof fetch = fetch,
): Promise<LolesportsLeague[]> {
  const res = await fetchImpl(LOLESPORTS_HOME_URL, {
    headers: { "user-agent": "Mozilla/5.0 (personal non-commercial; Wardlight)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new GprError(`HTTP ${res.status}`);
  return parseLolesportsLeagues(await res.text());
}
