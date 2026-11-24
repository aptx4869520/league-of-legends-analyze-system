import type { Metadata } from "next";
import { PublicTransfers } from "@/features/transfers/public-transfers";

/**
 * 公開版轉會頁的英文版（使用者 2026-11-24：只在公開站提供中英切換）：`/en/transfers/<賽區>/<檢視>/`，
 * 與中文版 `/transfers/<賽區>/<檢視>/` 內容相同、介面文字換成英文，由 `npm run export:transfers` 一併匯出。
 */
export const metadata: Metadata = {
  title: "LoL Transfers",
  description:
    "League of Legends off-season transfers for every major league: last season's player, next season's pick, re-signings, contracts, rumors, ratings and news. Data from Leaguepedia, updated daily.",
};

export default function PublicTransfersEnPage(props: PageProps<"/en/transfers/[league]/[view]">) {
  return <PublicTransfers params={props.params} lang="en" />;
}
