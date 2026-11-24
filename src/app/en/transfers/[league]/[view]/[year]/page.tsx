import type { Metadata } from "next";
import { PublicTransfers } from "@/features/transfers/public-transfers";

/** 公開版歷年轉會期的英文版：`/en/transfers/<賽區>/<檢視>/<年份>/`。 */
export const metadata: Metadata = {
  title: "LoL Transfers",
  description:
    "Past League of Legends off-season transfers: the players who played the most in each season, compared across two seasons.",
};

export default function PublicTransfersEnYearPage(
  props: PageProps<"/en/transfers/[league]/[view]/[year]">,
) {
  return <PublicTransfers params={props.params} lang="en" />;
}
