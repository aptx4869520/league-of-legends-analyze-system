import { getLiveGameService } from "@/server/services/esports/live-game-service";
import { capturePreGameInBackground } from "@/server/services/esports/pregame-odds";

/** 即時分析頁輪詢用（ADR-035）：選定賽事某一局的延遲資料。 */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/live/[eventId]">) {
  const { eventId } = await ctx.params;
  if (!/^\d{1,30}$/.test(eventId))
    return Response.json({ error: "賽事 ID 格式不符" }, { status: 400 });
  const n = Number(new URL(request.url).searchParams.get("game"));
  try {
    const view = await getLiveGameService().game(eventId, Number.isInteger(n) && n > 0 ? n : null);
    if (!view) return Response.json({ error: "找不到賽事" }, { status: 404 });
    // 頁面開著時每 15 秒輪詢一次：順便記錄每局賽前盤口（ADR-280；每場每分鐘最多一次，不等結果）。
    void getLiveGameService()
      .schedule()
      .then((s) => {
        const item = s?.items.find((i) => i.eventId === eventId);
        if (item) capturePreGameInBackground(item);
      })
      .catch(() => {});
    return Response.json(
      { data: view, meta: { source: "lolesports-web", dataMode: "delayed" } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    // 畫面不顯示來源與錯誤細節（ADR-517）；細節留在伺服器記錄。
    console.error("[api] 外部資料取得失敗：", (err as Error).message);
    return Response.json({ error: "暫時無法取得資料" }, { status: 502 });
  }
}
