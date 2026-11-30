import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { Hourglass, Trophy } from "@/features/common/icons";
import { LogoGlow } from "@/features/common/logo-glow";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { NoteTip } from "@/features/common/tip";
import { EventHost } from "@/features/schedule/event-host";
import { MiniBar } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamGlowLine } from "@/features/schedule/team-glow-line";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell } from "@/features/shell/page-shell";
import { CUP_COMPETITIONS, FEATURED_COMPETITION_IDS } from "@/lib/config/competitions";
import { formatDateTime, formatFullDate } from "@/lib/format";
import {
  getCompetitionService,
  type CompetitionOverview,
} from "@/server/services/esports/competition-service";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { Missing } from "@/features/common/missing";

/** 表頭與每一列共用欄寬，數字才會上下對齊；窄螢幕只留賽事與上屆冠軍。 */
const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,9rem)] items-center gap-x-4 md:grid-cols-[minmax(0,1fr)_17rem_6.5rem_4.5rem_6rem] md:gap-x-6";

export default function CompetitionsPage() {
  return (
    <PageShell>
      <h1 className="sr-only">Events</h1>
      <Suspense fallback={<PageSkeleton />}>
        <CompetitionList />
      </Suspense>
    </PageShell>
  );
}

/**
 * 賽事頁（使用者 2026-11-06 重做）：進行中的賽事放最上面並顯示下一場，其餘改成清單，
 * 比較上屆冠軍、年份、場數與最後一場；拿掉幾乎都是 100% 的完成率長條與重複的獎盃圖示。
 */
async function CompetitionList() {
  await connection();
  const list = getCompetitionService().overview();
  if (list.length === 0) {
    return (
      <div className="mt-6 rounded-xl bg-surface p-8 text-center text-sm text-muted">
        <Trophy size={32} aria-hidden="true" className="mx-auto mb-3" />
        <NoteTip label="尚無賽事資料。匯入賽程或執行 npm run demo:seed 載入示範資料。" />
      </div>
    );
  }
  const live = list.filter((c) => c.ongoing);
  const rest = list.filter((c) => !c.ongoing);
  const isMajor = (c: CompetitionOverview) => FEATURED_COMPETITION_IDS.includes(c.competition.id);
  const isCup = (c: CompetitionOverview) => CUP_COMPETITIONS.some((x) => x.id === c.competition.id);
  return (
    <div className="space-y-8">
      {live.length > 0 && (
        <section aria-labelledby="events-live">
          <SectionLabel id="events-live" label="Now" sub="進行中" />
          <ul className="space-y-3">
            {live.map((c) => (
              <LiveEvent key={c.competition.id} event={c} />
            ))}
          </ul>
        </section>
      )}
      <EventTable id="events-major" label="Major" sub="主賽區" items={rest.filter(isMajor)} />
      {/* 盃賽另成一類、放在其他賽區之上（使用者 2026-11-25）。 */}
      <EventTable id="events-cups" label="Cups" sub="盃賽" items={rest.filter(isCup)} />
      <EventTable
        id="events-regions"
        label="Regions"
        sub="其他賽區"
        items={rest.filter((c) => !isMajor(c) && !isCup(c))}
      />
    </div>
  );
}

function SectionLabel({ id, label, sub }: { id: string; label: string; sub: string }) {
  return (
    <h2 id={id} className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
      {label}
      <span className="section-sub">{sub}</span>
    </h2>
  );
}

/** 進行中的賽事：比照系列賽頁看板，賽事 Logo 主色從左側暈開；進度只算這一屆，不混入歷年場數。 */
function LiveEvent({ event }: { event: CompetitionOverview }) {
  const { competition, next, edition, champion, info } = event;
  // 表演賽顯示下一場所屬活動（紅牛盃等）的名稱與 Logo，不再只寫 Show／Showmatch（使用者 2026-11-25）。
  const show = next?.event ?? null;
  const markId = show?.logoId ?? competition.id;
  return (
    <li className="group relative isolate overflow-hidden rounded-xl bg-surface p-5">
      <LogoGlow
        src={competitionLogoSrc(markId)}
        at="0% 50%"
        strength={45}
        reach={60}
        tone="dark"
        dim="opacity-60"
        className="-z-10"
      />
      <Link
        href={`/competitions/${competition.id}${show ? `?event=${show.slug}` : ""}`}
        aria-label={competition.name}
        className="absolute inset-0 focus-visible:outline-none"
      />
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 items-center gap-4">
          <CompetitionMark competition={{ id: markId }} size={56} />
          <div className="min-w-0">
            <p className="text-2xl font-bold">{show?.name ?? competition.code}</p>
            <p className="truncate text-sm text-muted">{competition.name}</p>
            {/* 賽段和賽事名稱重複時不顯示（使用者 2026-11-25：Showmatch／Showmatches）。 */}
            {next?.stage &&
              !next.stage.toLowerCase().startsWith(competition.name.toLowerCase()) && (
                <p className="mt-0.5 truncate text-xs text-muted/70">{next.stage}</p>
              )}
            {/* 主辦國與獎金（使用者 2026-11-10，ADR-305）。 */}
            <EventHost info={info} className="mt-1.5" />
          </div>
        </div>
        {next && (
          <Link
            href={`/series/${next.id}`}
            className="hover-glow relative z-10 flex min-w-0 flex-col items-end gap-2.5 text-sm"
          >
            {/* V1（使用者 2026-11-25）：兩行右對齊、行距加大；Next 維持原字距，Next 與日期整體往左、和狀態圖示拉開。 */}
            <span className="flex items-center gap-3 text-xs text-muted tabular-nums">
              {/* Next 前加圖示（使用者 2026-11-25）：沙漏代表「即將開打」，和右側狀態的行事曆時鐘圖示區分。 */}
              <span className="flex items-center gap-1.5 text-muted/70">
                <Hourglass size={12} aria-hidden="true" />
                Next
              </span>
              <span className="mr-3 text-foreground/80">{formatDateTime(next.scheduledAt)}</span>
              <StatusBadge status={next.status} dataMode={next.dataMode} />
            </span>
            <span className="flex items-center gap-2.5 font-semibold">
              <TeamMark team={next.team1} size={24} />
              <span>{next.team1?.code ?? "TBD"}</span>
              <span className="px-1.5 text-xs font-normal text-muted/70">vs</span>
              <span>{next.team2?.code ?? "TBD"}</span>
              <TeamMark team={next.team2} size={24} />
            </span>
          </Link>
        )}
      </div>
      {edition && (
        <div className="mt-4 flex items-center gap-3 text-xs text-muted tabular-nums">
          <span className="shrink-0">{edition.year}</span>
          <MiniBar
            ratio={edition.total > 0 ? edition.completed / edition.total : null}
            width="flex-1"
            className="fade-win"
          />
          <span className="shrink-0">
            <span className="font-semibold text-foreground">{edition.completed}</span> /{" "}
            {edition.total} Series
          </span>
          {champion && (
            <span className="ml-3 hidden shrink-0 items-center gap-1.5 md:flex">
              <span className="text-muted/70">Last Champion</span>
              <TeamMark team={champion.team} size={16} />
              <span className="text-foreground">{champion.team?.code ?? champion.name}</span>
              <span className="text-muted/70">{champion.year}</span>
            </span>
          )}
        </div>
      )}
    </li>
  );
}

function EventTable({
  id,
  label,
  sub,
  items,
}: {
  id: string;
  label: string;
  sub: string;
  items: CompetitionOverview[];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <SectionLabel id={id} label={label} sub={sub} />
      <div className={`${ROW_GRID} hidden pb-1.5 text-xs text-muted/70 md:grid`}>
        <span>Event</span>
        <span>Last Champion</span>
        <span className="text-center">Years</span>
        <span className="text-right">Series</span>
        <span className="text-right">Last Match</span>
      </div>
      <ul>
        {items.map((c) => (
          <EventRow key={c.competition.id} event={c} />
        ))}
      </ul>
    </section>
  );
}

/** 一列賽事：滑過時比照賽程與排行，賽事 Logo 色從左側暈開並呼吸；整列可點。 */
function EventRow({ event }: { event: CompetitionOverview }) {
  const { competition, champion, years, seriesCount, lastAt } = event;
  const first = years.at(-1);
  const latest = years[0];
  return (
    <li className="team-card relative border-t border-border/60">
      <Link
        href={`/competitions/${competition.id}`}
        aria-label={competition.name}
        className="absolute inset-0 z-10 focus-visible:outline-none"
      />
      <TeamGlowLine known logo={competitionLogoSrc(competition.id)} className={`${ROW_GRID} py-2`}>
        <span className="flex min-w-0 items-center gap-3">
          <CompetitionMark competition={competition} size={32} />
          <span className="min-w-0">
            <span className="block font-semibold">{competition.code}</span>
            <span className="block truncate text-xs text-muted">{competition.name}</span>
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-2 text-sm">
          {champion ? (
            <>
              <TeamMark team={champion.team} size={24} />
              <span className="min-w-0">
                <span className="block truncate">{champion.team?.name ?? champion.name}</span>
                <span className="block truncate text-xs text-muted/70">
                  {champion.year}
                  {champion.split && ` · ${champion.split}`}
                </span>
              </span>
            </>
          ) : (
            <Missing className="opacity-70" />
          )}
        </span>
        <span className="hidden text-center text-xs text-muted tabular-nums md:block">
          {/* 年份區間的「–」兩側留空（使用者 2026-11-28）。 */}
          {first === latest ? (
            latest
          ) : (
            <>
              {first}
              <span className="mx-1">–</span>
              {latest}
            </>
          )}
        </span>
        <span className="hidden text-right text-sm tabular-nums md:block">
          {seriesCount.toLocaleString("en-US")}
        </span>
        <span className="hidden text-right text-xs text-muted tabular-nums md:block">
          {lastAt ? formatFullDate(lastAt) : <Missing />}
        </span>
      </TeamGlowLine>
    </li>
  );
}
