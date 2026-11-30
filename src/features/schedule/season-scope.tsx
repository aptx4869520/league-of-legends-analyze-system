/**
 * 隊伍頁、選手頁的年份範圍標題（使用者 2026-11-25：原本「2026 All Events／All events combined」字多又看不出打了什麼）：
 * 圖示改成這一年主要的聯賽 Logo（獎盃圖示換掉），標題「2026 Season」，副標列出這一年參加的賽事 Logo＋場數。
 * 伺服器元件（CompetitionMark 從本機媒體索引查 Logo）。
 */
import { Trophy } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { CompetitionMark } from "./competition-mark";

type Tour = { competition: { id: string; code: string }; year: number; games: number };

/** 這一年參加的賽事（依場數多到少，同一項賽事合併）與主要聯賽（場數最多的聯賽）。 */
export function seasonEvents(tournaments: readonly Tour[], year: number | null) {
  const byComp = new Map<string, { id: string; code: string; games: number }>();
  for (const t of tournaments) {
    if (year !== null && t.year !== year) continue;
    const cur = byComp.get(t.competition.id) ?? { ...t.competition, games: 0 };
    cur.games += t.games;
    byComp.set(t.competition.id, cur);
  }
  const events = [...byComp.values()].sort((a, b) => b.games - a.games);
  const league =
    events.find((e) => SUPPORTED_COMPETITIONS.find((c) => c.id === e.id)?.kind === "league") ??
    null;
  return { events, league };
}

/** 標題左邊的大圖示：主要聯賽 Logo，沒有聯賽時退回獎盃。 */
export function SeasonIcon({ league }: { league: { id: string } | null }) {
  return league ? (
    <CompetitionMark competition={league} size={28} />
  ) : (
    <Trophy size={22} aria-hidden="true" className="text-muted" />
  );
}

/** 副標：參加的賽事 Logo（懸停名稱與場數）＋總場數。 */
export function SeasonEventsLine({
  events,
  games,
}: {
  events: ReturnType<typeof seasonEvents>["events"];
  games: number;
}) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted tabular-nums">
      {events.map((e) => (
        <Tip key={e.id} label={`${e.code}：${e.games} 局`} mode="float" nowrap>
          <CompetitionMark competition={e} size={14} />
        </Tip>
      ))}
      <span className={events.length > 0 ? "ml-1" : ""}>{games} Games</span>
    </span>
  );
}
