import { RecordText } from "@/features/common/record-text";
import Link from "next/link";
import { formatPct, ResultChip, SplitBar, gamesLabel } from "@/features/common/viz";
import { GameStats, gameKills, hasPostGameStats } from "@/features/match/game-stats";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { ChevronDown, SquareTerminal, ClipboardList } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { RoleBadge } from "@/features/common/viz";
import type { Team } from "@/lib/domain/esports";
import { CORE_MIN, type CoreTally } from "@/lib/esports/h2h-core";
import { formatDateTime, formatFullDate } from "@/lib/format";
import type { GameDetail } from "@/server/services/esports/schedule-service";
import type { FormEntry, HeadToHead } from "@/server/services/esports/team-service";
import { Missing } from "@/features/common/missing";

/** 上次交手（使用者 2026-11-06，放在標題列右側）：賽事用 Logo；比分左邊是本場的 team1。沒交手過不顯示。 */
export function LastMeeting({ h2h }: { h2h: HeadToHead }) {
  if (h2h.meetings.length === 0) return null;
  const last = h2h.meetings.reduce((a, b) => (b.series.scheduledAt > a.series.scheduledAt ? b : a));
  return (
    <Link
      href={`/series/${last.series.id}`}
      aria-label={`Last meeting: ${last.series.competition.name}`}
      className="hover-glow flex max-w-full min-w-0 items-center gap-2 text-xs text-muted tabular-nums"
    >
      <span className="shrink-0 text-muted/70">Last</span>
      <CompetitionMark competition={last.series.competition} size={16} />
      {last.series.stage && <span className="min-w-0 truncate">{last.series.stage}</span>}
      <span className="shrink-0">{formatFullDate(last.series.scheduledAt)}</span>
      {/* 只交手過一次時，這個比分和下方的總局數相同，不重複顯示。 */}
      {last.score && h2h.meetings.length > 1 && (
        <span className="shrink-0 font-semibold text-foreground">
          {last.score[0]}–{last.score[1]}
        </span>
      )}
    </Link>
  );
}

/** 交手紀錄：不包卡片（UI_DESIGN 第 35 條）；領先方數字白色加粗、比例條只有領先段上色。 */
export function HeadToHeadSummary({
  h2h,
  team1,
  team2,
  core,
}: {
  h2h: HeadToHead;
  team1: Team;
  team2: Team;
  /** 雙方各有 3 名以上本場先發上場的交手局（ADR-328）；沒有名單時為 null。 */
  core: CoreTally | null;
}) {
  if (h2h.meetings.length === 0) {
    return <p className="text-sm text-muted">已匯入的資料中兩隊尚未交手。</p>;
  }
  // 主數字只算目前陣容（雙方各 3 名以上本場先發）的交手局，歷年放副行；
  // 目前陣容沒交手過時主數字退回歷年（使用者 2026-11-10，ADR-328）。
  const useCore = !!core && core.games.team1 + core.games.team2 > 0;
  const { team1: won1, team2: won2 } = useCore ? core!.games : h2h.games;
  const allGames = h2h.games.team1 + h2h.games.team2;
  const total = Math.max(1, won1 + won2);
  const side = (team: Team, reverse: boolean) => (
    <Link
      href={`/teams/${team.id}`}
      className={`hover-glow flex min-w-0 items-center gap-2.5 ${reverse ? "flex-row-reverse" : ""}`}
    >
      <TeamMark team={team} size={28} />
      <span className="truncate font-semibold">{team.name}</span>
    </Link>
  );
  const score = (won: number, other: number) => (
    <span className={won >= other ? "font-bold" : "font-semibold text-muted"}>{won}</span>
  );
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
        {side(team1, false)}
        <div className="text-center">
          <p className="text-3xl leading-none tabular-nums">
            {score(won1, won2)}
            <span className="mx-2 text-muted/60">–</span>
            {score(won2, won1)}
          </p>
          <p className="mt-1.5 text-xs text-muted tabular-nums">
            {useCore ? (
              <>
                <Tip
                  label={`只算雙方各至少 ${CORE_MIN} 名本場先發上場的局；缺上場名單的舊對局不計入。`}
                  mode="float"
                >
                  <span className="text-muted/70">Current Rosters</span>
                </Tip>{" "}
                · {gamesLabel(won1 + won2)} · {core!.series} Series
              </>
            ) : (
              <>
                <span className="text-muted/70">All-time</span> · {gamesLabel(won1 + won2)} · Series{" "}
                <RecordText wins={h2h.series.team1} losses={h2h.series.team2} tint={false} />
              </>
            )}
          </p>
          {useCore && won1 + won2 < allGames && (
            <p className="mt-1 text-[11px] text-muted/70 tabular-nums">
              All-time <RecordText wins={h2h.games.team1} losses={h2h.games.team2} tint={false} /> ·
              Series <RecordText wins={h2h.series.team1} losses={h2h.series.team2} tint={false} />
            </p>
          )}
          {!useCore && <p className="mt-1 text-[11px] text-muted/70">目前陣容未交手</p>}
        </div>
        <div className="flex justify-end">{side(team2, true)}</div>
      </div>
      <div className="mt-3 flex items-center gap-3 text-xs tabular-nums">
        {/* 打平時兩側都中性（使用者 2026-11-10：8–8 卻只有左邊上色），只有嚴格領先才上色。 */}
        <span className={won1 > won2 ? "text-win" : "text-muted"}>
          {formatPct(won1 / total, 0)}
        </span>
        <div className="flex-1">
          <SplitBar
            left={won1}
            right={won2}
            leftClass={won1 > won2 ? "fade-win" : "bg-foreground/15"}
            rightClass={won2 > won1 ? "fade-win [--fade-dir:to_left]" : "bg-foreground/15"}
          />
        </div>
        <span className={won2 > won1 ? "text-win" : "text-muted"}>
          {formatPct(won2 / total, 0)}
        </span>
      </div>
    </div>
  );
}

/**
 * 近期戰績：兩隊各自一份清單。兩邊同一列是不同比賽，所以不再共用一列；
 * 左右鏡像，對手貼齊外側（與隊名切齊）、比分與勝負靠中線。
 */
export function RecentForm({
  team1,
  team2,
  form1,
  form2,
}: {
  team1: Team;
  team2: Team;
  form1: FormEntry[];
  form2: FormEntry[];
}) {
  return (
    <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
      <FormList team={team1} entries={form1} />
      <FormList team={team2} entries={form2} mirrored />
    </div>
  );
}

function FormList({
  team,
  entries,
  mirrored = false,
}: {
  team: Team;
  entries: FormEntry[];
  mirrored?: boolean;
}) {
  const wins = entries.filter((e) => e.result === "W").length;
  const losses = entries.filter((e) => e.result === "L").length;
  const row = mirrored ? "sm:flex-row-reverse" : "";
  return (
    <div className="min-w-0">
      {/* 隊伍列與下方清單隔開一點（使用者 2026-11-10，ADR-314）。 */}
      <div className={`mb-2 flex items-center gap-2 border-b border-border pb-3 text-sm ${row}`}>
        <Link
          href={`/teams/${team.id}`}
          className={`hover-glow flex min-w-0 items-center gap-2 ${row}`}
        >
          <TeamMark team={team} size={20} />
          <span className="truncate font-semibold">{team.name}</span>
        </Link>
        {/* 顏色跟著欄位（第 37 條）：W 白、L 灰。 */}
        <span
          className={`flex shrink-0 gap-1.5 text-xs tabular-nums ${mirrored ? "ml-auto sm:ml-0 sm:mr-auto" : "ml-auto"}`}
        >
          <span>{wins} W</span>
          <span className="text-muted">{losses} L</span>
        </span>
      </div>
      <ol className="divide-y divide-border/50 text-sm">
        {entries.map((e) => (
          <li key={e.series.id}>
            <Link
              href={`/series/${e.series.id}`}
              className={`hover-glow flex items-center gap-2 py-1.5 ${row}`}
            >
              <TeamMark team={e.opponent} size={18} />
              <span className="min-w-0 truncate text-muted">{e.opponent?.name ?? "TBD"}</span>
              <span
                className={`flex shrink-0 items-center gap-2 text-xs text-muted/70 tabular-nums ${
                  mirrored ? "ml-auto sm:ml-0 sm:mr-auto sm:flex-row-reverse" : "ml-auto"
                }`}
              >
                <CompetitionMark competition={e.series.competition} size={14} />
                <span className="hidden xl:inline">
                  {formatDateTime(e.series.scheduledAt).slice(0, 5)}
                </span>
              </span>
              <span className="w-7 shrink-0 text-center tabular-nums">
                {e.score ? `${e.score[0]}–${e.score[1]}` : <Missing />}
              </span>
              <ResultChip result={e.result} />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** 單局：預設收合成一列（使用者 2026-11-06），進行中的那局預設展開；原生 details，由 DetailsMotion 套用彈出動畫。 */
export function GameRow({ game, teams }: { game: GameDetail; teams: Map<string, Team> }) {
  const teamOf = (id: string | null) => (id ? (teams.get(id) ?? null) : null);
  const minutes =
    game.startedAt && game.endedAt
      ? Math.round((Date.parse(game.endedAt) - Date.parse(game.startedAt)) / 60000)
      : null;
  const [blueKills, redKills] = gameKills(game);
  const sides = [
    { label: "Blue", teamId: game.blueTeamId, color: "border-blue-side" },
    { label: "Red", teamId: game.redTeamId, color: "border-red-side" },
  ];
  const side = (id: string | null, color: string, reverse: boolean) => {
    const lost = !!game.winnerTeamId && game.winnerTeamId !== id;
    return (
      <span
        className={`flex items-center gap-1.5 ${reverse ? "flex-row-reverse" : ""} ${lost ? "opacity-50" : ""}`}
      >
        <TeamMark team={teamOf(id)} size={20} />
        <span className={`font-semibold ${color}`}>{teamOf(id)?.code ?? "TBD"}</span>
      </span>
    );
  };
  const kills = (value: number | null, other: number | null) => (
    <span
      className={value !== null && other !== null && value > other ? "font-bold" : "text-muted"}
    >
      {value ?? <Missing inline />}
    </span>
  );
  return (
    <li id={`game-${game.ordinal}`} className="scroll-mt-32 border-b border-border">
      <details open={game.status === "in_progress"} className="group">
        <summary className="hover-glow flex cursor-pointer list-none flex-wrap items-center gap-x-5 gap-y-1 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
          <span className="w-16 shrink-0 font-semibold">Game {game.ordinal}</span>
          <span className="flex items-center gap-2.5">
            {side(game.blueTeamId, "text-blue-side", false)}
            <span className="w-14 text-center tabular-nums">
              {kills(blueKills, redKills)}
              <span className="mx-1 text-muted/60">:</span>
              {kills(redKills, blueKills)}
            </span>
            {side(game.redTeamId, "text-red-side", true)}
          </span>
          <span className="ml-auto flex items-center gap-3 text-xs text-muted tabular-nums">
            <Tip label="Console" mode="float">
              <Link
                href={`/series/${game.seriesId}/games/${game.ordinal}`}
                aria-label={`Game ${game.ordinal} Console`}
                className="flex hover:text-foreground"
              >
                <SquareTerminal size={15} aria-hidden="true" />
              </Link>
            </Tip>
            <Tip label="BP Board" mode="float">
              <Link
                href={`/series/${game.seriesId}/games/${game.ordinal}/draft`}
                aria-label={`Game ${game.ordinal} BP Board`}
                className="flex hover:text-foreground"
              >
                <ClipboardList size={15} aria-hidden="true" />
              </Link>
            </Tip>
            {minutes !== null && <span>{minutes} min</span>}
            {game.patchVersion && <span>Patch {game.patchVersion}</span>}
            <StatusBadge status={game.status} dataMode={game.dataMode} />
            <ChevronDown
              size={16}
              aria-hidden="true"
              className="transition-transform group-open:rotate-180"
            />
          </span>
        </summary>
        <div className="pb-4">
          {hasPostGameStats(game) ? (
            <GameStats game={game} teams={teams} />
          ) : (
            game.participants.length > 0 && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {sides.map((s) => (
                  <ul key={s.label} className={`space-y-1 border-l pl-3 text-sm ${s.color}`}>
                    {game.participants
                      .filter((p) => p.teamId === s.teamId)
                      .map((p) => (
                        <li key={p.playerId} className="flex items-center gap-2">
                          <span className="flex w-6 justify-center">
                            <RoleBadge role={p.role} />
                          </span>
                          <span className="font-medium">{p.handle}</span>
                          <span className="ml-auto text-muted">
                            {p.championSlug ? (
                              <Link
                                href={`/champions/${p.championSlug}`}
                                className="hover:text-foreground"
                              >
                                {p.championName}
                              </Link>
                            ) : (
                              <Missing />
                            )}
                          </span>
                        </li>
                      ))}
                  </ul>
                ))}
              </div>
            )
          )}
        </div>
      </details>
    </li>
  );
}
