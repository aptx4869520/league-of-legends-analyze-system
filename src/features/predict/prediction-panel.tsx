import type { MatchupContext, WinLoss } from "@/lib/predict/context";
import { pct } from "@/lib/stats/rates";
import type { SeriesPrediction } from "@/server/services/predict/prediction-service";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";

/**
 * 系列賽勝率估計（AI_ANALYSIS §2.4）：附樣本、模型版本與「非預言」說明。
 * 美化（使用者 2026-11-10，ADR-314）：只讓隊名與比例條帶陣營色、領先的數字白色加粗；比分分布改雙方鏡像
 * （比例條由外往中線長）；因素改短標籤＋懸停說明，不再換行；長說明全部收進懸停。
 */
export function PredictionPanel({
  prediction,
  context = null,
  team1,
  team2,
}: {
  prediction: SeriesPrediction;
  context?: MatchupContext | null;
  team1: string;
  team2: string;
}) {
  if (!prediction.sufficient) {
    return (
      <div className="text-sm">
        <NoteTip
          label={`樣本不足：比賽前 ${team1} ${prediction.gamesBefore.team1} 局、${team2} ${prediction.gamesBefore.team2} 局，需各 ${prediction.required} 局以上才顯示估計。`}
        />
        {context && <Factors context={context} team1={team1} team2={team2} />}
      </div>
    );
  }
  const p1 = prediction.team1SeriesProbability;
  const lead1 = p1 >= 0.5;
  const modelNote = `模型估計，非預言。${prediction.modelVersion}，只用比賽前的已匯入對局（${team1} ${prediction.gamesBefore.team1} 局、${team2} ${prediction.gamesBefore.team2} 局）。單局估計 ${team1} ${pct(prediction.team1GameProbability)}；Elo ${Math.round(prediction.ratings.team1)} vs ${Math.round(prediction.ratings.team2)}。`;
  return (
    <div className="space-y-5 text-sm">
      <div>
        <div className="flex items-baseline justify-between tabular-nums">
          <span className="flex items-baseline gap-2">
            <span className="font-semibold text-blue-side">{team1}</span>
            <span
              className={`text-2xl ${lead1 ? "font-bold text-foreground" : "font-semibold text-muted"}`}
            >
              {pct(p1, 0)}
            </span>
          </span>
          <InfoTip label={modelNote} align="right" />
          <span className="flex items-baseline gap-2">
            <span
              className={`text-2xl ${!lead1 ? "font-bold text-foreground" : "font-semibold text-muted"}`}
            >
              {pct(1 - p1, 0)}
            </span>
            <span className="font-semibold text-red-side">{team2}</span>
          </span>
        </div>
        {/* 兩段都由外往中線長、亮端在中線（原則 38 漸層）。 */}
        <div className="mt-2 flex h-[3px] gap-0.5" aria-hidden="true">
          <span className="bar-grad rounded-full bg-blue-side" style={{ width: `${p1 * 100}%` }} />
          <span className="bar-grad-rev flex-1 rounded-full bg-red-side" />
        </div>
      </div>
      <Scores prediction={prediction} />
      {context && <Factors context={context} team1={team1} team2={team2} />}
    </div>
  );
}

/** 小標：英文主標＋淡色中文副標（UI_DESIGN 原則 36）。 */
function SubHead({ label, sub, tip }: { label: string; sub: string; tip?: string }) {
  return (
    <h3 className="mb-2 flex items-center gap-1.5 text-xs text-muted">
      <span className="tracking-[0.12em] uppercase">{label}</span>
      <span className="section-sub">{sub}</span>
      {tip && <InfoTip label={tip} />}
    </h3>
  );
}

/** 比分分布：左邊 team1 贏的比分、右邊 team2 贏的比分，同一列是對稱的比分（3:0 對 0:3）。 */
function Scores({ prediction }: { prediction: Extract<SeriesPrediction, { sufficient: true }> }) {
  const list = prediction.distribution;
  const maxP = Math.max(...list.map((o) => o.probability));
  const left = list.filter((o) => o.team1Wins > o.team2Wins);
  const right = list.filter((o) => o.team2Wins > o.team1Wins);
  // 依「輸的那方贏幾局」配對：3:0 對 0:3、3:1 對 1:3。
  const byLoser = (side: typeof list, loser: (o: (typeof list)[number]) => number) =>
    [...side].sort((a, b) => loser(a) - loser(b));
  const l = byLoser(left, (o) => o.team2Wins);
  const r = byLoser(right, (o) => o.team1Wins);
  const cell = (o: (typeof list)[number] | undefined, mirror: boolean) => {
    if (!o) return <span />;
    const top = o.probability === maxP;
    const value = (
      <span
        className={`w-9 shrink-0 tabular-nums ${mirror ? "text-right" : "text-left"} ${top ? "font-semibold text-foreground" : "text-foreground/70"}`}
      >
        {pct(o.probability, 0)}
      </span>
    );
    // 由外往中線長：左側長條靠左、右側靠右，亮端在中線（原則 38）。
    const bar = (
      <span className={`flex h-1 flex-1 ${mirror ? "justify-end" : "justify-start"}`}>
        <span
          className={`h-1 rounded-full ${mirror ? "bar-grad-rev bg-red-side" : "bar-grad bg-blue-side"}`}
          style={{ width: `${(o.probability / maxP) * 100}%` }}
        />
      </span>
    );
    return (
      <span className={`flex items-center gap-2 ${mirror ? "flex-row-reverse" : ""}`}>
        <span className="w-7 shrink-0 text-muted tabular-nums">{o.score}</span>
        {value}
        {bar}
      </span>
    );
  };
  return (
    <section aria-label="比分分布">
      <SubHead label="Scores" sub="比分分布" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {Array.from({ length: Math.max(l.length, r.length) }, (_, i) => (
          <div key={i} className="contents">
            {cell(l[i], false)}
            {cell(r[i], true)}
          </div>
        ))}
      </div>
    </section>
  );
}

const rate = (w: WinLoss) => (w.games ? w.wins / w.games : null);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`;

/**
 * 勝率背後的因素：只用開賽前的對局，作為背景說明；模型仍只用 Elo，這些數字不混入勝率。
 * 每列較好的一方綠色、較差的一方紅色；標籤用短英文，意思懸停看（原則 41）。
 */
function Factors({
  context,
  team1,
  team2,
}: {
  context: MatchupContext;
  team1: string;
  team2: string;
}) {
  const { team1: a, team2: b, headToHead: h } = context;
  const wl = (w: WinLoss): React.ReactNode =>
    w.games ? (
      <>
        {pct(w.wins / w.games, 0)}
        <span className="ml-1 text-[10px] text-muted">{w.games}</span>
      </>
    ) : (
      "—"
    );
  const rows: Array<{
    label: string;
    tip: string;
    left: React.ReactNode;
    right: React.ReactNode;
    l: number | null;
    r: number | null;
  }> = [
    {
      label: "Elo",
      tip: "開賽前的 Elo 評分",
      left: Math.round(a.rating),
      right: Math.round(b.rating),
      l: a.rating,
      r: b.rating,
    },
    {
      label: "Form",
      tip: "近 10 局的 Elo 變化（走勢）",
      left: signed(a.momentum),
      right: signed(b.momentum),
      l: a.momentum,
      r: b.momentum,
    },
    {
      label: "Last 10",
      tip: "近 10 局勝敗",
      left: `${a.recent.wins}-${a.recent.games - a.recent.wins}`,
      right: `${b.recent.wins}-${b.recent.games - b.recent.wins}`,
      l: rate(a.recent),
      r: rate(b.recent),
    },
    {
      label: "Blue WR",
      tip: "今年藍方勝率，小字為局數",
      left: wl(a.blue),
      right: wl(b.blue),
      l: rate(a.blue),
      r: rate(b.blue),
    },
    {
      label: "Red WR",
      tip: "今年紅方勝率，小字為局數",
      left: wl(a.red),
      right: wl(b.red),
      l: rate(a.red),
      r: rate(b.red),
    },
    {
      label: "H2H",
      tip: "近兩年交手勝場",
      left: `${h.team1Wins} W`,
      right: `${h.team2Wins} W`,
      l: h.team1Wins + h.team2Wins ? h.team1Wins : null,
      r: h.team1Wins + h.team2Wins ? h.team2Wins : null,
    },
  ];
  const tone = (x: number | null, y: number | null) =>
    x === null || y === null || Math.abs(x - y) < 1e-9
      ? "text-muted"
      : x > y
        ? "text-win"
        : "text-loss";
  return (
    <section aria-label="勝率背後的因素">
      <SubHead
        label="Factors"
        sub="勝率背後的因素"
        tip="只用開賽前的對局；背景參考，不納入模型勝率。"
      />
      <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-x-3 gap-y-1.5 tabular-nums">
        <span className="text-xs font-semibold text-blue-side">{team1}</span>
        <span />
        <span className="text-right text-xs font-semibold text-red-side">{team2}</span>
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <span className={tone(row.l, row.r)}>{row.left}</span>
            <Tip label={row.tip} mode="float" className="justify-center">
              <span className="text-xs whitespace-nowrap text-muted">{row.label}</span>
            </Tip>
            <span className={`text-right ${tone(row.r, row.l)}`}>{row.right}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
