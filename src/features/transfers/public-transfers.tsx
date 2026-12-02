import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { Logo } from "@/features/shell/logo";
import { TransferBoard } from "@/features/transfers/transfer-board";
import { formatDateTime } from "@/lib/format";
import { TRANSFER_LEAGUES, getTransfersService } from "@/server/services/esports/transfers-service";
import { PublicControls } from "@/features/transfers/public-controls";
import { publicLangBootScript, type Lang } from "@/features/transfers/transfer-i18n";

/** 標題的銀白漸層在淺色主題看不到，改成深灰漸層（跟隨系統時依系統配色）。 */
const LIGHT_TITLE = "linear-gradient(180deg,#30333b 0%,#4a4e58 55%,#7a7e8a 100%)";
const TITLE_CSS = `html[data-theme="light"] .pub-title{background-image:${LIGHT_TITLE};filter:none}
@media (prefers-color-scheme: light){html[data-theme="system"] .pub-title{background-image:${LIGHT_TITLE};filter:none}}`;

/** 公開版路由參數：本季 `/transfers/<賽區>/<檢視>/`，歷年轉會期多一層年份（ADR-500）。 */
export type PublicTransfersParams = Promise<{ league: string; view: string; year?: string }>;

/**
 * 公開版轉會頁的版面（ADR-485）：本季與歷年轉會期（ADR-500）兩個路由共用。
 */
export function PublicTransfers(props: { params: PublicTransfersParams; lang?: Lang }) {
  // 公開站中文版連標籤都翻成中文（zh-all，使用者 2026-11-24）；站內版的 zh 是中文說明＋英文標籤。
  const lang: Lang = props.lang ?? "zh-all";
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">
      {/* 語言：設定 <html lang>，記住的語言和網址不同時換過去（使用者 2026-11-24，公開站中英切換）。 */}
      <script dangerouslySetInnerHTML={{ __html: publicLangBootScript(lang) }} />
      <style>{TITLE_CSS}</style>
      {/* 站內導覽列（根版面的 TopBar）連到私人頁，公開版隱藏。快照是靜態檔，用樣式隱藏不影響 hydration。 */}
      <style>{"body > header { display: none; }"}</style>
      <header className="flex items-center gap-3">
        <Logo idPrefix="lasp" />
        <span aria-hidden="true" className="h-5 v-rule" />
        {/* 標題與站名字標同一套字（細襯線）＋銀白漸層，不放中文副標（ADR-492）；字距收窄、字級略小更精緻，
            右側接一條往右淡出的細線（使用者 2026-11-20，ADR-493）；改為只有首字大寫、字再小一點，細線拉長到 288px（窄螢幕不超過視窗 30%）（ADR-494）。 */}
        <h1 className="pub-title bg-[linear-gradient(180deg,#ffffff_0%,#d9dbe2_55%,#8e929e_100%)] bg-clip-text font-serif text-[1.05rem] leading-none font-light tracking-[0.08em] text-transparent [filter:drop-shadow(0_1px_1px_rgb(0_0_0/0.55))]">
          Transfers
        </h1>
        <span
          aria-hidden="true"
          className="h-px w-72 max-w-[30vw] bg-[linear-gradient(90deg,color-mix(in_oklab,var(--foreground)_45%,transparent),transparent)]"
        />
        <PublicControls lang={lang} />
      </header>
      <main id="main" className="mt-2">
        <Suspense fallback={<PageSkeleton />}>
          <Board params={props.params} lang={lang} />
        </Suspense>
      </main>
      <Suspense fallback={null}>
        <Footer params={props.params} />
      </Suspense>
    </div>
  );
}

async function resolve(params: PublicTransfersParams) {
  const { league, view, year } = await params;
  if (!TRANSFER_LEAGUES.includes(league) || (view !== "in" && view !== "out")) notFound();
  if (year !== undefined && !/^\d{4}$/.test(year)) notFound();
  return { league, view: view as "in" | "out", year: year ? Number(year) : undefined };
}

async function Board({ params, lang }: { params: PublicTransfersParams; lang: Lang }) {
  const { league, view, year } = await resolve(params);
  return <TransferBoard league={league} view={view} mode="public" year={year} lang={lang} />;
}

/** 頁尾：資料來源、授權、取得時間與 Riot 粉絲專案聲明（Legal Jibber Jabber 要求的官方英文原文）。 */
async function Footer({ params }: { params: PublicTransfersParams }) {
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
        Ratings, roster comparison and free agents are computed by this site from professional match
        data. News: titles from the PTT LoL board, Sheep Esports and X, linking to the original
        posts; titles stay in their original language.
      </p>
      <p>
        Wardlight was created under Riot Games&apos; &quot;Legal Jibber Jabber&quot; policy using
        assets owned by Riot Games. Riot Games does not endorse or sponsor this project.
      </p>
    </footer>
  );
}
