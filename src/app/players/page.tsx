import type { Metadata } from "next";
import { EntityStatsView, EntityViewSwitch } from "@/features/stats/entity-stats-view";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChevronDown, CircleEllipsis, History } from "@/features/common/icons";
import { PlayerPhoto } from "@/features/common/player-photo";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { ScrollArea } from "@/features/common/scroll-area";
import { RoleBadge } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { LogoGlow } from "@/features/common/logo-glow";
import { TeamBackdropProvider, TeamBackdropTrigger } from "@/features/common/team-backdrop";
import { teamArt } from "@/server/services/media/team-art";
import { TeamMark } from "@/features/schedule/team-mark";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { TeamSearch } from "@/features/schedule/team-search";
import { PageShell } from "@/features/shell/page-shell";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { getTeamService, type PlayerLeagueEntry } from "@/server/services/esports/team-service";

export const metadata: Metadata = { title: "選手 · Wardlight" };

/**
 * 選手列表：沿用隊伍頁的版面（賽區 Logo 跳轉列、右側搜尋圖示、賽區分組、過往收合）。
 * 賽區＝最後一場出賽隊伍的賽區；現役選手依隊伍分組、點開隊伍才展開選手，點卡片進入選手頁。
 */
export default function PlayersPage({ searchParams }: PageProps<"/players">) {
  return (
    <PageShell>
      <h1 className="sr-only">選手</h1>
      <Suspense fallback={<PageSkeleton />}>
        <PlayersView searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function PlayersView({ searchParams }: Pick<PageProps<"/players">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  return sp.view === "stats" ? (
    <EntityStatsView kind="players" searchParams={sp} />
  ) : (
    <PlayerList />
  );
}

async function PlayerList() {
  await connection();
  const groups = getTeamService().playersByLeague();
  if (groups.length === 0) {
    return (
      <div className="mt-6">
        <NoteTip label="尚無選手資料。先匯入賽事（npm run import:leaguepedia）。" />
      </div>
    );
  }
  const label = (id: string | null) =>
    id ? (SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id) : "Other";
  // 跳轉列固定在上方，賽區清單在第一屏內捲動，上下邊緣漸隱＋漸進模糊（與英雄頁相同的 ScrollArea，
  // 使用者 2026-11-05）；賽區之間拉開（space-y-14）。區塊高度不一，不做逐格吸附。
  return (
    <TeamBackdropProvider>
      <div id="player-directory" className="mt-4 space-y-4">
        {/* 賽區跳轉列：只放 Logo，名稱懸停才出現（UI_DESIGN 原則 21）；搜尋在最右側（原則 26）。 */}
        {/* -ml-2 抵銷第一顆按鈕的內距，Logo 左緣和下方內容切齊（使用者 2026-11-28）。 */}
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
          <InfoTip label="賽區依選手最後一場出賽的隊伍判定；一年內沒有出賽的選手收在各賽區下方的過往選手。只列有出賽紀錄的選手，教練不列入。" />
          <span className="ml-auto flex items-center gap-1">
            <TeamSearch
              rootId="player-directory"
              label="搜尋選手"
              placeholder="Search players"
              emptyText="找不到符合的選手"
            />
            <EntityViewSwitch basePath="/players" stats={false} directoryLabel="Players" />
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
              {g.active.length > 0 && <TeamGroups entries={g.active} />}
              {g.past.length > 0 && (
                <details className="group mt-3">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full select-none px-2 py-1 text-sm text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                    {/* 只留圖示與數字，名稱懸停浮出（使用者 2026-11-05：文字太亂）。 */}
                    <Tip label="Former Players" mode="float">
                      <History size={16} aria-hidden="true" />
                    </Tip>
                    <span className="sr-only">Former Players</span>
                    <span className="tabular-nums">{g.past.length}</span>
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className="transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <div className="mt-2 opacity-70">
                    <PlayerGrid entries={g.past} compact />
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
 * 現役選手依隊伍分組（使用者 2026-11-04：賽區 → 隊伍 → 點開展開選手）：每隊一列，
 * 列上是隊伍 Logo、隊名與人數，點開才列出該隊選手卡（展開沿用全站 popIn 動畫）。
 */
function TeamGroups({ entries }: { entries: PlayerLeagueEntry[] }) {
  const teams = new Map<string, PlayerLeagueEntry[]>();
  for (const e of entries) teams.set(e.team.id, [...(teams.get(e.team.id) ?? []), e]);
  return (
    // 收合時每列只有緊湊寬度；點開先往下慢慢展開，再往右撐滿（關閉時反過來），見 globals.css 的 team-row
    //（使用者 2026-11-06：收合時佔空間又怪、展開不要一瞬間彈出來）。
    <ul className="space-y-1">
      {[...teams.values()].map((list) => {
        const team = list[0].team;
        return (
          <li key={team.id} className="team-row rounded-xl bg-surface">
            {/* 滑到這一隊：整頁背景換成該隊合照（沒有時用選手去背照），換隊時交叉淡入（使用者 2026-11-06）。 */}
            <TeamBackdropTrigger
              art={teamArt(
                team.id,
                list.map((e) => ({ id: e.player.id, role: e.role })),
              )}
            >
              {/* 展開後比照隊伍頁標頭背景：Logo 主色混黑、從 Logo 一側漸層，四周漸淡融入背景（使用者 2026-11-05）。 */}
              <details data-motion="none" className="team-details group/team relative isolate">
                <LogoGlow
                  src={teamLogoSrc(team.id)}
                  at="6% 25%"
                  strength={34}
                  reach={70}
                  tone="dark"
                  dim="opacity-0"
                  bright="group-open/team:opacity-100"
                  className="-z-20 [mask-image:radial-gradient(ellipse_85%_90%_at_35%_40%,#000_30%,transparent_95%)]"
                />
                {/* 滑過整列：隊伍 Logo 主色的漸層光淡入並呼吸（使用者 2026-11-05）；外層管淡入，內層管呼吸。 */}
                <summary className="group/row relative isolate flex cursor-pointer list-none select-none items-center gap-3 overflow-hidden rounded-xl px-4 py-2.5 hover-glow [&::-webkit-details-marker]:hidden">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover/row:opacity-100"
                  >
                    <LogoGlow
                      src={teamLogoSrc(team.id)}
                      at="6% 50%"
                      strength={30}
                      reach={65}
                      dim="opacity-100"
                      bright=""
                      className="row-breathe"
                    />
                  </span>
                  <TeamMark team={team} size={28} />
                  <span className="font-medium">{team.name}</span>
                  <span className="text-xs text-muted">{team.code}</span>
                  <span className="ml-auto flex items-center gap-1.5 text-xs text-muted tabular-nums">
                    {list.length} {list.length === 1 ? "Player" : "Players"}
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className="transition-transform group-open/team:rotate-180"
                    />
                  </span>
                </summary>
                <div className="px-4 pt-1 pb-4">
                  <PlayerGrid entries={list} />
                </div>
              </details>
            </TeamBackdropTrigger>
          </li>
        );
      })}
    </ul>
  );
}

function PlayerGrid({
  entries,
  compact = false,
}: {
  entries: PlayerLeagueEntry[];
  compact?: boolean;
}) {
  return (
    <ul
      className={`grid gap-2 ${compact ? "grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]"}`}
    >
      {entries.map(({ player, team, role, games }) => (
        <li
          key={player.id}
          data-team-search={[
            player.handle,
            player.realName ?? "",
            ...player.aliases,
            team.name,
            team.code,
          ]
            .join(" ")
            .toLowerCase()}
        >
          <Link
            href={`/players/${player.id}`}
            className={`group motion-lift relative flex items-center rounded-xl ${compact ? "gap-2 p-2" : "gap-3 p-3"}`}
          >
            {/* 滑過只讓頭像發白光（使用者 2026-11-06）。 */}
            <PlayerPhoto
              playerId={player.id}
              size={compact ? 28 : 40}
              cutout
              className="transition-[filter] duration-300 group-hover:[filter:drop-shadow(0_0_6px_rgb(255_255_255/0.55))]"
            />
            <span className="relative min-w-0 flex-1">
              <span className={`flex items-center gap-1.5 ${compact ? "text-sm" : "font-medium"}`}>
                <RoleBadge role={role} size={compact ? 12 : 14} lang="en" />
                <span className="truncate">{player.handle}</span>
              </span>
              {!compact && (
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  <TeamMark team={team} size={14} />
                  <span className="truncate">{team.code}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    <span className="text-kw-gold">{games}</span> G
                  </span>
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
