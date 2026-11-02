import {
  DRAGON_LABELS,
  formatGameClock,
  type Scoreboard,
  type SideState,
} from "@/lib/match/events";

/** 單局比分看板（UI_DESIGN §5.8）：最重要的數字字級最大。 */
export function ScoreboardView({
  board,
  blueName,
  redName,
}: {
  board: Scoreboard;
  blueName: string;
  redName: string;
}) {
  const gold = board.goldDiff;
  return (
    <section aria-label="比分" className="rounded-lg border border-border bg-surface p-4 sm:p-6">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
        <TeamScore
          name={blueName}
          kills={board.blue.kills}
          side="blue"
          won={board.winner === "blue"}
        />
        <div className="text-center">
          <p
            className="text-3xl font-bold tabular-nums sm:text-5xl"
            aria-label={`擊殺 ${board.blue.kills} 比 ${board.red.kills}`}
          >
            {board.blue.kills}
            <span className="mx-2 text-muted">–</span>
            {board.red.kills}
          </p>
          <p className="mt-1 text-sm tabular-nums text-muted">
            {formatGameClock(board.gameTimeMs)}
          </p>
        </div>
        <TeamScore name={redName} kills={board.red.kills} side="red" won={board.winner === "red"} />
      </div>
      <p className="mt-3 text-center text-sm">
        經濟差{" "}
        {gold === null ? (
          <span className="text-muted">未知</span>
        ) : gold === 0 ? (
          <span className="tabular-nums">持平</span>
        ) : (
          <span
            className={`font-semibold tabular-nums ${gold > 0 ? "text-blue-side" : "text-red-side"}`}
          >
            {gold > 0 ? blueName : redName} +{Math.abs(gold).toLocaleString("en-US")}
          </span>
        )}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <Objectives state={board.blue} align="left" />
        <Objectives state={board.red} align="right" />
      </div>
    </section>
  );
}

function TeamScore({
  name,
  side,
  won,
}: {
  name: string;
  kills: number;
  side: "blue" | "red";
  won: boolean;
}) {
  return (
    <div className={`min-w-0 ${side === "red" ? "text-right" : ""}`}>
      <p
        className={`truncate text-xl font-bold sm:text-2xl ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
      >
        {name}
      </p>
      <p className="text-xs text-muted">
        {side === "blue" ? "藍方" : "紅方"}
        {won && <span className="ml-1 font-semibold text-win">勝利</span>}
      </p>
    </div>
  );
}

function Objectives({ state, align }: { state: SideState; align: "left" | "right" }) {
  const items: Array<[string, number | string]> = [
    ["塔", state.towers],
    ["兵營", state.inhibitors],
    ["預示者", state.heralds],
    ["幼蟲", state.grubs],
    ["巴龍", state.barons],
  ];
  return (
    <div className={align === "right" ? "text-right" : ""}>
      <dl className={`flex flex-wrap gap-x-3 gap-y-1 ${align === "right" ? "justify-end" : ""}`}>
        {items.map(([label, value]) => (
          <div key={label} className="flex gap-1">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-xs text-muted">
        小龍：
        {state.dragons.length === 0 ? "—" : state.dragons.map((d) => DRAGON_LABELS[d]).join("、")}
      </p>
    </div>
  );
}
