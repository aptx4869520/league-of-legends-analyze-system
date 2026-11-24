"use client";

import { useEffect, useState } from "react";
import { Tip, SubTip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import type { PoolPlayer } from "@/server/services/draft/draft-predictor";

interface PanelChampion {
  id: string;
  name: string;
  image: string;
}

type Pools = { blue: PoolPlayer[]; red: PoolPlayer[] };

/**
 * 英雄池的瀏覽器端快取（LIVE 提速，使用者 2026-11-09）：面板重新掛載（BP 區換位置、退場再進場）時，
 * 同一組隊伍 60 秒內直接用上一筆，不重抓、也不用等。
 */
const POOL_CACHE_MS = 60_000;
const poolCache = new Map<string, { at: number; data: Pools }>();

/**
 * 雙方選手英雄池（使用者 2026-11-06，參考別人的 BP 模擬）：每位先發一列，英雄依近半年比賽場數排序，
 * 左下角是場數；金框＝雙方十位選手中只有他用過（禁了只影響他）；招牌＝陣營色慢速呼吸光、常用＝陣營色細框；
 * 常用又只有他用過＝左上金、右下陣營色（使用者 2026-11-07）。
 * 本局已禁選或 Fearless 已用的英雄變暗。
 * 隊名對到資料庫隊伍才有資料；點英雄＝填入目前的格子。
 */
/** 圖示最大尺寸：放大到能用滿空間，但不到 56px，否則 10 列會太高（使用者 2026-11-07）。 */
const POOL_CELL_MAX = "2.75rem";

export function PoolPanel({
  teams,
  names,
  byId,
  used,
  onPick,
}: {
  teams: { blue: string | null; red: string | null };
  names: { blue: string; red: string };
  byId: ReadonlyMap<string, PanelChampion>;
  /** 本局已禁選與 Fearless 已用的英雄。 */
  used: ReadonlySet<string>;
  onPick: (championId: string) => void;
}) {
  const [pools, setPools] = useState<{ key: string; data: Pools } | null>(null);
  const key = `${teams.blue ?? ""}|${teams.red ?? ""}`;

  useEffect(() => {
    if (!teams.blue && !teams.red) return;
    const hit = poolCache.get(key);
    if (hit && Date.now() - hit.at < POOL_CACHE_MS) return;
    const ctrl = new AbortController();
    const q = new URLSearchParams();
    if (teams.blue) q.set("blue", teams.blue);
    if (teams.red) q.set("red", teams.red);
    fetch(`/api/v1/draft/pools?${q}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { data: Pools }) => {
        poolCache.set(key, { at: Date.now(), data: j.data });
        setPools({ key, data: j.data });
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [key, teams.blue, teams.red]);

  if (!teams.blue && !teams.red) return null;
  const data = pools?.key === key ? pools.data : (poolCache.get(key)?.data ?? null);
  if (!data || (data.blue.length === 0 && data.red.length === 0)) return null;

  // 不換行（使用者 2026-11-06：超出一行很亂）：名稱欄、圖示、間距一起依英雄數量自適應，由英雄最多的選手決定。
  // 英雄少：名稱欄 96px、圖示 44px、間距 4px；英雄多：一起縮小，同一欄上下對齊，兩隊也一致。
  // 每列維持靠左：第一格是最常用的英雄，起點一致才能上下比較（使用者 2026-11-07）；放大後有剩就整塊置中。
  // 手機太窄時圖示停在 24px，改左右捲動；桌面不設下限，否則窄一點的視窗會超出欄位。
  const players = [...data.blue, ...data.red];
  const most = Math.max(...players.map((p) => p.champions.length));
  const longest = Math.max(...players.map((p) => p.handle.length));
  // 名稱欄最窄到放得下最長的名字（路線圖示 14px＋間距 6px＋字寬，多留 1 個字），不截斷名字。
  const nameFit = `calc(${longest + 1}ch + 1.25rem)`;
  // 圖示全部用最大尺寸時還剩多少：剩得多就維持 96px。
  const nameRoom = `calc(100cqw - 0.75rem - ${most} * ${POOL_CELL_MAX} - ${most - 1} * 0.25rem)`;
  const nameWidth = `max(${nameFit}, min(6rem, ${nameRoom}))`;
  const gap = `clamp(2px, calc(100cqw / ${most} * 0.08), 4px)`;
  const fit = `min(${POOL_CELL_MAX}, calc((100cqw - ${most - 1} * var(--pool-gap)) / ${most}))`;

  // 整塊最寬就是「名稱欄＋間距＋全部圖示」，再寬的部分留白，由 mx-auto 平分到兩側。
  const blockMax = `calc(6rem + 0.75rem + ${most} * ${POOL_CELL_MAX} + ${most - 1} * 0.25rem)`;

  const team = (side: "blue" | "red") =>
    data[side].length > 0 && (
      <div className="mx-auto w-full space-y-1.5" style={{ maxWidth: blockMax }}>
        <p
          className={`text-sm font-bold tracking-[0.12em] uppercase ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
        >
          {names[side]}
        </p>
        <ul className="space-y-1 [container-type:inline-size]">
          {data[side].map((p) => (
            <li key={p.playerId} className="flex items-center gap-3">
              <span
                className="flex shrink-0 items-center gap-1.5 text-xs font-medium tracking-wide"
                style={{ width: nameWidth }}
              >
                <RoleIcon role={p.role} size={14} />
                <span className="truncate">{p.handle}</span>
              </span>
              {/* 容器放外層：元素自己的 gap 量不到自己的寬度，要由子元素 ul 使用。 */}
              <div
                className="min-w-0 flex-1 [--pool-cell:var(--pool-fit)] [container-type:inline-size] max-md:overflow-x-auto max-md:[--pool-cell:max(1.5rem,var(--pool-fit))]"
                style={{ "--pool-fit": fit, "--pool-gap": gap } as React.CSSProperties}
              >
                <ul className="flex" style={{ gap: "var(--pool-gap)" }}>
                  {p.champions.map((c) => (
                    <PoolChampion
                      key={c.championId}
                      c={c}
                      champion={byId.get(c.championId)}
                      used={used.has(c.championId)}
                      side={side}
                      handle={p.handle}
                      onPick={() => onPick(c.championId)}
                    />
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section aria-label="雙方英雄池" className="space-y-4">
      <p className="bp-heading">
        <span className="bp-label">Champion Pools</span>
        <SubTip label="雙方目前先發近半年的比賽英雄，依場數排序；左下角數字＝比賽場數。金框＝雙方選手中只有他用過（禁了只影響他，不會順便幫對手省一個選擇）。發光呼吸＝他的招牌英雄；藍或紅細框＝常用且勝率不低於 50%、也不低於他自己的平均；左上金、右下藍紅＝常用又只有他用過。標準同即時對位的 Signature、Main，看近一年。本局已禁選或 Fearless 已用的英雄變暗。點英雄可填入目前的格子。">
          英雄池
        </SubTip>
      </p>
      {/* 兩隊之間拉開（使用者 2026-11-06），一眼分得出是另一隊。 */}
      <div className="space-y-8">
        {team("blue")}
        {team("red")}
      </div>
    </section>
  );
}

function PoolChampion({
  c,
  champion,
  used,
  side,
  handle,
  onPick,
}: {
  c: PoolPlayer["champions"][number];
  champion: PanelChampion | undefined;
  used: boolean;
  side: "blue" | "red";
  handle: string;
  onPick: () => void;
}) {
  const name = champion?.name ?? c.championId;
  const frame =
    c.mastery === "Signature"
      ? "pool-signature"
      : c.mastery === "Main"
        ? c.unique
          ? "pool-main-unique"
          : "pool-main"
        : c.unique
          ? "pool-unique"
          : "";
  return (
    <li className="shrink-0">
      <Tip
        mode="float"
        label={`${name}：${handle} 近半年 ${c.games} 場 ${c.wins} 勝${c.mastery ? `，${c.mastery === "Signature" ? "招牌" : "常用"}` : ""}${c.unique ? "（雙方只有他用過）" : ""}`}
      >
        <button
          type="button"
          onClick={onPick}
          disabled={used}
          aria-label={`${name}（${c.games} 場）`}
          style={{ width: "var(--pool-cell)", height: "var(--pool-cell)" }}
          className={`relative block overflow-hidden rounded ${used ? "opacity-25 grayscale" : "hover-glow"} ${frame} ${side === "blue" ? "pool-blue" : "pool-red"}`}
        >
          {champion ? (
            // 英雄池在第一屏以下、一次近兩百張：捲到附近才載（LIVE 提速，使用者 2026-11-09）。
            // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示
            <img
              src={champion.image}
              alt=""
              width={36}
              height={36}
              loading="lazy"
              decoding="async"
              className="size-full"
            />
          ) : (
            <span className="block size-full bg-surface-raised" />
          )}
          <span className="absolute bottom-0 left-0 rounded-tr bg-black/70 px-0.5 text-[9px] leading-tight tabular-nums">
            {c.games}
          </span>
        </button>
      </Tip>
    </li>
  );
}
