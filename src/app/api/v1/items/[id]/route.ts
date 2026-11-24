import { riftShopItems } from "@/lib/catalog/item-groups";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { consistentWikiItems } from "@/server/services/catalog/wiki-items";

/**
 * 道具懸停卡片用（分析頁的出裝圖示）：單一道具與合成路徑上的道具、Wiki 係數。
 * 版本以 `?v=` 指定（與畫面上的圖示同一版本）；資料來自本機 Data Dragon 快取，不對外連線。
 */
export async function GET(request: Request, ctx: RouteContext<"/api/v1/items/[id]">) {
  const { id } = await ctx.params;
  const version = new URL(request.url).searchParams.get("v") ?? "";
  if (!/^\d{1,8}$/.test(id) || !/^\d+\.\d+\.\d+$/.test(version))
    return Response.json({ error: "道具 ID 或版本格式不符" }, { status: 400 });
  const service = getCatalogService();
  const item = service.item(id, version);
  if (!item) return Response.json({ error: "找不到道具" }, { status: 404 });
  const related = [...item.from, ...item.into]
    .map((x) => service.item(x, version))
    .filter((x) => x !== null);
  const wiki = consistentWikiItems(riftShopItems(service.items(version)));
  return Response.json({
    data: {
      item,
      related,
      wiki: wiki?.byId[id] ?? null,
      wikiDate: wiki?.meta.lastModified?.slice(0, 10) ?? null,
    },
  });
}
