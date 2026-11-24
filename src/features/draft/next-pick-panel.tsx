"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Tip } from "@/features/common/tip";
import { FEATURE_LABELS } from "@/lib/draft/choice-model";
import { probabilityLegend, probabilityTier } from "@/lib/draft/probability-tier";
import type {
  Candidate,
  NextPrediction,
  PracticeHint,
  SignatureHint,
} from "@/server/services/draft/draft-predictor";
import type { RecognizedDraft } from "./screen-draft-reader";

export interface PanelChampion {
  name: string;
  image: string;
  /** Data Dragon 的英文識別（顯示英文名用）；轉播模式才有。 */
  slug?: string;
}

/** 命中徽章顯示多久（與 CSS 的 pred-hit 動畫長度一致）。 */
const HIT_MS = 2200;
type Layout = "row" | "column" | "strip";
/** p：命中那隻英雄當時的預測機率（名次用同一套機率顏色，使用者 2026-11-09 選 D）。 */
type Hit = { id: string; rank: number; p: number; side: "blue" | "red"; at: number };

/**
 * 命中判斷的記憶（記在元件外，依版面分開）：模擬器以輪到哪一方當 key，每一手都會重建預測面板，
 * 記在元件裡會遺失上一手的名單。命中狀態以訂閱方式提供給元件，到時間自動清掉。
 */
const hitStore = (() => {
  const blank = () => ({
    result: null as NextPrediction | null,
    used: null as Set<string> | null,
    hit: null as Hit | null,
    /** 這一局出現過的英雄：換位時畫面辨識會短暫讀不到某格又讀回來，讀回來不算新的一手（使用者 2026-11-09：亂跳命中）。 */
    seen: new Set<string>(),
  });
  const mem: Record<Layout, ReturnType<typeof blank>> = {
    row: blank(),
    column: blank(),
    strip: blank(),
  };
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    hit: (layout: Layout) => mem[layout].hit,
    rememberResult(layout: Layout, result: NextPrediction) {
      mem[layout].result = result;
    },
    /** 已用英雄變了：一次只多一隻、且在上一手名單裡才算命中（讀轉播一次補好幾格或重設時不判斷）。 */
    observeUsed(layout: Layout, usedKey: string) {
      const m = mem[layout];
      const now = new Set(usedKey ? usedKey.split(",") : []);
      const before = m.used;
      m.used = now;
      // 清空（新的一局）時重新記。
      if (now.size === 0) m.seen.clear();
      const fresh = [...now].filter((id) => !m.seen.has(id));
      for (const id of now) m.seen.add(id);
      const prev = m.result;
      if (!before || !prev) return;
      // 20 手選完後是換位，不再判斷；只多一隻、而且這一局沒出現過才算新的一手。
      if (before.size >= 20) return;
      const added = [...now].filter((id) => !before.has(id));
      if (added.length !== 1 || !fresh.includes(added[0])) return;
      const list = prev.candidates.filter((c) => !before.has(c.championId));
      const rank = list.findIndex((c) => c.championId === added[0]) + 1;
      if (rank < 1) return;
      const hit = {
        id: added[0],
        rank,
        p: list[rank - 1].probability,
        side: prev.next.side,
        at: Date.now(),
      };
      m.hit = hit;
      emit();
      window.setTimeout(() => {
        if (m.hit === hit) {
          m.hit = null;
          emit();
        }
      }, HIT_MS);
    },
  };
})();

const PHASE_LABELS = { ban1: "第一輪禁用", ban2: "第二輪禁用", pick: "選用" } as const;
const pct = (v: number) => (v >= 0.995 ? "99%" : v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);

/**
 * 下一手禁選機率（ADR-065）：BP 變動後向本機 API 取機率最高的 10 隻；其餘合計寫在備註裡，不另佔一欄
 *（使用者 2026-11-06）。標題旁標出這一手是哪一隊的 Ban／Pick（使用者 2026-11-09，取代原本只標「Prediction」）；
 * 實際選出的英雄在上一手的預測名單裡時，標題旁跳出命中徽章（頭像＋名次，約 2 秒後淡出）。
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
  limit = 10,
  bigHints = false,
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
  /** 取幾隻候選（API 上限 20）。 */
  limit?: number;
  /**
   * Signature／Soloq 提示列和預測一樣大（使用者 2026-11-10）：BP 頁 Comps 移到兩側後中間變寬才開；
   * LIVE 頁 Comps 在側欄、中間仍窄，維持小圖示。
   */
  bigHints?: boolean;
}) {
  const [result, setResult] = useState<NextPrediction | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify({ draft, teams, unavailable, limit });
  // 命中徽章：上一手的名單與命中狀態在 hitStore（元件外），這裡只回報變動、讀取結果。
  const hit = useSyncExternalStore(
    hitStore.subscribe,
    () => hitStore.hit(layout),
    () => null,
  );
  const usedKey = [
    ...draft.blue.bans,
    ...draft.blue.picks,
    ...draft.red.bans,
    ...draft.red.picks,
  ].join(",");
  useEffect(() => hitStore.observeUsed(layout, usedKey), [layout, usedKey]);
  // 轉播橫排：命中徽章放在「最近一手」細線末端與「Prediction」細線末端的正中間（使用者 2026-11-09）。
  // 兩個標題在不同元件、寬度隨內容變，所以依實際位置計算；直接設定樣式，不經過狀態。
  const headerRef = useRef<HTMLParagraphElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (layout !== "strip" || !hit) return;
    const place = () => {
      const header = headerRef.current;
      const badge = badgeRef.current;
      if (!header || !badge) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      // bp-heading：文字與細線間距 0.5rem、細線長 6rem（globals.css）。
      // 兩條細線都取「尾端」（漸隱、離文字遠的那端），兩個尾端面對面，徽章放在它們正中間（使用者 2026-11-09）。
      const reach = 0.5 * rem + 6 * rem;
      const bounds = (el: Element, skip?: Element) => {
        const rects = [...el.children]
          .filter((c) => c !== skip && !(c as HTMLElement).classList.contains("sr-only"))
          .map((c) => c.getBoundingClientRect())
          .filter((r) => r.width > 0);
        return rects.length
          ? {
              left: Math.min(...rects.map((r) => r.left)),
              right: Math.max(...rects.map((r) => r.right)),
            }
          : null;
      };
      const own = bounds(header, badge);
      const latest = document.querySelector(`[data-latest-heading="${hit.side}"]`);
      const other = latest ? bounds(latest) : null;
      const box = header.getBoundingClientRect();
      let center: number;
      if (own && other)
        center =
          hit.side === "blue"
            ? (other.right + reach + (own.left - reach)) / 2
            : (own.right + reach + (other.left - reach)) / 2;
      else center = hit.side === "blue" ? box.left : box.right;
      badge.style.left = `${center - box.left}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [layout, hit]);
  useEffect(() => {
    if (result) hitStore.rememberResult(layout, result);
  }, [layout, result]);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const {
        draft: d,
        teams: t,
        unavailable: u,
        limit: n,
      } = JSON.parse(key) as {
        draft: RecognizedDraft;
        teams: typeof teams;
        unavailable: string[];
        limit: number;
      };
      fetch("/api/v1/draft/predict", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          blueTeamId: t.blue,
          redTeamId: t.red,
          ...d,
          unavailable: u,
          limit: n,
        }),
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
    }, 30); // 合併連續變動（讀轉播時一次更新好幾格），30ms 足夠且幾乎不覺得等（使用者 2026-11-09：BP 要更順）。
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, layout]);

  if (!result) return failed ? <p className="text-xs text-muted">預測暫時無法取得</p> : null;
  const { next, others, basis, model, phase } = result;
  // 剛選走的英雄留在原位變淡，等新預測到了再一次換上（使用者 2026-11-09：快速連續選角時名單先縮一次、
  // 再換一次，看起來卡一下）。全部選完時來源回 null，橫排留著上一筆，最後一隻也是變淡標示已選。
  const used = new Set([
    ...draft.blue.bans,
    ...draft.blue.picks,
    ...draft.red.bans,
    ...draft.red.picks,
  ]);
  // 尾選之後不會再有下一手的預測：被選走的不變暗（會像卡住，使用者 2026-11-09），改成白框標示「被選了」。
  const allDone =
    draft.blue.bans.length +
      draft.blue.picks.length +
      draft.red.bans.length +
      draft.red.picks.length >=
    20;
  const candidates = result.candidates.map((c) => ({
    ...c,
    taken: used.has(c.championId) && !allDone,
    chosen: used.has(c.championId) && allDone,
  }));
  // 名單是上一手的（新預測還沒到）：整排稍微變淡，表示更新中。
  const stepsDone =
    draft.blue.bans.length +
    draft.blue.picks.length +
    draft.red.bans.length +
    draft.red.picks.length;
  // 選完 20 手後名單停在最後一手，不是「更新中」（使用者 2026-11-09：換位時預測看起來卡住）。
  const stale = stepsDone < 20 && next.seq !== stepsDone + 1;
  const listClass = `transition-opacity duration-150 ${stale ? "opacity-60" : ""}`;
  const sideName = next.side === "blue" ? names.blue : names.red;
  const top = Math.max(...candidates.filter((c) => !c.taken).map((c) => c.probability), 0.0001);
  const linked = teams.blue && teams.red;
  // 已選走的英雄不再提示（新預測還沒到時也一樣）。
  const hints = (result.practice ?? []).filter((h) => !used.has(h.championId));

  // 奇招提示看哪一隊：選用＝這一手的隊伍，禁用＝對手。
  const practiceSide: "blue" | "red" =
    phase === "pick" ? next.side : next.side === "blue" ? "red" : "blue";
  const signature = (result.signature ?? []).filter((h) => !used.has(h.championId));
  const hintProps = {
    byId,
    phase,
    side: practiceSide,
    teamName: practiceSide === "blue" ? names.blue : names.red,
    big: bigHints && layout === "strip",
  };
  const header = (
    <p
      ref={headerRef}
      className={`relative text-muted ${layout === "column" ? "flex items-center gap-2" : "bp-heading bp-heading-center"}`}
    >
      {/* 說明放在標題懸停，不另放資訊圖示（使用者 2026-11-09）。 */}
      <Tip
        label={`${sideName} ${PHASE_LABELS[phase]}機率（第 ${next.seq} 手，模型估計，ADR-065）：前 ${candidates.length} 名以外合計 ${pct(others)}。同時考慮版本熱門、近期勝率、隊伍習慣、雙方選手英雄池、位置需求、對線克制、搭配已選、最強搭配、隊伍固定組合、回應對手，權重由歷史禁選擬合。${
          model.top5 !== null
            ? `2026-09 之後的比賽回測：實際結果落在前 5 名 ${Math.round(model.top5 * 100)}%。`
            : ""
        }版本取近 21 天 ${basis.games} 局。機率顏色：${probabilityLegend()}。${
          linked
            ? "雙方隊名已對到資料庫隊伍，使用目前名單與隊伍習慣。"
            : "隊名輸入隊伍代碼（例如 GEN、LYON）才會用到名單與隊伍習慣。"
        }`}
        mode="float"
        focusable
      >
        <span className="bp-label">Prediction</span>
      </Tip>
      {/* 這一手是誰的 Ban／Pick：隊名用陣營色。 */}
      <span className="flex items-center gap-1 text-xs tabular-nums">
        <span className={next.side === "blue" ? "text-blue-side" : "text-red-side"}>
          {sideName}
        </span>
        <span className="text-foreground/80">{phase === "pick" ? "Pick" : "Ban"}</span>
      </span>
      {/* 命中徽章浮在標題列上、不擠動文字（使用者 2026-11-09）：轉播橫排放在「最近一手」與「Prediction」兩個副標之間的細線上，
          哪一隊命中就在那一側；其他版面在標題右端。 */}
      {hit && (
        <span
          ref={badgeRef}
          data-hit-badge
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
            layout === "strip" ? "-translate-x-1/2" : "right-0"
          }`}
        >
          <HitBadge key={hit.at} hit={hit} champion={byId.get(hit.id)} />
        </span>
      )}
      {!linked && (
        <Tip
          mode="float"
          label="隊名沒有對到資料庫隊伍，只能看版本熱門，每一手的變化很小。上方隊名輸入隊伍代碼（例如 T1、BLG），就會用名單、英雄池與隊伍習慣。"
        >
          <span className="text-xs text-accent">Meta only · 輸入隊伍代碼</span>
        </Tip>
      )}
    </p>
  );
  if (layout === "column")
    return (
      <section aria-label="下一手機率" className="w-full space-y-2 text-sm">
        {header}
        <ol className={`space-y-1 ${listClass}`}>
          {candidates.map((c, i) => (
            <CandidateRow
              key={c.championId}
              c={c}
              rank={i + 1}
              champion={byId.get(c.championId)}
              ratio={c.probability / top}
              taken={c.taken}
              chosen={c.chosen}
              onPick={() => onPick?.(c.championId)}
            />
          ))}
        </ol>
        <SignatureHints {...hintProps} hints={signature} layout={layout} />
        <PracticeHints {...hintProps} hints={hints} layout={layout} />
      </section>
    );
  const items = candidates.map((c) => (
    <CandidateItem
      key={c.championId}
      c={c}
      champion={byId.get(c.championId)}
      ratio={c.probability / top}
      taken={c.taken}
      chosen={c.chosen}
      onPick={onPick && !c.taken ? () => onPick(c.championId) : undefined}
      big={layout === "strip"}
    />
  ));
  if (layout === "row")
    return (
      <section aria-label="下一手機率" className="space-y-3 text-sm">
        {header}
        {/* 每排 10 隻（候選 20 隻時兩排），窄視窗每排 5 隻；空間夠，間距放寬（使用者 2026-11-08）。 */}
        <ol className={`grid grid-cols-5 gap-x-2 gap-y-4 sm:grid-cols-10 ${listClass}`}>{items}</ol>
        <SignatureHints {...hintProps} hints={signature} layout={layout} />
        <PracticeHints {...hintProps} hints={hints} layout={layout} />
      </section>
    );
  // 標籤放上方、英雄置中：和兩側最近一手同一排時，上下線對齊，也不佔橫向空間（使用者 2026-11-07）。
  return (
    <section aria-label="下一手機率" className="space-y-3 text-sm">
      {header}
      {/* 一排平分寬度，放不下才兩排各 5 隻：和最近一手同列時中間只剩約 700px，換行會變成 8＋2。 */}
      <ol
        className={`grid grid-cols-5 items-start justify-items-center gap-x-2 gap-y-3 @min-[30rem]:grid-cols-10 ${listClass}`}
      >
        {items}
      </ol>
      <SignatureHints {...hintProps} hints={signature} layout={layout} />
      <PracticeHints {...hintProps} hints={hints} layout={layout} />
    </section>
  );
}

/** 直欄的一列：排名、圖示、名稱、比例條、機率（轉播模式）；候選換人時淡入。 */
function CandidateRow({
  c,
  rank,
  champion,
  ratio,
  taken = false,
  chosen = false,
  onPick,
}: {
  c: Candidate;
  rank: number;
  champion: PanelChampion | undefined;
  ratio: number;
  /** 已被選走（新預測還沒到）：原位變淡。 */
  taken?: boolean;
  /** 尾選之後被選走的：不變淡，加白框。 */
  chosen?: boolean;
  onPick: () => void;
}) {
  return (
    <li
      key={c.championId}
      className={`pred-reveal transition-opacity duration-200 ${taken ? "opacity-20 grayscale" : ""}`}
      style={{ "--i": rank } as React.CSSProperties}
    >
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
            <img
              src={champion.image}
              alt=""
              width={28}
              height={28}
              className={`size-7 rounded ${c.exclusive ? "pool-unique" : ""} ${chosen ? "ring-1 ring-white/70" : ""}`}
            />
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
  taken = false,
  chosen = false,
  onPick,
  big = false,
}: {
  c: Candidate;
  champion: PanelChampion | undefined;
  ratio: number;
  /** 已被選走（新預測還沒到）：原位變淡。 */
  taken?: boolean;
  /** 尾選之後被選走的：不變淡，加白框。 */
  chosen?: boolean;
  onPick?: () => void;
  /** 轉播模式的大橫排：圖示放大、附針對誰（每項都保留該行高度，對齊不跑版）。 */
  big?: boolean;
}) {
  const size = big ? 44 : 40;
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
          // 本賽事只有針對的這位選手用過：金框（使用者 2026-11-09，比照英雄池）。
          className={`rounded ${big ? "size-11" : "size-10"} ${c.exclusive ? "pool-unique" : ""} ${chosen ? "ring-1 ring-white/70" : ""}`}
        />
      ) : (
        <span className={`rounded bg-surface-raised ${big ? "size-11" : "size-10"}`} />
      )}
      {/* 與圖示多留一點距離（使用者 2026-11-12：選中的白框貼到比例條）。 */}
      <span className="mt-1 h-1 w-full rounded-full bg-surface-raised">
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
    <li
      key={c.championId}
      className={`pred-reveal w-full min-w-0 text-center transition-opacity duration-200 ${taken ? "opacity-20 grayscale" : ""}`}
    >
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
  return `${champion?.name ?? c.championId} ${pct(c.probability)}${c.targets.length > 0 ? `（${c.targets.join("、")}）` : c.player ? `（${c.player}）` : ""}${c.exclusive ? `；本賽事只有 ${c.exclusive} 用過` : ""}；${factors || "各因素接近平均"}`;
}

/**
 * 命中徽章（使用者 2026-11-09：預測命中要有一點小動畫）：彈出、陣營色光暈閃一次，約 2 秒後淡出。
 * 不擋住預測更新，名單照常換成下一手。
 */
function HitBadge({
  hit,
  champion,
}: {
  hit: { rank: number; p: number; side: "blue" | "red" };
  champion: PanelChampion | undefined;
}) {
  return (
    <span
      role="status"
      className={`pred-hit flex items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-xs tabular-nums ${hit.side === "blue" ? "pred-hit-blue text-blue-side" : "pred-hit-red text-red-side"}`}
    >
      {champion && (
        // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像
        <img src={champion.image} alt="" width={18} height={18} className="size-4.5 rounded-full" />
      )}
      <span className="font-semibold">Hit</span>
      {/* 名次用這隻英雄當時的預測機率顏色，與預測名單上的百分比一致；Hit 用陣營色標出是哪一隊。 */}
      <span className={`font-semibold ${probabilityTier(hit.p).text}`}>#{hit.rank}</span>
      <span className="sr-only">預測命中，名次 {hit.rank}</span>
    </span>
  );
}

const ROLE_ZH: Record<string, string> = {
  top: "上路",
  jungle: "打野",
  mid: "中路",
  bot: "下路",
  support: "輔助",
};
const monthDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** 提示列的一格。 */
interface HintItem {
  key: string;
  championId: string;
  /** 圖示外框（Tailwind 類別）；沒有為空字串。 */
  frame: string;
  /** 圖示下方的數字（場數或場數·勝率）。 */
  value: string;
  handle: string;
  tip: string;
}

/**
 * 提示列（ADR-286、290、294）：標題比照 Prediction（細線、英文主標，接陣營色隊名與副詞），
 * 下面一排 24px 英雄圖示，每格依序是數字與選手名。不計入上方機率；沒有內容時整列不顯示。
 */
function HintRow({
  label,
  suffix,
  tip,
  items,
  byId,
  side,
  teamName,
  layout,
  big = false,
}: {
  label: string;
  suffix: string;
  tip: string;
  items: readonly HintItem[];
  byId: ReadonlyMap<string, PanelChampion>;
  side: "blue" | "red";
  teamName: string;
  layout: Layout;
  big?: boolean;
}) {
  if (items.length === 0) return null;
  // 大版比照上方預測：44px 圖示、數字 11px、每格最寬 64px。
  const icon = big ? "size-11" : "size-6";
  return (
    // 副標和圖示之間多留一點（使用者 2026-11-09）。
    <div className="space-y-3">
      <p
        className={`text-muted ${layout === "column" ? "flex items-center gap-2" : "bp-heading bp-heading-center"}`}
      >
        <Tip mode="float" focusable label={tip}>
          <span className="bp-label">{label}</span>
        </Tip>
        <span className="flex items-center gap-1 text-xs">
          <span className={side === "blue" ? "text-blue-side" : "text-red-side"}>{teamName}</span>
          <span className="text-foreground/80">{suffix}</span>
        </span>
      </p>
      <div
        // 間距拉寬、每格固定寬，下面放選手名（使用者 2026-11-09：比照上方預測）。
        className={`flex flex-wrap items-start ${big ? "gap-x-6 gap-y-3" : "gap-x-4 gap-y-2"} text-[10px] text-muted ${layout === "column" ? "" : "justify-center"}`}
      >
        {items.map((h) => {
          const c = byId.get(h.championId);
          return (
            <Tip key={h.key} mode="float" label={`${c?.name ?? h.championId}：${h.tip}`}>
              <span className={`flex flex-col items-center gap-0.5 ${big ? "w-16" : "w-12"}`}>
                {c ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示
                  <img
                    src={c.image}
                    alt=""
                    width={big ? 44 : 24}
                    height={big ? 44 : 24}
                    className={`${icon} rounded ${h.frame}`}
                  />
                ) : (
                  <span className={`block ${icon} rounded bg-surface-raised ${h.frame}`} />
                )}
                <span className={`tabular-nums ${big ? "text-[11px]" : ""}`}>{h.value}</span>
                <span className="w-full truncate text-center tracking-wide text-muted/80">
                  {h.handle}
                </span>
              </span>
            </Tip>
          );
        })}
      </div>
    </div>
  );
}

type HintRowProps = {
  byId: ReadonlyMap<string, PanelChampion>;
  phase: NextPrediction["phase"];
  side: "blue" | "red";
  teamName: string;
  layout: Layout;
  big?: boolean;
};

const whoOf = (phase: NextPrediction["phase"]) =>
  phase === "pick" ? "這一隊還沒選的位置" : "對手還沒選的位置";

/**
 * 奇招提示（ADR-286、294）：選手開賽前 14 天在本位置單排練、近 3 年職業賽幾乎沒用過（不到 3 場）的英雄。
 * 金框＝本屆賽事沒人用過；細綠框＝本屆同一路別人才剛拿出這隻冷門英雄打贏（可能是跟著學）。
 */
function PracticeHints({ hints, ...rest }: HintRowProps & { hints: readonly PracticeHint[] }) {
  const items = hints.map((h): HintItem => {
    const role = ROLE_ZH[h.role] ?? h.role;
    const follow = h.follow
      ? `；本屆 ${h.follow.handle} ${monthDay(h.follow.at)} 剛在${role}拿這隻冷門英雄打贏，可能是跟著學`
      : "";
    return {
      key: `${h.playerId}-${h.championId}`,
      championId: h.championId,
      // 金框優先；24px 圖示上 1px 實色框顯得粗，改 60% 透明（ADR-293）。
      frame: h.unseen ? "ring-1 ring-accent/60" : h.follow ? "ring-1 ring-win/60" : "",
      value: `${h.games}G`,
      handle: h.handle,
      tip: `${h.handle}（${role}）近 14 天本位置單排 ${h.games} 場，最後 ${monthDay(h.lastAt)}；近 3 年職業賽幾乎沒用過${follow}${h.unseen ? "；本屆賽事所有隊伍都沒用過，全新奇招" : ""}`,
    };
  });
  return (
    <HintRow
      {...rest}
      label="Soloq"
      suffix="Practice"
      items={items}
      tip={`新招提示：${whoOf(rest.phase)}選手開賽前 14 天在本位置單排練過、近 3 年職業賽幾乎沒用過的英雄（補位場次不算、至少 2 場），依場數排序、每人最多 3 隻。金框＝本屆賽事所有隊伍都沒用過（全新奇招）；細綠框＝本屆同一路別人才剛拿出這隻冷門英雄打贏（可能是跟著學）。不計入上方機率。`}
    />
  );
}

/**
 * 不在版本的絕活（使用者 2026-11-09，ADR-294）：生涯拿手、本屆幾乎沒人選、近期還拿出來過且勝率好。
 * 數字是近 3 年同位置場數·勝率；單排近期也在練的排前面並在說明註明。
 */
function SignatureHints({ hints, ...rest }: HintRowProps & { hints: readonly SignatureHint[] }) {
  const items = hints.map((h): HintItem => {
    const role = ROLE_ZH[h.role] ?? h.role;
    const wr = Math.round((h.wins / h.games) * 100);
    const event = h.last.competition ? `${h.last.competition.replace("|", " ")} ` : "";
    const result = h.last.won === null ? "" : h.last.won ? "贏" : "輸";
    return {
      key: `${h.playerId}-${h.championId}`,
      championId: h.championId,
      frame: "",
      value: `${h.games}G ${wr}%`,
      handle: h.handle,
      tip: `${h.handle}（${role}）近 3 年職業賽 ${h.games} 場、勝率 ${wr}%，佔他這個位置 ${Math.round(h.share * 100)}%；最近一次 ${event}${monthDay(h.last.at)}${result ? ` ${result}` : ""}；本屆${role}${h.othersInEvent === 0 ? "還沒人選過" : `只有別人選過 ${h.othersInEvent} 次`}${h.soloq > 0 ? `；近 14 天單排也練了 ${h.soloq} 場` : ""}`,
    };
  });
  return (
    <HintRow
      {...rest}
      label="Signature"
      suffix="Pocket"
      items={items}
      tip={`絕活提示：${whoOf(rest.phase)}選手不在版本裡的拿手英雄——近 3 年同位置至少 8 場、勝率至少 55%、270 天內用過，但本屆同一路幾乎沒人選（別人選過不超過 1 次、他自己本屆還沒拿出來）。看到他就可能想到他會拿。單排近期也在練的排前面。不計入上方機率。`}
    />
  );
}
