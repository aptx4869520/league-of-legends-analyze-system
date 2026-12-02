import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EntityStatsView, EntityViewSwitch } from "@/features/stats/entity-stats-view";
import { TeamMark } from "@/features/schedule/team-mark";
import { TeamBackdropProvider, TeamBackdropTrigger } from "@/features/common/team-backdrop";
import { teamArt } from "@/server/services/media/team-art";
import { PageShell } from "@/features/shell/page-shell";
import { getTeamService, type TeamLeagueEntry } from "@/server/services/esports/team-service";
import { ChevronDown, CircleEllipsis, History } from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { ScrollArea } from "@/features/common/scroll-area";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { TeamSearch } from "@/features/schedule/team-search";

export const metadata: Metadata = { title: "隊伍 · Wardlight" };

export default function TeamsPage({ searchParams }: PageProps<"/teams">) {
  return (
    <PageShell>
      <h1 className="sr-only">隊伍</h1>
      <Suspense fallback={<PageSkeleton />}>
        <TeamsView searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function TeamsView({ searchParams }: Pick<PageProps<"/teams">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  return sp.view === "stats" ? <EntityStatsView kind="teams" searchParams={sp} /> : <TeamList />;
}

async function TeamList() {
  await connection();
  const service = getTeamService();
  const groups = service.teamsByLeague();
  // 各隊現役選手（依最後一場出賽的隊伍）：沒有合照的隊伍用去背照並排當背景。
  const rosters = new Map<string, Array<{ id: string; role: string }>>();
  for (const g of service.playersByLeague())
    for (const e of g.active)
      rosters.set(e.team.id, [
        ...(rosters.get(e.team.id) ?? []),
        { id: e.player.id, role: e.role },
      ]);
  if (groups.length === 0) {
    return (
      <div className="mt-6">
        <NoteTip label="尚無隊伍資料。可執行 npm run demo:seed 載入示範資料。" />
      </div>
    );
  }
  const label = (id: string | null) =>
    id ? (SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id) : "Other";
  // 跳轉列固定在上方，賽區清單在第一屏內捲動，上下邊緣漸隱＋漸進模糊（與英雄頁相同的 ScrollArea，
  // 使用者 2026-11-05）；賽區之間拉開（space-y-14）。區塊高度不一，不做逐格吸附。
  return (
    <TeamBackdropProvider side>
      <div id="team-directory" className="mt-4 space-y-4">
        {/* 賽區跳轉列：只放 Logo，名稱懸停才出現（UI_DESIGN 原則 21）。
            -ml-2 抵銷第一顆按鈕的內距，Logo 左緣和下方賽區標題、隊伍卡片切齊（使用者 2026-11-28）。 */}
        <nav aria-label="賽區" className="-ml-2 flex flex-wrap items-center gap-1">
          {groups.map((g) => (
            <a
              key={g.competitionId ?? "other"}
              href={`#region-${g.competitionId ?? "other"}`}
              className="inline-flex h-9 items-center rounded-full px-2 hover-glow"
            >
              <Tip label={label(g.competitionId)}>
                <RegionMark id={g.competitionId} size={22} />
              </Tip>
            </a>
          ))}
          <InfoTip label="賽區依各隊最近一場國內聯賽判定；只打過國際賽或沒有比賽紀錄的歸到 Other。一年內沒有出賽的隊伍收在各賽區下方的過往隊伍。" />
          <span className="ml-auto flex items-center gap-1">
            <TeamSearch rootId="team-directory" />
            <EntityViewSwitch basePath="/teams" stats={false} directoryLabel="Teams" />
          </span>
        </nav>
        <ScrollArea snap={false} className="max-h-[calc(100dvh-9.25rem)] space-y-14 pr-1">
          {groups.map((g) => (
            // 點賽區標題可收合該賽區（使用者 2026-11-06）；預設展開，展開動畫由 DetailsMotion 自動套用。
            <details
              key={g.competitionId ?? "other"}
              id={`region-${g.competitionId ?? "other"}`}
              aria-label={label(g.competitionId)}
              data-region
              open
              className="group/region scroll-mt-20"
            >
              <summary className="mb-3 flex w-fit cursor-pointer list-none select-none items-center gap-2 rounded-lg pr-2 hover-glow [&::-webkit-details-marker]:hidden">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <RegionMark id={g.competitionId} size={26} />
                  <span>{label(g.competitionId)}</span>
                  <span className="text-sm font-normal text-muted tabular-nums">
                    {g.active.length}
                  </span>
                </h2>
                <ChevronDown
                  size={16}
                  aria-hidden="true"
                  className="-rotate-90 text-muted transition-transform group-open/region:rotate-0"
                />
              </summary>
              {g.active.length > 0 && <TeamGrid entries={g.active} rosters={rosters} />}
              {g.past.length > 0 && (
                <details className="group mt-3">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full select-none px-2 py-1 text-sm text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                    {/* 只留圖示與數字，名稱懸停浮出（使用者 2026-11-05：文字太亂）。 */}
                    <Tip label="Former Teams" mode="float">
                      <History size={16} aria-hidden="true" />
                    </Tip>
                    <span className="sr-only">Former Teams</span>
                    <span className="tabular-nums">{g.past.length}</span>
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className="transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <div className="mt-2">
                    <TeamGrid entries={g.past} rosters={rosters} compact />
                  </div>
                </details>
              )}
            </details>
          ))}
        </ScrollArea>
      </div>
    </TeamBackdropProvider>
  );
}

function RegionMark({ id, size }: { id: string | null; size: number }) {
  // 「其他」：比賽區 Logo 小一號、細線、淡色，不搶過旁邊的賽區 Logo（使用者 2026-11-04）。
  if (!id)
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <CircleEllipsis
          size={Math.round(size * 0.72)}
          strokeWidth={1.5}
          aria-hidden="true"
          className="text-muted/70"
        />
      </span>
    );
  return <CompetitionMark competition={{ id }} size={size} />;
}

/**
 * 隊伍格：只放 Logo、不加外框（使用者 2026-11-04 指定）；滑鼠移上去時隊名與代號從 Logo 右側展開、推開後面的隊伍
 * （共用 `.tip-label` 的展開動畫，與 BP 位置按鈕相同）。點擊進入隊伍頁。
 */
function TeamGrid({
  entries,
  rosters,
  compact = false,
}: {
  entries: TeamLeagueEntry[];
  rosters: Map<string, Array<{ id: string; role: string }>>;
  compact?: boolean;
}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-1 gap-y-2">
      {entries.map(({ team: t, searchKeys }) => (
        <li
          key={t.id}
          data-team-search={[t.name, t.code, ...t.aliases, ...searchKeys].join(" ").toLowerCase()}
        >
          {/* 滑到這一隊：整頁背景換成該隊合照（沒有時用選手去背照），換隊時交叉淡入（使用者 2026-11-06）。 */}
          <TeamBackdropTrigger art={teamArt(t.id, rosters.get(t.id) ?? [])}>
            <Link
              href={`/teams/${t.id}`}
              aria-label={t.name}
              className={`flex items-center rounded-full p-1.5 focus-visible:outline-none ${compact ? "opacity-70 hover:opacity-100 focus-visible:opacity-100" : ""}`}
            >
              {/* 淡白光暈只套在 Logo 本身（不加外框），讓黑色、深色 Logo 在深色底上也看得出輪廓。 */}
              <span className="inline-flex [filter:drop-shadow(0_0_1px_rgb(255_255_255/0.3))_drop-shadow(0_0_4px_rgb(255_255_255/0.07))]">
                <TeamMark team={t} size={compact ? 28 : 40} />
              </span>
              <span aria-hidden="true" className="tip-label">
                <span className="flex flex-col pr-1 leading-tight">
                  <span className={compact ? "text-sm" : "font-semibold"}>{t.name}</span>
                  <span className="text-xs text-muted">{t.code}</span>
                </span>
              </span>
            </Link>
          </TeamBackdropTrigger>
        </li>
      ))}
    </ul>
  );
}
