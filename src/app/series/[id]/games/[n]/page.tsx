import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameConsole } from "@/features/match/game-console";
import { getScheduleService } from "@/server/services/esports/schedule-service";
import { getMatchService } from "@/server/services/match/match-service";
import { loadDemoReplay } from "@/server/services/match/replay";

export default function GameConsolePage(props: PageProps<"/series/[id]/games/[n]">) {
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6">
      <main id="main">
        <Suspense fallback={<PageSkeleton className="" />}>
          <ConsoleContent {...props} />
        </Suspense>
      </main>
    </div>
  );
}

async function ConsoleContent({ params }: PageProps<"/series/[id]/games/[n]">) {
  await connection();
  const { id, n } = await params;
  const detail = getScheduleService().seriesDetail(id, { english: true });
  const game = detail?.games.find((g) => String(g.ordinal) === n);
  if (!detail || !game) notFound();
  const state = getMatchService().state(game.id);
  if (!state) notFound();
  const teams = [detail.series.team1, detail.series.team2];
  const code = (teamId: string | null) => teams.find((t) => t?.id === teamId)?.code ?? "TBD";

  return (
    <>
      <Link
        href={`/series/${id}`}
        className="flex h-5 w-fit items-center text-sm text-muted hover:text-foreground"
      >
        ← {detail.series.competition.code} {detail.series.stage ?? ""}
      </Link>
      <h1 className="mb-4 mt-2 text-2xl font-bold tracking-tight">
        Game {game.ordinal} 控制台
        <span className="ml-3 text-base font-normal text-muted">
          {code(game.blueTeamId)} vs {code(game.redTeamId)}
        </span>
      </h1>
      <GameConsole
        gameId={game.id}
        initial={state}
        blueName={code(game.blueTeamId)}
        redName={code(game.redTeamId)}
        replay={loadDemoReplay()}
      />
    </>
  );
}
