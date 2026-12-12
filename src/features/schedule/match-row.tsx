import Link from "next/link";
import type { SeriesView, Team } from "@/lib/domain/esports";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { StartsIn } from "@/features/common/countdown";
import { formatDateTime, formatTime } from "@/lib/format";
import { EdgeLine, probabilityTone } from "@/features/common/viz";
import { Tip } from "@/features/common/tip";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { CompetitionMark } from "./competition-mark";
import { TeamGlowLine } from "./team-glow-line";
import { TeamLogoLink } from "./team-mark";
import { FormStrip } from "./form-strip";
import { TeamHalo } from "./team-halo";
import { Scale } from "@/features/common/icons";
import { PolymarketMark } from "@/features/live/polymarket-mark";
import type { FormEntry } from "@/server/services/esports/team-service";
import { Missing } from "@/features/common/missing";

/** 比賽列（UI_DESIGN §5.1，參考 Sheep Matches）。 */
export function MatchRow({
  series,
  team1Probability = null,
  next = false,
  market = null,
}: {
  series: SeriesView;
  /** 模型估計的 team1 系列賽勝率；樣本不足或不適用時為 null（不顯示）。 */
  team1Probability?: number | null;
  /** 賽程上的下一場：時間旁加相對倒數小字（使用者 2026-11-05）。 */
  next?: boolean;
  /**
   * 還沒開打時比分欄改顯示 Polymarket 盤口勝率（使用者 2026-11-10，ADR-342）；
   * 每個賽事只有最近一場未開打的比賽會帶，其餘為 null。
   */
  market?: { team1: number; team2: number; fetchedAt: string; lowVolume: boolean } | null;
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
    <div className="team-card relative block px-4 py-3">
      {/* 進行中：左側紅色細線，同全站戰績列（使用者 2026-11-26，EdgeLine）。 */}
      {series.status === "in_progress" && <EdgeLine color="var(--loss)" />}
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
          <Tip label={series.event?.name ?? series.competition.name} mode="float" align="right">
            <CompetitionMark
              competition={series.event?.logoId ? { id: series.event.logoId } : series.competition}
              size={16}
            />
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
          market={market ? { value: market.team1, lead: market.team1 > market.team2 } : null}
          marketTip={market ? marketTip(market) : ""}
          wide={!!market}
        />
        <TeamLine
          team={series.team2}
          score={series.team2Score}
          won={winner === 2}
          dim={winner === 1}
          probability={team1Probability === null ? null : 1 - team1Probability}
          market={market ? { value: market.team2, lead: market.team2 > market.team1 } : null}
          marketTip={market ? marketTip(market) : ""}
          wide={!!market}
        />
      </div>
    </div>
  );
}

const marketTip = (m: { fetchedAt: string; lowVolume: boolean }) =>
  `Polymarket 盤口勝率（更新於 ${formatDateTime(m.fetchedAt)}）${m.lowVolume ? "；交易量低，參考價值有限" : ""}`;

function TeamLine({
  team,
  score,
  won,
  dim,
  probability,
  market = null,
  marketTip = "",
  wide = false,
}: {
  team: Team | null;
  score: number | null;
  won: boolean;
  dim: boolean;
  probability: number | null;
  /** 還沒開打時取代「–」的盤口勝率；lead 為較被看好的一方（前面加 Polymarket 標誌）。 */
  market?: { value: number; lead: boolean } | null;
  marketTip?: string;
  /** 這場有盤口時兩列的比分欄一起加寬，數字才會對齊。 */
  wide?: boolean;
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
      {score === null && market ? (
        <span className="relative z-10 flex w-16 justify-end">
          <Tip label={marketTip} mode="float" align="right">
            <span
              className={`flex items-center gap-1 text-sm tabular-nums ${market.lead ? "font-semibold text-foreground" : "text-muted"}`}
            >
              {market.lead && <PolymarketMark size={12} className="text-muted" />}
              {Math.round(market.value * 100)}%
            </span>
          </Tip>
        </span>
      ) : (
        <span
          className={`${wide ? "w-16" : "w-6"} text-right tabular-nums ${won ? "font-semibold" : ""}`}
        >
          {score ?? <Missing />}
        </span>
      )}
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
 * 置中對戰列（賽事頁「比賽」分頁，參考 Sheep Event › Matches；使用者 2026-11-08 美化）：
 * 左＝時間／日期／BO（未開打加倒數），中＝鏡像的「隊名 Logo 比分或 VS Logo 隊名」，隊名單行；
 * 未開打時隊名下方是近 5 場、整個對戰區下方一條模型勝率的分段比例條（只有領先段上色）；
 * 右＝賽段（單行）與狀態。滑過整列時兩隊 Logo 各自暈開隊伍色光（TeamHalo）。
 */
export function MatchLine({
  series,
  team1Probability = null,
  form1 = [],
  form2 = [],
  showDate = true,
}: {
  series: SeriesView;
  team1Probability?: number | null;
  /** 日期已在分組標題時不重複顯示（賽事頁依日期分組，使用者 2026-11-08）。 */
  showDate?: boolean;
  /** 兩隊開賽前的近期系列賽（由新到舊）；只有未開打的比賽傳。 */
  form1?: FormEntry[];
  form2?: FormEntry[];
}) {
  const scored = series.team1Score !== null && series.team2Score !== null;
  const upcoming = series.status === "scheduled";
  const winner =
    series.status === "completed" && scored
      ? series.team1Score! > series.team2Score!
        ? 1
        : 2
      : null;
  const tone = (side: 1 | 2) =>
    winner === null ? "" : winner === side ? "font-semibold text-foreground" : "text-muted";
  const p1 = team1Probability;
  const lead = p1 === null || p1 === 0.5 ? null : p1 > 0.5 ? 1 : 2;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const probTip = "模型估計的系列賽勝率（非預言）";
  const team = (side: 1 | 2) => {
    const t = side === 1 ? series.team1 : series.team2;
    const form = side === 1 ? form1 : form2;
    return (
      <span
        className={`flex min-w-0 items-center gap-3 ${side === 1 ? "justify-end" : "flex-row-reverse justify-end"} ${tone(side)}`}
      >
        <span className={`flex min-w-0 flex-col gap-1 ${side === 1 ? "items-end" : "items-start"}`}>
          <span className="max-w-full truncate text-base">
            <span className="hidden md:inline">{t?.name ?? "TBD"}</span>
            <span className="md:hidden">{t?.code ?? "TBD"}</span>
          </span>
          <FormStrip form={form} mirror={side === 2} className="hidden md:flex" />
        </span>
        {/* 滑過整列時，從這隊的 Logo 暈開隊伍色光（只在 Logo 周圍淡出，不切方框）。 */}
        <span className="relative isolate hidden shrink-0 sm:block">
          <TeamHalo src={t ? teamLogoSrc(t.id) : null} side={side} />
          <TeamLogoLink team={t} size={40} />
        </span>
      </span>
    );
  };
  return (
    // 延伸連結：同 MatchRow。
    <div className="group/match relative grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-4 px-4 py-4 sm:grid-cols-[5rem_minmax(0,1fr)_17rem]">
      {series.status === "in_progress" && <EdgeLine color="var(--loss)" />}
      <Link
        href={`/series/${series.id}`}
        aria-label={`${series.team1?.name ?? "TBD"} 對 ${series.team2?.name ?? "TBD"}：系列賽頁`}
        className="absolute inset-0 focus-visible:outline-none"
      />
      <span className="text-xs leading-5 text-muted tabular-nums">
        <span className="block text-base text-foreground">{formatTime(series.scheduledAt)}</span>
        <span className="block">
          {showDate && `${formatDateTime(series.scheduledAt).split(" ")[0]} · `}BO{series.bestOf}
        </span>
        {upcoming && <StartsIn at={series.scheduledAt} className="block text-accent" />}
      </span>
      <span className="grid grid-cols-[minmax(0,1fr)_5.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3">
        {team(1)}
        <span className="flex justify-center">
          {scored ? (
            <span className="flex items-center gap-2 text-2xl font-bold tabular-nums">
              <span className={tone(1)}>{series.team1Score}</span>
              <span className="text-sm text-muted">:</span>
              <span className={tone(2)}>{series.team2Score}</span>
            </span>
          ) : (
            <span className="text-xs tracking-widest text-muted">VS</span>
          )}
        </span>
        {team(2)}
        {/* 模型勝率：橫跨整個對戰區的分段比例條，兩端標百分比（使用者 2026-11-08：不要小小一條）。 */}
        {p1 !== null && !scored && (
          <span className="col-span-3 grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs tabular-nums">
            <Tip label={probTip} mode="float">
              <span
                className={`block text-right ${lead === 1 ? "font-semibold text-foreground" : "text-muted"}`}
              >
                {pct(p1)}
              </span>
            </Tip>
            <span aria-hidden="true" className="flex h-1 w-full gap-0.5">
              <span
                className={`motion-grow-x h-full rounded-l-full ${lead === 1 ? "bg-accent/60" : "bg-foreground/15"}`}
                style={{ width: `${p1 * 100}%` }}
              />
              <span
                className={`motion-grow-x h-full flex-1 rounded-r-full ${lead === 2 ? "bg-accent/60" : "bg-foreground/15"}`}
                style={{ transformOrigin: "right" }}
              />
            </span>
            <Tip label={probTip} mode="float">
              <span
                className={`block ${lead === 2 ? "font-semibold text-foreground" : "text-muted"}`}
              >
                {pct(1 - p1)}
              </span>
            </Tip>
          </span>
        )}
      </span>
      <span className="col-span-2 flex items-center justify-end gap-2 text-xs text-muted sm:col-span-1">
        {series.stage && (
          <Tip label={series.stage} mode="float">
            <span className="block max-w-[14rem] truncate tracking-wide whitespace-nowrap uppercase">
              {series.stage}
            </span>
          </Tip>
        )}
        <StatusBadge status={series.status} dataMode={series.dataMode} />
        {/* 這場的兩隊直接進比對頁（使用者 2026-11-08：各分類都要能拉出來比較）。 */}
        {series.team1 && series.team2 && (
          <Tip label="Compare teams" mode="float">
            <Link
              href={`/compare/teams?a=${encodeURIComponent(series.team1.id)}&b=${encodeURIComponent(series.team2.id)}`}
              aria-label={`Compare ${series.team1.name} and ${series.team2.name}`}
              className="relative z-10 inline-flex rounded-full p-1 text-muted hover:text-foreground"
            >
              <Scale size={14} aria-hidden="true" />
            </Link>
          </Tip>
        )}
      </span>
    </div>
  );
}
