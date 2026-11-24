/**
 * 系統 Tier（ADR-052）：用職業賽（StatsService）或單排（SoloqStatsService）統計算出各路線的自動分級；計算規則在 src/lib/tier/auto-tier.ts。
 */
import {
  AUTO_TIERS,
  computeAutoTiers,
  flattenAutoTiers,
  type AutoTierResult,
} from "@/lib/tier/auto-tier";
import { TIER_COLORS, type TierList } from "@/lib/tier/tier-list";
import { getStatsService, type StatsFilter } from "@/server/services/stats/stats-service";
import type { SoloqWindow } from "@/server/services/soloq/soloq-crawl";
import { getSoloqStatsService } from "@/server/services/soloq/soloq-stats";
import { getTierService } from "./tier-service";

/** 資料來源：比賽＝職業賽（賽事／年份／版本篩選）；積分＝單排（時間範圍，ADR-026）。 */
export type AutoTierSource =
  { kind: "pro"; filter: StatsFilter } | { kind: "soloq"; window: SoloqWindow };

export function autoTiers(source: AutoTierSource): AutoTierResult {
  const totals =
    source.kind === "pro"
      ? getStatsService().championStats(source.filter)
      : getSoloqStatsService().championStats(source.window);
  const roleRows =
    source.kind === "pro"
      ? getStatsService().championRoleStats(source.filter)
      : getSoloqStatsService().championRoleStats(source.window);
  return computeAutoTiers({
    games: totals.games,
    roleRows,
    totals: totals.champions.map((c) => ({
      championId: c.championId,
      picks: c.picks,
      bans: c.bans,
    })),
  });
}

/** 以系統 Tier 為起點建立一份新的手排 Tier 表（每位英雄取各路線最好的一級），回傳新表 ID。 */
export function createTierListFromAuto(source: AutoTierSource, name: string): string {
  const flat = flattenAutoTiers(autoTiers(source));
  const service = getTierService();
  const list = service.create(name);
  const next: TierList = {
    ...list,
    tiers: AUTO_TIERS.map((t, i) => ({
      id: `t${i + 1}`,
      label: t,
      color: TIER_COLORS[i],
      championIds: flat[t],
    })),
  };
  const saved = service.save(next);
  if (!saved.ok) throw new Error(saved.error);
  return list.id;
}
