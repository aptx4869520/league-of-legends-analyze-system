import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ArrowLeftRight } from "@/features/common/icons";
import { InfoTip } from "@/features/common/tip";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { PageShell } from "@/features/shell/page-shell";
import { FA_NOTE, FreeAgentColumns } from "@/features/transfers/transfer-free-agents";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import {
  sortFreeAgents,
  transferInsights,
  type FreeAgent,
} from "@/server/services/esports/transfer-insights";
import { TRANSFER_LEAGUES, getTransfersService } from "@/server/services/esports/transfers-service";

export const metadata: Metadata = { title: "自由球員 · Wardlight" };

/**
 * 自由球員分頁（ADR-512 階段 4）：所有支援賽區本季轉會期的 FA，依位置分五欄、轉會評分高到低。
 * `?league=lck` 只看單一賽區。
 */
export default function FreeAgentsPage(props: PageProps<"/transfers/fa">) {
  return (
    <PageShell>
      <h1 className="sr-only">自由球員</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Board searchParams={props.searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Board({ searchParams }: Pick<PageProps<"/transfers/fa">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const only =
    typeof sp.league === "string" && TRANSFER_LEAGUES.includes(sp.league) ? sp.league : null;
  const svc = getTransfersService();
  const all: FreeAgent[] = [];
  const counts: Record<string, number> = {};
  for (const id of TRANSFER_LEAGUES) {
    const board = svc.board(id);
    if (!board || board.teams.length === 0) continue;
    const fa = transferInsights(board).freeAgents;
    counts[id] = fa.length;
    all.push(...fa);
  }
  const agents = sortFreeAgents(only ? all.filter((a) => a.league === only) : all);
  const code = (id: string) => SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id;
  const chip = (active: boolean) =>
    `inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs ${active ? "glow-on text-foreground" : "hover-glow text-muted"}`;
  return (
    <div className="mt-4 space-y-5">
      {/* -ml-2 抵銷第一顆按鈕的內距，Logo 左緣和下方內容切齊（使用者 2026-11-28）。 */}
      <nav aria-label="賽區" className="-ml-2 flex flex-wrap items-center gap-1">
        <Link href="/transfers/fa" aria-current={only ? undefined : "page"} className={chip(!only)}>
          All
          <span className="text-[10px] tabular-nums">{all.length}</span>
        </Link>
        {TRANSFER_LEAGUES.filter((id) => counts[id] !== undefined).map((id) => (
          <Link
            key={id}
            href={`/transfers/fa?league=${id}`}
            aria-current={only === id ? "page" : undefined}
            aria-label={code(id)}
            className={chip(only === id)}
          >
            <CompetitionMark competition={{ id }} size={20} />
            <span className="text-[10px] tabular-nums">{counts[id]}</span>
          </Link>
        ))}
        <span className="ml-auto flex items-center gap-2 text-xs text-muted">
          <span>
            Free Agents <span className="text-muted/70">自由球員</span>
          </span>
          <InfoTip align="right" label={FA_NOTE} />
          <Link
            href={only ? `/transfers?league=${only}` : "/transfers"}
            className="flex h-8 items-center gap-1.5 rounded-full px-3 hover-glow"
          >
            <ArrowLeftRight size={13} aria-hidden="true" />
            Transfers
          </Link>
        </span>
      </nav>
      <FreeAgentColumns agents={agents} showLeague={!only} />
    </div>
  );
}
