import { getHupuScoreService } from "@/server/services/predict/hupu-score-service";

/** 虎撲評分卡點開選手時載入（ADR-046）：某局某位選手按讚最多的 20 則回覆。 */
export async function GET(_request: Request, ctx: RouteContext<"/api/v1/hupu/replies/[itemId]">) {
  const { itemId } = await ctx.params;
  if (!/^\d{1,12}$/.test(itemId))
    return Response.json({ error: "評分對象 ID 格式不符" }, { status: 400 });
  const service = getHupuScoreService();
  if (!service.enabled()) return Response.json({ error: "功能未開啟" }, { status: 404 });
  try {
    const r = await service.replies(Number(itemId));
    return Response.json(
      { data: r.replies, meta: { source: "hupu", fetchedAt: r.fetchedAt, stale: r.stale } },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (err) {
    // 畫面不顯示來源與錯誤細節（ADR-517）；細節留在伺服器記錄。
    console.error("[api] 外部資料取得失敗：", (err as Error).message);
    return Response.json({ error: "暫時無法取得資料" }, { status: 502 });
  }
}
