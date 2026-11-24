import type { Metadata } from "next";
import { PublicTransfers } from "@/features/transfers/public-transfers";

/** 公開版的歷年轉會期（ADR-500）：`/transfers/<賽區>/<檢視>/<年份>/`，版面與本季的公開頁相同，只多傳年份。 */
export const metadata: Metadata = {
  title: "LoL Transfers",
  description:
    "英雄聯盟各大賽區歷年休賽季轉會：比對兩季實際上場最多的選手。資料來自本站比賽資料與 Leaguepedia。",
};

export default function PublicTransfersYearPage(
  props: PageProps<"/transfers/[league]/[view]/[year]">,
) {
  return <PublicTransfers params={props.params} />;
}
