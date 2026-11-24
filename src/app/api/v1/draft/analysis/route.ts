import { connection } from "next/server";
import { analyzeDraft } from "@/server/services/draft/draft-analysis";

const ids = (v: unknown, max = 5): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, max) : [];

/**
 * BP 分析（ADR-109）。POST
 * { blueTeamId?, redTeamId?, blue: { bans, picks }, red: { bans, picks }, first?, rolesKnown?, lastPicks?, unavailable?, gameId?, log?, pickOrder? }。
 * 勝率、評分都是本機模型估計；`log` 為 { eventId, game } 時，10 手選完會存下預測供賽後比對。
 */
export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  const side = (v: unknown) => {
    const o = (v ?? {}) as Record<string, unknown>;
    return { bans: ids(o.bans), picks: ids(o.picks) };
  };
  const text = (v: unknown) => (typeof v === "string" && v ? v : null);
  const known = (body.rolesKnown ?? {}) as Record<string, unknown>;
  const log = (body.log ?? null) as { eventId?: unknown; game?: unknown } | null;
  const gameId = text(body.gameId);
  const last = (body.lastPicks ?? null) as Record<string, unknown> | null;
  // 選角先後（ADR-472）：雙方都要是陣列才採用。
  const order = (body.pickOrder ?? null) as Record<string, unknown> | null;
  const pickOrder =
    order && Array.isArray(order.blue) && Array.isArray(order.red)
      ? { blue: ids(order.blue), red: ids(order.red) }
      : null;
  const data = analyzeDraft({
    blue: side(body.blue),
    red: side(body.red),
    first: body.first === "red" ? "red" : "blue",
    blueTeamId: text(body.blueTeamId),
    redTeamId: text(body.redTeamId),
    rolesKnown: { blue: known.blue === true, red: known.red === true },
    lastPicks: last ? { blue: text(last.blue), red: text(last.red) } : null,
    unavailable: ids(body.unavailable, 40),
    pickOrder,
    gameId,
    log:
      log && typeof log.eventId === "string" && typeof log.game === "number"
        ? { eventId: log.eventId, game: log.game }
        : null,
  });
  return Response.json({
    data,
    meta: {
      source: "local-model",
      dataMode: gameId ? "historical" : "manual",
      note: "模型估計，非機率保證",
    },
  });
}
