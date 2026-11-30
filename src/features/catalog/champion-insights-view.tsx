import Link from "next/link";
import { itemImageUrl } from "@/lib/catalog/images";
import { orMissing } from "@/features/common/missing";
import type { Item } from "@/lib/domain/catalog";
import type { Usage, SlotOption } from "@/lib/stats/champion-builds";
import type { ChampionInsights, TierInfo, WinRateTrend } from "@/lib/stats/champion-insights";
import { pct } from "@/lib/stats/rates";
import type { RuneCatalog } from "@/server/services/catalog/rune-catalog";
import { SummonerSpellIcon } from "./summoner-spell-icon";
import type { SoloqRunes } from "@/lib/domain/soloq";
import { Coins, Flame, Users, type LucideIcon, Timer } from "@/features/common/icons";
import { NoteTip, SubTip, Tip } from "@/features/common/tip";
import { rateTone, RoleBadge, roleName } from "@/features/common/viz";
import { GameImage } from "./game-image";

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
const clock = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** 勝率旁的紅綠三角形：近期上升（綠▲）或下降（紅▼），懸停顯示比較基準與場次。 */
export function WinRateTrendMark({ trend }: { trend: WinRateTrend | null }) {
  if (!trend || Math.abs(trend.delta) < 0.05) return null;
  const up = trend.delta > 0;
  return (
    <Tip
      mode="float"
      focusable
      label={`近期勝率${up ? "上升" : "下降"} ${Math.abs(trend.delta).toFixed(1)} 個百分點（${trend.label}；${trend.current.n}／${trend.previous.n} 場）`}
      className={`ml-1.5 align-middle text-xs ${up ? "text-win" : "text-loss"}`}
    >
      <span className="tabular-nums">
        {up ? "▲" : "▼"}
        {Math.abs(trend.delta).toFixed(1)}
      </span>
    </Tip>
  );
}

// 常見 Tier 表配色：S 金、A 綠、B 藍、C 灰、D 紅（使用者 2026-11-12：Tier B 也要有顏色分級，英雄與裝備共用）。
const TIER_TONE: Record<TierInfo["tier"], string> = {
  S: "text-accent",
  A: "text-win",
  B: "text-kw-mana",
  C: "text-muted",
  D: "text-loss",
};

/** Tier 評級與位置排名（例如「Tier B · 63 · #12 中路」）。 */
export function TierBadge({
  tier,
  tip,
}: {
  tier: TierInfo | null;
  /** 懸停說明；裝備頁改寫成同等級裝備的版本。 */
  tip?: string;
}) {
  if (!tier) return null;
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <Tip
        mode="float"
        focusable
        label={tip ?? `Tier 分數：調整後勝率與 BP%在同位置的百分位平均（${tier.of} 隻英雄）`}
        className="rounded-md bg-surface-raised px-2 py-1 font-semibold tabular-nums"
      >
        <span>
          <span className={TIER_TONE[tier.tier]}>Tier {tier.tier}</span>
          <span className="text-muted"> · {tier.score}</span>
        </span>
      </Tip>
      <span className="inline-flex items-center gap-1 text-muted tabular-nums">
        #{tier.rank}
        {/* 裝備沒有位置（role 為空），只顯示名次。 */}
        {tier.role && <RoleBadge role={tier.role} size={12} />}
      </span>
    </span>
  );
}

function Chip({
  icon,
  label,
  value,
  tone = "",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <Tip mode="float" focusable label={label} className="inline-flex items-center gap-1.5">
      {/* 固定高度、圖示外層也置中（使用者 2026-11-12：沒對齊；行內 svg 會落在基線上，比數字高 1–2px）。
          不用底色卡片（使用者 2026-11-12）：圖示與數字緊貼成一組，組與組之間拉開、類別間用細直線分隔。 */}
      <span className="inline-flex h-6 items-center gap-1 text-xs leading-none">
        <span className="inline-flex items-center text-muted">{icon}</span>
        <span className={`tabular-nums ${tone}`}>{orMissing(value, true)}</span>
      </span>
    </Tip>
  );
}

/** 數據組之間的細直線（與篩選列的分組線相同）。 */
const ChipDivider = () => <span aria-hidden="true" className="h-3.5 v-rule" />;

const SideDot = ({ side }: { side: "blue" | "red" }) => (
  <span
    className={`inline-block h-2.5 w-2.5 rounded-sm ${side === "blue" ? "bg-blue-side" : "bg-red-side"}`}
  />
);

function shareChip(icon: LucideIcon, name: string, s: ChampionInsights["damageShare"]) {
  const Icon = icon;
  return (
    <Chip
      key={name}
      icon={<Icon size={12} />}
      label={`${name}（平均，${s.games} 場）`}
      value={s.value === null ? "–" : pct(s.value)}
    />
  );
}

/**
 * 進階百分比（圖示＋數值，名稱與場次懸停才出現）：藍／紅方勝率、參團率、傷害與經濟佔比、
 * 時長分段勝率、各位置勝率。
 */
export function InsightChips({ insights }: { insights: ChampionInsights }) {
  const wr = (label: string, r: ChampionInsights["blue"]) =>
    `${label}：${r.rate === null ? "無資料" : pct(r.rate)}（${r.successes} 勝 / ${r.n} 場）`;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {(["blue", "red"] as const).map((side) => {
        const r = insights[side];
        return (
          <Chip
            key={side}
            icon={<SideDot side={side} />}
            label={wr(side === "blue" ? "藍方勝率" : "紅方勝率", r)}
            value={r.rate === null ? "–" : pct(r.rate)}
            tone={rateTone(r.rate, r.n)}
          />
        );
      })}
      <ChipDivider />
      {shareChip(Users, "參團率", insights.killParticipation)}
      {shareChip(Flame, "傷害佔比", insights.damageShare)}
      {shareChip(Coins, "經濟佔比", insights.goldShare)}
      <ChipDivider />
      {insights.duration.map((d) => (
        <Chip
          key={d.key}
          icon={
            <span className="inline-flex items-center gap-0.5">
              <Timer size={12} />
              <span className="text-xs leading-none">
                {d.key === "early" ? "<25" : d.key === "mid" ? "25–35" : "35+"}
              </span>
            </span>
          }
          label={wr(`${d.label}勝率`, d.winRate)}
          value={d.winRate.rate === null ? "–" : pct(d.winRate.rate)}
          tone={rateTone(d.winRate.rate, d.winRate.n)}
        />
      ))}
      {insights.roles.length > 0 && <ChipDivider />}
      {insights.roles.slice(0, 3).map((r) => (
        <Chip
          key={r.role}
          icon={<RoleBadge role={r.role} size={12} />}
          label={wr(`${roleName(r.role)}勝率`, r.winRate)}
          value={r.winRate.rate === null ? "–" : pct(r.winRate.rate)}
          tone={rateTone(r.winRate.rate, r.winRate.n)}
        />
      ))}
    </div>
  );
}

function ItemIcon({
  item,
  size,
  label,
  versionQuery,
}: {
  item: Item | undefined;
  size: number;
  label: string;
  versionQuery: string;
}) {
  if (!item)
    return (
      <span
        className="inline-block rounded bg-surface-raised"
        style={{ width: size, height: size }}
      />
    );
  return (
    <Tip mode="float" focusable label={label}>
      <Link href={`/items/${item.id}${versionQuery}`} className="motion-lift block">
        <GameImage
          src={itemImageUrl(item.version, item.image)}
          alt=""
          label={item.name}
          size={size}
        />
      </Link>
    </Tip>
  );
}

function RuneIcon({
  id,
  catalog,
  size,
}: {
  id: number;
  catalog: RuneCatalog | null;
  size: number;
}) {
  const r = catalog?.runes[id];
  if (!r)
    return (
      <span
        className="inline-block rounded-full bg-surface-raised"
        style={{ width: size, height: size }}
      />
    );
  return (
    <Tip mode="float" focusable label={r.name}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
      <img
        src={r.icon}
        alt=""
        width={size}
        height={size}
        className="rounded-full"
        style={{ width: size, height: size }}
      />
    </Tip>
  );
}

const usageLabel = (u: { games: number; wins: number; pickRate: number }) =>
  `選用 ${pct(u.pickRate)}・勝率 ${pct(u.wins / u.games)}（${u.games} 場）`;

/** 單排出裝：核心順序、符文頁、召喚師技能、技能主升、第 1–4 件選擇（詳細數字懸停才出現）。 */
export function SoloqBuilds({
  core,
  runes,
  spells,
  skills,
  slots,
  items,
  runeCatalog,
  versionQuery,
}: {
  core: { total: number; items: Usage<string[]>[] };
  runes: { total: number; items: Usage<SoloqRunes>[] };
  spells: { total: number; items: Usage<string[]>[] };
  skills: { total: number; items: Usage<{ order: string; first: string }>[] };
  slots: Array<{ slot: number; games: number; options: SlotOption[] }>;
  items: Map<string, Item>;
  runeCatalog: RuneCatalog | null;
  versionQuery: string;
}) {
  if (core.total === 0 && runes.total === 0)
    return (
      <p className="section-label flex items-center gap-1.5 text-sm text-muted">
        Builds<span className="section-sub">出裝・符文</span>
        <NoteTip label="此範圍尚無含時間軸的單排對局（執行 npm run crawl:soloq）。" />
      </p>
    );
  const page = runes.items[0];
  return (
    <div className="space-y-5">
      {/* 每塊以內容寬為基準再分攤剩餘寬度（flex-auto），小標後的細線才長得出來，四塊盡量同一行（使用者 2026-11-12：少了副標細線、維持同一行，技能主升浪費空間）。 */}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-5 lg:flex-nowrap [&_h3]:whitespace-nowrap">
        {core.items[0] && (
          <div className="flex-auto">
            <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
              Core Build<span className="section-sub">核心出裝順序</span>
            </h3>
            <div className="flex items-center gap-1.5">
              {core.items[0].value.map((id, i) => (
                <span key={id} className="inline-flex items-center gap-1.5">
                  {i > 0 && <span className="text-muted">›</span>}
                  <ItemIcon
                    item={items.get(id)}
                    size={36}
                    label={items.get(id)?.name ?? id}
                    versionQuery={versionQuery}
                  />
                </span>
              ))}
              <Tip
                mode="float"
                focusable
                label={usageLabel(core.items[0])}
                className="ml-2 text-xs"
              >
                <span
                  className={`tabular-nums ${rateTone(core.items[0].wins / core.items[0].games, core.items[0].games)}`}
                >
                  {pct(core.items[0].wins / core.items[0].games)}
                </span>
              </Tip>
            </div>
          </div>
        )}
        {page && (
          <div className="flex-auto">
            <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
              Runes<span className="section-sub">符文</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <RuneIcon id={page.value.keystone} catalog={runeCatalog} size={36} />
              {page.value.primary.map((id) => (
                <RuneIcon key={id} id={id} catalog={runeCatalog} size={22} />
              ))}
              <span className="mx-1 h-5 v-rule" />
              {page.value.sub.map((id) => (
                <RuneIcon key={id} id={id} catalog={runeCatalog} size={22} />
              ))}
              <span className="mx-1 h-5 v-rule" />
              {page.value.shards.map((id, i) => (
                <RuneIcon key={`${id}-${i}`} id={id} catalog={runeCatalog} size={16} />
              ))}
              <Tip mode="float" focusable label={usageLabel(page)} className="ml-2 text-xs">
                <span className={`tabular-nums ${rateTone(page.wins / page.games, page.games)}`}>
                  {pct(page.wins / page.games)}
                </span>
              </Tip>
            </div>
          </div>
        )}
        {spells.items[0] && (
          <div className="flex-auto">
            <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
              Summoner Spells<span className="section-sub">召喚師技能</span>
            </h3>
            <div className="flex items-center gap-1.5">
              {spells.items[0].value.map((id) => {
                const s = runeCatalog?.spells[id];
                return s ? <SummonerSpellIcon key={id} spell={s} size={28} /> : null;
              })}
              <Tip
                mode="float"
                focusable
                label={usageLabel(spells.items[0])}
                className="ml-2 text-xs"
              >
                <span className="tabular-nums text-muted">{pct(spells.items[0].pickRate)}</span>
              </Tip>
            </div>
          </div>
        )}
        {skills.items[0] && (
          <div className="flex-auto">
            <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
              Skill Order<span className="section-sub">技能主升</span>
            </h3>
            <Tip
              mode="float"
              focusable
              label={`前三級 ${skills.items[0].value.first}・${usageLabel(skills.items[0])}`}
            >
              <span className="inline-flex items-center gap-1 text-sm font-semibold">
                {skills.items[0].value.order.split("").map((k, i) => (
                  <span key={k} className="inline-flex items-center gap-1">
                    {i > 0 && <span className="text-muted">›</span>}
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-surface-raised text-accent">
                      {k}
                    </span>
                  </span>
                ))}
              </span>
            </Tip>
          </div>
        )}
      </div>
      {slots.some((s) => s.options.length > 0) && (
        <div>
          <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
            Item Slots
            <SubTip label="每格是第 N 件完成的裝備；勝率差＝該選項勝率減同位置平均。">
              第 N 件裝備
            </SubTip>
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {slots.map((s) => (
              // 四欄並排時，第 2～4 欄左側一條細線，線兩側各 16px（使用者 2026-11-12：中間細線區隔）。
              <div
                key={s.slot}
                className="@container lg:v-rule-left lg:pl-4 lg:first:v-rule-none lg:first:pl-0"
              >
                <p className="mb-1.5 text-[0.6875rem] text-muted tabular-nums">
                  第 {s.slot} 件 · {s.games} 場
                </p>
                {/* 格子 ≥ 212px（13.25rem）一行六個，不夠時三個一排上下兩排（使用者 2026-11-12：六個一行，空間不理想就 3＋3）。 */}
                <ul className="grid grid-cols-3 gap-1 @[13.25rem]:grid-cols-6">
                  {s.options.map((o) => {
                    const item = items.get(o.itemId);
                    return (
                      <li key={o.itemId} className="flex min-w-0 flex-col items-center gap-0.5">
                        <ItemIcon
                          item={item}
                          size={32}
                          versionQuery={versionQuery}
                          label={`${item?.name ?? o.itemId}：${usageLabel(o)}・勝率差 ${signed(o.delta)}・中位時間 ${clock(o.medianSec)}`}
                        />
                        <span
                          className={`text-[0.6875rem] tabular-nums ${o.games < 10 ? "text-muted" : o.delta > 0 ? "text-win" : o.delta < 0 ? "text-loss" : ""}`}
                        >
                          {signed(o.delta)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
