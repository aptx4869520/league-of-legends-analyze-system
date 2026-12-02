import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { PageShell } from "@/features/shell/page-shell";
import { TransferBoard } from "@/features/transfers/transfer-board";
import { TRANSFER_LEAGUES } from "@/server/services/esports/transfers-service";

export const metadata: Metadata = { title: "轉會 · Wardlight" };

/**
 * 轉會頁（ADR-055）：賽區 Logo 分頁，每隊一張卡片列出各位置「上季 → 新賽季」。
 * 資料來自 Leaguepedia 名單異動（npm run sync:transfers），只有官方確認的消息，沒有消息的位置顯示「–」。
 */
export default function TransfersPage(props: PageProps<"/transfers">) {
  return (
    <PageShell>
      <h1 className="sr-only">轉會</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Board searchParams={props.searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Board({ searchParams }: Pick<PageProps<"/transfers">, "searchParams">) {
  const sp = await searchParams;
  const league =
    typeof sp.league === "string" && TRANSFER_LEAGUES.includes(sp.league) ? sp.league : "lck";
  // 寫在網址，可分享、重新整理不變。year：歷年轉會期的上季年份（ADR-500），沒有就是本季。
  const year = typeof sp.year === "string" && /^\d{4}$/.test(sp.year) ? Number(sp.year) : undefined;
  return (
    <TransferBoard
      league={league}
      view={sp.view === "out" ? "out" : "in"}
      year={year}
      layout={sp.layout === "table" ? "table" : "cards"}
    />
  );
}
