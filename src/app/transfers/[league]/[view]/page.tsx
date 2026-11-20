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
  // 分頁標題只放英文名稱（使用者 2026-11-20，ADR-491）。
  title: "LoL Transfers",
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
        {/* 標題與站名字標同一套字（細襯線）＋銀白漸層，不放中文副標（ADR-492）；字距收窄、字級略小更精緻，
            右側接一條往右淡出的細線（使用者 2026-11-20，ADR-493）；改為只有首字大寫、字再小一點，細線拉長到 288px（窄螢幕不超過視窗 30%）（ADR-494）。 */}
        <h1 className="bg-[linear-gradient(180deg,#ffffff_0%,#d9dbe2_55%,#8e929e_100%)] bg-clip-text font-serif text-[1.05rem] leading-none font-light tracking-[0.08em] text-transparent [filter:drop-shadow(0_1px_1px_rgb(0_0_0/0.55))]">
          Transfers
        </h1>
        <span
          aria-hidden="true"
          className="h-px w-72 max-w-[30vw] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--foreground)_45%,transparent),transparent)]"
        />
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

/** 頁尾：資料來源、授權、取得時間與 Riot 粉絲專案聲明（Legal Jibber Jabber 要求的官方英文原文）。 */
async function Footer({ params }: Pick<PageProps<"/transfers/[league]/[view]">, "params">) {
  await connection();
  const { league } = await resolve(params);
  const fetchedAt = getTransfersService().board(league)?.fetchedAt ?? null;
  return (
    <footer className="mt-10 space-y-1.5 border-t border-border/50 pt-4 text-xs leading-relaxed text-muted">
      {/* 頁尾只留資料來源與 Riot 要求的英文聲明（使用者 2026-11-20，ADR-488）；資料來源也改英文（ADR-490）。 */}
      <p>
        Data:{" "}
        <a
          href="https://lol.fandom.com/"
          className="text-foreground/80 hover:text-foreground"
          rel="noopener"
        >
          Leaguepedia
        </a>{" "}
        (roster changes, contracts, rumors), used under{" "}
        <a
          href="https://creativecommons.org/licenses/by-sa/3.0/"
          className="text-foreground/80 hover:text-foreground"
          rel="noopener license"
        >
          CC BY-SA 3.0
        </a>
        . Fetched {formatDateTime(fetchedAt)} (Taiwan time), updated daily. Rumors are unconfirmed.
      </p>
      <p>
        LOL A.S was created under Riot Games&apos; &quot;Legal Jibber Jabber&quot; policy using
        assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
      </p>
    </footer>
  );
}
