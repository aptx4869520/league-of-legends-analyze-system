import { getCatalogService } from "@/server/services/catalog/catalog-service";

/**
 * 英雄懸停卡片用（分析頁的英雄頭像）：單一英雄的名稱、稱號、定位與技能。
 * 版本以 `?v=` 指定（與畫面上的圖示同一版本）；資料來自本機 Data Dragon 快取，不對外連線。
 */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/champions/[slug]">) {
  const { slug } = await ctx.params;
  const version = new URL(request.url).searchParams.get("v") ?? "";
  if (!/^[A-Za-z0-9]{1,40}$/.test(slug) || !/^\d+\.\d+\.\d+$/.test(version))
    return Response.json({ error: "英雄代稱或版本格式不符" }, { status: 400 });
  const champion = getCatalogService().champion(slug, version);
  if (!champion) return Response.json({ error: "找不到英雄" }, { status: 404 });
  // 一併回傳與前一個已同步版本的差異，卡片顯示改版資訊（沒有前一版時為 null）。
  return Response.json({
    data: champion,
    changes: getCatalogService().championChanges(slug, version),
  });
}
