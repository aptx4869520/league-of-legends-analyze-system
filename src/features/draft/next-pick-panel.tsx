"use client";

import { useEffect, useState } from "react";
import { Tip, InfoTip } from "@/features/common/tip";
import { FEATURE_LABELS } from "@/lib/draft/choice-model";
import { probabilityLegend, probabilityTier } from "@/lib/draft/probability-tier";
import type { Candidate, NextPrediction } from "@/server/services/draft/draft-predictor";
import type { RecognizedDraft } from "./screen-draft-reader";

export interface PanelChampion {
  name: string;
  image: string;
  /** Data Dragon 的英文識別（顯示英文名用）；轉播模式才有。 */
  slug?: string;
}

const PHASE_LABELS = { ban1: "第一輪禁用", ban2: "第二輪禁用", pick: "選用" } as const;
const pct = (v: number) => (v >= 0.995 ? "99%" : v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);

/**
 * 下一手禁選機率（ADR-065）：BP 變動後向本機 API 取機率最高的 10 隻；其餘合計寫在備註裡，不另佔一欄
 *（使用者 2026-11-06）。輪到哪一步已由工具列的步驟標示顯示，這裡不重複，只標「Prediction」。
 * 機率來自條件邏輯斯迴歸，各因素的加減分懸停顯示。
 */
export function NextPickPanel({
  draft,
  teams,
  names,
  byId,
  unavailable,
  onPick,
  layout = "row",
}: {
  draft: RecognizedDraft;
  teams: { blue: string | null; red: string | null };
  names: { blue: string; red: string };
  byId: ReadonlyMap<string, PanelChampion>;
  /** Fearless 已用等不可選的英雄（預測排除）。 */
  unavailable: readonly string[];
  /** 手動模式點候選填入格子；轉播模式由畫面辨識填入，不傳（卡片只看不能點）。 */
  onPick?: (championId: string) => void;
  /** row：手動模式英雄池下方一排（使用者 2026-11-07）；column：轉播模式放在兩隊中間的直欄。 */
  /** strip：轉播模式格子下方的大橫排，附針對誰（使用者 2026-11-06：中間改放比賽資訊）。 */
  layout?: "row" | "column" | "strip";
}) {
  const [result, setResult] = useState<NextPrediction | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify({ draft, teams, unavailable });

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const {
        draft: d,
        teams: t,
        unavailable: u,
      } = JSON.parse(key) as {
        draft: RecognizedDraft;
        teams: typeof teams;
        unavailable: string[];
      };
      fetch("/api/v1/draft/predict", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ blueTeamId: t.blue, redTeamId: t.red, ...d, unavailable: u }),
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: { data: NextPrediction | null }) => {
          // 全部選完時來源回 null：橫排先留著上一筆，等整列播完退場，不要突然清空（ADR-128）。
          setResult((prev) => j.data ?? (layout === "strip" ? prev : null));
          setFailed(false);
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setFailed(true);
        });
      // 畫面辨識一填入就重算（使用者 2026-11-06：偵測到選擇完就要顯示）；只留很短的合併時間。
    }, 100);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, layout]);

  if (!result) return failed ? <p className="text-xs text-muted">預測暫時無法取得</p> : null;
  const { next, others, basis, model, phase } = result;
  // 剛選走的英雄馬上拿掉：全部選完時來源回 null，橫排留著上一筆，最後一隻不濾掉就會留在名單上。
  const used = new Set([
    ...draft.blue.bans,
    ...draft.blue.picks,
    ...draft.red.bans,
    ...draft.red.picks,
  ]);
  const candidates = result.candidates.filter((c) => !used.has(c.championId));
  const sideName = next.side === "blue" ? names.blue : names.red;
  const top = Math.max(...candidates.map((c) => c.probability), 0.0001);
  const linked = teams.blue && teams.red;

  const header = (
    <p
      className={`text-muted ${layout === "column" ? "flex items-center gap-2" : "bp-heading bp-heading-center"}`}
    >
      <span className="bp-label">Prediction</span>
      {!linked && (
        <Tip
          mode="float"
          label="隊名沒有對到資料庫隊伍，只能看版本熱門，每一手的變化很小。上方隊名輸入隊伍代碼（例如 T1、BLG），就會用名單、英雄池與隊伍習慣。"
        >
          <span className="text-xs text-accent">Meta only · 輸入隊伍代碼</span>
        </Tip>
      )}
      <InfoTip
        label={`${sideName} ${PHASE_LABELS[phase]}機率（第 ${next.seq} 手，模型估計，ADR-065）：前 ${candidates.length} 名以外合計 ${pct(others)}。同時考慮版本熱門、近期勝率、隊伍習慣、雙方選手英雄池、位置需求、對線克制、搭配已選、最強搭配、隊伍固定組合、回應對手，權重由歷史禁選擬合。${
          model.top5 !== null
            ? `2026-09 之後的比賽回測：實際結果落在前 5 名 ${Math.round(model.top5 * 100)}%。`
            : ""
        }版本取近 21 天 ${basis.games} 局。機率顏色：${probabilityLegend()}。${
          linked
            ? "雙方隊名已對到資料庫隊伍，使用目前名單與隊伍習慣。"
            : "隊名輸入隊伍代碼（例如 GEN、LYON）才會用到名單與隊伍習慣。"
        }`}
      />
    </p>
  );
  if (layout === "column")
    return (
      <section aria-label="下一手機率" className="w-full space-y-2 text-sm">
        {header}
        <ol className="space-y-1">
          {candidates.map((c, i) => (
            <CandidateRow
              key={c.championId}
              c={c}
              rank={i + 1}
              champion={byId.get(c.championId)}
              ratio={c.probability / top}
              onPick={() => onPick?.(c.championId)}
            />
          ))}
        </ol>
      </section>
    );
  const items = candidates.map((c) => (
    <CandidateItem
      key={c.championId}
      c={c}
      champion={byId.get(c.championId)}
      ratio={c.probability / top}
      onPick={onPick && (() => onPick(c.championId))}
      big={layout === "strip"}
    />
  ));
  if (layout === "row")
    return (
      <section aria-label="下一手機率" className="space-y-3 text-sm">
        {header}
        {/* 一排 10 隻，窄視窗才兩排各 5 隻。 */}
        <ol className="grid grid-cols-5 gap-x-1 gap-y-2 sm:grid-cols-10">{items}</ol>
      </section>
    );
  // 標籤放上方、英雄置中：和兩側最近一手同一排時，上下線對齊，也不佔橫向空間（使用者 2026-11-07）。
  return (
    <section aria-label="下一手機率" className="space-y-3 text-sm">
      {header}
      {/* 一排平分寬度，放不下才兩排各 5 隻：和最近一手同列時中間只剩約 700px，換行會變成 8＋2。 */}
      <ol className="grid grid-cols-5 items-start justify-items-center gap-x-2 gap-y-3 @min-[30rem]:grid-cols-10">
        {items}
      </ol>
    </section>
  );
}

/** 直欄的一列：排名、圖示、名稱、比例條、機率（轉播模式）；候選換人時淡入。 */
function CandidateRow({
  c,
  rank,
  champion,
  ratio,
  onPick,
}: {
  c: Candidate;
  rank: number;
  champion: PanelChampion | undefined;
  ratio: number;
  onPick: () => void;
}) {
  return (
    <li key={c.championId} className="bp-reveal" style={{ "--i": rank } as React.CSSProperties}>
      <Tip mode="float" align="right" label={`${candidateTip(c, champion)}。點擊填入`}>
        <button
          type="button"
          onClick={onPick}
          aria-label={`填入 ${champion?.name ?? c.championId}`}
          className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left hover-glow"
        >
          <span className="w-4 shrink-0 text-right text-[10px] text-muted tabular-nums">
            {rank}
          </span>
          {champion ? (
            // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示
            <img src={champion.image} alt="" width={28} height={28} className="size-7 rounded" />
          ) : (
            <span className="size-7 rounded bg-surface-raised" />
          )}
          {/* 名稱下方：針對誰（禁用）／誰會用（選用），比照別人的模擬標「Doran／Faker」。 */}
          <span className="flex w-20 shrink-0 flex-col leading-tight">
            <span className="truncate text-xs">
              {(champion?.name ?? c.championId).split("．")[0]}
            </span>
            {c.targets.length > 0 && (
              <span className="truncate text-[10px] text-muted">{c.targets.join("／")}</span>
            )}
          </span>
          <span className="h-1 min-w-6 flex-1 rounded-full bg-surface-raised">
            <span
              className={`block h-1 rounded-full ${probabilityTier(c.probability).bar}`}
              style={{ width: `${Math.max(ratio * 100, 6)}%` }}
            />
          </span>
          <span
            className={`w-8 shrink-0 text-right text-[11px] tabular-nums ${probabilityTier(c.probability).text}`}
          >
            {pct(c.probability)}
          </span>
        </button>
      </Tip>
    </li>
  );
}

function CandidateItem({
  c,
  champion,
  ratio,
  onPick,
  big = false,
}: {
  c: Candidate;
  champion: PanelChampion | undefined;
  ratio: number;
  onPick?: () => void;
  /** 轉播模式的大橫排：圖示放大、附針對誰（每項都保留該行高度，對齊不跑版）。 */
  big?: boolean;
}) {
  const size = big ? 44 : 36;
  const layoutClass = `flex flex-col items-center gap-0.5 ${big ? "w-full max-w-16" : "w-full"}`;
  const body = (
    <>
      {champion ? (
        // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示
        <img
          src={champion.image}
          alt=""
          width={size}
          height={size}
          className={`rounded ${big ? "size-11" : "size-9"}`}
        />
      ) : (
        <span className={`rounded bg-surface-raised ${big ? "size-11" : "size-9"}`} />
      )}
      <span className="h-1 w-full rounded-full bg-surface-raised">
        <span
          className={`block h-1 rounded-full ${probabilityTier(c.probability).bar}`}
          style={{ width: `${Math.max(ratio * 100, 6)}%` }}
        />
      </span>
      {/* 手動模式不顯示針對誰（使用者 2026-11-06：會跑版、資訊太多），只在懸停說明與轉播模式。 */}
      <span
        className={`tabular-nums ${big ? "text-[11px]" : "text-[10px]"} ${probabilityTier(c.probability).text}`}
      >
        {pct(c.probability)}
      </span>
      {big && (
        // 多位選手上下排（使用者 2026-11-06：原本截斷看不到）。
        <span className="flex w-full flex-col text-center text-[10px] leading-3.5 tracking-wide text-muted/80">
          {/* 沒人達到常用門檻時，和懸停說明一樣顯示最相關的那位。 */}
          {(c.targets.length > 0 ? c.targets : c.player ? [c.player] : []).map((name) => (
            <span key={name} className="truncate">
              {name}
            </span>
          ))}
        </span>
      )}
    </>
  );
  return (
    <li key={c.championId} className="bp-reveal w-full min-w-0 text-center">
      {onPick ? (
        <Tip
          mode="float"
          label={`${candidateTip(c, champion)}。點擊填入`}
          className="w-14 justify-center"
        >
          <button
            type="button"
            onClick={onPick}
            className={`${layoutClass} hover:text-foreground`}
            aria-label={`填入 ${champion?.name ?? c.championId}`}
          >
            {body}
          </button>
        </Tip>
      ) : (
        <Tip mode="float" label={candidateTip(c, champion)}>
          <div className={layoutClass}>{body}</div>
        </Tip>
      )}
    </li>
  );
}

/** 候選的懸停說明：加分最多的因素在前，扣分的標「−」。 */
function candidateTip(c: Candidate, champion: PanelChampion | undefined): string {
  const factors = [...c.factors]
    .sort((a, b) => b.value - a.value)
    .map(
      (f) => `${FEATURE_LABELS[f.name]} ${f.value > 0 ? "+" : "−"}${Math.abs(f.value).toFixed(1)}`,
    )
    .join("、");
  return `${champion?.name ?? c.championId} ${pct(c.probability)}${c.targets.length > 0 ? `（${c.targets.join("、")}）` : c.player ? `（${c.player}）` : ""}；${factors || "各因素接近平均"}`;
}
