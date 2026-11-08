import { getLiveGameService } from "@/server/services/esports/live-game-service";

/** 即時分析頁輪詢用（ADR-035）：選定賽事某一局的延遲資料。 */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/live/[eventId]">) {
  const { eventId } = await ctx.params;
  if (!/^\d{1,30}$/.test(eventId))
    return Response.json({ error: "賽事 ID 格式不符" }, { status: 400 });
  const n = Number(new URL(request.url).searchParams.get("game"));
  try {
    const view = await getLiveGameService().game(eventId, Number.isInteger(n) && n > 0 ? n : null);
    if (!view) return Response.json({ error: "找不到賽事" }, { status: 404 });
    return Response.json(
      { data: view, meta: { source: "lolesports-web", dataMode: "delayed" } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    return Response.json({ error: `來源暫時無法取得：${(err as Error).message}` }, { status: 502 });
  }
}
