/**
 * Live 頁沒有比賽時的畫面（使用者 2026-11-25 選 B＋A，取代只有一行「No Matches Scheduled」）：
 * - 上方（B）：下一場已排定的比賽與倒數；離下一場超過 14 天或還沒有賽程時標示 Off-season。
 *   沒有賽程時只寫 No Matches Scheduled，不自己推測開賽日期。
 * - 下方：最近結束的比賽（本機賽果，點進系列賽頁）；轉會動態已拿掉（使用者 2026-11-25）。
 * 伺服器元件；資料都是本機現成的（賽程、賽果、轉會消息快照），不新增外部請求。
 */
import Link from "next/link";
import { CircleCheck } from "@/features/common/icons";
import { IdleGlowLayer } from "@/features/common/idle-glow-layer";
import { LogoGlow } from "@/features/common/logo-glow";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { formatDateTime } from "@/lib/format";
import type { SeriesView } from "@/lib/domain/esports";

const OFF_SEASON_DAYS = 14;

function countdown(ms: number): string {
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d > 0 ? `${d}d ${String(h).padStart(2, "0")}h` : `${h}h`;
}

export function OffSeason({
  next,
  recent,
  now,
  event = null,
}: {
  next: SeriesView | null;
  recent: SeriesView[];
  now: number;
  event?: { name: string; logoId: string | null } | null;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <h1 className="sr-only">即時：目前沒有比賽</h1>
      {/* B：下一場比賽倒數（休賽期加標 Off-season）；賽程頁空狀態共用同一個元件。 */}
      {/* 上下留白相同（使用者 2026-11-25：日期到 Recent 的距離維持，上方改成同寬，不再撐滿半個畫面置中）。 */}
      <div className="flex flex-col items-center pt-14 pb-10">
        <NextMatchHero next={next} now={now} event={event} large />
      </div>

      {/* 下方只放最近結束的比賽（使用者 2026-11-25：轉會動態拿掉），置中單欄。 */}
      <div className="mx-auto mb-16 w-full max-w-md">
        {recent.length > 0 && (
          <section aria-labelledby="recent-results-heading">
            <h2
              id="recent-results-heading"
              className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
            >
              <CircleCheck size={14} aria-hidden="true" />
              Recent
              <span className="section-sub">最近結束</span>
            </h2>
            <ul className="divide-y divide-border/50 rounded-xl bg-surface">
              {recent.map((s) => {
                const w1 = (s.team1Score ?? 0) > (s.team2Score ?? 0);
                return (
                  <li key={s.id}>
                    <Link
                      href={`/series/${s.id}`}
                      className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 text-base hover-glow"
                    >
                      <CompetitionMark competition={s.competition} size={18} />
                      <span className="flex min-w-0 items-center justify-end gap-1.5">
                        <span className={`truncate ${w1 ? "font-semibold" : "text-muted"}`}>
                          {s.team1?.code ?? "TBD"}
                        </span>
                        <TeamMark team={s.team1} size={24} />
                      </span>
                      {/* 比分左右多留空間，和兩隊分開（使用者 2026-11-25）。 */}
                      <span className="px-4 text-center text-lg tabular-nums">
                        <span className={w1 ? "text-foreground" : "text-muted"}>
                          {s.team1Score}
                        </span>
                        <span className="mx-1 text-muted">–</span>
                        <span className={!w1 ? "text-foreground" : "text-muted"}>
                          {s.team2Score}
                        </span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <TeamMark team={s.team2} size={24} />
                        <span className={`truncate ${!w1 ? "font-semibold" : "text-muted"}`}>
                          {s.team2?.code ?? "TBD"}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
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
