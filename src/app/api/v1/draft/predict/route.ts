import { connection } from "next/server";
import { currentLineup, getDraftPredictor } from "@/server/services/draft/draft-predictor";

/** 英雄 ID 清單；`max` 防止異常大的請求（每方禁選各 5、Fearless 已用最多 40）。 */
const ids = (v: unknown, max = 5): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, max) : [];

/**
 * 下一手禁選預測（AI_ANALYSIS §6.2）。POST
 * { blueTeamId?, redTeamId?, blue: { bans, picks }, red: { bans, picks }, first?, unavailable? }，
 * 英雄用本專案的英雄 ID（Data Dragon key）。隊伍可省略，省略時只依版本計算。
 */
export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  const side = (v: unknown) => {
    const o = (v ?? {}) as Record<string, unknown>;
    return { bans: ids(o.bans), picks: ids(o.picks) };
  };
  const team = (v: unknown) => (typeof v === "string" && v ? v : null);
  const teams = { blue: team(body.blueTeamId), red: team(body.redTeamId) };
  const result = getDraftPredictor().predict({
    state: {
      blue: side(body.blue),
      red: side(body.red),
      first: body.first === "red" ? "red" : "blue",
    },
    players: {
      blue: teams.blue ? currentLineup(teams.blue) : [],
      red: teams.red ? currentLineup(teams.red) : [],
    },
    teams,
    before: Date.now(),
    unavailable: ids(body.unavailable, 40),
  });
  return Response.json({
    data: result,
    meta: { source: "local-model", dataMode: "manual", note: "模型估計，非機率保證" },
  });
}
