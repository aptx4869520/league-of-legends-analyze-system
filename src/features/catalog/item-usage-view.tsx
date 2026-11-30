import Link from "next/link";
import { championImageUrl, itemImageUrl } from "@/lib/catalog/images";
import type { Champion, Item } from "@/lib/domain/catalog";
import type { ItemUsage } from "@/lib/stats/item-usage";
import { pct } from "@/lib/stats/rates";
import { NoteTip, Tip } from "@/features/common/tip";
import { MiniBar, rateTone, RoleBadge, roleName } from "@/features/common/viz";
import { GameImage } from "./game-image";
import { ItemHover } from "./item-icon";
import { Missing, orMissing } from "@/features/common/missing";

const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
const deltaTone = (n: number, games: number, min = 10) =>
  games < min ? "text-muted" : n > 0 ? "text-win" : n < 0 ? "text-loss" : "";
const minutes = (sec: number) => Math.round(sec / 60);

/** 一列一項：標題｜數值（含小圖）｜補充說明，6 項疊成一欄放在標題卡右側。 */
function StatRow({
  title,
  value,
  sub,
  bar,
}: {
  title: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  bar?: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-2 border-b border-border/40 px-2.5 py-1.5 last:border-0">
      <span className="truncate text-xs text-muted">{title}</span>
      {/* 數值、比例條、說明垂直置中（使用者 2026-11-12：置中）；原本對齊基線，比例條看起來偏上。 */}
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-base font-bold tabular-nums">{orMissing(value)}</span>
        {bar && <span className="flex">{bar}</span>}
        <span
          className="truncate text-[0.6875rem] text-muted tabular-nums"
          title={typeof sub === "string" ? sub : undefined}
        >
          {sub}
        </span>
      </span>
    </li>
  );
}

/**
 * 使用統計（標題卡右側一欄、每項一列）。
 * 前 3 項（兩種來源都有）：持有率、持有勝率、勝率影響；
 * 後 3 項（需要時間軸，只有單排；職業賽時隱藏）：通常購買順序、完成時間、該順位選擇率與勝率差。
 */
export function UsageTiles({ usage }: { usage: ItemUsage }) {
  const s = usage.slots;
  const rate = usage.games > 0 ? usage.wins / usage.games : null;
  const MAX = 40 * 60;
  return (
    <ul className="flex h-full flex-col justify-center gap-1.5">
      <StatRow
        title="Build Rate"
        value={usage.total > 0 ? pct(usage.games / usage.total) : "–"}
        sub={`${usage.games} / ${usage.total}`}
      />
      <StatRow
        title="WR"
        value={
          <span className={rateTone(rate, usage.games)}>
            {rate === null ? <Missing /> : pct(rate)}
          </span>
        }
        sub={`${usage.wins} W`}
      />
      <StatRow
        title="WR Impact"
        value={
          <span
            className={usage.impact === null ? "text-muted" : deltaTone(usage.impact, usage.games)}
          >
            {usage.impact === null ? <Missing /> : signed(usage.impact)}
          </span>
        }
        sub="vs Champ Avg"
      />
      {/* 後 3 項需要時間軸，只有單排有；職業賽時直接隱藏。 */}
      {s && (
        <>
          <StatRow
            title="Typical Slot"
            {...{
              value: `Slot ${s.typicalSlot}`,
              bar: (
                <span className="flex h-1 w-10 overflow-hidden rounded-full bg-surface-raised">
                  {s.distribution.map((d) => (
                    <span
                      key={d.slot}
                      className={d.slot === s.typicalSlot ? "bg-accent" : "bg-foreground/30"}
                      style={{ width: `${d.share * 100}%` }}
                    />
                  ))}
                </span>
              ),
              sub: s.distribution
                .slice()
                .sort((a, b) => b.share - a.share)
                .slice(0, 2)
                .map((d) => `Slot ${d.slot} ${pct(d.share)}`)
                .join("・"),
            }}
          />
          <StatRow
            title="Completion"
            {...{
              value: `${minutes(s.medianSec)} min`,
              bar: (
                <span className="relative block h-1 w-10 rounded-full bg-surface-raised">
                  <span
                    className="absolute h-1 rounded-full bg-accent/60"
                    style={{
                      left: `${Math.min(1, s.q1Sec / MAX) * 100}%`,
                      width: `${Math.max(0.01, (Math.min(MAX, s.q3Sec) - s.q1Sec) / MAX) * 100}%`,
                    }}
                  />
                </span>
              ),
              sub: `Most ${minutes(s.q1Sec)}–${minutes(s.q3Sec)} min`,
            }}
          />
          <StatRow
            title={`Slot ${s.typicalSlot}`}
            {...{
              value: (
                <>
                  {pct(s.slotPickRate)}
                  <span className={`ml-1.5 ${deltaTone(s.slotDelta, s.games)}`}>
                    {signed(s.slotDelta)}
                  </span>
                </>
              ),
              sub: "Pick · WR Δ",
            }}
          />
        </>
      )}
    </ul>
  );
}

function BuyerCard({
  b,
  champion: c,
  versionQuery,
}: {
  b: ItemUsage["buyers"][number];
  champion: Champion | undefined;
  versionQuery: string;
}) {
  return (
    <li>
      <Link
        href={c ? `/champions/${c.slug}${versionQuery}` : "#"}
        className="flex items-center gap-2.5 rounded-lg bg-surface px-2.5 py-2 hover-glow"
      >
        {c && (
          <GameImage src={championImageUrl(c.version, c.image)} alt="" label={c.name} size={32} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{c?.name ?? b.championId}</span>
          <span className="flex items-center gap-1 text-[0.6875rem] whitespace-nowrap text-muted tabular-nums">
            {b.role && <RoleBadge role={b.role} size={12} />}
            {b.role ? roleName(b.role, "en") : ""} · {b.games} G
          </span>
        </span>
        <span className="flex flex-col items-end gap-0.5 text-xs tabular-nums">
          <Tip label="勝率差：持有時勝率減該英雄自身勝率" mode="float">
            <span className={`block text-sm ${deltaTone(b.delta, b.games)}`}>
              {signed(b.delta)}
            </span>
          </Tip>
          <Tip label="購買率：這隻英雄有幾成的對局持有" mode="float">
            <span className="block text-muted">{pct(b.buyRate)}</span>
          </Tip>
        </span>
      </Link>
    </li>
  );
}

/**
 * 誰在購買：英雄＋位置、場次、勝率差（對該英雄自身）、購買率。
 * 先顯示前 limit 位，其餘放在 <details> 裡展開／收合（原生元件，鍵盤可操作）。
 */
export function BuyerGrid({
  usage,
  champions,
  versionQuery,
  // 14 張以內全部顯示，超過才收成 +N more（使用者 2026-11-12：超過 14 個才 more；寬螢幕一排 7 張，剛好兩排）。
  limit = 14,
}: {
  usage: ItemUsage;
  champions: Map<string, Champion>;
  versionQuery: string;
  limit?: number;
}) {
  if (usage.buyers.length === 0) return <p className="text-sm text-muted">此範圍沒有持有紀錄。</p>;
  // 卡片最小寬度固定、能放幾欄放幾欄，避免拉寬後中間留白（UI_DESIGN 原則 15）。
  const grid = "grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(12.5rem,1fr))]";
  const card = (b: ItemUsage["buyers"][number]) => (
    <BuyerCard
      key={`${b.championId}-${b.role}`}
      b={b}
      champion={champions.get(b.championId)}
      versionQuery={versionQuery}
    />
  );
  const rest = usage.buyers.slice(limit);
  return (
    <div>
      <ul className={grid}>{usage.buyers.slice(0, limit).map(card)}</ul>
      {rest.length > 0 && (
        <details className="group mt-2">
          <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full px-4 py-1.5 text-sm text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">+{rest.length} more</span>
            <span className="hidden group-open:inline">Show less</span>
          </summary>
          <ul className={`${grid} mt-2`}>{rest.map(card)}</ul>
        </details>
      )}
    </div>
  );
}

function ItemRow({
  item,
  bar,
  value,
  sub,
  label,
  versionQuery,
}: {
  item: Item | undefined;
  bar: number;
  value: string;
  sub?: React.ReactNode;
  label: string;
  versionQuery: string;
}) {
  return (
    <li>
      <Link
        href={item ? `/items/${item.id}${versionQuery}` : "#"}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 hover-glow"
      >
        {item && (
          <ItemHover id={item.id} version={item.version}>
            <GameImage
              src={itemImageUrl(item.version, item.image)}
              alt=""
              label={item.name}
              size={32}
            />
          </ItemHover>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{item?.name ?? <Missing />}</span>
          <MiniBar ratio={bar} width="w-full" className="bg-accent/70" />
        </span>
        <Tip label={label} mode="float">
          <span className="flex flex-col items-end text-xs tabular-nums">
            <span className="text-sm">{value}</span>
            {sub}
          </span>
        </Tip>
      </Link>
    </li>
  );
}

/** 其他同順位裝備（單排）：選擇率與勝率差。 */
export function SlotAlternatives({
  usage,
  items,
  versionQuery,
}: {
  usage: ItemUsage;
  items: Map<string, Item>;
  versionQuery: string;
}) {
  const s = usage.slots;
  if (!s || s.alternatives.length === 0) return null;
  const max = Math.max(...s.alternatives.map((a) => a.pickRate));
  return (
    <ul className="grid gap-x-4 gap-y-1 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]">
      {s.alternatives.map((a) => (
        <ItemRow
          key={a.itemId}
          item={items.get(a.itemId)}
          bar={a.pickRate / max}
          value={pct(a.pickRate)}
          sub={<span className={deltaTone(a.delta, a.games)}>{signed(a.delta)} WR</span>}
          label={`${items.get(a.itemId)?.name ?? a.itemId}：第 ${s.typicalSlot} 件選擇率 ${pct(a.pickRate)}、勝率差 ${signed(a.delta)}（${a.games} 場）`}
          versionQuery={versionQuery}
        />
      ))}
    </ul>
  );
}

/** 常一起出的裝備：持有此裝備時的同場比例。 */
export function TogetherList({
  usage,
  items,
  versionQuery,
}: {
  usage: ItemUsage;
  items: Map<string, Item>;
  versionQuery: string;
}) {
  if (usage.together.length === 0) return <NoteTip label="樣本不足：沒有常一起出現的裝備" />;
  const max = Math.max(...usage.together.map((t) => t.share));
  return (
    <ul className="grid gap-x-4 gap-y-1 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]">
      {usage.together.map((t) => (
        <ItemRow
          key={t.itemId}
          item={items.get(t.itemId)}
          bar={t.share / max}
          value={pct(t.share)}
          sub={
            <span className={rateTone(t.wins / t.games, t.games)}>{pct(t.wins / t.games)} WR</span>
          }
          label={`${items.get(t.itemId)?.name ?? t.itemId}：持有本裝備時 ${pct(t.share)} 同時出；兩件都有時勝率 ${pct(t.wins / t.games)}（${t.wins} 勝 / ${t.games} 場）`}
          versionQuery={versionQuery}
        />
      ))}
    </ul>
  );
}
