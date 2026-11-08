import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DraftBoardView } from "@/features/draft/draft-board";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { getDraftService } from "@/server/services/draft/draft-service";

export default function DraftPage(props: PageProps<"/series/[id]/games/[n]/draft">) {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">
      <main id="main">
        <Suspense fallback={<PageSkeleton className="" />}>
          <DraftContent {...props} />
        </Suspense>
      </main>
    </div>
  );
}

async function DraftContent({ params, searchParams }: PageProps<"/series/[id]/games/[n]/draft">) {
  await connection();
  const { id, n } = await params;
  const sp = await searchParams;
  const rulesetQuery = typeof sp.ruleset === "string" ? sp.ruleset : null;
  const gameId = `${id}-g${n}`;
  const board = getDraftService().board(gameId, rulesetQuery);
  if (!board || board.series.id !== id) notFound();
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  const champions = version
    ? catalog
        .champions(version)
        .map((c) => ({ id: c.id, name: c.name, slug: c.slug, image: c.image, version: c.version }))
    : [];

  return (
    <>
      <Link
        href={`/series/${id}`}
        className="flex h-5 w-fit items-center text-sm text-muted hover:text-foreground"
      >
        ← {board.series.competition.code} {board.series.stage ?? ""}
      </Link>
      <div className="mb-4 mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">
          Game {board.ordinal} BP 看板
          <span className="ml-3 text-base font-normal text-muted">
            {board.blueTeam?.code ?? "Blue"} vs {board.redTeam?.code ?? "Red"}
          </span>
        </h1>
        <Link
          href={`/series/${id}/games/${n}`}
          className="text-sm text-accent hover:text-foreground"
        >
          單局控制台 →
        </Link>
      </div>
      <p className="mb-4 text-xs text-muted">資料模式：手動 · 英雄資料版本 {version ?? "未同步"}</p>
      {champions.length === 0 ? (
        <p className="text-sm text-muted">尚未同步英雄資料，請先執行 npm run sync:catalog。</p>
      ) : (
        <DraftBoardView board={board} champions={champions} rulesetQuery={rulesetQuery} />
      )}
    </>
  );
}
