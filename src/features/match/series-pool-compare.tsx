import { ChampionIcon } from "@/features/catalog/champion-icon";
import { RoleIcon } from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import type { LanePoolSplit, PoolChampionCount } from "@/lib/draft/lane-pool-compare";

/** 圖示需要的英雄資料（伺服器端從目前版本的英雄表查好）。 */
export interface PoolChampionView {
  slug: string;
  name: string;
  src: string;
  version: string;
}

export interface LanePoolRow {
  role: string;
  left: { handle: string } | null;
  right: { handle: string } | null;
  split: LanePoolSplit;
}

const ICON = 28;
/**
 * 桌面五欄：名字｜左獨有｜兩邊都會｜右獨有｜名字。手機三欄：名字放第一行（左名字跨兩欄），三組英雄第二行用滿寬度，
 * 否則名字欄會把英雄擠成一兩欄、整塊拉得很長。
 */
const GRID =
  "grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)] gap-x-3 gap-y-1 md:grid-cols-[minmax(4.5rem,auto)_minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)_minmax(4.5rem,auto)] md:gap-x-4";
const LEFT_NAME = "max-md:order-1 max-md:col-span-2";

/**
 * 前瞻頁角色池對比（使用者 2026-11-14，放在 Games 上方）：每一路一列，左邊選手獨有、兩邊都會、右邊選手獨有。
 * 左右鏡像：右隊名字貼右側、獨有英雄由外往內排（最常用的貼著名字）。英雄懸停顯示資訊卡與兩人場數，點擊進英雄頁。
 */
export function SeriesPoolCompare({
  team1,
  team2,
  rows,
  champions,
}: {
  team1: Team;
  team2: Team;
  rows: LanePoolRow[];
  champions: ReadonlyMap<string, PoolChampionView>;
}) {
  const icon = (id: string, details: Array<[string, string]>, note?: string): React.ReactNode => {
    const c = champions.get(id);
    if (!c) return null;
    return (
      <li key={id}>
        <ChampionIcon
          slug={c.slug}
          version={c.version}
          src={c.src}
          name={c.name}
          size={ICON}
          className="rounded"
          note={note}
          details={details}
        />
      </li>
    );
  };
  const record = (c: PoolChampionCount) => `${c.games} 場 ${c.wins} 勝`;

  return (
    <div className="text-sm">
      <div className={`grid ${GRID} items-center pb-2 text-xs text-muted`}>
        <span className={`${LEFT_NAME} flex items-center gap-1.5 font-semibold text-foreground`}>
          <TeamMark team={team1} size={16} />
          {team1.code}
        </span>
        <span className="max-md:order-3">只有這位會</span>
        <span className="text-center max-md:order-4">兩邊都會</span>
        <span className="text-right max-md:order-5">只有這位會</span>
        <span className="flex items-center justify-end gap-1.5 font-semibold text-foreground max-md:order-2">
          {team2.code}
          <TeamMark team={team2} size={16} />
        </span>
      </div>
      <ul className="divide-y divide-border/60 border-t border-border/60">
        {rows.map((r) => (
          <li key={r.role} className={`grid ${GRID} items-center py-1.5`}>
            <span className={`${LEFT_NAME} flex min-w-0 items-center gap-1.5 font-medium`}>
              <RoleIcon role={r.role} size={14} />
              <span className="truncate">{r.left?.handle ?? "—"}</span>
            </span>
            <ul className="flex flex-wrap gap-1 max-md:order-3">
              {r.split.leftOnly.map((c) =>
                icon(c.championId, [[r.left?.handle ?? "", record(c)]], r.left?.handle),
              )}
            </ul>
            <ul className="flex flex-wrap justify-center gap-1 max-md:order-4">
              {r.split.shared.map((c) =>
                icon(c.championId, [
                  [r.left?.handle ?? "", record(c.left)],
                  [r.right?.handle ?? "", record(c.right)],
                ]),
              )}
            </ul>
            <ul className="flex flex-row-reverse flex-wrap gap-1 max-md:order-5">
              {r.split.rightOnly.map((c) =>
                icon(c.championId, [[r.right?.handle ?? "", record(c)]], r.right?.handle),
              )}
            </ul>
            <span className="flex min-w-0 items-center justify-end gap-1.5 font-medium max-md:order-2">
              <span className="truncate">{r.right?.handle ?? "—"}</span>
              <RoleIcon role={r.role} size={14} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
