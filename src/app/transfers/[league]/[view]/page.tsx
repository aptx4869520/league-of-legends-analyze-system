import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { Logo } from "@/features/shell/logo";
import { TransferBoard } from "@/features/transfers/transfer-board";
import { formatDateTime } from "@/lib/format";
import { TRANSFER_LEAGUES, getTransfersService } from "@/server/services/esports/transfers-service";

/**
 * 公開版轉會頁（ADR-485）：給 `npm run export:transfers` 產生靜態快照、上傳 Cloudflare Pages。
 * 網址與靜態主機上相同（`/transfers/<賽區>/<檢視>/`），頁面載入後 Next 的路由不會把網址改到不存在的路徑。
 * 與站內版的差別：不顯示站內導覽列、不連到任何私人頁、賽區用文字代碼（不用 Riot 商標）、
 * 頁尾標示資料來源授權（Leaguepedia，CC BY-SA）與 Riot「Legal Jibber Jabber」聲明。
 * 本機仍受存取控制（proxy.ts），只有擁有者與名單上的朋友看得到這個路由；公開的只有匯出的快照。
 */
export const metadata: Metadata = {
  title: "LoL 轉會動態 · LOL A.S",
  description:
    "英雄聯盟各大賽區的休賽季轉會：每個位置上季選手、新賽季人選、續約、合約與傳言。資料來自 Leaguepedia，每天更新。",
};

export default function PublicTransfersPage(props: PageProps<"/transfers/[league]/[view]">) {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">
      {/* 站內導覽列（根版面的 TopBar）連到私人頁，公開版隱藏。快照是靜態檔，用樣式隱藏不影響 hydration。 */}
      <style>{"body > header { display: none; }"}</style>
      <header className="flex items-center gap-3">
        <Logo idPrefix="lasp" />
        <span aria-hidden="true" className="h-5 v-rule" />
        <h1 className="flex items-baseline">
          <span className="text-sm font-semibold tracking-[0.18em] uppercase">Transfers</span>
          <span className="section-sub">轉會動態</span>
        </h1>
      </header>
      <main id="main" className="mt-2">
        <Suspense fallback={<PageSkeleton />}>
          <Board params={props.params} />
        </Suspense>
      </main>
      <Suspense fallback={null}>
        <Footer params={props.params} />
      </Suspense>
    </div>
  );
}

async function resolve(params: PageProps<"/transfers/[league]/[view]">["params"]) {
  const { league, view } = await params;
  if (!TRANSFER_LEAGUES.includes(league) || (view !== "in" && view !== "out")) notFound();
  return { league, view: view as "in" | "out" };
}

async function Board({ params }: Pick<PageProps<"/transfers/[league]/[view]">, "params">) {
  const { league, view } = await resolve(params);
  return <TransferBoard league={league} view={view} mode="public" />;
}

/** 頁尾：資料來源、授權、取得時間與 Riot 粉絲專案聲明（Legal Jibber Jabber 要求的官方英文原文＋中文說明）。 */
async function Footer({ params }: Pick<PageProps<"/transfers/[league]/[view]">, "params">) {
  await connection();
  const { league } = await resolve(params);
  const fetchedAt = getTransfersService().board(league)?.fetchedAt ?? null;
  return (
    <footer className="mt-10 space-y-1.5 border-t border-border/50 pt-4 text-xs leading-relaxed text-muted">
      <p>
        資料來源：
        <a
          href="https://lol.fandom.com/"
          className="text-foreground/80 hover:text-foreground"
          rel="noopener"
        >
          Leaguepedia
        </a>
        （名單異動、合約、傳言），依{" "}
        <a
          href="https://creativecommons.org/licenses/by-sa/3.0/"
          className="text-foreground/80 hover:text-foreground"
          rel="noopener license"
        >
          CC BY-SA 3.0
        </a>{" "}
        使用；取得時間 {formatDateTime(fetchedAt)}（台灣時間），每天更新。傳言未經官方證實。 隊伍
        Logo 屬各隊所有。
      </p>
      <p>
        LOL A.S was created under Riot Games&apos; &quot;Legal Jibber Jabber&quot; policy using
        assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
      </p>
      <p>本站為個人非商用的粉絲專案，與 Riot Games 及各隊伍無關。</p>
    </footer>
  );
}
