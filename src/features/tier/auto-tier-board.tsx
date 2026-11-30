import { ChampionIcon } from "@/features/catalog/champion-icon";
import { Tip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import { championImageUrl } from "@/lib/catalog/images";
import {
  AUTO_ROLES,
  AUTO_TIERS,
  type AutoTierEntry,
  type AutoTierResult,
} from "@/lib/tier/auto-tier";
import { TIER_COLORS } from "@/lib/tier/tier-list";

const ROLE_NAMES: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export interface BoardChampion {
  id: string;
  slug: string;
  name: string;
  image: string;
  version: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 懸停卡片的數據區塊：該路出場、全部路線、該路數據（BP%、勝率、KDA、系統分數）。 */
function details(e: AutoTierEntry, role: string): Array<[string, string]> {
  // 分區塊（參考使用者 2026-11-04 提供的卡片）：該路出場、全部路線、該路數據；改版資訊由卡片自動附上。
  const name = ROLE_NAMES[role] ?? role;
  return [
    [name, `該路出場 ${e.rolePicks} 場`],
    ["全部路線", `出場 ${e.picks} 場｜被禁 ${e.bans} 次｜合計 ${e.picks + e.bans}`],
    [
      `${name} 數據`,
      `BP% ${pct(e.presence)}｜勝率 ${pct(e.roleWinRate)}\n${e.kda !== null ? `KDA ${e.kda.toFixed(1)}｜` : ""}系統分數 ${e.score.toFixed(1)}`,
    ],
  ];
}

/**
 * 系統 Tier 看板（ADR-052）：五個位置為欄、S–D 為列，依職業賽數據自動分級（伺服器元件）。
 * 每位英雄懸停顯示英雄卡片與該路線數據；只被禁用、未被選的英雄列在下方。
 */
export function AutoTierBoard({
  result,
  champions,
}: {
  result: AutoTierResult;
  champions: Map<string, BoardChampion>;
}) {
  const chip = (
    id: string,
    size: number,
    extra: { details?: Array<[string, string]>; note?: string },
  ) => {
    const c = champions.get(id);
    if (!c) return null;
    return (
      <ChampionIcon
        key={id}
        slug={c.slug}
        version={c.version}
        src={championImageUrl(c.version, c.image)}
        name={c.name}
        size={size}
        className="rounded-md"
        lit
        note={extra.note}
        details={extra.details}
      />
    );
  };

  return (
    <div className="space-y-4">
      {/* 一張淡底卡片：等級橫線較亮、路線直線較淡且貫穿表頭，等級欄加淡等級色底，讓分級成為主要分隔（使用者 2026-11-05 在多種版面中選定）。 */}
      <div className="overflow-x-auto rounded-xl bg-surface/50">
        <table className="w-full min-w-[56rem] table-fixed border-collapse">
          <thead>
            <tr>
              <th className="w-12" aria-label="等級" />
              {AUTO_ROLES.map((r) => (
                <th key={r} className="border-l border-foreground/7 py-4">
                  {/* 位置圖示用暗黃色當欄位標題（使用者 2026-11-04 指定）。欄間直線從表頭貫穿到底、比等級橫線淡（使用者 2026-11-05）。 */}
                  {/* 表頭在可橫向捲動的外框頂端，說明往下浮出才不會被裁掉。 */}
                  <Tip label={ROLE_NAMES[r]} mode="float" side="bottom">
                    <RoleIcon role={r} size={20} />
                  </Tip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {AUTO_TIERS.map((tier, ti) => (
              <tr key={tier} className="border-t border-foreground/14 align-top">
                <th
                  scope="row"
                  className="bg-[color-mix(in_srgb,var(--tier)_9%,transparent)] py-3 text-center text-lg font-bold"
                  style={
                    {
                      // 淺色主題下等級字加深（黃、淺綠在淡色底上對比不足，使用者 2026-11-25）。
                      color: `light-dark(color-mix(in oklab, ${TIER_COLORS[ti]} 68%, black), ${TIER_COLORS[ti]})`,
                      "--tier": TIER_COLORS[ti],
                    } as React.CSSProperties
                  }
                >
                  {tier}
                </th>
                {AUTO_ROLES.map((role) => {
                  const list = result.roles[role].filter((e) => e.tier === tier);
                  return (
                    <td key={role} className="border-l border-foreground/7 px-2 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {list.map((e) =>
                          chip(e.championId, 40, {
                            note: ROLE_NAMES[role],
                            details: details(e, role),
                          }),
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.banOnly.length > 0 && (
        <section aria-label="只禁不選">
          <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
            Ban Only<span className="section-sub">只禁不選</span>
          </h2>
          <div className="rounded-xl bg-surface p-4">
            <div className="flex flex-wrap gap-1.5">
              {result.banOnly.map((b) =>
                chip(b.championId, 32, { note: "只被禁用", details: [["禁用", `${b.bans} 次`]] }),
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
