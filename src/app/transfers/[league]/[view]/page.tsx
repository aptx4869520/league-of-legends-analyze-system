import type { Metadata } from "next";
import { PublicTransfers } from "@/features/transfers/public-transfers";

/**
 * 公開版轉會頁（ADR-485）：給 `npm run export:transfers` 產生靜態快照、上傳 Cloudflare Pages。
 * 網址與靜態主機上相同（`/transfers/<賽區>/<檢視>/`），頁面載入後 Next 的路由不會把網址改到不存在的路徑。
 * 與站內版的差別：不顯示站內導覽列、不連到任何私人頁、賽區用文字代碼（不用 Riot 商標）、
 * 頁尾標示資料來源授權（Leaguepedia，CC BY-SA）與 Riot「Legal Jibber Jabber」聲明。
 * 本機仍受存取控制（proxy.ts），只有擁有者與名單上的朋友看得到這個路由；公開的只有匯出的快照。
 */
export const metadata: Metadata = {
  // 分頁標題只放英文名稱（使用者 2026-11-20，ADR-491）。
  title: "LoL Transfers",
  description:
    "英雄聯盟各大賽區的休賽季轉會：每個位置上季選手、新賽季人選、續約、合約與傳言。資料來自 Leaguepedia，每天更新。",
};

export default function PublicTransfersPage(props: PageProps<"/transfers/[league]/[view]">) {
  return <PublicTransfers params={props.params} />;
}
