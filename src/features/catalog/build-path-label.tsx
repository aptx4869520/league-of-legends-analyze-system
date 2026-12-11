import { Blend, HeartHandshake, Shield, Sword, WandSparkles } from "lucide-react";
import type { BuildPath } from "@/lib/stats/build-paths";
import { wilson } from "@/lib/stats/rates";

/** 流派的代表色（沿用裝備說明的關鍵字色：物理橘、魔法紫、魔防藍、治療綠、跑速青）。 */
export const PATH_COLOR: Record<BuildPath, string> = {
  AD: "var(--kw-physical)",
  AP: "var(--kw-magic)",
  Tank: "var(--kw-mr)",
  Utility: "var(--kw-heal)",
  Hybrid: "var(--kw-speed)",
};

const PATH_ICON = {
  AD: Sword,
  AP: WandSparkles,
  Tank: Shield,
  Utility: HeartHandshake,
  Hybrid: Blend,
};

export function BuildPathLabel({ path }: { path: BuildPath }) {
  const Icon = PATH_ICON[path];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-sm font-semibold"
      style={{ color: PATH_COLOR[path] }}
    >
      <Icon size={15} aria-hidden="true" />
      {path}
    </span>
  );
}

/** 勝率顏色：可能範圍整段高於 50% 才綠、整段低於才紅，其餘維持白色（還分不出高低）。 */
export function confidentTone(wins: number, games: number): string {
  const ci = wilson(wins, games);
  return ci && ci.low > 0.5 ? "text-win" : ci && ci.high < 0.5 ? "text-loss" : "text-foreground";
}
