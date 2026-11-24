import { connection } from "next/server";
import { lookupSeriesBan } from "@/server/services/draft/series-ban";

/**
 * 看重播時補 Series Ban。POST { teams: [隊伍 ID, 隊伍 ID], seen: [已讀到的英雄 ID] }，
 * 認得出是哪一局就回第幾局與前幾局的選用，認不出回 null（資料庫沒有這場、或還分不出來）。
 */
export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as {
    teams?: unknown;
    seen?: unknown;
  } | null;
  const teams = Array.isArray(body?.teams) ? body.teams : [];
  const seen = Array.isArray(body?.seen)
    ? body.seen.filter((x): x is string => typeof x === "string").slice(0, 20)
    : [];
  if (teams.length !== 2 || teams.some((t) => typeof t !== "string" || !t))
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  return Response.json({
    data: lookupSeriesBan([teams[0], teams[1]], seen),
    meta: { source: "local-history", dataMode: "historical" },
  });
}
