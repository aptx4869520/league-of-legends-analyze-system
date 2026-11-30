"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { RoleIcon } from "@/features/common/viz";
import { Layers } from "@/features/common/icons";
import { Presence } from "@/features/common/presence";
import { InfoTip, NoteTip } from "@/features/common/tip";
import type { CompRoles } from "@/lib/draft/comp-forecast";
import { ROLES } from "@/lib/draft/next-pick";
import { probabilityTier } from "@/lib/draft/probability-tier";
import type { TeamCompForecast } from "@/server/services/draft/comp-forecast";
import { COMPS_SLOT_ID, compsSideSlotId } from "./comps-slot";
import type { PanelChampion } from "./next-pick-panel";
import type { RecognizedDraft } from "./screen-draft-reader";

type Side = "blue" | "red";

interface Row {
  key: string;
  roles: CompRoles;
  probability: number;
  /** 選完才出現、之前沒被預測到的實際陣容：沒有賽前機率可留。 */
  unpredicted?: boolean;
  /** 不可能了，正在抽掉。 */
  out?: boolean;
  /** 新補上來的（第一批不算）。 */
  entering?: boolean;
  /** 第一批：背景浮現後，每列從清單底部一路跑上去停在自己的位置，第 1 名先到（使用者 2026-11-09，ADR-265）。 */
  first?: boolean;
}

interface Result {
  blue: TeamCompForecast;
  red: TeamCompForecast;
  model: { version: string; trained: boolean; nextInShown: number | null };
}

/** 抽掉的動畫時間，和 globals.css 的 comp-row-out 一致。 */
const OUT_MS = 620;
/**
 * 陣容預測的瀏覽器端快取（LIVE 提速，使用者 2026-11-09）：面板會被搬到右欄而重新掛載，
 * 同一組請求內容 60 秒內直接用上一筆，不重抓。
 */
const COMP_CACHE_MS = 60_000;
const compCache = new Map<string, { at: number; data: Result | null }>();
const pct = (v: number) => (v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);

/** 新一輪的結果套到畫面：留下的不動，不在裡面的標成抽掉，新的接在後面。 */
function merge(forecast: TeamCompForecast, rows: readonly Row[]): Row[] {
  const { comps } = forecast;
  // 五隻選完：伺服器只回實際陣容，機率只剩位置分配、沒有意義。留下選完前這組的機率，
  // 看得出系統事先給它幾成（使用者 2026-11-10：最後的組合留下機率）。
  const done = forecast.locked.length >= 5;
  // 上一輪抽到一半的直接拿掉：連續選角時計時器會被取消，不清掉會殘留。
  const current = rows.filter((r) => !r.out);
  const seen = new Set(current.map((r) => r.key));
  const first = rows.length === 0;
  const byKey = new Map(comps.map((c) => [c.key, c]));
  return [
    ...current.map((r) => {
      const now = byKey.get(r.key);
      if (!now) return { ...r, out: true };
      return done ? r : { ...r, probability: now.probability };
    }),
    ...comps
      .filter((c) => !seen.has(c.key))
      .map((c) => ({ ...c, entering: !first, first, unpredicted: done })),
  ];
}

interface PanelProps {
  /** 預測名單退場了：Comps 一起慢慢退場（使用者 2026-11-08）。沒傳就留到下一局。 */
  ended?: boolean;
  draft: RecognizedDraft;
  teams: { blue: string | null; red: string | null };
  names: { blue: string; red: string };
  byId: ReadonlyMap<string, PanelChampion>;
  unavailable: readonly string[];
}

// 插槽可能比面板晚出現（讀轉播的「最近一手」要等分析回來），所以每 0.5 秒再找一次；getElementById 很便宜。
const subscribeSlot = (notify: () => void) => {
  const id = window.requestAnimationFrame(notify);
  const timer = window.setInterval(notify, 500);
  return () => {
    window.cancelAnimationFrame(id);
    window.clearInterval(timer);
  };
};
const findSlot = (id: string) => () => document.getElementById(id);

/** 頁面有側欄位置就放進去、每隊五組；沒有（BP 頁、系列賽頁）就留在原地、每隊三組。 */
export function CompForecastSlot(props: PanelProps) {
  const slot = useSyncExternalStore(subscribeSlot, findSlot(COMPS_SLOT_ID), () => null);
  const blue = useSyncExternalStore(subscribeSlot, findSlot(compsSideSlotId("blue")), () => null);
  const red = useSyncExternalStore(subscribeSlot, findSlot(compsSideSlotId("red")), () => null);
  // LIVE 右欄優先（使用者之前定的位置）；BP 頁雙方各放到自己那一側的下方（ADR-296）。
  if (slot) return createPortal(<CompForecastPanel {...props} limit={5} side />, slot);
  if (blue && red)
    return <CompForecastPanel {...props} limit={5} side={false} split={{ blue, red }} />;
  // 都沒有：中欄夠寬，每隊也列 5 組（使用者 2026-11-08：空間足夠，舒展一點）。
  return <CompForecastPanel {...props} limit={5} side={false} />;
}

/**
 * 陣容預測：雙方各選一隻後，列出每隊幾組可能的完整陣容。新選的英雄不在某組裡，那組就不可能了：
 * 抽掉、下面往上遞補、下一名補上，維持組數。機率是在模型的候選範圍內的佔比。
 * 只是給人看的走向，不算進預測命中率（TOP-5 HIT 只看下一手預測）。
 */
function CompForecastPanel({
  draft,
  teams,
  names,
  byId,
  unavailable,
  limit,
  side: sidebar,
  ended = false,
  split,
}: PanelProps & {
  limit: number;
  side: boolean;
  /** 雙方各自的位置：拆開放到兩側（ADR-296）。 */
  split?: Record<Side, HTMLElement>;
}) {
  const [rows, setRows] = useState<Record<Side, Row[]>>({ blue: [], red: [] });
  const [result, setResult] = useState<Result | null>(null);
  const shown = useRef(rows);
  useEffect(() => {
    shown.current = rows;
  }, [rows]);
  const key = JSON.stringify({ draft, teams, unavailable });

  useEffect(() => {
    const ctrl = new AbortController();
    const {
      draft: d,
      teams: t,
      unavailable: u,
    } = JSON.parse(key) as { draft: RecognizedDraft; teams: typeof teams; unavailable: string[] };
    const live = (side: Side) => shown.current[side].filter((r) => !r.out).map((r) => r.roles);
    let removal: number | undefined;
    const timer = window.setTimeout(() => {
      const body = JSON.stringify({
        blueTeamId: t.blue,
        redTeamId: t.red,
        blue: d.blue,
        red: d.red,
        limit,
        unavailable: u,
        keep: { blue: live("blue"), red: live("red") },
      });
      const hit = compCache.get(body);
      (hit && Date.now() - hit.at < COMP_CACHE_MS
        ? Promise.resolve({ data: hit.data })
        : fetch("/api/v1/draft/comps", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
            signal: ctrl.signal,
          })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
            .then((j: { data: Result | null }) => {
              compCache.set(body, { at: Date.now(), data: j.data });
              return j;
            })
      )
        .then((j: { data: Result | null }) => {
          if (ctrl.signal.aborted) return;
          setResult(j.data);
          if (!j.data) {
            setRows({ blue: [], red: [] });
            return;
          }
          const data = j.data;
          setRows((prev) => ({
            blue: merge(data.blue, prev.blue),
            red: merge(data.red, prev.red),
          }));
          removal = window.setTimeout(() => {
            setRows((prev) => ({
              blue: prev.blue.filter((r) => !r.out),
              red: prev.red.filter((r) => !r.out),
            }));
          }, OUT_MS);
        })
        .catch(() => {
          // 連不上就留著上一筆，下一手再試（AGENTS 第 10 條）。
        });
    }, 30); // 合併連續變動（讀轉播時一次更新好幾格），30ms 足夠且幾乎不覺得等（使用者 2026-11-09：BP 要更順）。
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(removal);
      ctrl.abort();
    };
  }, [key, limit]);

  // 出現與退場都有過渡（使用者 2026-11-08）：選完或換局時收起，不是直接消失。
  // 一方選了第一隻就先出現那一隊（使用者 2026-11-08），另一隊選了才進場。
  // 選完不馬上退：留下實際陣容那一組，跟著預測名單一起慢慢退場（使用者 2026-11-08）。
  const visible = !!result && (rows.blue.length > 0 || rows.red.length > 0) && !ended;
  if (split)
    return (
      <>
        {(["blue", "red"] as const).map((side) =>
          createPortal(
            <Presence show={visible && rows[side].length > 0} exitMs={900}>
              {result && visible && sideBody(result, side)}
            </Presence>,
            split[side],
            side,
          ),
        )}
      </>
    );
  return (
    <Presence show={visible} exitMs={900}>
      {result && visible && body(result)}
    </Presence>
  );

  function body(result: Result) {
    return inlineBody(result);
  }

  function tipOf(result: Result) {
    return `依選手英雄池、隊伍習慣、版本與搭配排出的 ${limit} 組可能陣容。選的英雄不在某組裡，那組就抽掉，由下一名補上。百分比是在模型候選範圍內的佔比，不是實際猜中率。不算進預測命中率。${
      result.model.nextInShown !== null
        ? `回測：下一手落在 ${limit} 組內 ${Math.round(result.model.nextInShown * 100)}%。`
        : ""
    }`;
  }

  /** 拆到兩側時的一隊：標題比照「最近一手」（藍左紅右），內容用側欄的緊湊版（機率在前、頭像隨欄寬）。 */
  function sideBody(result: Result, side: Side) {
    const tip = tipOf(result);
    return (
      <section aria-label={`${names[side]} 陣容預測`} className="comps-bg-in mt-6">
        <p className={`bp-heading mb-3 ${side === "red" ? "bp-heading-end" : ""}`}>
          <span className="bp-label">Comps</span>
          <span className="section-sub">陣容預測</span>
          {result.model.trained ? (
            <InfoTip label={tip} />
          ) : (
            <NoteTip label={`權重還沒訓練，目前是手填的初始值，排名僅供看畫面。${tip}`} />
          )}
        </p>
        <TeamComps
          side={side}
          name={names[side]}
          rows={rows[side]}
          locked={result[side].locked}
          byId={byId}
          stacked
          hideName
          pctEnd={side === "blue"}
        />
      </section>
    );
  }

  function inlineBody(result: Result) {
    const tip = tipOf(result);
    const note = result.model.trained ? (
      <InfoTip label={tip} />
    ) : (
      <NoteTip label={`權重還沒訓練，目前是手填的初始值，排名僅供看畫面。${tip}`} />
    );
    if (sidebar)
      return (
        <section aria-label="陣容預測">
          <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
            <Layers size={14} aria-hidden="true" className="shrink-0" />
            Comps<span className="section-sub">陣容預測</span>
            {note}
          </h2>
          <div className="comps-bg-in space-y-5 rounded-xl bg-surface p-4">
            {(["blue", "red"] as const).map((side) => (
              <Presence key={side} show={rows[side].length > 0}>
                <TeamComps
                  key={side}
                  side={side}
                  name={names[side]}
                  rows={rows[side]}
                  locked={result[side].locked}
                  byId={byId}
                  stacked
                />
              </Presence>
            ))}
          </div>
        </section>
      );
    return (
      <section aria-label="陣容預測" className="space-y-2 text-sm">
        <p className="bp-heading bp-heading-center text-muted">
          <span className="bp-label">Comps</span>
          {note}
        </p>
        <div className="comps-bg-in grid gap-x-8 gap-y-4 md:grid-cols-2">
          {(["blue", "red"] as const).map((side) => (
            <Presence key={side} show={rows[side].length > 0}>
              <TeamComps
                key={side}
                side={side}
                name={names[side]}
                rows={rows[side]}
                locked={result[side].locked}
                byId={byId}
              />
            </Presence>
          ))}
        </div>
      </section>
    );
  }
}

function TeamComps({
  side,
  name,
  rows,
  locked,
  byId,
  stacked = false,
  hideName = false,
  pctEnd = false,
}: {
  side: Side;
  name: string;
  rows: readonly Row[];
  locked: readonly string[];
  byId: ReadonlyMap<string, PanelChampion>;
  /** 側欄上下排：不鏡像，標隊名。 */
  stacked?: boolean;
  /** 拆到兩側時標題已經在那一隊那邊，不再寫隊名（ADR-296）。 */
  hideName?: boolean;
  /** 緊湊版機率放在最後：藍方在左側時機率靠中線（使用者 2026-11-10：機率都靠內）。 */
  pctEnd?: boolean;
}) {
  const mirror = side === "red" && !stacked;
  // 側欄：機率放每列最前面，五組本來就依機率排，先看到有多可能再看陣容（使用者 2026-11-08）。
  const pctFirst = (mirror || stacked) && !pctEnd;
  // 雙方鏡像：紅方路線反向排，機率靠中線。
  const order = mirror ? [...ROLES].reverse() : ROLES;
  // 側欄：五格與機率平分寬度，不用固定尺寸，否則會撐寬右欄、把主欄擠窄（使用者 2026-11-08）。
  // 拆到兩側時每格最寬 36px、整組靠外側（使用者 2026-11-10：選完後最近一手變寬，平分寬度把頭像拉得很開）。
  // Tailwind 只認完整的類別字串，不能用變數拼。
  const cols = hideName
    ? pctEnd
      ? "grid-cols-[repeat(5,minmax(0,2.25rem))_2.25rem]"
      : "grid-cols-[2.25rem_repeat(5,minmax(0,2.25rem))]"
    : pctEnd
      ? "grid-cols-[repeat(5,minmax(0,1fr))_2.25rem]"
      : "grid-cols-[2.25rem_repeat(5,minmax(0,1fr))]";
  const fit = hideName ? (side === "red" ? "justify-end" : "justify-start") : "";
  const line = stacked
    ? `grid ${cols} items-center gap-x-4 ${fit}`
    : // 雙方往中線靠（使用者 2026-11-10：原本貼兩側，中間空了一半寬）：藍方靠右、紅方靠左，機率貼著中線。
      `flex items-center gap-3 ${mirror ? "" : "justify-end"}`;
  // 機率一律貼著英雄那一側（藍方靠左、紅方靠右），左右才對稱（使用者 2026-11-08）。
  // 手動模式再往中線推一點、字級跟 40px 頭像成比例（14px）；側欄維持原尺寸。
  const pctColumn = (content: React.ReactNode) => (
    <span
      className={`shrink-0 tabular-nums ${
        stacked
          ? `w-8 text-[11px] ${pctEnd ? "text-right" : "text-left"}`
          : `w-12 text-sm ${mirror ? "mr-4 text-right" : "ml-4 text-left"}`
      }`}
    >
      {content}
    </span>
  );
  return (
    <div aria-label={`${name} 陣容預測`} className="space-y-1">
      {stacked && !hideName && (
        <p
          className={`text-xs font-semibold ${side === "blue" ? "text-[var(--blue-side)]" : "text-[var(--red-side)]"}`}
        >
          {name}
        </p>
      )}
      {/* 路線圖示與英雄之間多留一點空間（使用者 2026-11-08）。 */}
      <div className={`${line} ${stacked ? "mb-2.5" : "mb-3.5"}`} aria-hidden="true">
        {pctFirst && pctColumn(null)}
        {order.map((role) => (
          <span key={role} className={`flex justify-center text-muted ${stacked ? "" : "w-10"}`}>
            <RoleIcon role={role} size={14} />
          </span>
        ))}
        {!pctFirst && pctColumn(null)}
      </div>
      <ol>
        {rows.map((row, k) => (
          <li
            key={row.key}
            className={`comp-row ${row.out ? "comp-row-out" : row.entering ? "comp-row-in" : row.first ? "comp-row-rise" : ""}`}
            style={
              {
                "--comp-out": mirror ? "1.5rem" : "-1.5rem",
                "--k": k,
                "--n": rows.length,
              } as React.CSSProperties
            }
          >
            <div>
              <div className={`${line} pb-2`}>
                {pctFirst &&
                  pctColumn(row.unpredicted ? null : <ProbabilityText value={row.probability} />)}
                {order.map((role) => (
                  <CompCell
                    key={role}
                    champion={byId.get(row.roles[role])}
                    id={row.roles[role]}
                    locked={locked.includes(row.roles[role])}
                    side={side}
                    fluid={stacked}
                  />
                ))}
                {!pctFirst &&
                  pctColumn(row.unpredicted ? null : <ProbabilityText value={row.probability} />)}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ProbabilityText({ value }: { value: number }) {
  return <span className={probabilityTier(value).text}>{pct(value)}</span>;
}

function CompCell({
  champion,
  id,
  locked,
  side,
  fluid = false,
}: {
  champion: PanelChampion | undefined;
  id: string;
  locked: boolean;
  side: Side;
  /** 跟著格子寬度縮放（側欄）。 */
  fluid?: boolean;
}) {
  const box = fluid ? "aspect-square w-full max-w-9" : "size-10";
  // 已選的外框畫在頭像上方的內側（使用者 2026-11-08：外框在格子外會被裁掉一邊）。
  const frame = locked ? (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 rounded ring-1 ring-inset ${side === "blue" ? "ring-[var(--blue-side)]" : "ring-[var(--red-side)]"}`}
    />
  ) : null;
  if (!champion)
    return (
      <span title={id} className={`${box} relative shrink-0 rounded bg-surface-raised`}>
        {frame}
      </span>
    );
  return (
    <span className={`${box} relative block shrink-0`}>
      <ChampionHover src={champion.image} delay={300}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
        <img
          src={champion.image}
          alt={champion.name}
          width={36}
          height={36}
          loading="lazy"
          decoding="async"
          className={`absolute inset-0 block size-full rounded object-cover transition-opacity duration-300 ${locked ? "" : "opacity-70"}`}
        />
      </ChampionHover>
      {frame}
    </span>
  );
}
