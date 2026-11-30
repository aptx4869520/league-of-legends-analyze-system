"use client";

import { LOSS_TINT, WIN_TINT } from "@/features/common/record-text";
import { scoreLegend, scoreText, scoreTone, scoreValue } from "@/lib/stats/metric-tone";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { championEnglishName } from "@/lib/catalog/labels";
import { sampleTone } from "@/lib/draft/sample-tier";
import { NoteTip, Tip, SubTip } from "@/features/common/tip";
import { probabilityTone, RoleIcon, roleName, BarTicks } from "@/features/common/viz";
import type { DataMode } from "@/lib/domain/data-mode";
import {
  MASTERY_NOTES,
  masteryTag,
  readLane,
  summarizeLanes,
  type LaneLeader,
  type LaneRead,
} from "@/lib/draft/quick-read";
import { dataModeLabel } from "@/lib/domain/data-mode";
import type { DraftSide } from "@/lib/draft/rules";
import {
  DIMENSION_LABELS,
  DIMENSIONS,
  FEATURE_NOTES,
  type ScoreDimension,
} from "@/lib/draft/win-model";
import type {
  AnalysisRow,
  AnalysisSlot,
  DraftAnalysis,
  LatestPick,
} from "@/server/services/draft/draft-analysis";
import type { PanelChampion } from "./next-pick-panel";
import { compsSideSlotId } from "./comps-slot";
import { MISSING, Missing, orMissing } from "@/features/common/missing";

const round = (v: number) => Math.round(v);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number, d = 0) => {
  const a = Math.abs(v).toFixed(d);
  return Number(a) === 0 ? a : `${v > 0 ? "+" : "−"}${a}`;
};
/** 差值的顏色：領先方的陣營色；差距為 0 不上色。 */
const leadTone = (v: number) => (v > 0 ? "text-blue-side" : v < 0 ? "text-red-side" : "");

const DIMENSION_NOTES: Record<ScoreDimension, string> = {
  comp: "英雄近期同位置表現與隊內搭配",
  matchup: "同位置對位的歷史勝率",
  mastery: "選手用這些英雄的場數與勝率",
  bans: "禁用打到對手英雄池的程度。回測沒有預測力，不影響勝率，只當描述。",
};

/**
 * BP 分析（ADR-109）：系統勝率、雙方評分與五路對位表。藍左紅右、鏡像。
 * 勝率和評分刻意分開：評分差很大不代表勝率差很大，回測中選角通常只讓勝率移動幾個百分點。
 */
export function DraftAnalysisPanel({
  draft,
  teams,
  names,
  byId,
  rolesKnown,
  lastPicks = null,
  unavailable,
  gameId = null,
  log = null,
  pickOrder = null,
  prediction = null,
  score = null,
  below = null,
  finished = false,
  tournamentStat,
  onAnalysis,
}: {
  draft: {
    blue: { bans: readonly string[]; picks: readonly string[] };
    red: { bans: readonly string[]; picks: readonly string[] };
    first?: DraftSide;
  };
  teams: { blue: string | null; red: string | null };
  names: { blue: string; red: string };
  byId: ReadonlyMap<string, PanelChampion>;
  rolesKnown: Record<DraftSide, boolean>;
  /** 每方最後新出現的英雄（換位後也知道最近一手）。 */
  lastPicks?: Record<DraftSide, string | null> | null;
  unavailable?: readonly string[];
  /** 回看打完的對局：用當時的時間與出場名單。 */
  gameId?: string | null;
  /** 直播中的賽事：10 手選完時存下預測，賽後比對。 */
  log?: { eventId: string; game: number } | null;
  /** 雙方選用的選角先後：選滿後 draft 依位置排序時，猜中數改用這份算（ADR-472）。 */
  pickOrder?: Record<DraftSide, readonly string[]> | null;
  /** 下一手預測：和雙方最近一手排同一列（藍方｜預測｜紅方）。 */
  prediction?: React.ReactNode;
  /** 選完角的系統自評：取代中間的下一手預測，兩側退場後仍留到 BP 區退場（ADR-135、138）。 */
  score?: React.ReactNode;
  /** 放在即時對位和完整對位表之間的內容（英雄池）。 */
  below?: React.ReactNode;
  /** BP 結束：最近一手與預測那一列退場，下面的資訊往上抬。 */
  finished?: boolean;
  /** 讀轉播時：最近一手的英雄在這段賽事的數據（ADR-127）。 */
  tournamentStat?: (championId: string) => PickTournamentStat | undefined;
  /** 分析結果更新時通知上層（看板顯示選完角的預測，ADR-128）。 */
  onAnalysis?: (data: DraftAnalysis) => void;
}) {
  const [result, setResult] = useState<{
    key: string;
    data: DraftAnalysis;
    mode: DataMode;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify({
    draft,
    teams,
    rolesKnown,
    lastPicks,
    unavailable,
    gameId,
    log,
    pickOrder,
  });

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const b = JSON.parse(key) as {
        draft: typeof draft;
        teams: typeof teams;
        rolesKnown: typeof rolesKnown;
        lastPicks: typeof lastPicks;
        unavailable?: string[];
        gameId: string | null;
        log: typeof log;
        pickOrder: typeof pickOrder;
      };
      fetch("/api/v1/draft/analysis", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...b.draft,
          blueTeamId: b.teams.blue,
          redTeamId: b.teams.red,
          rolesKnown: b.rolesKnown,
          lastPicks: b.lastPicks,
          unavailable: b.unavailable,
          gameId: b.gameId,
          log: b.log,
          pickOrder: b.pickOrder,
        }),
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: { data: DraftAnalysis; meta: { dataMode: DataMode } }) => {
          // 換位確認後選用順序未知、伺服器不回猜中數：同一局沿用換位前算好的。
          setResult((prev) => ({
            key,
            mode: j.meta.dataMode,
            data: {
              ...j.data,
              hits: j.data.hits ?? (prev?.data.stage === j.data.stage ? prev.data.hits : null),
              latest:
                j.data.latest ?? (prev?.data.stage === j.data.stage ? prev.data.latest : null),
            },
          }));
          setFailed(false);
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setFailed(true);
        });
    }, 30); // 合併連續變動（讀轉播時一次更新好幾格），30ms 足夠且幾乎不覺得等（使用者 2026-11-09：BP 要更順）。
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [key]);

  const data = result?.data ?? null;
  useEffect(() => {
    if (data) onAnalysis?.(data);
  }, [data, onAnalysis]);
  const row =
    prediction || score || data?.latest ? (
      <div
        className={`bp-collapse ${finished && !score ? "bp-collapse-done" : ""}`}
        inert={finished && !score}
      >
        <LatestRow
          latest={data?.latest ?? null}
          byId={byId}
          names={names}
          prediction={prediction}
          score={score}
          sidesLeft={finished && !!score}
          tournamentStat={tournamentStat}
        />
      </div>
    ) : null;

  // 三種狀態（還沒有分析、還沒選角、有分析）都用同一個 section，row 與 below 帶固定 key：
  // 狀態切換時不重新掛載（使用者 2026-11-09：一方選完第一手，Comps 會因版面換結構而消失再重新進場，ADR-266）。
  const rowSlot = row && <Fragment key="row">{row}</Fragment>;
  const belowSlot = <Fragment key="below">{below}</Fragment>;
  // 取不到時保留上一筆，只提示目前連不上（AGENTS 第 10 條）；預測有自己的請求，照常顯示。
  if (!data || !result || (data.stage === 0 && !data.linked))
    return (
      <section aria-label="BP 分析" className="space-y-4">
        {rowSlot}
        {belowSlot}
        {(!data || !result) && failed && (
          <p key="failed" className="flex items-center gap-2 text-xs text-muted">
            Draft analysis
            <NoteTip label="BP 分析暫時無法取得" />
          </p>
        )}
      </section>
    );

  // 區塊之間靠留白分開（使用者 2026-11-07：不要有明顯邊界），標題到內容的距離要明顯比區塊之間小。
  return (
    <section aria-label="BP 分析" className="space-y-8">
      {rowSlot}
      <div key="main" className="grid gap-x-10 gap-y-8 md:grid-cols-2">
        <ScoreBlock data={data} names={names} />
        <WinBlock data={data} names={names} mode={result.mode} failed={failed} hideHits={!!score} />
      </div>
      {/* 比賽進行中先看懂（使用者 2026-11-07）；完整對位表留在下方當資料。回看舊局沒有即時需求，只留表格。 */}
      {data.stage > 0 && !gameId && (
        <QuickMatchups key="quick" rows={data.rows} byId={byId} names={names} />
      )}
      {belowSlot}
      {data.stage > 0 && <MatchupTable key="table" rows={data.rows} byId={byId} names={names} />}
    </section>
  );
}

/** 總結裡的一方：隊名與領先路數用陣營色，連接字淡一階；沒有領先時數字也淡。 */
function LeadCount({ side, name, count }: { side: DraftSide; name: string; count: number }) {
  const tone = side === "blue" ? "text-blue-side" : "text-red-side";
  return (
    <>
      <span className={tone}>{name}</span> leads{" "}
      <span className={`tabular-nums ${count > 0 ? `font-semibold ${tone}` : "text-muted"}`}>
        {count}
      </span>
    </>
  );
}

function SideName({ side, name }: { side: DraftSide; name: string }) {
  return <span className={side === "blue" ? "text-blue-side" : "text-red-side"}>{name}</span>;
}

/** 鏡像的兩段比例條：藍方由左、紅方由右，中間相接處是雙方比例。 */
function SideBar({ blue, red, height = "h-1" }: { blue: number; red: number; height?: string }) {
  const total = blue + red;
  const left = total > 0 ? (blue / total) * 100 : 50;
  return (
    <div aria-hidden="true" className={`flex ${height} gap-0.5 overflow-hidden rounded-full`}>
      <span
        className="motion-grow-x rounded-l-full bg-linear-to-r from-blue-side/40 to-blue-side"
        style={{ width: `${left}%` }}
      />
      <span
        className="motion-grow-x flex-1 rounded-r-full bg-linear-to-l from-red-side/40 to-red-side"
        style={{ transformOrigin: "right" }}
      />
    </div>
  );
}

function ScoreBlock({
  data,
  names,
}: {
  data: DraftAnalysis;
  names: { blue: string; red: string };
}) {
  const { blue, red } = data.scores;
  const hasScore = blue.total !== null || red.total !== null;
  return (
    <div className="min-w-0 space-y-2">
      <p className="bp-heading">
        <span className="bp-label">Draft Score</span>
        <SubTip
          label={`和歷史同手數陣容比較的百分位，不是勝率：評分差很大，勝率通常也只差幾個百分點。實際份量約 Comp 46%、Mastery 45%、Matchup 6%、Bans 3%，所以 Bans 很高也幾乎不影響總分。顏色：${scoreLegend()}。沒選的手不計入，雙方手數不同時不要直接相比。`}
        >
          選角評分
        </SubTip>
      </p>
      {hasScore ? (
        <>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex items-baseline gap-2">
              <SideName side="blue" name={names.blue} />
              <Total
                name={names.blue}
                value={blue.total}
                lead={(blue.total ?? 0) >= (red.total ?? 0)}
              />
            </span>
            <span className="flex flex-row-reverse items-baseline gap-2">
              <SideName side="red" name={names.red} />
              <Total
                name={names.red}
                value={red.total}
                lead={(red.total ?? 0) > (blue.total ?? 0)}
              />
            </span>
          </div>
          <SideBar blue={blue.total ?? 0} red={red.total ?? 0} />
          {/* 寬版撐開到兩端：最後一項和比例條右緣切齊（使用者 2026-11-10）。 */}
          <ul className="grid grid-cols-2 gap-x-6 gap-y-0.5 text-xs text-muted sm:flex sm:justify-between">
            {DIMENSIONS.map((d) => (
              <li key={d}>
                <Tip
                  label={`${DIMENSION_LABELS[d]}：${DIMENSION_NOTES[d]}\n${names.blue} ${blue[d] === null ? "–" : round(blue[d]!)} · ${names.red} ${red[d] === null ? "–" : round(red[d]!)}（歷史百分位）`}
                  mode="float"
                >
                  <span className="flex items-baseline justify-between gap-1.5">
                    {DIMENSION_LABELS[d]}
                    <span className="tabular-nums">
                      <Compare a={blue[d]} b={red[d]} />
                    </span>
                  </span>
                </Tip>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-xs text-muted">Waiting for first pick</p>
      )}
    </div>
  );
}

function Total({ name, value, lead }: { name: string; value: number | null; lead: boolean }) {
  return (
    <Tip
      label={
        value === null
          ? `${name} 還沒有選用`
          : `${name} Score ${scoreValue(value, 1)}，表現贏過歷史上 ${scoreText(value, 1)} 的同手數陣容（百分位，不是勝率）`
      }
      mode="float"
    >
      <span className={`tabular-nums text-xl ${scoreTone(value)} ${lead ? "font-semibold" : ""}`}>
        {scoreValue(value, 1)}
      </span>
    </Tip>
  );
}

/**
 * 分項比較：藍方數字藍、紅方數字紅（使用者 2026-11-12：數字改為紅藍）；
 * 領先方加粗、完整顏色，落後方較淡，一眼看出哪邊佔優。缺值灰色。
 */
/**
 * 選手卡的 WR、Lane：100% 黃色、0% 紅色（使用者 2026-11-12：100% 可以是黃色），即使樣本少也標出極端值；
 * 其他照原規則，3 場以上才上紅綠、不足灰色。
 */
function rateToneWithExtremes(rate: number | null, games: number): string {
  if (rate === null || games === 0) return "text-muted";
  if (rate >= 1) return "text-kw-gold";
  if (rate <= 0) return "text-loss";
  return games >= 3 ? probabilityTone(rate) : "text-muted";
}

function Compare({ a, b }: { a: number | null; b: number | null }) {
  const blueLead = (a ?? 0) >= (b ?? 0);
  const tone = (v: number | null, side: "blue" | "red", lead: boolean) =>
    v === null
      ? "text-muted"
      : `${side === "blue" ? "text-blue-side" : "text-red-side"} ${lead ? "font-semibold" : "opacity-70"}`;
  return (
    <>
      <span className={tone(a, "blue", blueLead)}>{scoreValue(a)}</span>
      <span aria-hidden="true"> / </span>
      <span className={tone(b, "red", !blueLead)}>{scoreValue(b)}</span>
    </>
  );
}

function WinBlock({
  data,
  names,
  mode,
  failed,
  hideHits = false,
}: {
  data: DraftAnalysis;
  names: { blue: string; red: string };
  mode: DataMode;
  failed: boolean;
  /** 中間已經顯示系統自評時，這裡不重複。 */
  hideHits?: boolean;
}) {
  const { win, hits, model } = data;
  const note = !win
    ? "隊名輸入隊伍代碼（例如 GEN、LYON）才算得出勝率。"
    : win.source === "model"
      ? `模型估計（${model.version}）：Elo 基準加上選角因素。時間前推回測 ${model.from}～${model.to}：這個階段命中 ${pct(model.stageAccuracy ?? 0)}，只看 Elo ${pct(model.baselineAccuracy ?? 0)}。加減分：${win.factors
          .map((f) => `${FEATURE_NOTES[f.name]} ${signed(f.value, 2)}`)
          .join("、")}`
      : `第 6 手之前，選角在回測中還沒有贏過 Elo，這裡只顯示 Elo（含藍方與先手）。回測 ${model.from}～${model.to}。`;
  const shift = win ? (win.blue - win.elo) * 100 : 0;
  return (
    <div className="min-w-0 space-y-2">
      <p className="bp-heading">
        <span className="bp-label">{win?.source === "model" ? "Draft Win" : "Elo Win"}</span>
        {win ? (
          <SubTip label={note}>{win.source === "model" ? "選角勝率" : "Elo 勝率"}</SubTip>
        ) : (
          <NoteTip label={note} />
        )}
        <span className="section-sub">{dataModeLabel(mode, "scheduled")}</span>
        {failed && <NoteTip label="BP 分析目前連不上，顯示的是上一次的結果。" />}
      </p>
      {win ? (
        <>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex items-baseline gap-2">
              <SideName side="blue" name={names.blue} />
              <WinValue name={names.blue} p={win.blue} source={win.source} />
            </span>
            <span className="flex flex-row-reverse items-baseline gap-2">
              <SideName side="red" name={names.red} />
              <WinValue name={names.red} p={1 - win.blue} source={win.source} />
            </span>
          </div>
          <SideBar blue={win.blue} red={1 - win.blue} />
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-muted">
            <span>
              {win.source === "model" ? (
                <Tip
                  label={`只看隊伍實力（Elo，含藍方與先手）時 ${names.blue} 勝率 ${pct(win.elo)}；選角讓 ${names.blue} 的勝率 ${signed(shift, 1)} 個百分點`}
                  mode="float"
                >
                  <span>
                    Elo <span className="tabular-nums">{pct(win.elo)}</span>
                    <span aria-hidden="true"> → </span>
                    <span className={`tabular-nums ${leadTone(shift)}`}>
                      {signed(shift, 1)} pts
                    </span>
                  </span>
                </Tip>
              ) : (
                <Tip label="第 6 手之前，選角在回測中還沒有贏過 Elo，所以先只顯示 Elo" mode="float">
                  Draft from pick 6
                </Tip>
              )}
            </span>
            {hits && !hideHits && <HitRates hits={hits} names={names} />}
          </p>
        </>
      ) : (
        <p className="text-xs text-muted">Team not linked</p>
      )}
    </div>
  );
}

/** 回看舊比賽時的系統自評，用百分比（使用者 2026-11-07）。 */
function HitRates({
  hits,
  names,
}: {
  hits: NonNullable<DraftAnalysis["hits"]>;
  names: { blue: string; red: string };
}) {
  const rate = (side: DraftSide) => {
    const hit = hits[side].pick.hit + hits[side].ban.hit;
    const total = hits[side].pick.total + hits[side].ban.total;
    return total > 0 ? Math.round((hit / total) * 100) : null;
  };
  const text = (side: DraftSide) => (rate(side) === null ? "–" : `${rate(side)}%`);
  return (
    <Tip
      label={`系統自評：實際禁選落在當下預測前 5 名的比例，不是勝率。${names.blue} ${text("blue")}、${names.red} ${text("red")}。單局手數少，波動很大。`}
      mode="float"
    >
      <span>
        Top-5 Hit{" "}
        <span className="tabular-nums text-blue-side">{orMissing(text("blue"), true)}</span>
        <span aria-hidden="true"> · </span>
        <span className="tabular-nums text-red-side">{orMissing(text("red"), true)}</span>
      </span>
    </Tip>
  );
}

function WinValue({ name, p, source }: { name: string; p: number; source: "model" | "elo" }) {
  return (
    <Tip
      label={`${name} 勝率 ${pct(p)}：${source === "model" ? "模型估計（Elo＋選角）" : "只看 Elo（選角還沒有贏過 Elo 的階段）"}，非機率保證`}
      mode="float"
    >
      <span className={`tabular-nums text-xl ${probabilityTone(p)}`}>{pct(p)}</span>
    </Tip>
  );
}

/**
 * 最近一手＋下一手預測同一列（使用者 2026-11-07）：藍方｜預測｜紅方，和上方格子一樣藍左紅右。
 * 用容器寬度判斷（LIVE 比 BP 頁窄）：放不下時雙方最近一手一排，預測換到下一行，不擠壓也不溢出。
 */
function LatestRow({
  latest,
  byId,
  names,
  prediction,
  score,
  sidesLeft,
  tournamentStat,
}: {
  latest: Record<DraftSide, LatestPick | null> | null;
  byId: ReadonlyMap<string, PanelChampion>;
  names: { blue: string; red: string };
  prediction: React.ReactNode;
  score: React.ReactNode;
  /** 兩側最近一手已退場，只留分數。 */
  sidesLeft: boolean;
  tournamentStat?: (championId: string) => PickTournamentStat | undefined;
}) {
  const center = score || prediction;
  const item = (side: DraftSide) => {
    const pick = latest?.[side] ?? null;
    return (
      <LatestPickItem
        pick={pick}
        side={side}
        team={names[side]}
        champion={pick ? byId.get(pick.championId) : undefined}
        stat={pick ? tournamentStat?.(pick.championId) : undefined}
      />
    );
  };
  return (
    <div className="[container-type:inline-size]">
      {/* 退場時藍方往左、紅方往右、預測卡片從中間分開（bp-collapse，ADR-128）。 */}
      <div
        className={`grid grid-cols-2 items-start gap-x-6 gap-y-3 ${sidesLeft ? "bp-sides-left" : ""} ${
          score
            ? "@[49rem]:grid-cols-[minmax(0,1fr)_15.5rem_minmax(0,1fr)]"
            : prediction
              ? "@[76rem]:grid-cols-[15rem_minmax(0,1fr)_15rem]"
              : ""
        }`}
      >
        <div className="bp-part-left min-w-0" inert={sidesLeft}>
          {item("blue")}
          {/* 藍方的陣容預測放在最近一手下方（使用者 2026-11-10，ADR-296）；最近一手退場時一起退。 */}
          <div id={compsSideSlotId("blue")} className="empty:hidden" />
        </div>
        {center && (
          <div
            className={`order-last col-span-2 min-w-0 ${
              score
                ? "self-center @[49rem]:order-none @[49rem]:col-span-1"
                : "bp-part-center @[76rem]:order-none @[76rem]:col-span-1"
            }`}
          >
            {center}
          </div>
        )}
        <div className="bp-part-right min-w-0" inert={sidesLeft}>
          {item("red")}
          <div id={compsSideSlotId("red")} className="empty:hidden" />
        </div>
      </div>
    </div>
  );
}

/** 這一手的英雄在這段賽事的數據（ADR-124 的算法，ADR-127 移到最近一手）。 */
export interface PickTournamentStat {
  fearlessPb: string;
  pick: string;
  wins: number;
  losses: number;
  /** PB 的比例（0–1），畫比例條用。 */
  ratio: number;
  /** 懸停說明：賽事與局數。 */
  note: string;
}

/** 接在選手數字靠中線那側；換英雄時用 key 重新播一次進場，之後留到下一手。 */
function PickTournamentStats({
  stat,
  name,
  red,
}: {
  stat: PickTournamentStat;
  name: string | null;
  red: boolean;
}) {
  const item = (value: React.ReactNode, label: string) => (
    <span className={`flex flex-col ${red ? "items-end" : "items-start"}`}>
      <span className="text-sm leading-tight font-semibold whitespace-nowrap tabular-nums">
        {value}
      </span>
      <span className="text-[0.5625rem] font-semibold tracking-[0.12em] whitespace-nowrap text-muted uppercase">
        {label}
      </span>
    </span>
  );
  return (
    <Tip label={stat.note} mode="float">
      {/* 參考轉播的鎖定卡（使用者 2026-11-07）：英雄英文名在上，數字靠近、標籤縮小，整塊和頭像同高。 */}
      <span
        className={`bp-side-in flex flex-col gap-0.5 ${red ? "bp-side-in-red items-end" : "items-start"}`}
      >
        {name && (
          <span className="text-[0.6875rem] leading-tight font-semibold tracking-[0.14em] whitespace-nowrap text-foreground/85 uppercase">
            {name}
          </span>
        )}
        <span className="flex flex-col gap-1">
          <span className={`flex items-start gap-3 ${red ? "flex-row-reverse" : ""}`}>
            {item(stat.fearlessPb, "Fearless PB")}
            {item(stat.pick, "Pick")}
            {item(
              <>
                <span className={WIN_TINT}>{stat.wins}W</span>{" "}
                <span className={LOSS_TINT}>{stat.losses}L</span>
              </>,
              "Record",
            )}
          </span>
          {/* 比例條當整塊的底線（使用者 2026-11-07）；填色仍只代表 Fearless PB，從 PB 那側長。 */}
          <span
            aria-hidden="true"
            className={`relative block h-0.5 w-full rounded-full bg-surface-raised ${red ? "text-red-side" : "text-blue-side"}`}
          >
            {/* 頭尾刻度（使用者 2026-11-08：BP 頁的比例條也要有），頭端在 PB 長出來的那側。 */}
            <BarTicks from={red ? "right" : "left"} full={stat.ratio >= 1} />
            <span
              className={`block h-full rounded-full bg-current ${red ? "ml-auto" : ""}`}
              style={{ width: `${Math.round(stat.ratio * 100)}%` }}
            />
          </span>
        </span>
      </span>
    </Tip>
  );
}

function LatestPickItem({
  pick,
  side,
  team,
  champion,
  stat,
}: {
  pick: LatestPick | null;
  side: DraftSide;
  team: string;
  champion: PanelChampion | undefined;
  stat?: PickTournamentStat;
}) {
  const red = side === "red";
  const label = (
    // data-latest-heading：命中徽章要放在這條細線與 Prediction 細線的正中間，用來量位置。
    <p data-latest-heading={side} className={`bp-heading mb-2 ${red ? "bp-heading-end" : ""}`}>
      <span className="bp-label">Latest</span>
      <span className="section-sub">最近一手</span>
    </p>
  );
  if (!pick)
    return (
      <div className="min-w-0">
        {label}
        <p className={`text-xs text-muted ${red ? "text-right" : ""}`}>{team} · Waiting</p>
      </div>
    );
  const tone = red ? "text-red-side" : "text-blue-side";
  const who = `${pick.handle ?? team} 的${champion?.name ?? "英雄"}`;
  const wr = pick.games ? pick.wins / pick.games : null;
  const banNote =
    pick.bannedAgainst === null
      ? "隊伍沒有對到資料庫"
      : `近一年 ${team} 的比賽中，對手禁這隻 ${pick.bannedAgainst} 次`;
  return (
    <div className="min-w-0">
      {label}
      {/* 參考使用者提供的看板：頭像陣營色外框、路線＋選手名，數字直接帶標籤分兩行（2026-11-07）。
          紅方整塊鏡像：每一行的數字也反向排（Ban／Games、Score／WR），兩邊都由外往中線讀（使用者 2026-11-09）。 */}
      {/* 放不下時賽事數據自動換到下一行（三欄版的側欄較窄）。 */}
      <div
        className={`flex min-w-0 flex-wrap items-center gap-x-8 gap-y-2 ${red ? "flex-row-reverse" : ""}`}
      >
        <div className={`flex min-w-0 items-center gap-2.5 ${red ? "flex-row-reverse" : ""}`}>
          {champion ? (
            <ChampionHover src={champion.image}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
              <img
                src={champion.image}
                alt={champion.name}
                width={48}
                height={48}
                className={`size-12 rounded-md ring-1 ${red ? "ring-red-side" : "ring-blue-side"}`}
              />
            </ChampionHover>
          ) : (
            <span aria-hidden="true" className="size-12 rounded-md bg-surface-raised" />
          )}
          <div className={`min-w-0 text-xs leading-snug ${red ? "text-right" : ""}`}>
            <p className={`flex items-center gap-1.5 text-sm ${red ? "flex-row-reverse" : ""}`}>
              <RoleIcon role={pick.role} size={13} className="shrink-0" />
              {pick.playerId && pick.handle ? (
                <Link
                  href={`/players/${pick.playerId}`}
                  className={`truncate ${tone} hover:brightness-125`}
                >
                  {pick.handle}
                </Link>
              ) : (
                <span className={`truncate ${tone}`}>{pick.handle ?? team}</span>
              )}
            </p>
            <p className={`flex gap-x-2.5 ${red ? "flex-row-reverse" : ""}`}>
              <Labeled
                label="Games"
                value={String(pick.games)}
                note={`${who}：近一年職業賽 ${pick.games} 局`}
              />
              <Labeled
                label="Ban"
                value={pick.bannedAgainst === null ? "–" : String(pick.bannedAgainst)}
                note={banNote}
              />
            </p>
            <p className={`flex gap-x-2.5 ${red ? "flex-row-reverse" : ""}`}>
              <Labeled
                label="WR"
                value={wr === null ? "–" : pct(wr)}
                note={
                  wr === null
                    ? `${who}：近一年沒有職業賽紀錄`
                    : `${who}：${pick.wins} 勝 ${pick.games - pick.wins} 敗，勝率 ${pct(wr)}`
                }
                tone={rateToneWithExtremes(wr, pick.games)}
              />
              <Labeled
                label="Score"
                value={scoreValue(pick.score)}
                note={
                  pick.score === null
                    ? "沒有資料"
                    : `${who}：Score ${scoreValue(pick.score)}，表現贏過歷史上 ${scoreText(pick.score)} 的選手＋英雄組合（百分位，不是勝率）`
                }
                tone={scoreTone(pick.score)}
              />
            </p>
          </div>
        </div>
        {stat && (
          <PickTournamentStats
            key={pick.championId}
            stat={stat}
            name={champion?.slug ? championEnglishName(champion.slug) : null}
            red={red}
          />
        )}
      </div>
    </div>
  );
}

const ROLE_NAMES: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

/**
 * 即時對位（ADR-119）：五路並排、藍上紅下，每個數字旁邊直接寫它是什麼（使用者 2026-11-07 參考別人的看板：
 * 緊湊但看得懂）。再加上那張表沒有的結論：每路標題寫誰佔優，比例條往領先方長。
 */
function QuickMatchups({
  rows,
  byId,
  names,
}: {
  rows: readonly AnalysisRow[];
  byId: ReadonlyMap<string, PanelChampion>;
  names: { blue: string; red: string };
}) {
  const lanes = rows.map((row) => ({
    row,
    role: row.role as string,
    read: readLane(row.blue?.score ?? null, row.red?.score ?? null),
  }));
  const sum = summarizeLanes(lanes);
  const nameOf = (leader: LaneLeader) => (leader === "red" ? names.red : names.blue);
  return (
    <div className="[container-type:inline-size]">
      {/* 總結移到標題列右側（使用者 2026-11-10，取代 2026-11-07 的獨立一行）：少佔一行，五路往上。
          標題到內容的距離比照 Draft Score（文字對文字約 16px；Draft 下面是大字分數，字本身上方留白多，所以這裡外距要大一點）。 */}
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="bp-heading">
          <span className="bp-label">Lanes</span>
          <SubTip label="每路的優勢依選手＋英雄的 Score 差：差 10 以內 Even、10–29 Edge、30 以上 Strong；這是比較陣容，不是勝率。領先方的英雄有藍或紅細框，Edge 較淡，Strong 會微微呼吸。選手的 Games、WR、Lane（15 分鐘金差領先比例）都是用這隻英雄近一年的職業賽。中間是這兩隻英雄同位置交手的紀錄（藍方視角）。Signature＝他用最多局的英雄且 8 局以上、勝率 60% 以上（每人最多一隻），Main＝8 局以上、勝率 50% 以上，Rare＝最多用過 1 局。">
            對位優勢
          </SubTip>
        </p>
        {sum.blue + sum.red + sum.even > 0 && (
          // 左邊加副標細線（使用者 2026-11-10）：bp-heading-end 會反轉子元素，所以文字包成一段，只有線換到左邊。
          <p className="bp-heading bp-heading-end text-xs text-muted">
            <span>
              {sum.blue + sum.red === 0 ? (
                "All lanes even"
              ) : (
                <>
                  <LeadCount side="blue" name={names.blue} count={sum.blue} />
                  <span aria-hidden="true" className="mx-2 text-muted/50">
                    ·
                  </span>
                  <LeadCount side="red" name={names.red} count={sum.red} />
                  {sum.biggest && (
                    <>
                      <span aria-hidden="true" className="mx-2 text-muted/50">
                        ·
                      </span>
                      Biggest gap{" "}
                      <span className="text-foreground/80">{roleName(sum.biggest.role, "en")}</span>{" "}
                      <SideName
                        side={sum.biggest.read.leader === "red" ? "red" : "blue"}
                        name={nameOf(sum.biggest.read.leader)}
                      />
                    </>
                  )}
                </>
              )}
            </span>
          </p>
        )}
      </div>
      {/* 兩欄版排成 上野／中路置中／下輔助（使用者 2026-11-07）：切四格、每路佔兩格，中路從第二格開始；寬版五路並排。 */}
      <ul className="grid grid-cols-1 gap-x-5 gap-y-4 @[34rem]:grid-cols-4 @[62rem]:grid-cols-5">
        {lanes.map(({ row, read }) => (
          <li
            key={row.role}
            className={`min-w-0 space-y-1.5 @[34rem]:col-span-2 @[62rem]:col-span-1 ${
              row.role === "mid" ? "@[34rem]:col-start-2 @[62rem]:col-start-auto" : ""
            }`}
          >
            <LaneHeader role={row.role} read={read} names={names} />
            <QuickSlot
              slot={row.blue}
              side="blue"
              byId={byId}
              lead={read?.leader === "blue" ? read.label : null}
            />
            <LaneVersus read={read} row={row} names={names} />
            <QuickSlot
              slot={row.red}
              side="red"
              byId={byId}
              lead={read?.leader === "red" ? read.label : null}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function LaneHeader({
  role,
  read,
  names,
}: {
  role: string;
  read: LaneRead | null;
  names: { blue: string; red: string };
}) {
  const tone =
    read?.leader === "blue" ? "text-blue-side" : read?.leader === "red" ? "text-red-side" : "";
  const team = read?.leader === "blue" ? names.blue : read?.leader === "red" ? names.red : null;
  return (
    <p className="flex items-center gap-1.5 text-xs">
      <RoleIcon role={role} size={14} />
      <span>{ROLE_NAMES[role]}</span>
      {read ? (
        <Tip label={laneNote(read, team)} mode="float" className="ml-auto">
          <span
            className={`flex items-center gap-1.5 ${tone ? `font-semibold ${tone}` : "text-muted"}`}
          >
            {team && <span>{team}</span>}
            {read.label}
            <span aria-hidden="true" className="lane-pips">
              <span className={`lane-pip ${read.label !== "Even" ? "lane-pip-on" : ""}`} />
              <span className={`lane-pip ${read.label === "Strong" ? "lane-pip-on" : ""}`} />
            </span>
          </span>
        </Tip>
      ) : (
        <Missing className="ml-auto" />
      )}
    </p>
  );
}

/** 每路判斷的懸停說明：門檻和實際差距都寫出來。 */
function laneNote(read: LaneRead, team: string | null): string {
  const gap = round(read.gap);
  const base = "比較的是選手＋英雄的 Score，不是勝率。";
  if (read.label === "Even")
    return `Even：雙方 Score 只差 ${gap}（10 以內），這一路差不多。${base}`;
  return read.label === "Strong"
    ? `Strong：${team} 領先 Score ${gap}（30 以上），明顯佔優。${base}`
    : `Edge：${team} 領先 Score ${gap}（10–29），小幅佔優。${base}`;
}

/** 帶標籤的數字：標籤淡色、數字亮一點，懸停有完整說明。 */
function Labeled({
  label,
  value,
  note,
  tone = "text-foreground",
}: {
  label: string;
  value: string;
  note: string;
  tone?: string;
}) {
  return (
    <Tip mode="float" label={note}>
      <span className="whitespace-nowrap text-muted">
        {label && <>{label} </>}
        <span className={`tabular-nums ${tone}`}>{orMissing(value, true)}</span>
      </span>
    </Tip>
  );
}

function QuickSlot({
  slot,
  side,
  byId,
  lead,
}: {
  slot: AnalysisSlot | null;
  side: DraftSide;
  byId: ReadonlyMap<string, PanelChampion>;
  /** 這一路領先時的強度；Even 或落後為 null。 */
  lead: LaneRead["label"] | null;
}) {
  const tone = side === "red" ? "text-red-side" : "text-blue-side";
  // 領先方的英雄加陣營色細框（使用者 2026-11-07）：Edge 較淡；Strong 實色，再加微微的呼吸光。
  const leadRing =
    lead === "Strong"
      ? side === "red"
        ? "ring-1 ring-red-side"
        : "ring-1 ring-blue-side"
      : lead === "Edge"
        ? side === "red"
          ? "ring-1 ring-red-side/70"
          : "ring-1 ring-blue-side/70"
        : "";
  if (!slot)
    return (
      // 和有英雄的列同高（頭像 40px、三行字約 52px），沒選的位置才不會讓下面一列往上偏（使用者 2026-11-09）。
      <div className="flex h-13 items-center gap-2 text-xs text-muted/60">
        <span aria-hidden="true" className="size-10 rounded bg-surface-raised/50" />
        Waiting
      </div>
    );
  const champion = byId.get(slot.championId);
  const who = `${slot.handle ?? "選手"} 的${champion?.name ?? "英雄"}`;
  const wr = slot.games ? slot.wins / slot.games : null;
  const lane = slot.laneGames ? slot.laneWins / slot.laneGames : null;
  const tag = masteryTag(slot.games, slot.wins, slot.mostPlayed, slot.playerWinRate);
  return (
    <div className="flex min-w-0 items-center gap-2">
      {champion ? (
        <ChampionHover src={champion.image}>
          <span
            className={`relative block rounded ${lead === "Strong" ? "lane-strong" : ""}`}
            style={{ "--lane-side": `var(--${side}-side)` } as React.CSSProperties}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
            <img
              src={champion.image}
              alt={champion.name}
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              className={`size-10 rounded ${leadRing}`}
            />
          </span>
        </ChampionHover>
      ) : (
        <span aria-hidden="true" className={`size-10 rounded bg-surface-raised ${leadRing}`} />
      )}
      <div className="min-w-0 flex-1 text-xs leading-snug">
        <p className="flex items-baseline gap-1.5 text-sm">
          <span className={`truncate ${tone} ${lead ? "font-semibold" : ""}`}>
            {slot.handle ?? champion?.name ?? <Missing />}
          </span>
          {tag && (
            <Tip label={MASTERY_NOTES[tag]} mode="float" className="shrink-0">
              <span
                className={`text-[11px] ${tag === "Signature" ? "mastery-signature" : tag === "Main" ? "mastery-main" : "text-muted"}`}
              >
                {tag}
              </span>
            </Tip>
          )}
        </p>
        <p className="flex flex-wrap gap-x-2">
          <Labeled
            label="Games"
            value={String(slot.games)}
            note={`${who}：近一年職業賽 ${slot.games} 局`}
          />
          <Labeled
            label="WR"
            value={wr === null ? "–" : pct(wr)}
            note={
              wr === null
                ? `${who}：近一年沒有職業賽紀錄`
                : `${who}：${slot.wins} 勝 ${slot.games - slot.wins} 敗，勝率 ${pct(wr)}`
            }
            tone={rateToneWithExtremes(wr, slot.games)}
          />
        </p>
        <p className="flex flex-wrap gap-x-2">
          <Labeled
            label="Lane"
            value={lane === null ? "–" : pct(lane)}
            note={
              lane === null
                ? `${who}：沒有 15 分鐘金差資料`
                : `${who}：15 分鐘金差領先 ${slot.laneWins}／${slot.laneGames} 局，贏線 ${pct(lane)}`
            }
            tone={rateToneWithExtremes(lane, slot.laneGames)}
          />
          <Labeled
            label="Score"
            value={scoreValue(slot.score)}
            note={
              slot.score === null
                ? "沒有資料"
                : `${who}：Score ${scoreValue(slot.score)}，表現贏過歷史上 ${scoreText(slot.score)} 的選手＋英雄組合（百分位，不是勝率）`
            }
            tone={`${scoreTone(slot.score)} ${lead ? "font-semibold" : ""}`}
          />
        </p>
      </div>
    </div>
  );
}

function LaneVersus({
  read,
  row,
  names,
}: {
  read: LaneRead | null;
  row: AnalysisRow;
  names: { blue: string; red: string };
}) {
  // 差 50 以上畫滿；再大也是 Strong，條長不再有意義。
  const width = read && read.leader !== "even" ? Math.min(read.gap / 50, 1) * 100 : 0;
  const blueLead = read?.leader === "blue";
  const redLead = read?.leader === "red";
  const m = row.matchup;
  const wrDiff = m && m.games > 0 ? ((2 * m.blueWins) / m.games - 1) * 100 : null;
  const enough = !!m && m.games >= 3;
  const score =
    row.blue?.score != null && row.red?.score != null ? row.blue.score - row.red.score : null;
  return (
    <div className="space-y-1 pl-1 text-xs">
      <span aria-hidden="true" className="flex items-center gap-0.5">
        {/* 由中線往外長：只畫外側的尾端刻度（差 50 以上＝滿格，Strong），中線靠兩段之間的間隙。 */}
        <span className="relative flex h-1 flex-1 justify-end rounded-full bg-surface-raised">
          <BarTicks
            from="right"
            head={false}
            full={blueLead && width >= 100}
            fullClass="bg-blue-side"
            height={7}
          />
          {blueLead && (
            <span
              className="motion-grow-x rounded-full bg-linear-to-l from-blue-side/40 to-blue-side"
              style={{ width: `${width}%`, transformOrigin: "right" }}
            />
          )}
        </span>
        <span className="relative flex h-1 flex-1 rounded-full bg-surface-raised">
          <BarTicks
            head={false}
            full={redLead && width >= 100}
            fullClass="bg-red-side"
            height={7}
          />
          {redLead && (
            <span
              className="motion-grow-x rounded-full bg-linear-to-r from-red-side/40 to-red-side"
              style={{ width: `${width}%` }}
            />
          )}
        </span>
      </span>
      {/* 不換行、四項平均分散（使用者 2026-11-09：H2H 到三位數時 Score 被擠到下一行）。 */}
      <p className="flex items-center justify-between gap-x-1 leading-snug whitespace-nowrap">
        <Labeled
          label="H2H"
          value={m ? String(m.games) : "–"}
          note={m ? `這組對位近一年同位置交手 ${m.games} 局` : "雙方這路還沒選完"}
          tone="text-muted"
        />
        <Labeled
          label="WR"
          value={wrDiff === null ? "–" : `${signed(wrDiff)}%`}
          note={
            m && wrDiff !== null
              ? `交手勝率差（${names.blue} 視角）：${m.blueWins} 勝 ${m.games - m.blueWins} 敗`
              : "還沒有交手紀錄"
          }
          tone={wrDiff !== null && enough ? leadTone(wrDiff) : "text-muted"}
        />
        <Labeled
          label="GD"
          value={m?.goldDiff15 == null ? "–" : signed(m.goldDiff15)}
          note={
            m?.goldDiff15 == null
              ? "沒有 15 分鐘金差資料"
              : `交手時 ${names.blue} 這隻的平均 15 分鐘金差 ${signed(m.goldDiff15)}`
          }
          tone={m?.goldDiff15 != null && enough ? leadTone(m.goldDiff15) : "text-muted"}
        />
        <Labeled
          label="Score"
          value={score === null ? "–" : signed(score)}
          note={score === null ? "雙方這路還沒選完" : `Score 差（${names.blue} − ${names.red}）`}
          tone={score === null ? "text-muted" : leadTone(score)}
        />
      </p>
    </div>
  );
}

/** 欄寬固定，五路同一欄的數字才會對齊。選手側與對位各一組。 */
const PLAYER_GRID = "grid grid-cols-[minmax(0,1fr)_repeat(4,2.75rem)] items-center gap-x-1";
const VERSUS_GRID = "grid grid-cols-[repeat(4,3rem)] items-center gap-x-1";
/** 交手紀錄左右的細線：表頭到最後一列連成一條，和雙方選手的數字分開。 */
const VERSUS_RULES = "border-x border-muted/35 px-2";
const VERSUS_RULES_MD = "md:border-x md:border-muted/35 md:px-2";
/** 紅方鏡像：排列方向反過來，英雄在最外側、數字往中間；內容本身維持由左到右。 */
const RED_MIRROR = "md:[direction:rtl] md:*:[direction:ltr]";

const PLAYER_COLUMNS = [
  {
    label: "Games",
    note: "選手用這隻英雄的局數（近一年職業賽）。≥10 暗黃、≥5 淡黃、≥3 灰，少於 3 局最暗",
  },
  { label: "WR", note: "選手用這隻英雄的勝率。少於 3 局不上色" },
  { label: "Lane", note: "贏線：15 分鐘金差領先的局數比例。少於 3 局不上色" },
  { label: "Score", note: "選手＋英雄合併評分（歷史百分位），不是勝率" },
];
const VERSUS_COLUMNS = [
  {
    label: "H2H",
    note: "Head-to-Head：這兩隻英雄同位置交手的局數（近一年職業賽）。≥40 暗黃、≥15 淡黃、≥3 灰，少於 3 局最暗",
  },
  { label: "WR±", note: "交手勝率差（藍方視角）：藍方英雄勝率 − 紅方英雄勝率。少於 3 局不上色" },
  { label: "GD@15", note: "交手時藍方英雄的平均 15 分鐘金差。少於 3 局不上色" },
  { label: "Score±", note: "雙方 Score 差（藍方 − 紅方）" },
];

function ColumnLabels({
  columns,
  align,
  className = "",
}: {
  columns: ReadonlyArray<{ label: string; note: string }>;
  align: string;
  className?: string;
}) {
  return (
    <>
      {columns.map((c) => (
        <span key={c.label} className={`${align} ${className}`}>
          <Tip label={c.note} mode="float">
            {c.label}
          </Tip>
        </span>
      ))}
    </>
  );
}

function MatchupTable({
  rows,
  byId,
  names,
}: {
  rows: readonly AnalysisRow[];
  byId: ReadonlyMap<string, PanelChampion>;
  names: { blue: string; red: string };
}) {
  return (
    <div>
      <p className="bp-heading mb-2">
        <span className="bp-label">Matchups</span>
        <SubTip label="每列一路：左右是選手用這隻英雄的紀錄，中間是這兩隻英雄同位置交手的紀錄（藍方視角）。樣本少時僅供參考。換位確認前，位置依版本比例推測。">
          對位
        </SubTip>
      </p>
      {/* 寬度只留到內容需要，名字才不會離數字太遠（UI 第 15 條：緊湊不撐寬）。 */}
      <div role="table" aria-label="五路對位" className="mx-auto max-w-[60rem] text-xs">
        {/* 共用表頭：窄視窗每路各自標欄名（見 MatchupRow）。 */}
        <div
          role="row"
          className="hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-4 pb-1 text-[11px] text-muted md:grid"
        >
          <div className={PLAYER_GRID}>
            <SideName side="blue" name={names.blue} />
            <ColumnLabels columns={PLAYER_COLUMNS} align="text-right" />
          </div>
          <div className={`${VERSUS_GRID} ${VERSUS_RULES} -mb-1 pb-1`}>
            <ColumnLabels columns={VERSUS_COLUMNS} align="text-center" />
          </div>
          <div className={`${PLAYER_GRID} ${RED_MIRROR}`}>
            <span className="text-right">
              <SideName side="red" name={names.red} />
            </span>
            <ColumnLabels columns={PLAYER_COLUMNS} align="text-left" />
          </div>
        </div>
        {rows.map((row) => (
          <MatchupRow key={row.role} row={row} byId={byId} names={names} />
        ))}
      </div>
    </div>
  );
}

function MatchupRow({
  row,
  byId,
  names,
}: {
  row: AnalysisRow;
  byId: ReadonlyMap<string, PanelChampion>;
  names: { blue: string; red: string };
}) {
  const nameOf = (s: AnalysisSlot | null) => (s ? (byId.get(s.championId)?.name ?? "") : "");
  return (
    <div
      role="row"
      className="grid gap-x-4 gap-y-1 border-t border-border/20 py-1.5 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center"
    >
      <Slot slot={row.blue} rival={row.red} side="blue" role={row.role} byId={byId} />
      <Versus
        row={row}
        blueChampion={nameOf(row.blue)}
        redChampion={nameOf(row.red)}
        names={names}
      />
      <Slot slot={row.red} rival={row.blue} side="red" role={row.role} byId={byId} />
    </div>
  );
}

const EMPTY_NOTE = "沒有資料";

function Slot({
  slot,
  rival,
  side,
  role,
  byId,
}: {
  slot: AnalysisSlot | null;
  rival: AnalysisSlot | null;
  side: DraftSide;
  role: AnalysisRow["role"];
  byId: ReadonlyMap<string, PanelChampion>;
}) {
  const red = side === "red";
  const tone = red ? "text-red-side" : "text-blue-side";
  const align = red ? "text-right md:text-left" : "text-right";
  const champion = slot ? byId.get(slot.championId) : undefined;
  const who = `${slot?.handle ?? "選手"} 的${champion?.name ?? "英雄"}`;
  const wr = slot?.games ? slot.wins / slot.games : null;
  const lane = slot?.laneGames ? slot.laneWins / slot.laneGames : null;
  const leads = slot?.score != null && (rival?.score == null || slot.score >= rival.score);
  const name = !slot ? (
    <Missing className="opacity-60" />
  ) : slot.playerId && slot.handle ? (
    <Link href={`/players/${slot.playerId}`} className={`${tone} hover:brightness-125`}>
      {slot.handle}
    </Link>
  ) : (
    <span className={tone}>{slot.handle ?? <Missing />}</span>
  );
  return (
    <div role="cell" className="min-w-0 space-y-0.5">
      {/* 窄視窗沒有共用表頭，每位選手上方標欄名。 */}
      <div className={`${PLAYER_GRID} text-[10px] text-muted md:hidden`}>
        <span />
        <ColumnLabels columns={PLAYER_COLUMNS} align="text-right" />
      </div>
      <div className={`${PLAYER_GRID} ${red ? RED_MIRROR : ""}`}>
        <div className={`flex min-w-0 items-center gap-2 ${red ? "md:flex-row-reverse" : ""}`}>
          {/* 路線放最外側，雙方鏡像；五路的圖示上下對齊成一欄。 */}
          <span className="flex shrink-0 justify-center">
            <Tip label={roleName(role, "en")} mode="float">
              <RoleIcon role={role} size={14} />
            </Tip>
          </span>
          {champion ? (
            <ChampionHover src={champion.image}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
              <img
                src={champion.image}
                alt={champion.name}
                width={28}
                height={28}
                loading="lazy"
                decoding="async"
                className="size-7 rounded"
              />
            </ChampionHover>
          ) : (
            <span aria-hidden="true" className="size-7 rounded bg-surface-raised/50" />
          )}
          <span className="truncate">{name}</span>
        </div>
        <Stat
          className={align}
          note={slot ? `${who}：近一年職業賽 ${slot.games} 局` : EMPTY_NOTE}
          value={slot ? String(slot.games) : "–"}
          tone={sampleTone(slot?.games, "player")}
        />
        <Stat
          className={align}
          note={
            slot && wr !== null
              ? `${who}：${slot.wins} 勝 ${slot.games - slot.wins} 敗，勝率 ${pct(wr)}`
              : `${who}：近一年沒有職業賽紀錄`
          }
          value={wr === null ? "–" : pct(wr)}
          tone={slot && slot.games >= 3 && wr !== null ? probabilityTone(wr) : "text-muted"}
        />
        <Stat
          className={align}
          note={
            slot && lane !== null
              ? `${who}：15 分鐘金差領先 ${slot.laneWins}／${slot.laneGames} 局，贏線 ${pct(lane)}`
              : `${who}：沒有 15 分鐘金差資料`
          }
          value={lane === null ? "–" : pct(lane)}
          tone={slot && slot.laneGames >= 3 && lane !== null ? probabilityTone(lane) : "text-muted"}
        />
        <Stat
          className={align}
          note={
            slot?.score != null
              ? `${who}：Score ${scoreValue(slot.score)}，表現贏過歷史上 ${scoreText(slot.score)} 的選手＋英雄組合（百分位，不是勝率）`
              : EMPTY_NOTE
          }
          value={scoreValue(slot?.score)}
          tone={`${scoreTone(slot?.score)} ${leads ? "font-semibold" : ""}`}
        />
      </div>
    </div>
  );
}

function Stat({
  note,
  value,
  tone,
  className,
}: {
  note: string;
  value: string;
  tone: string;
  className: string;
}) {
  return (
    <span className={value === MISSING ? "block text-center" : className}>
      <Tip label={note} mode="float">
        <span className={`tabular-nums ${tone}`}>{orMissing(value, true)}</span>
      </Tip>
    </span>
  );
}

function Versus({
  row,
  blueChampion,
  redChampion,
  names,
}: {
  row: AnalysisRow;
  blueChampion: string;
  redChampion: string;
  names: { blue: string; red: string };
}) {
  const m = row.matchup;
  const enough = !!m && m.games >= 3;
  const score =
    row.blue?.score != null && row.red?.score != null ? row.blue.score - row.red.score : null;
  const wrDiff = m && m.games > 0 ? ((2 * m.blueWins) / m.games - 1) * 100 : null;
  const pair = `${blueChampion} 對 ${redChampion}`;
  return (
    <div
      role="cell"
      className={`flex flex-col items-center gap-0.5 text-[11px] md:-my-1.5 md:justify-center md:self-stretch md:py-1.5 ${VERSUS_RULES_MD}`}
    >
      <div className={`${VERSUS_GRID} text-[10px] text-muted md:hidden`}>
        <ColumnLabels columns={VERSUS_COLUMNS} align="text-center" />
      </div>
      <div className={VERSUS_GRID}>
        <Stat
          className="text-center"
          note={m ? `${pair}：近一年同位置交手 ${m.games} 局` : "雙方這路還沒選完"}
          value={m ? String(m.games) : "–"}
          tone={sampleTone(m?.games, "h2h")}
        />
        <Stat
          className="text-center"
          note={
            m && wrDiff !== null
              ? `${pair}：${names.blue} 的${blueChampion} ${m.blueWins} 勝 ${m.games - m.blueWins} 敗，勝率差 ${signed(wrDiff)}%`
              : m
                ? `${pair}：近一年沒有交手紀錄`
                : "雙方這路還沒選完"
          }
          value={wrDiff === null ? "–" : `${signed(wrDiff)}%`}
          tone={wrDiff !== null && enough ? leadTone(wrDiff) : "text-muted"}
        />
        <Stat
          className="text-center"
          note={
            m?.goldDiff15 != null
              ? `${pair}：${blueChampion} 平均 15 分鐘金差 ${signed(m.goldDiff15)}`
              : m
                ? `${pair}：沒有 15 分鐘金差資料`
                : "雙方這路還沒選完"
          }
          value={m?.goldDiff15 == null ? "–" : signed(m.goldDiff15)}
          tone={m?.goldDiff15 != null && enough ? leadTone(m.goldDiff15) : "text-muted"}
        />
        <Stat
          className="text-center"
          note={
            score !== null
              ? `Score 差：${row.blue?.handle ?? names.blue} ${round(row.blue!.score!)} − ${row.red?.handle ?? names.red} ${round(row.red!.score!)} ＝ ${signed(score)}`
              : "雙方這路還沒選完"
          }
          value={score === null ? "–" : signed(score)}
          tone={score === null ? "text-muted" : leadTone(score)}
        />
      </div>
    </div>
  );
}
