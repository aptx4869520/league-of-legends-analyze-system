import Link from "next/link";
import type { SeriesView, Team } from "@/lib/domain/esports";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { StartsIn } from "@/features/common/countdown";
import { formatDateTime, formatTime } from "@/lib/format";
import { probabilityTone } from "@/features/common/viz";
import { Tip } from "@/features/common/tip";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { CompetitionMark } from "./competition-mark";
import { TeamGlowLine } from "./team-glow-line";
import { TeamLogoLink } from "./team-mark";

/** 比賽列（UI_DESIGN §5.1，參考 Sheep Matches）。 */
export function MatchRow({
  series,
  team1Probability = null,
  next = false,
}: {
  series: SeriesView;
  /** 模型估計的 team1 系列賽勝率；樣本不足或不適用時為 null（不顯示）。 */
  team1Probability?: number | null;
  /** 賽程上的下一場：時間旁加相對倒數小字（使用者 2026-11-05）。 */
  next?: boolean;
}) {
  const finished = series.status === "completed";
  const winner =
    finished && series.team1Score !== null && series.team2Score !== null
      ? series.team1Score > series.team2Score
        ? 1
        : 2
      : null;
  return (
    // 延伸連結：透明連結蓋住整列（到系列賽頁），隊伍 Logo 另外連到隊伍頁（疊在上層）。
    <div
      className={`team-card relative block px-4 py-3 ${
        series.status === "in_progress" ? "border-l border-loss" : "border-l border-transparent"
      }`}
    >
      <Link
        href={`/series/${series.id}`}
        aria-label={`${series.team1?.name ?? "TBD"} 對 ${series.team2?.name ?? "TBD"}：系列賽頁`}
        className="absolute inset-0 focus-visible:outline-none"
      />
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex shrink-0 items-center gap-2">
          <span className="tabular-nums text-foreground">{formatTime(series.scheduledAt)}</span>
          <StatusBadge status={series.status} dataMode={series.dataMode} />
          {/* 下一場的相對倒數放在狀態標示之後，時間與標示仍和其他列對齊（使用者 2026-11-05）。 */}
          {next && <StartsIn at={series.scheduledAt} className="text-accent" />}
        </span>
        {/* 賽事以 Logo 呈現，名稱懸停出現（UI_DESIGN 原則 18）。 */}
        {/* 窄欄時賽段名稱截斷加刪節號（完整名稱懸停看 title），不被卡片裁切。 */}
        <span className="flex min-w-0 items-center gap-1.5">
          <Tip label={series.competition.name} mode="float" align="right">
            <CompetitionMark competition={series.competition} size={16} />
          </Tip>
          <span
            className="truncate"
            title={`${series.stage ? `${series.stage} · ` : ""}BO${series.bestOf}`}
          >
            {series.stage && `${series.stage} · `}BO{series.bestOf}
          </span>
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        <TeamLine
          team={series.team1}
          score={series.team1Score}
          won={winner === 1}
          dim={winner === 2}
          probability={team1Probability}
        />
        <TeamLine
          team={series.team2}
          score={series.team2Score}
          won={winner === 2}
          dim={winner === 1}
          probability={team1Probability === null ? null : 1 - team1Probability}
        />
      </div>
    </div>
  );
}

function TeamLine({
  team,
  score,
  won,
  dim,
  probability,
}: {
  team: Team | null;
  score: number | null;
  won: boolean;
  dim: boolean;
  probability: number | null;
}) {
  return (
    <TeamGlowLine
      known={team !== null}
      logo={team ? teamLogoSrc(team.id) : null}
      className={`flex items-center gap-3 ${dim ? "text-muted" : ""}`}
    >
      <TeamLogoLink team={team} lit />
      <span className={`min-w-0 flex-1 truncate ${won ? "font-semibold" : ""}`}>
        {team ? team.name : "TBD"}
      </span>
      <span className={`w-6 text-right tabular-nums ${won ? "font-semibold" : ""}`}>
        {score ?? "–"}
      </span>
      {probability !== null && (
        // 不用箭頭標示被看好的一方：綠色加粗已經表達；數字的涵義懸停浮出。
        <span className="flex w-14 justify-end">
          <Tip label="模型（Elo）估計的系列賽勝率，非預言" mode="float" align="right">
            <span
              className={`text-sm tabular-nums ${probabilityTone(probability)} ${probability > 0.5 ? "font-semibold" : ""}`}
            >
              {Math.round(probability * 100)}%
            </span>
          </Tip>
        </span>
      )}
    </TeamGlowLine>
  );
}

/**
 * 置中對戰列（賽事頁「比賽」分頁，參考 Sheep Event › Matches）：
 * 左＝時間／日期／BO，中＝「隊伍 標誌 比分 : 比分 標誌 隊伍」，右＝賽段與狀態。
 */
export function MatchLine({
  series,
  team1Probability = null,
}: {
  series: SeriesView;
  team1Probability?: number | null;
}) {
  const scored = series.team1Score !== null && series.team2Score !== null;
  const winner =
    series.status === "completed" && scored
      ? series.team1Score! > series.team2Score!
        ? 1
        : 2
      : null;
  const tone = (side: 1 | 2) =>
    winner === null ? "" : winner === side ? "font-semibold" : "text-muted";
  return (
    // 延伸連結：同 MatchRow。
    <div
      className={`relative grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 px-4 py-3 hover-glow sm:grid-cols-[4.5rem_minmax(0,1fr)_9rem] ${
        series.status === "in_progress" ? "border-l border-loss" : "border-l border-transparent"
      }`}
    >
      <Link
        href={`/series/${series.id}`}
        aria-label={`${series.team1?.name ?? "TBD"} 對 ${series.team2?.name ?? "TBD"}：系列賽頁`}
        className="absolute inset-0 focus-visible:outline-none"
      />
      <span className="text-xs leading-5 text-muted tabular-nums">
        <span className="block text-sm text-foreground">{formatTime(series.scheduledAt)}</span>
        {formatDateTime(series.scheduledAt).split(" ")[0]}
        <span className="block">BO{series.bestOf}</span>
      </span>
      <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <span className={`flex min-w-0 items-center justify-end gap-2 ${tone(1)}`}>
          <span className="truncate">{series.team1?.code ?? "TBD"}</span>
          <span className="hidden sm:contents">
            <TeamLogoLink team={series.team1} size={28} />
          </span>
        </span>
        <span className="flex w-14 items-center justify-center gap-1.5 text-xl sm:w-20 sm:gap-2 font-bold tabular-nums">
          {scored ? (
            <>
              <span className={tone(1)}>{series.team1Score}</span>
              <span className="text-sm text-muted">:</span>
              <span className={tone(2)}>{series.team2Score}</span>
            </>
          ) : (
            <span className="text-xs font-normal text-muted">VS</span>
          )}
        </span>
        <span className={`flex min-w-0 items-center gap-2 ${tone(2)}`}>
          <span className="hidden sm:contents">
            <TeamLogoLink team={series.team2} size={28} />
          </span>
          <span className="truncate">{series.team2?.code ?? "TBD"}</span>
        </span>
      </span>
      <span className="col-span-2 flex flex-col items-start gap-1 text-xs text-muted sm:col-span-1 sm:items-end">
        {series.stage && <span className="tracking-wide uppercase">{series.stage}</span>}
        <StatusBadge status={series.status} dataMode={series.dataMode} />
        {team1Probability !== null && (
          <span className="tabular-nums" title="模型估計的系列賽勝率，非預言">
            <span className="sr-only">模型估計勝率：</span>
            <span className={probabilityTone(team1Probability)}>
              {Math.round(team1Probability * 100)}%
            </span>
            {" · "}
            <span className={probabilityTone(1 - team1Probability)}>
              {Math.round((1 - team1Probability) * 100)}%
            </span>
          </span>
        )}
      </span>
    </div>
  );
}
