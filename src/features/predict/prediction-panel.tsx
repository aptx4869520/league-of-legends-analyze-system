import type { MatchupContext, WinLoss } from "@/lib/predict/context";
import { pct } from "@/lib/stats/rates";
import type { SeriesPrediction } from "@/server/services/predict/prediction-service";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import { shareOf } from "@/lib/esports/compare";
import { ChartLine } from "@/features/common/icons";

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
  marks,
}: {
  prediction: SeriesPrediction;
  context?: MatchupContext | null;
  team1: string;
  team2: string;
  /** 兩隊（用 Logo 取代隊名，使用者 2026-11-10，ADR-319）；沒傳就寫隊名代碼。 */
  marks?: { team1: Team | null; team2: Team | null };
}) {
  // 隊伍標示：有 Logo 用 Logo（隊名給螢幕閱讀器），沒有才寫代碼。
  const mark = (side: "team1" | "team2", size: number) => {
    const team = marks?.[side];
    const code = side === "team1" ? team1 : team2;
    return team ? (
      <span className="inline-flex items-center">
        <TeamMark team={team} size={size} />
        <span className="sr-only">{code}</span>
      </span>
    ) : (
      <span className={`font-semibold ${side === "team1" ? "text-blue-side" : "text-red-side"}`}>
        {code}
      </span>
    );
  };
  if (!prediction.sufficient) {
    return (
      <div className="text-sm">
        <NoteTip
          label={`樣本不足：比賽前 ${team1} ${prediction.gamesBefore.team1} 局、${team2} ${prediction.gamesBefore.team2} 局，需各 ${prediction.required} 局以上才顯示估計。`}
        />
        {context && <Factors context={context} mark={mark} />}
      </div>
    );
  }
  const p1 = prediction.team1SeriesProbability;
  const lead1 = p1 >= 0.5;
  const modelNote = `模型估計，非預言。${prediction.modelVersion}，只用比賽前的已匯入對局（${team1} ${prediction.gamesBefore.team1} 局、${team2} ${prediction.gamesBefore.team2} 局）。單局估計 ${team1} ${pct(prediction.team1GameProbability)}；Elo ${Math.round(prediction.ratings.team1)} vs ${Math.round(prediction.ratings.team2)}。`;
  return (
    // 區塊之間多留呼吸空間（使用者 2026-11-10，ADR-318：太擠）。
    <div className="space-y-8 text-sm">
      <div>
        <div className="flex items-center justify-between tabular-nums">
          <span className="flex items-center gap-2">
            {mark("team1", 22)}
            <span
              className={`text-2xl ${lead1 ? "font-bold text-foreground" : "font-semibold text-muted"}`}
            >
              {pct(p1, 0)}
            </span>
          </span>
          {/* 中間用預測圖示（和導覽列 Analysis、看板同一個，使用者 2026-11-10），說明懸停。 */}
          <Tip label={modelNote} mode="float" align="right" focusable>
            <ChartLine size={14} aria-hidden="true" className="text-muted" />
          </Tip>
          <span className="flex items-center gap-2">
            <span
              className={`text-2xl ${!lead1 ? "font-bold text-foreground" : "font-semibold text-muted"}`}
            >
              {pct(1 - p1, 0)}
            </span>
            {mark("team2", 22)}
          </span>
        </div>
        {/* 兩段都由外往中線長、亮端在中線（原則 38 漸層）。 */}
        <div className="mt-2 flex h-[3px] gap-0.5" aria-hidden="true">
          <span className="bar-grad rounded-full bg-blue-side" style={{ width: `${p1 * 100}%` }} />
          <span className="bar-grad-rev flex-1 rounded-full bg-red-side" />
        </div>
      </div>
      <Scores prediction={prediction} team1={team1} team2={team2} />
      {context && <Factors context={context} mark={mark} />}
    </div>
  );
}

/** 小標：英文主標＋淡色中文副標（UI_DESIGN 原則 36）。 */
function SubHead({ label, sub, tip }: { label: string; sub: string; tip?: string }) {
  return (
    // 一般副標寫法，同頁面上的 Recent Form（使用者 2026-11-10，ADR-356）；
    // section-label 自帶往外淡出的細線（ADR-318 的區隔仍在）。
    <h3 className="section-label mb-2 min-h-9.5 flex items-center gap-1.5 text-sm text-muted">
      {label}
      <span className="section-sub">{sub}</span>
      {tip && <InfoTip label={tip} />}
    </h3>
  );
}

/**
 * 比分分布（使用者 2026-11-10，ADR-375：小比例條太小、幫助低，改版）：
 * 數字下方一條分布條（ADR-376），六種比分由左（team1 橫掃）排到右（team2 橫掃），每段寬度就是機率，滑過看比分與機率；
 * 下方三列只留比分與數字，左右鏡像（左邊 team1 贏、右邊 team2 贏，同列是對稱比分）；
 * 最下方是打滿局數與橫掃的合計機率。
 */
function Scores({
  prediction,
  team1,
  team2,
}: {
  prediction: Extract<SeriesPrediction, { sufficient: true }>;
  team1: string;
  team2: string;
}) {
  const list = prediction.distribution;
  const maxP = Math.max(...list.map((o) => o.probability));
  // 依「輸的那方贏幾局」配對：3:0 對 0:3、3:1 對 1:3。
  const l = list.filter((o) => o.team1Wins > o.team2Wins).sort((a, b) => a.team2Wins - b.team2Wins);
  const r = list.filter((o) => o.team2Wins > o.team1Wins).sort((a, b) => a.team1Wins - b.team1Wins);
  type Outcome = (typeof list)[number];
  const winnerOf = (o: Outcome) => (o.team1Wins > o.team2Wins ? team1 : team2);
  // 說明用勝方的角度寫比分（GEN 以 3:0 勝出，不是 0:3，使用者 2026-11-10）。
  const tip = (o: Outcome) =>
    `${winnerOf(o)} 以 ${Math.max(o.team1Wins, o.team2Wins)}:${Math.min(o.team1Wins, o.team2Wins)} 勝出的機率 ${pct(o.probability, 0)}`;
  const value = (o: Outcome, mirror: boolean) => (
    <Tip label={tip(o)} mode="float">
      <span
        className={`block tabular-nums ${mirror ? "text-right" : "text-left"} ${o.probability === maxP ? "font-semibold text-foreground" : "text-foreground/70"}`}
      >
        {pct(o.probability, 0)}
      </span>
    </Tip>
  );
  // 分布條：team1 橫掃 → team1 險勝 → team2 險勝 → team2 橫掃，由外往中線越接近五五波。
  const ordered = [...l, ...[...r].reverse()];
  const maxGames = Math.max(...list.map((o) => o.team1Wins + o.team2Wins));
  const full = list
    .filter((o) => o.team1Wins + o.team2Wins === maxGames)
    .reduce((s, o) => s + o.probability, 0);
  const sweep = list
    .filter((o) => Math.min(o.team1Wins, o.team2Wins) === 0)
    .reduce((s, o) => s + o.probability, 0);
  return (
    <section aria-label="比分分布">
      <SubHead
        label="Scores"
        sub="比分分布"
        tip={`各比分出現的機率（Elo 模擬，只用賽前資料）。左邊是 ${team1} 勝的比分，右邊是 ${team2} 勝的比分`}
      />
      {/* 比分放中間共用：左機率｜勝場:敗場｜右機率（使用者 2026-11-10，ADR-381），左右鏡像。 */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-16 gap-y-2.5">
        {Array.from({ length: Math.max(l.length, r.length) }, (_, i) => {
          const o = l[i] ?? r[i];
          return (
            <div key={i} className="contents">
              <span className="flex justify-end">{l[i] && value(l[i], true)}</span>
              <span className="text-center text-muted tabular-nums">
                {Math.max(o.team1Wins, o.team2Wins)}:{Math.min(o.team1Wins, o.team2Wins)}
              </span>
              <span className="flex justify-start">{r[i] && value(r[i], false)}</span>
            </div>
          );
        })}
      </div>
      {/* 分布條放在數字下方（使用者 2026-11-10，ADR-376）。 */}
      <div className="mt-2.5 flex h-2 gap-0.5">
        {ordered.map((o) => {
          const left = o.team1Wins > o.team2Wins;
          return (
            <span
              key={o.score}
              className="h-full"
              style={{ width: `${Math.max(o.probability * 100, 1)}%` }}
            >
              <Tip label={tip(o)} mode="float" className="block h-full w-full">
                <span
                  className={`absolute inset-0 rounded-[2px] ${left ? "bg-blue-side" : "bg-red-side"}`}
                  // 越不可能的比分越淡，最可能的那段最亮。
                  style={{ opacity: 0.35 + 0.65 * (o.probability / maxP) }}
                />
              </Tip>
            </span>
          );
        })}
      </div>
      <p className="mt-6 flex justify-center gap-6 text-xs text-muted tabular-nums">
        <Tip label={`打滿 ${maxGames} 局的機率（兩種比分合計）`} mode="float">
          <span>
            Full {maxGames} <span className="text-foreground">{pct(full, 0)}</span>
          </span>
        </Tip>
        <Tip label="任一方橫掃的機率（兩種比分合計）" mode="float">
          <span>
            Sweep <span className="text-foreground">{pct(sweep, 0)}</span>
          </span>
        </Tip>
      </p>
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
  mark,
}: {
  context: MatchupContext;
  mark: (side: "team1" | "team2", size: number) => React.ReactNode;
}) {
  const { team1: a, team2: b, headToHead: h } = context;
  // 局數小字鏡像（使用者 2026-11-10）：左隊寫在百分比右邊、右隊寫在左邊，都靠中線。
  const wl = (w: WinLoss, mirror = false): React.ReactNode =>
    w.games ? (
      mirror ? (
        <>
          <span className="mr-1 text-[10px] text-muted">{w.games}</span>
          {pct(w.wins / w.games, 0)}
        </>
      ) : (
        <>
          {pct(w.wins / w.games, 0)}
          <span className="ml-1 text-[10px] text-muted">{w.games}</span>
        </>
      )
    ) : (
      "–"
    );
  const rows: Array<{
    label: string;
    tip: string;
    left: React.ReactNode;
    right: React.ReactNode;
    l: number | null;
    r: number | null;
    /** 左方占比（0–1），畫鏡像比例條；省略時用 shareOf。 */
    share?: number | null;
  }> = [
    {
      label: "Elo",
      tip: "開賽前的 Elo 評分",
      left: Math.round(a.rating),
      right: Math.round(b.rating),
      l: a.rating,
      r: b.rating,
      // Elo 本身差幾十分，直接相除幾乎都是 50:50；改用 Elo 換算的預期勝率當比例。
      share: 1 / (1 + 10 ** ((b.rating - a.rating) / 400)),
    },
    {
      label: "Form",
      tip: "近 10 局的 Elo 走勢",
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
      right: wl(b.blue, true),
      l: rate(a.blue),
      r: rate(b.blue),
    },
    {
      label: "Red WR",
      tip: "今年紅方勝率，小字為局數",
      left: wl(a.red),
      right: wl(b.red, true),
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
  // 減少紅綠（使用者 2026-11-10，ADR-316）：較好的一方白色加粗、較差或持平的一方灰，只讓該注意的數字跳出來（原則 40）。
  const lead = (x: number | null, y: number | null): "l" | "r" | null =>
    x === null || y === null || Math.abs(x - y) < 1e-9 ? null : x > y ? "l" : "r";
  const tone = (x: number | null, y: number | null) =>
    x !== null && y !== null && x - y > 1e-9 ? "font-semibold text-foreground" : "text-muted";
  return (
    <section aria-label="勝率背後的因素">
      <SubHead
        label="Factors"
        sub="勝率背後的因素"
        tip="只用開賽前的對局；背景參考，不納入模型勝率。"
      />
      {/* 每列一條淡細線分隔、標籤欄固定寬，比原本的雙色大字整齊（使用者 2026-11-10：凌亂感）。 */}
      <div className="grid grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] pb-1 text-xs font-semibold">
        <span className="flex">{mark("team1", 18)}</span>
        <span />
        <span className="flex justify-end">{mark("team2", 18)}</span>
      </div>
      <ul className="divide-y divide-border/40 tabular-nums">
        {rows.map((row) => (
          <li
            key={row.label}
            className="grid grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] items-baseline py-1.5"
          >
            <span className={tone(row.l, row.r)}>{row.left}</span>
            {/* 說明一行顯示（使用者 2026-11-10）。 */}
            <Tip label={row.tip} mode="float" nowrap className="justify-center">
              <span className="text-xs whitespace-nowrap text-muted/80">{row.label}</span>
            </Tip>
            <span className={`text-right ${tone(row.r, row.l)}`}>{row.right}</span>
            <FactorBar
              share={row.share !== undefined ? row.share : shareOf(row.l, row.r)}
              lead={lead(row.l, row.r)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * 因素列的鏡像比例條（使用者 2026-11-23，ADR-502：雙方比較用同一種條，與 CompareRow 一致）：
 * 左段是左隊占比、從外往中線長；只有領先的一段上陣營色，另一段灰；沒有資料只畫淡底線。
 */
function FactorBar({ share, lead }: { share: number | null; lead: "l" | "r" | null }) {
  if (share === null)
    return (
      <span
        aria-hidden="true"
        className="col-span-3 mt-1 h-0.5 rounded-full bg-foreground/[0.06]"
      />
    );
  const seg = (side: "l" | "r") =>
    lead === side ? (side === "l" ? "bg-blue-side/60" : "bg-red-side/60") : "bg-foreground/15";
  return (
    <span aria-hidden="true" className="col-span-3 mt-1 flex h-0.5 gap-0.5">
      <span
        className={`motion-grow-x h-full rounded-l-full ${seg("l")}`}
        style={{ width: `${share * 100}%` }}
      />
      <span
        className={`motion-grow-x h-full flex-1 rounded-r-full ${seg("r")}`}
        style={{ transformOrigin: "right" }}
      />
    </span>
  );
}
