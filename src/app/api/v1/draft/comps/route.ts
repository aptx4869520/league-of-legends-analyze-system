import { connection } from "next/server";
import type { CompRoles } from "@/lib/draft/comp-forecast";
import { ROLES } from "@/lib/draft/next-pick";
import { compModel, forecastTeam } from "@/server/services/draft/comp-forecast";
import { currentLineup, getDraftPredictor } from "@/server/services/draft/draft-predictor";

/** 英雄 ID 清單；`max` 防止異常大的請求。 */
const ids = (v: unknown, max = 5): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x).slice(0, max) : [];

/**
 * 陣容預測。POST { blueTeamId?, redTeamId?, blue: { bans, picks }, red: { bans, picks }, unavailable? }。
 * `limit` 每隊幾組（3 或 5）；`keep: { blue, red }` 是畫面上正在顯示的陣容（每組路線 → 英雄），還有可能的會留著。
 * 雙方都選過一隻才有結果，否則 data 為 null。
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
  const blue = side(body.blue);
  const red = side(body.red);
  const meta = { source: "local-model", dataMode: "manual", note: "模型估計，非機率保證" };
  // 一方選了第一隻就開始（使用者 2026-11-08）；還沒選的一方不預測。
  if (blue.picks.length === 0 && red.picks.length === 0) return Response.json({ data: null, meta });

  const predictor = getDraftPredictor();
  const before = Date.now();
  const taken = [
    ...blue.bans,
    ...red.bans,
    ...blue.picks,
    ...red.picks,
    ...ids(body.unavailable, 40),
  ];
  const limit = body.limit === 5 ? 5 : 3;
  const keepBody = (body.keep ?? {}) as Record<string, unknown>;
  const keepOf = (v: unknown): CompRoles[] =>
    Array.isArray(v)
      ? v
          .slice(0, 5)
          .filter(
            (c): c is CompRoles =>
              !!c && ROLES.every((r) => typeof (c as Record<string, unknown>)[r] === "string"),
          )
      : [];
  const forecast = (teamId: string | null, own: string[], other: string[], keep: unknown) =>
    own.length === 0
      ? { locked: [], comps: [] }
      : forecastTeam(
          predictor,
          {
            teamId,
            lineup: teamId ? currentLineup(teamId) : [],
            locked: own,
            opposingPicks: other,
            unavailable: new Set(taken.filter((id) => !own.includes(id))),
            before,
          },
          keepOf(keep),
          compModel,
          limit,
        );
  const blueTeam = team(body.blueTeamId);
  const redTeam = team(body.redTeamId);
  return Response.json({
    data: {
      blue: forecast(blueTeam, blue.picks, red.picks, keepBody.blue),
      red: forecast(redTeam, red.picks, blue.picks, keepBody.red),
      model: {
        version: compModel.version,
        trained: compModel.fittedAt !== null,
        nextInShown:
          (limit === 5 ? compModel.evaluation?.nextInFive : compModel.evaluation?.nextInShown) ??
          null,
      },
    },
    meta,
  });
}
