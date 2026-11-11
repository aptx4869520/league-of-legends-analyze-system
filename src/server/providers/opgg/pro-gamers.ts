/**
 * OP.GG 職業選手清單（ADR-181）：`op.gg/lol/spectate/list/pro-gamer?region=…` 頁面內嵌的資料。
 * 這是公開網頁擷取，不是官方或授權 API。只取隊伍、暱稱、位置與 Riot ID；牌位等數字改用 Riot API 重新取得。
 * 頁面格式（2026-11-08 實測）：Next.js RSC 字串裡有 `"teamId":N,"team":{…"members":[{nickname, position,
 * summoners:[{game_name, tagline}]}]}`。
 */
import { OPGG_REGIONS, type ProListedAccount } from "@/lib/domain/pro-soloq";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export class OpggBlockedError extends Error {
  constructor(readonly status: number) {
    super(`OP.GG 拒絕請求（${status}），沿用快取`);
    this.name = "OpggBlockedError";
  }
}

export const opggProListUrl = (region: string) =>
  `https://op.gg/lol/spectate/list/pro-gamer?region=${encodeURIComponent(region)}`;

export async function fetchProListHtml(region: string, fetchImpl: FetchLike = fetch) {
  const res = await fetchImpl(opggProListUrl(region), {
    headers: { "User-Agent": "Mozilla/5.0 (personal non-commercial research)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new OpggBlockedError(res.status);
  const html = await res.text();
  // 人機驗證頁沒有選手資料；當作被擋，不嘗試繞過。
  if (!html.includes('\\"members\\"') && !html.includes('"members"'))
    throw new OpggBlockedError(res.status);
  return html;
}

/** 從 start（"{"）找到對應的 "}"，略過字串內的括號。 */
export function matchBrace(s: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
  }
  return -1;
}

interface RawTeam {
  name?: string;
  short_name?: string | null;
  members?: Array<{
    nickname?: string;
    position?: string | null;
    authority?: string;
    summoners?: Array<{ game_name?: string | null; tagline?: string | null }>;
  }>;
}

/** 頁面 HTML → 帳號清單。只收 authority 為 PROGAMER 的成員（排除實況主、教練）。 */
export function parseProList(html: string, region: string): ProListedAccount[] {
  const platform = OPGG_REGIONS[region];
  if (!platform) return [];
  // RSC 字串是 JSON 再包一層 JS 字串：先還原跳脫。
  const text = html
    .replace(/\\\\/g, "\u0000")
    .replace(/\\"/g, '"')
    .replace(/\u0000/g, "\\");
  const out: ProListedAccount[] = [];
  const seen = new Set<string>();
  const marker = /"teamId":\d+,"team":\{/g;
  for (let m = marker.exec(text); m; m = marker.exec(text)) {
    const start = m.index + m[0].length - 1;
    const end = matchBrace(text, start);
    if (end < 0) continue;
    let team: RawTeam;
    try {
      team = JSON.parse(text.slice(start, end + 1)) as RawTeam;
    } catch {
      continue;
    }
    if (!team.name) continue;
    for (const member of team.members ?? []) {
      if (member.authority !== "PROGAMER" || !member.nickname) continue;
      for (const s of member.summoners ?? []) {
        if (!s.game_name || !s.tagline) continue;
        const key = `${s.game_name}#${s.tagline}`.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          platform,
          teamName: team.name,
          teamShort: team.short_name ?? null,
          playerName: member.nickname,
          position: member.position ?? null,
          gameName: s.game_name,
          tagline: s.tagline,
        });
      }
    }
  }
  return out;
}
