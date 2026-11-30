"use client";

import { useState } from "react";
import {
  attackSpeedAtLevel,
  MAX_LEVEL,
  NORMAL_MAX_LEVEL,
  statAtLevel,
} from "@/lib/catalog/champion-wiki";
import {
  Droplet,
  Footprints,
  Heart,
  HeartPulse,
  Shield,
  ShieldPlus,
  Sword,
  Zap,
  type LucideIcon,
  Ruler,
} from "@/features/common/icons";
import { Tip, InfoTip } from "@/features/common/tip";
import { MiniBar } from "@/features/common/viz";

interface Row {
  key: string;
  growth?: string;
  label: string;
  /** 英文縮寫（玩家通用寫法，顯示在圖示旁；使用者 2026-11-05：只有圖示不直覺）。 */
  abbr: string;
  icon: LucideIcon;
  decimals: number;
  /** 攻速成長是百分比。 */
  percentGrowth?: boolean;
}

const ROWS: Row[] = [
  { key: "hp", growth: "hpperlevel", label: "生命", abbr: "HP", icon: Heart, decimals: 0 },
  { key: "mp", growth: "mpperlevel", label: "魔力", abbr: "MP", icon: Droplet, decimals: 0 },
  {
    key: "attackdamage",
    growth: "attackdamageperlevel",
    label: "攻擊力",
    abbr: "AD",
    icon: Sword,
    decimals: 0,
  },
  {
    key: "attackspeed",
    growth: "attackspeedperlevel",
    label: "攻擊速度",
    abbr: "AS",
    icon: Zap,
    decimals: 3,
    percentGrowth: true,
  },
  {
    key: "armor",
    growth: "armorperlevel",
    label: "物理防禦",
    abbr: "AR",
    icon: Shield,
    decimals: 1,
  },
  {
    key: "spellblock",
    growth: "spellblockperlevel",
    label: "魔法防禦",
    abbr: "MR",
    icon: ShieldPlus,
    decimals: 1,
  },
  {
    key: "hpregen",
    growth: "hpregenperlevel",
    label: "生命回復",
    abbr: "HP5",
    icon: HeartPulse,
    decimals: 1,
  },
  {
    key: "mpregen",
    growth: "mpregenperlevel",
    label: "魔力回復",
    abbr: "MP5",
    icon: Droplet,
    decimals: 1,
  },
  { key: "movespeed", label: "移動速度", abbr: "MS", icon: Footprints, decimals: 0 },
  { key: "attackrange", label: "攻擊距離", abbr: "RNG", icon: Ruler, decimals: 0 },
];

function valueAt(stats: Record<string, number>, row: Row, level: number): number {
  const base = stats[row.key] ?? 0;
  const growth = row.growth ? (stats[row.growth] ?? 0) : 0;
  return row.percentGrowth
    ? attackSpeedAtLevel(base, growth, level)
    : statAtLevel(base, growth, level);
}

/** 固定刻度：全英雄 1 級最低值到 MAX_LEVEL（20）級最高值（成長為正，所以兩端分別出現在 1 級與最高級）。 */
function scaleOf(peers: Array<Record<string, number>>, row: Row) {
  const lo = peers.map((p) => valueAt(p, row, 1)).filter((v) => v > 0);
  const hi = peers.map((p) => valueAt(p, row, MAX_LEVEL)).filter((v) => v > 0);
  return { min: Math.min(...lo), max: Math.max(...hi) };
}

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * 基礎屬性（參考 LoL Wiki 英雄頁）：等級滑桿 1–20（19–20 級需上路角色任務），數值依 Riot 成長公式計算；
 * 比例條為固定刻度（使用者 2026-11-05 選 C）：左端＝全英雄 1 級最低值、右端＝全英雄 20 級最高值，拉高等級條就變長；
 * 條上方的小三角形為同等級全英雄的中位數，看得出高於或低於一般水準。原本「同等級中的排名位置」會在數值變大時讓條變短，
 * 容易誤會。資源為 0 的列（無魔力英雄）不顯示。
 */
export function ChampionStatsPanel({
  stats,
  peers,
  wikiAdGrowth,
}: {
  stats: Record<string, number>;
  /** 全部英雄的屬性（攻擊力成長已補），用於比例條。 */
  peers: Array<Record<string, number>>;
  /** 攻擊力成長取自 Wiki 時為 true（Data Dragon 16.x 此欄全為 0）。 */
  wikiAdGrowth: boolean;
}) {
  const [level, setLevel] = useState(1);
  const rows = ROWS.filter((r) => (stats[r.key] ?? 0) !== 0);
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-3 text-xs text-muted">
        {/* 數字固定兩位寬，1 → 20 時滑桿不會左右跳動。 */}
        <span className="flex shrink-0 items-center gap-1">
          Level
          <span className="inline-block w-5 text-sm font-semibold text-foreground tabular-nums">
            {level}
          </span>
          <InfoTip
            label={`${NORMAL_MAX_LEVEL + 1}–${MAX_LEVEL} 級：26.1 起上路完成角色任務才能把等級上限提高到 ${MAX_LEVEL} 級，其他情況上限為 ${NORMAL_MAX_LEVEL} 級（刻點較暗）。`}
          />
        </span>
        <LevelSlider level={level} onChange={setLevel} />
      </label>
      {/* 各列共用欄寬（subgrid）：右側數字寬度不同時，比例條的起訖仍上下對齊。 */}
      <dl className="grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-2 text-sm">
        {rows.map((row) => {
          const value = valueAt(stats, row, level);
          const { min, max } = scaleOf(peers, row);
          const at = peers.map((p) => valueAt(p, row, level)).filter((v) => v > 0);
          const median = medianOf(at);
          const pos = (v: number) => (max > min ? (v - min) / (max - min) : null);
          const fixed = (n: number) => n.toFixed(row.decimals).replace(/\.0+$/, "");
          const Icon = row.icon;
          const patched = wikiAdGrowth && row.key === "attackdamage";
          return (
            <div key={row.key} className="col-span-3 grid grid-cols-subgrid items-center">
              <dt className="text-muted">
                <Tip label={row.label} mode="float" focusable>
                  <span className="flex items-center gap-1.5">
                    <Icon size={14} />
                    <span className="w-7 font-mono text-[0.625rem] tracking-wide">{row.abbr}</span>
                  </span>
                </Tip>
              </dt>
              <dd className="min-w-0">
                <Tip
                  label={`條長：在全英雄 1–${MAX_LEVEL} 級的範圍（${fixed(min)}–${fixed(max)}）中的位置；▼：${level} 級全英雄中位數 ${median === null ? "–" : fixed(median)}`}
                  mode="float"
                  className="w-full [&>span:first-child]:w-full"
                >
                  <span className="relative block w-full pt-1.5 pb-1">
                    <MiniBar ratio={pos(value)} width="w-full" className="bg-accent/70" />
                    {/* 中位數：條上方朝下的小三角形，尖端對準位置（使用者 2026-11-05：細線容易和條尾混淆）。 */}
                    {median !== null && pos(median) !== null && (
                      <span
                        className="absolute top-0 h-1 w-[7px] -translate-x-1/2 bg-foreground/60 transition-[left] duration-150 [clip-path:polygon(0_0,100%_0,50%_100%)]"
                        style={{ left: `${Math.max(0, Math.min(1, pos(median)!)) * 100}%` }}
                      />
                    )}
                  </span>
                </Tip>
              </dd>
              <dd className="text-right tabular-nums">
                {fixed(value)}
                {patched && (
                  <InfoTip
                    align="right"
                    className="ml-1"
                    label="成長值取自 LoL Wiki（Data Dragon 16.x 此欄為 0）"
                  />
                )}
                {row.growth && (stats[row.growth] ?? 0) !== 0 && (
                  <span className="ml-1.5 text-[0.625rem] text-muted">
                    {fixed(valueAt(stats, row, 1))}–{fixed(valueAt(stats, row, MAX_LEVEL))}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/**
 * 等級滑桿（使用者 2026-11-05：更細緻、原生滑桿拖曳樣式不對）：2px 細軌道與比例條同粗，已拖過的部分暗黃色、其餘淡灰（比比例條底色亮，才看得出全長）；
 * 12px 圓鈕，懸停／拖曳時放大，鍵盤聚焦用光暈（不畫框）。下方每級一個刻點，對齊圓鈕停靠位置，目前等級以內亮起。
 * 圓鈕寬 12px，所以刻點列左右各內縮 6px，與圓鈕中心的移動範圍一致。上限 20 級（上路角色任務），19–20 級刻點較暗。
 */
function LevelSlider({ level, onChange }: { level: number; onChange: (level: number) => void }) {
  const pct = ((level - 1) / (MAX_LEVEL - 1)) * 100;
  return (
    <span className="relative block w-full pb-1.5">
      <input
        type="range"
        min={1}
        max={MAX_LEVEL}
        step={1}
        value={level}
        aria-label="Level"
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--pct": `${pct}%` } as React.CSSProperties}
        className={[
          "block h-4 w-full cursor-pointer appearance-none bg-transparent focus:outline-none",
          // 軌道：2px，已拖過的部分暗黃色。
          "[&::-webkit-slider-runnable-track]:h-0.5 [&::-webkit-slider-runnable-track]:rounded-full",
          "[&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--accent)_var(--pct),color-mix(in_oklab,var(--foreground)_15%,transparent)_var(--pct))]",
          "[&::-moz-range-track]:h-0.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-foreground/15",
          "[&::-moz-range-progress]:h-0.5 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-accent",
          // 圓鈕：12px，垂直置中在 2px 軌道上（-5px）。
          "[&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:transition-transform",
          "hover:[&::-webkit-slider-thumb]:scale-125 active:[&::-webkit-slider-thumb]:scale-125",
          "focus-visible:[&::-webkit-slider-thumb]:shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_30%,transparent)]",
          "[&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-accent",
        ].join(" ")}
      />
      <span aria-hidden="true" className="absolute inset-x-1.5 bottom-0 flex justify-between">
        {Array.from({ length: MAX_LEVEL }, (_, i) => (
          <span
            key={i}
            // 19–20 級（上路角色任務才有）刻點較暗，與一般上限區分。
            className={`size-0.5 rounded-full ${
              i >= NORMAL_MAX_LEVEL
                ? i < level
                  ? "bg-accent/40"
                  : "bg-foreground/10"
                : i < level
                  ? "bg-accent/80"
                  : "bg-foreground/20"
            }`}
          />
        ))}
      </span>
    </span>
  );
}
