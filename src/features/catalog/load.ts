import { connection } from "next/server";
import { getCatalogService } from "@/server/services/catalog/catalog-service";

/** 頁面共用：解析 ?version= 並取得 catalog 狀態（請求時執行）。 */
export async function loadCatalog(
  searchParams: Promise<Record<string, string | string[] | undefined>>,
) {
  await connection();
  const sp = await searchParams;
  const requested = typeof sp.version === "string" ? sp.version : null;
  const service = getCatalogService();
  const resolution = service.resolveVersion(requested);
  const status = service.status();
  // 非 active 版本時，連結需帶上版本參數以保持一致（AC-07）。
  const versionQuery =
    resolution.version && !resolution.fallback && requested ? `?version=${resolution.version}` : "";
  return { service, resolution, status, versionQuery };
}
