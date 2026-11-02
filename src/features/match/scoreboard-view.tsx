import { ObjectiveCount, ObjectiveIcon, type ObjectiveKind } from "@/features/common/viz";
import {
  DRAGON_LABELS,
  formatGameClock,
  type GoldPoint,
  type Scoreboard,
  type SideState,
} from "@/lib/match/events";
import { GoldDiffChart } from "./gold-diff-chart";

/** 經濟差條的滿格值；超過時條長封頂，數字照實顯示。 */
const GOLD_SCALE = 10_000;

const OBJECTIVES: Array<[ObjectiveKind, (s: SideState) => number]> = [
  ["tower", (s) => s.towers],
  ["dragon", (s) => s.dragons.length],
  ["baron", (s) => s.barons],
  ["inhibitor", (s) => s.inhibitors],
  ["herald", (s) => s.heralds],
  ["grubs", (s) => s.grubs],
];

/** 單局摘要（UI_DESIGN §5.8，參考 Sheep Summary）：圖示＋數字並排、最重要的數字字級最大。 */
export function ScoreboardView({
  board,
  blueName,
  redName,
  timeline,
}: {
  board: Scoreboard;
  blueName: string;
  redName: string;
  /** 經濟差時間序列；提供時在摘要下方畫折線圖。 */
  timeline?: GoldPoint[];
}) {
  const gold = board.goldDiff;
  return (
    <section
      aria-label="比分"
      className="overflow-hidden rounded-lg border border-border bg-surface"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2 text-xs text-muted">
        <span>摘要</span>
        <span className="tabular-nums">遊戲時間 {formatGameClock(board.gameTimeMs)}</span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border px-4 py-4">
        <TeamKills
          name={blueName}
          kills={board.blue.kills}
          side="blue"
          won={board.winner === "blue"}
        />
        <p className="text-xs text-muted" aria-hidden="true">
          擊殺
        </p>
        <TeamKills name={redName} kills={board.red.kills} side="red" won={board.winner === "red"} />
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border px-4 py-3">
        <ObjectiveRow state={board.blue} />
        <p className="text-xs text-muted">物件</p>
        <ObjectiveRow state={board.red} reverse />
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 border-b border-border px-4 py-3 text-xs">
        <DragonList state={board.blue} />
        <p className="text-muted">小龍</p>
        <DragonList state={board.red} reverse />
      </div>

      <div className="px-4 py-3">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold tabular-nums text-blue-side">
            {gold !== null && gold > 0 ? `+${gold.toLocaleString("en-US")}` : ""}
          </span>
          <span className="text-xs text-muted">
            經濟差
            {gold === null && "：未知"}
            {gold === 0 && "：持平"}
            {gold !== null && gold !== 0 && (
              <span className="sr-only">
                ：{gold > 0 ? blueName : redName} 領先 {Math.abs(gold)}
              </span>
            )}
          </span>
          <span className="font-semibold tabular-nums text-red-side">
            {gold !== null && gold < 0 ? `+${Math.abs(gold).toLocaleString("en-US")}` : ""}
          </span>
        </div>
        <GoldDiffBar diff={gold} />
      </div>

      {timeline && timeline.length >= 2 && (
        <div className="border-t border-border px-4 py-3">
          <p className="mb-1 text-xs text-muted">經濟差走勢</p>
          <GoldDiffChart points={timeline} blueName={blueName} redName={redName} />
        </div>
      )}
    </section>
  );
}

function TeamKills({
  name,
  kills,
  side,
  won,
}: {
  name: string;
  kills: number;
  side: "blue" | "red";
  won: boolean;
}) {
  const color = side === "blue" ? "text-blue-side" : "text-red-side";
  return (
    <div
      className={`flex min-w-0 items-center gap-3 ${side === "red" ? "flex-row-reverse text-right" : ""}`}
    >
      <div className="min-w-0">
        <p className={`truncate text-lg font-bold sm:text-xl ${color}`}>{name}</p>
        <p className="text-xs text-muted">
          {side === "blue" ? "藍方" : "紅方"}
          {won && <span className="ml-1 font-semibold text-win">勝利</span>}
        </p>
      </div>
      <p
        className={`flex items-center gap-1.5 text-3xl font-bold tabular-nums sm:text-4xl ${color} ${side === "red" ? "flex-row-reverse" : ""}`}
      >
        <ObjectiveIcon kind="kill" size={22} className={color} />
        {kills}
        <span className="sr-only">擊殺</span>
      </p>
    </div>
  );
}

function ObjectiveRow({ state, reverse = false }: { state: SideState; reverse?: boolean }) {
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-2 ${reverse ? "justify-end" : ""}`}>
      {OBJECTIVES.map(([kind, get]) => (
        <ObjectiveCount key={kind} kind={kind} value={get(state)} reverse={reverse} />
      ))}
    </div>
  );
}

const DRAGON_COLORS: Record<string, string> = {
  infernal: "#e8603c",
  ocean: "#3c9be8",
  mountain: "#b08a5a",
  cloud: "#b9c6d6",
  hextech: "#4fd1c5",
  chemtech: "#9bd14f",
  elder: "#d4a73a",
};

function DragonList({ state, reverse = false }: { state: SideState; reverse?: boolean }) {
  if (state.dragons.length === 0) {
    return <p className={`text-muted ${reverse ? "text-right" : ""}`}>—</p>;
  }
  return (
    <ul className={`flex flex-wrap gap-1.5 ${reverse ? "justify-end" : ""}`}>
      {state.dragons.map((d, i) => (
        <li
          key={`${d}-${i}`}
          className="inline-flex items-center gap-1 rounded bg-surface-raised px-1.5 py-0.5"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full"
            style={{ background: DRAGON_COLORS[d] ?? "var(--muted)" }}
          />
          {DRAGON_LABELS[d]}
        </li>
      ))}
    </ul>
  );
}

/** 置中的經濟差條：往領先方延伸，長度與差距成正比（封頂 GOLD_SCALE）。 */
function GoldDiffBar({ diff }: { diff: number | null }) {
  const ratio = diff === null ? 0 : Math.min(1, Math.abs(diff) / GOLD_SCALE);
  return (
    <div aria-hidden="true" className="relative mt-2 h-1.5 rounded-full bg-surface-raised">
      <span className="absolute inset-y-[-3px] left-1/2 w-px bg-muted" />
      {diff !== null && diff !== 0 && (
        <span
          className={`absolute inset-y-0 rounded-full ${diff > 0 ? "right-1/2 bg-blue-side" : "left-1/2 bg-red-side"}`}
          style={{ width: `${ratio * 50}%` }}
        />
      )}
    </div>
  );
}
