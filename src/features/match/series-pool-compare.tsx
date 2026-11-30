import { ChampionIcon } from "@/features/catalog/champion-icon";
import { Tip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import type { LanePoolSplit, PoolChampionCount } from "@/lib/draft/lane-pool-compare";
import { Missing } from "@/features/common/missing";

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
 * 整張表共用一組欄（每列用 subgrid），五路的欄寬一致（使用者 2026-11-14：欄位空間不順，ADR-454）。
 * 桌面五欄：名字｜左獨有｜兩邊都會（填滿）｜右獨有｜名字；名字欄與獨有欄左右等寬、各範圍共用（`layout`）。
 * 手機三欄：名字放第一行（左名字跨兩欄），三組英雄第二行用滿寬度。
 */
const GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)] gap-x-3 md:grid-cols-[var(--pool-name)_var(--pool-unique)_minmax(0,1fr)_var(--pool-unique)_var(--pool-name)] md:gap-x-6";
const ROW = "col-span-full grid grid-cols-subgrid items-center";
const LEFT_NAME = "max-md:order-1 max-md:col-span-2";
/**
 * 欄名（使用者 2026-11-14：美化，ADR-456）：小型大寫加字距，旁邊一條往外淡出的細線標出欄的範圍；
 * 左欄線往右、中欄兩側、右欄線往左，左右鏡像。不上色。
 */
const HEAD =
  "flex min-w-0 items-center gap-2 text-[10px] font-medium tracking-[0.18em] text-muted/80 uppercase";
const RULE = "h-px min-w-4 flex-1 from-border to-transparent";
/**
 * 英雄用行內區塊排，桌面配 `text-wrap: balance` 讓換行時每行數量接近，不會剩一隻單獨掉到下一行。
 * 手機不平衡（使用者 2026-11-14）：窄欄每行只放兩隻，平衡會排成 2、1、2，改成依序排滿。
 * 行高設 0，列距只由圖示外距決定。
 */
const LIST = "leading-[0] md:[text-wrap:balance] *:inline-block *:p-0.5 *:align-top";

/**
 * 前瞻頁角色池對比（使用者 2026-11-14，放在 Games 上方，ADR-453、454）：每一路一列，
 * 左邊選手獨有、兩邊都會、右邊選手獨有。左右鏡像：右隊名字貼右側、獨有英雄由外往內排（最常用的貼著名字）。
 * 英雄懸停顯示資訊卡與兩人場數，點擊進英雄頁。
 */
export function SeriesPoolCompare({
  team1,
  team2,
  rows,
  champions,
  caption,
  layout,
}: {
  team1: Team;
  team2: Team;
  rows: LanePoolRow[];
  champions: ReadonlyMap<string, PoolChampionView>;
  /** 表格上方的範圍切換字樣：桌面放在 Shared 欄正上方（使用者 2026-11-14：要和中欄對齊，ADR-456）。 */
  caption?: React.ReactNode;
  /**
   * 固定欄寬（使用者 2026-11-14：切換範圍時標頭不要跳動，ADR-458）：同一場的每種範圍傳一樣的值，
   * 左右兩側也一樣，切換時欄寬不變、Shared 欄維持置中。
   * uniqueIcons＝獨有欄要放得下的圖示數（最寬為表格的 22%，超過就換行）；nameChars＝最長選手名的字數。
   */
  layout: { uniqueIcons: number; nameChars: number };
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
    <div
      className={`${GRID} text-sm`}
      style={
        {
          // 最寬 22%：窄螢幕（1280 寬主欄約 920px）不讓獨有欄把 Shared 欄擠到放不下標頭。
          "--pool-unique": `min(${Math.max(layout.uniqueIcons, 1) * (ICON + 4)}px, 22%)`,
          "--pool-name": `max(4.5rem, calc(${layout.nameChars + 1}ch + 1.25rem))`,
        } as React.CSSProperties
      }
    >
      {caption && (
        <div className={`${ROW} pb-4`}>
          <div className="col-span-full flex justify-center md:col-span-1 md:col-start-3">
            {caption}
          </div>
        </div>
      )}
      <div className={`${ROW} pb-3 text-xs text-muted`}>
        <span className={`${LEFT_NAME} flex items-center gap-1.5 font-semibold text-foreground`}>
          <TeamMark team={team1} size={16} />
          {team1.code}
        </span>
        <span className={`${HEAD} max-md:order-3`}>
          <Tip mode="float" label="只有左邊這位選手用過">
            Unique
          </Tip>
          <span aria-hidden="true" className={`${RULE} bg-linear-to-r`} />
        </span>
        <span className={`${HEAD} max-md:order-4`}>
          <span aria-hidden="true" className={`${RULE} bg-linear-to-l`} />
          <Tip mode="float" label="兩位選手都用過">
            Shared
          </Tip>
          <span aria-hidden="true" className={`${RULE} bg-linear-to-r`} />
        </span>
        <span className={`${HEAD} max-md:order-5`}>
          <span aria-hidden="true" className={`${RULE} bg-linear-to-l`} />
          <Tip mode="float" label="只有右邊這位選手用過">
            Unique
          </Tip>
        </span>
        <span className="flex items-center justify-end gap-1.5 font-semibold text-foreground max-md:order-2">
          {team2.code}
          <TeamMark team={team2} size={16} />
        </span>
      </div>
      <ul className={`${ROW} divide-y divide-border/60 border-t border-border/60`}>
        {rows.map((r) => (
          <li key={r.role} className={`${ROW} gap-y-1 py-2`}>
            <span className={`${LEFT_NAME} flex min-w-0 items-center gap-1.5 font-medium`}>
              <RoleIcon role={r.role} size={14} />
              <span className="truncate">{r.left?.handle ?? <Missing />}</span>
            </span>
            <ul className={`${LIST} text-left max-md:order-3`}>
              {r.split.leftOnly.map((c) =>
                icon(c.championId, [[r.left?.handle ?? "", record(c)]], r.left?.handle),
              )}
            </ul>
            <ul className={`${LIST} text-center max-md:order-4`}>
              {r.split.shared.map((c) =>
                icon(c.championId, [
                  [r.left?.handle ?? "", record(c.left)],
                  [r.right?.handle ?? "", record(c.right)],
                ]),
              )}
            </ul>
            {/* rtl：第一隻（最常用）排在最右邊、貼著右隊選手名字。 */}
            <ul dir="rtl" className={`${LIST} text-start max-md:order-5`}>
              {r.split.rightOnly.map((c) =>
                icon(c.championId, [[r.right?.handle ?? "", record(c)]], r.right?.handle),
              )}
            </ul>
            <span className="flex min-w-0 items-center justify-end gap-1.5 font-medium max-md:order-2">
              <span className="truncate">{r.right?.handle ?? <Missing />}</span>
              <RoleIcon role={r.role} size={14} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
