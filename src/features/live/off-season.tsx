/**
 * Live 頁沒有比賽時的畫面（使用者 2026-11-25 選 B＋A，取代只有一行「No Matches Scheduled」）：
 * - 上方（B）：下一場已排定的比賽與倒數；離下一場超過 14 天或還沒有賽程時標示 Off-season。
 *   沒有賽程時只寫 No Matches Scheduled，不自己推測開賽日期。
 * - 最近結束的比賽改放賽程頁 Events 下方（RecentResults，使用者 2026-12-01），Live 頁只留倒數。
 * 伺服器元件；資料都是本機現成的（賽程、賽果、轉會消息快照），不新增外部請求。
 */
import Link from "next/link";
import { CircleCheck } from "@/features/common/icons";
import { IdleGlowLayer } from "@/features/common/idle-glow-layer";
import { LogoGlow } from "@/features/common/logo-glow";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { TeamHalo } from "@/features/schedule/team-halo";
import { formatDateTime } from "@/lib/format";
import { Tip } from "@/features/common/tip";
import type { SeriesView } from "@/lib/domain/esports";

const OFF_SEASON_DAYS = 14;

function countdown(ms: number): string {
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d > 0 ? `${d}d ${String(h).padStart(2, "0")}h` : `${h}h`;
}

export function OffSeason({
  next,
  now,
  event = null,
}: {
  next: SeriesView | null;
  now: number;
  event?: { name: string; logoId: string | null } | null;
}) {
  // 只留下一場倒數，畫面正中央（使用者 2026-12-01：最近結束的比賽搬到賽程頁 Events 下方，Live 頁保持乾淨）。
  return (
    <div className="flex min-h-[calc(100dvh-10rem)] w-full flex-col items-center justify-center">
      <h1 className="sr-only">即時：目前沒有比賽</h1>
      <NextMatchHero next={next} now={now} event={event} large />
    </div>
  );
}

/** 階段名稱只取最後一段：「Main Event · Finals」→「Finals」。 */
const stageOf = (stage: string | null) => stage?.split("·").at(-1)?.trim() || null;

/**
 * 階段縮寫（使用者 2026-12-01 選 B：左欄窄，右欄只放得下 3rem）：用圈內常用簡寫，
 * 完整名稱放懸停。Finals→Final、Semifinals→SF、Quarterfinals→QF、Week 3→W3、
 * Group Stage Day 2→GS D2、Play-In Day 1→PI D1、Regular Season→Regular。
 */
export function stageShort(stage: string): string {
  const fixed: Record<string, string> = {
    Finals: "Final",
    Semifinals: "SF",
    Quarterfinals: "QF",
    "Regular Season": "Regular",
    Playoffs: "PO",
    Tiebreakers: "TB",
    Showmatches: "Show",
    "Group Stage": "GS",
    "Qualification Round": "Qual",
    Qualifiers: "Qual",
    "Grand Finals": "Final",
    "FFA Finals": "FFA",
    "Third-Place Match": "3rd",
    "Elimination Round": "Elim",
    "Knockout Stage": "KO",
    Showmatch: "Show",
    "Event Match": "Show",
  };
  if (fixed[stage]) return fixed[stage];
  const short = stage
    .replace(/^(Group Stage|Groups)\b/, "GS")
    .replace(/^Play-In\b/, "PI")
    .replace(/^Playoffs Round (\d+)/, "PO R$1")
    .replace(/^Bracket\s+/, "")
    .replace(/^Rumble\b/, "RB")
    .replace(/^Swiss Round (\d+)/, "Swiss $1")
    .replace(/Last Chance( Qualifier)?$/, "LCQ")
    .replace(/Round Robin$/, "RR")
    .replace(/^Group ([A-Z])$/, "Grp $1")
    .replace(/\bRound (\d+)/, "R$1")
    .replace(/\bWeek (\d+)/, "W$1")
    .replace(/\bDay (\d+)/, "D$1");
  // 其他太長的名稱取各字首（Knight's Road→KR、Regional Merit Match→RMM），完整名稱仍在懸停。
  return short.length > 8
    ? short
        .split(/\s+/)
        .map((w) => w[0]?.toUpperCase() ?? "")
        .join("")
    : short;
}

/**
 * 比分顏色：勝方白、敗方灰；滑過整列時勝方加粗並微微放大、敗方再淡一點，勝負一眼可見（使用者 2026-12-01）。
 * 加粗用 text-shadow 模擬而不改 font-weight，避免字寬改變讓比分左右跳動。
 */
const scoreTone = (won: boolean) =>
  `inline-block transition-[color,transform,text-shadow] duration-200 ${
    won
      ? "text-foreground group-hover/match:scale-110 group-hover/match:text-white group-hover/match:[text-shadow:0.4px_0_currentColor,-0.4px_0_currentColor]"
      : "text-muted group-hover/match:text-muted/50"
  }`;

/**
 * 最近結束的比賽（賽程頁左欄 Events 下方）。三欄（使用者 2026-12-01 選 B）：
 * 最左賽事 Logo，中間兩隊鏡像＋比分，最右日期在下、階段縮寫在上（完整名稱懸停）。
 * 各格固定寬度讓每列上下對齊；賽事 Logo 18px；左右兩欄往內收（px-4）；滑過整列時兩隊 Logo 暈開隊伍色光
 * （TeamHalo，同賽事頁對戰列，取代文字微光，使用者 2026-12-01）。
 */
export function RecentResults({ recent }: { recent: SeriesView[] }) {
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="recent-results-heading" className="motion-rise">
      <h2
        id="recent-results-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <CircleCheck size={14} aria-hidden="true" className="shrink-0" />
        Recent
        <span className="section-sub">最近結束</span>
      </h2>
      <ul className="divide-y divide-border/50 overflow-hidden rounded-xl bg-surface">
        {recent.map((s) => {
          const w1 = (s.team1Score ?? 0) > (s.team2Score ?? 0);
          const stage = stageOf(s.stage);
          const day = formatDateTime(s.scheduledAt).split(" ")[0];
          return (
            <li key={s.id}>
              <Link
                href={`/series/${s.id}`}
                // 每一格固定寬度，五列的隊伍 Logo、比分、橫線上下對齊（使用者 2026-12-01：隊名長短不一時看起來凌亂）。
                className="group/match relative isolate grid grid-cols-[18px_minmax(0,1fr)_16px_2.75rem_16px_minmax(0,1fr)_2rem] items-center gap-x-1.5 overflow-hidden px-4 py-2.5 text-[13px] focus-visible:bg-foreground/5"
              >
                <CompetitionMark competition={s.competition} size={18} />
                <span className={`truncate text-right ${w1 ? "font-semibold" : "text-muted"}`}>
                  {s.team1?.code ?? "TBD"}
                </span>
                <span className="relative isolate flex">
                  <TeamHalo src={s.team1 ? teamLogoSrc(s.team1.id) : null} side={1} />
                  <TeamMark team={s.team1} size={16} />
                </span>
                <span className="grid grid-cols-[1fr_auto_1fr] text-sm tabular-nums">
                  <span className={`text-right ${scoreTone(w1)}`}>{s.team1Score}</span>
                  <span className="mx-1 text-muted">–</span>
                  <span className={scoreTone(!w1)}>{s.team2Score}</span>
                </span>
                <span className="relative isolate flex">
                  <TeamHalo src={s.team2 ? teamLogoSrc(s.team2.id) : null} side={2} />
                  <TeamMark team={s.team2} size={16} />
                </span>
                <span className={`truncate ${!w1 ? "font-semibold" : "text-muted"}`}>
                  {s.team2?.code ?? "TBD"}
                </span>
                <span className="flex flex-col items-end text-[11px] leading-tight whitespace-nowrap tabular-nums">
                  {stage && (
                    <Tip label={stage} mode="float" nowrap align="right">
                      <span className="text-foreground/70">{stageShort(stage)}</span>
                    </Tip>
                  )}
                  <span className="text-muted">{day}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * 下一場比賽倒數（B）：Live 頁與賽程頁空狀態共用（使用者 2026-11-25）。
 * 離下一場超過 14 天或沒有賽程時標 Off-season；沒有賽程只寫 No Matches Scheduled。
 */
export function NextMatchHero({
  next,
  now,
  event = null,
  large = false,
}: {
  next: SeriesView | null;
  now: number;
  /** 表演賽活動（show-events.json）：有的話用活動名稱與 Logo 取代「Showmatch」。 */
  event?: { name: string; logoId: string | null } | null;
  /** Live 頁整頁置中用大字；賽程頁卡片裡用一般大小。 */
  large?: boolean;
}) {
  const until = next ? Date.parse(next.scheduledAt) - now : null;
  const off = until === null || until > OFF_SEASON_DAYS * 86_400_000;
  return (
    <section aria-label={off ? "休賽期：下一場比賽" : "下一場比賽"} className="text-center">
      <p className="text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
        {off ? "Off-season" : "Next match"}
      </p>
      {next ? (
        // 上方賽事名稱，兩隊 Logo 中間 VS，倒數與開賽時間各自一行（使用者 2026-11-25）。
        <Link
          href={`/series/${next.id}`}
          className="group relative isolate mt-3 inline-flex flex-col items-center overflow-hidden rounded-2xl px-8 py-4"
        >
          {/* 和系列賽頁看板同一套（使用者 2026-11-25）：兩隊 Logo 主色從左右兩側暈開，平常緩慢呼吸，滑過時亮起。 */}
          <IdleGlowLayer>
            {[
              [next.team1, "15% 45%"],
              [next.team2, "85% 45%"],
            ].map(([t, at]) => (
              <LogoGlow
                key={at as string}
                src={t && typeof t === "object" ? teamLogoSrc(t.id) : null}
                at={at as string}
                strength={45}
                reach={60}
                tone="dark"
                dim="opacity-100"
                bright=""
              />
            ))}
          </IdleGlowLayer>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <CompetitionMark
              competition={event?.logoId ? { id: event.logoId } : next.competition}
              size={14}
            />
            {event?.name ?? eventTitle(next)}
          </span>
          {/* 兩隊 Logo 中間 VS（兩隊拉開）；倒數另起一行，開賽時間再空一段單獨一行（使用者 2026-11-25）。 */}
          <span className="mt-5 grid grid-cols-[7rem_auto_7rem] items-center gap-12 sm:gap-20">
            <TeamSide team={next.team1} large={large} />
            <span className="text-sm font-medium tracking-[0.2em] text-muted">VS</span>
            <TeamSide team={next.team2} large={large} />
          </span>
          <span
            className={`mt-8 font-bold tracking-tight tabular-nums ${large ? "text-4xl sm:text-5xl" : "text-3xl"}`}
          >
            {countdown(until!)}
          </span>
          <span className="mt-6 text-sm text-muted tabular-nums">
            {formatDateTime(next.scheduledAt)} · Bo{next.bestOf}
          </span>
        </Link>
      ) : (
        // 只留英文主標（使用者 2026-11-25：中文副標「下一場賽程尚未公布」拿掉）。
        <p
          className={`mt-4 font-semibold tracking-tight text-foreground/85 ${large ? "text-3xl sm:text-5xl" : "text-2xl"}`}
        >
          No Matches Scheduled
        </p>
      )}
    </section>
  );
}

/** 一隊：大 Logo 在上、代號在下。 */
function TeamSide({ team, large }: { team: SeriesView["team1"]; large: boolean }) {
  return (
    <span className="flex flex-col items-center gap-2">
      <TeamMark team={team} size={large ? 56 : 44} />
      <span className="max-w-full truncate text-sm font-semibold">{team?.code ?? "TBD"}</span>
    </span>
  );
}

/**
 * 賽事名稱：一般賽事用賽事全名；表演賽等合併成一個賽事的，從系列賽 ID（Leaguepedia 賽事頁名轉成的）
 * 還原可讀名稱，例如 lp-match-2026-red-bull-league-of-its-own-showmatches-1 → 2026 Red Bull League of Its Own。
 */
function eventTitle(s: SeriesView): string {
  if (s.competition.id !== "showmatch" || !s.id.startsWith("lp-match-")) return s.competition.name;
  const small = new Set(["of", "its", "the", "for", "on", "and"]);
  return s.id
    .replace(/^lp-match-/, "")
    .replace(/-\d+$/, "")
    .replace(/-(showmatch(es)?|classic-showmatch)$/i, "")
    .split("-")
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}
