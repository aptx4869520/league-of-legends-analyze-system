import Link from "next/link";
import { ITEM_STAT_EN } from "@/lib/catalog/item-groups";
import { useId } from "react";
import { itemImageUrl } from "@/lib/catalog/images";
import {
  STAT_CATEGORIES,
  statCategoryShare,
  type GoldValue,
  type RecipeNode,
  type StatCategoryKey,
  type StatPrice,
} from "@/lib/catalog/item-detail";
import type { Item } from "@/lib/domain/catalog";
import type { ItemUsage } from "@/lib/stats/item-usage";
import { pct } from "@/lib/stats/rates";
import { GoldStackIcon } from "@/features/common/currency-icons";
import { InfoTip, NoteTip, SubTip, Tip } from "@/features/common/tip";
import { MiniBar, rateTone, RoleBadge, roleName } from "@/features/common/viz";
import { GameImage } from "./game-image";
import { ItemHover } from "./item-icon";
import { Missing } from "@/features/common/missing";

/** 持有者的遊戲時長勝率（直條，50% 虛線為基準；樣本不足灰色）。 */
export function DurationChart({ usage }: { usage: ItemUsage }) {
  // useId 含冒號等符號，放進 SVG url(#…) 前去掉。
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const W = 220;
  const H = 96;
  const barW = 32;
  const gap = (W - barW * usage.byDuration.length) / (usage.byDuration.length + 1);
  const y = (rate: number) => H - rate * H;
  return (
    <figure className="flex h-full min-w-0 flex-col">
      <figcaption className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        WR by Game Length<span className="section-sub">時長勝率</span>
      </figcaption>
      <svg
        // 上方留 14 給 100% 附近的數字標籤，避免被切掉。靠欄位右側（使用者 2026-11-12：整體可以靠右）。
        viewBox={`0 -14 ${W} ${H + 44}`}
        className="my-auto ml-auto h-auto w-full max-w-[20rem]"
        role="img"
      >
        <title>{`遊戲時長勝率：${usage.byDuration
          .map(
            (d) =>
              `${d.label} 分鐘 ${d.games > 0 ? pct(d.wins / d.games) : "無資料"}（${d.games} 場）`,
          )
          .join("、")}`}</title>
        <line x1={0} x2={W} y1={y(0.5)} y2={y(0.5)} stroke="var(--border)" strokeDasharray="3 3" />
        {usage.byDuration.map((d, i) => {
          const x = gap + i * (barW + gap);
          const rate = d.games > 0 ? d.wins / d.games : null;
          const tone = rateTone(rate, d.games);
          const fill = tone.includes("win")
            ? "var(--win)"
            : tone.includes("loss")
              ? "var(--loss)"
              : "var(--muted)";
          return (
            <g key={d.label}>
              {/* 由下往上漸層（UI_DESIGN 第 38 條）：勝率過半綠、未過半紅，樣本不足灰（使用者 2026-11-12）。 */}
              <defs>
                <linearGradient id={`${uid}-dur-${i}`} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor={fill} stopOpacity={0.12} />
                  <stop offset="100%" stopColor={fill} stopOpacity={0.85} />
                </linearGradient>
              </defs>
              {rate !== null && (
                <rect
                  x={x}
                  y={y(rate)}
                  width={barW}
                  height={H - y(rate)}
                  rx={3}
                  fill={`url(#${uid}-dur-${i})`}
                />
              )}
              <text
                x={x + barW / 2}
                y={rate === null ? H - 4 : y(rate) - 4}
                textAnchor="middle"
                fontSize={10}
                fill="var(--foreground)"
              >
                {rate === null ? "–" : `${Math.round(rate * 100)}%`}
              </text>
              <text
                x={x + barW / 2}
                y={H + 13}
                textAnchor="middle"
                fontSize={9}
                fill="var(--muted)"
              >
                {d.label}
              </text>
              <text
                x={x + barW / 2}
                y={H + 25}
                textAnchor="middle"
                fontSize={8}
                fill="var(--muted)"
              >
                {d.games} G
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** 持有者的位置分布（圖示＋比例條＋百分比）。 */
export function RoleShare({ usage }: { usage: ItemUsage }) {
  if (usage.roles.length === 0) return null;
  return (
    <div className="flex h-full min-w-0 flex-col">
      <p className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        Role Share<span className="section-sub">位置分布</span>
      </p>
      {/* 與並排的時長勝率等高時，清單在剩餘高度垂直置中，兩張圖形落在同一水平帶。 */}
      <ul className="flex flex-1 flex-col justify-center gap-2.5">
        {usage.roles.slice(0, 5).map((r) => (
          <li key={r.role} className="flex items-center gap-2 text-sm tabular-nums">
            <Tip label={`${roleName(r.role)}：${r.games} 人次`} mode="float">
              <RoleBadge role={r.role} size={16} />
            </Tip>
            <MiniBar ratio={r.share} width="w-full" className="bg-series-1" />
            <span className="w-12 shrink-0 text-right">{pct(r.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 屬性分類的關鍵字色（與裝備說明文字的上色一致）。 */
/** 屬性分類英文標籤（使用者 2026-11-12：改英文）；中文在 title 與 STAT_CATEGORIES。 */
const STAT_CATEGORY_EN: Record<StatCategoryKey, string> = {
  physical: "Physical",
  magic: "Magic",
  tank: "Tank",
  attackSpeed: "AS & Crit",
  haste: "Haste & MS",
  sustain: "Sustain",
};

const CATEGORY_COLOR: Record<StatCategoryKey, string> = {
  physical: "var(--kw-physical)",
  magic: "var(--kw-magic)",
  tank: "var(--kw-armor)",
  attackSpeed: "var(--kw-attack)",
  haste: "var(--kw-speed)",
  sustain: "var(--kw-heal)",
};

const categoryOf = (label: string): StatCategoryKey | null =>
  STAT_CATEGORIES.find((c) => (c.match as readonly string[]).includes(label))?.key ?? null;

/**
 * 屬性占比六角圖：六個分類（物理、魔法、坦度、攻速暴擊、急速跑速、續航）各占此裝備屬性價值的比例。
 * 以最大分類為外圈，形狀看傾向、數字看實際比例。
 */
export function StatRadar({ value }: { value: GoldValue }) {
  const share = statCategoryShare(value);
  const max = Math.max(...share.map((c) => c.share));
  if (max === 0) return null;
  // 圖形維持原尺寸（使用者 2026-11-12：改太小了，改回來）；標籤往外推並依左右朝外對齊，
  // 用 overflow-visible 畫到畫布外，不加寬畫布（字和圖表太近）。
  const W = 150;
  const H = 150;
  const cx = W / 2;
  const cy = H / 2;
  const r = 44;
  const at = (i: number, ratio: number) => {
    const angle = -Math.PI / 2 + (i / share.length) * Math.PI * 2;
    return [cx + Math.cos(angle) * r * ratio, cy + Math.sin(angle) * r * ratio] as const;
  };
  const ring = (ratio: number) => share.map((_, i) => at(i, ratio).join(",")).join(" ");
  const shape = share.map((s, i) => at(i, s.share / max).join(",")).join(" ");
  return (
    <figure className="flex h-full min-w-0 flex-col">
      <figcaption className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        Stat Share<span className="section-sub">屬性占比</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mx-auto my-auto h-auto w-full max-w-[11rem] overflow-visible"
        role="img"
      >
        <title>{`屬性占比（依金幣價值）：${share.map((s) => `${s.label} ${pct(s.share)}`).join("、")}`}</title>
        {[0.5, 1].map((ratio) => (
          <polygon
            key={ratio}
            points={ring(ratio)}
            fill="none"
            stroke="var(--border)"
            strokeWidth={1}
          />
        ))}
        {share.map((_, i) => {
          const [x, y] = at(i, 1);
          return (
            <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--border)" strokeWidth={1} />
          );
        })}
        <polygon
          points={shape}
          className="motion-pop"
          fill="color-mix(in srgb, var(--accent) 28%, transparent)"
          stroke="var(--accent)"
          strokeWidth={1}
        />
        {share.map((s, i) => {
          const angle = -Math.PI / 2 + (i / share.length) * Math.PI * 2;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          // 左右兩側朝外對齊並離頂點 10，上下置中、離頂點 12（兩行字往外疊）。
          const side = Math.abs(cos) > 0.2;
          const anchor = !side ? "middle" : cos > 0 ? "start" : "end";
          const x = cx + cos * (r + (side ? 10 : 0));
          const y0 = cy + sin * (r + (side ? 4 : 14));
          const y = sin < -0.2 ? y0 - 8 : sin > 0.2 && !side ? y0 + 2 : y0 - 4;
          return (
            <text
              key={s.key}
              x={x}
              y={y}
              textAnchor={anchor}
              fontSize={9}
              fill={s.share > 0 ? CATEGORY_COLOR[s.key] : "var(--muted)"}
            >
              <tspan x={x}>{STAT_CATEGORY_EN[s.key]}</tspan>
              <tspan x={x} dy="1.15em" fill="var(--muted)" fontSize={8}>
                {s.share > 0 ? `${Math.round(s.share * 100)}%` : "–"}
              </tspan>
            </text>
          );
        })}
      </svg>
    </figure>
  );
}

/** 屬性價值圓環：每段為一項可計價屬性占總價值的比例，中央為性價比。 */
function ValueDonut({ value }: { value: GoldValue }) {
  const priced = value.lines.filter((l) => l.value !== null && l.value > 0);
  if (priced.length === 0 || value.total <= 0) return null;
  const R = 36;
  const C = 2 * Math.PI * R;
  // 預先算好每段起點（render 中不重新賦值變數）。
  const lens = priced.map((l) => (l.value! / value.total) * C);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  // 懸停卡：英文縮寫＋中文全名、價值、佔比（使用者 2026-11-12：換算表改英文，中文放圓環圖懸停）。
  const card = (
    <span className="block space-y-1 text-xs tabular-nums">
      {priced.map((l) => (
        <span key={l.label} className="flex items-center gap-2 whitespace-nowrap">
          <span
            aria-hidden
            className="inline-block size-2 rounded-full"
            style={{ background: CATEGORY_COLOR[categoryOf(l.label) ?? "physical"] }}
          />
          <span className="text-foreground">{ITEM_STAT_EN[l.label] ?? l.label}</span>
          <span className="text-muted">{l.label}</span>
          <span className="ml-auto pl-3 text-kw-gold">{Math.round(l.value!)}</span>
          <span className="w-12 text-right text-muted">{pct(l.value! / value.total)}</span>
        </span>
      ))}
    </span>
  );
  return (
    <Tip
      mode="float"
      focusable
      label={`屬性價值占比：${priced.map((l) => `${l.label} ${pct(l.value! / value.total)}`).join("、")}`}
      card={card}
    >
      <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90" role="img">
        <title>{`屬性價值占比：${priced.map((l) => `${l.label} ${pct(l.value! / value.total)}`).join("、")}`}</title>
        <circle cx={50} cy={50} r={R} fill="none" stroke="var(--surface-raised)" strokeWidth={12} />
        {priced.map((l, i) => (
          <circle
            key={l.label}
            cx={50}
            cy={50}
            r={R}
            fill="none"
            stroke={CATEGORY_COLOR[categoryOf(l.label) ?? "physical"]}
            strokeOpacity={categoryOf(l.label) ? 0.85 : 0.4}
            strokeWidth={12}
            strokeDasharray={`${Math.max(0, lens[i] - 1.5)} ${C}`}
            strokeDashoffset={-starts[i]}
          />
        ))}
      </svg>
    </Tip>
  );
}

const Price = ({ item }: { item: Item }) => (
  <span className="inline-flex items-center gap-1 text-xs text-kw-gold tabular-nums">
    <GoldStackIcon size={12} />
    {item.gold.total}
    {item.from.length > 0 && <span className="text-muted">（+{item.gold.base}）</span>}
  </span>
);

/** 合成樹（參考 Wiki Recipe）：每層縮排並畫連接線，節點顯示總價與合成費用。 */
export function RecipeTreeView({
  node,
  versionQuery,
  root = true,
}: {
  node: RecipeNode;
  versionQuery: string;
  root?: boolean;
}) {
  return (
    <div
      className={
        root
          ? ""
          : "relative pl-6 before:absolute before:top-4 before:left-2 before:h-px before:w-3 before:bg-border"
      }
    >
      <Link
        href={`/items/${node.item.id}${versionQuery}`}
        className="inline-flex items-center gap-2 rounded-md py-1 pr-2 hover-glow"
      >
        <ItemHover id={node.item.id} version={node.item.version}>
          <GameImage
            src={itemImageUrl(node.item.version, node.item.image)}
            alt=""
            label={node.item.name}
            size={root ? 32 : 26}
          />
        </ItemHover>
        <span className="min-w-0">
          <span className={`block truncate ${root ? "text-sm font-semibold" : "text-xs"}`}>
            {node.item.name}
          </span>
          <Price item={node.item} />
        </span>
      </Link>
      {node.children.length > 0 && (
        <div className="ml-2 border-l border-border">
          {node.children.map((c, i) => (
            <RecipeTreeView
              key={`${c.item.id}-${i}`}
              node={c}
              versionQuery={versionQuery}
              root={false}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** 性價比（參考 Wiki Cost Analysis）：可估價屬性的金幣價值對售價；每點價格由單一屬性基礎裝備推算。 */
export type PeerEfficiency = { item: Item; efficiency: number };

export function CostAnalysis({
  item,
  value,
  prices,
  peers,
  versionQuery,
}: {
  item: Item;
  value: GoldValue;
  prices: Map<string, StatPrice>;
  /** 同等級、屬性相近的裝備（含自己）的性價比，供右側比較。 */
  peers: PeerEfficiency[];
  versionQuery: string;
}) {
  if (value.lines.length === 0) return <NoteTip label="此裝備沒有可計價的屬性。" />;
  const eff = value.efficiency;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-baseline gap-3">
        <span
          className={`text-2xl font-bold tabular-nums ${eff === null ? "text-muted" : eff >= 1 ? "text-win" : "text-loss"}`}
        >
          {eff === null ? <Missing /> : pct(eff)}
        </span>
        <span className="text-xs text-muted tabular-nums">
          Stat Value{" "}
          <span className={value.total > item.gold.total ? "font-semibold text-win" : ""}>
            {Math.round(value.total)}
          </span>{" "}
          / Price {item.gold.total}
        </span>
        {/* 屬性價值高於售價（物超所值）時加顯眼標示（使用者 2026-11-12）。 */}
        {value.total > item.gold.total && (
          <Tip
            label="屬性價值高於售價：用同等屬性的基礎裝備價格換算，這件裝備比較划算。"
            mode="float"
          >
            <span className="rounded-md bg-win/15 px-2 py-0.5 text-xs font-semibold text-win tabular-nums">
              ▲ +{Math.round(value.total - item.gold.total)} Gold
            </span>
          </Tip>
        )}
      </div>
      {/* 左：圓環在上、屬性換算表在下（限寬）；右：同類裝備性價比比較。 */}
      <div className="grid items-center gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-4">
          <ValueDonut value={value} />
          <table className="w-full min-w-0 text-xs tabular-nums">
            <tbody>
              {value.lines.map((l) => {
                const p = prices.get(l.label);
                const share = l.value !== null && value.total > 0 ? l.value / value.total : null;
                return (
                  <tr key={l.label} className="border-t border-border/60">
                    <td className="py-1.5 text-muted">
                      <span
                        className="mr-1.5 inline-block size-2 rounded-full align-middle"
                        style={{
                          background:
                            l.value === null
                              ? "var(--border)"
                              : CATEGORY_COLOR[categoryOf(l.label) ?? "physical"],
                        }}
                        aria-hidden
                      />
                      {ITEM_STAT_EN[l.label] ?? l.label}
                    </td>
                    <td className="py-1.5 pl-2 text-right">
                      {l.amount}
                      {l.percent ? "%" : ""}
                    </td>
                    <td className="py-1.5 pl-2 text-right text-muted">
                      {p ? (
                        <Tip
                          label={`依據：${p.source.name}（${p.source.gold.total} 金）`}
                          mode="float"
                        >
                          <span>× {Math.round(p.gold * 100) / 100}</span>
                        </Tip>
                      ) : (
                        "未計價"
                      )}
                    </td>
                    <td className="py-1.5 pl-2 text-right text-kw-gold">
                      {l.value === null ? <Missing /> : Math.round(l.value)}
                    </td>
                    <td className="py-1.5 pl-2 text-right text-muted">
                      {share === null ? <Missing /> : pct(share)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <PeerEfficiencyList current={item} peers={peers} versionQuery={versionQuery} />
      </div>
      {/* 未計價說明收成右下角圖示（使用者 2026-11-12）。 */}
      {value.unpriced.length > 0 && (
        <div className="flex justify-end">
          <InfoTip
            align="right"
            label={`${value.unpriced.join("、")} 沒有單一屬性的基礎裝備可參考，未計入性價比。`}
          />
        </div>
      )}
    </div>
  );
}

/** 同類裝備性價比：橫條長度＝性價比，細線標出 100%（屬性價值等於售價）。 */
function PeerEfficiencyList({
  current,
  peers,
  versionQuery,
}: {
  current: Item;
  peers: PeerEfficiency[];
  versionQuery: string;
}) {
  if (peers.length < 2) return null;
  const max = Math.max(1, ...peers.map((p) => p.efficiency)) * 1.05;
  return (
    <div className="min-w-0">
      <p className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        Gold Efficiency vs Similar
        <SubTip label="同等級、屬性相近的裝備性價比（屬性價值 ÷ 售價）。">同類性價比</SubTip>
      </p>
      <ul className="space-y-0.5">
        {peers.map((p) => {
          const self = p.item.id === current.id;
          const row = (
            <>
              <ItemHover id={p.item.id} version={p.item.version}>
                <GameImage
                  src={itemImageUrl(p.item.version, p.item.image)}
                  alt=""
                  label={p.item.name}
                  size={20}
                />
              </ItemHover>
              <span className={`w-28 shrink-0 truncate text-xs ${self ? "font-semibold" : ""}`}>
                {p.item.name}
              </span>
              <span
                aria-hidden
                className="relative h-1.5 min-w-0 flex-1 rounded-full bg-surface-raised"
              >
                <span
                  className={`motion-grow-x absolute inset-y-0 left-0 rounded-full ${p.efficiency >= 1 ? "fade-win" : "fade-loss"}`}
                  style={{ width: `${(p.efficiency / max) * 100}%` }}
                />
                <span
                  className="absolute -inset-y-0.5 w-px bg-foreground/50"
                  style={{ left: `${(1 / max) * 100}%` }}
                />
              </span>
              <span
                className={`w-12 shrink-0 text-right text-xs tabular-nums ${p.efficiency >= 1 ? "text-win" : "text-loss"}`}
              >
                {pct(p.efficiency)}
              </span>
            </>
          );
          return (
            <li key={p.item.id}>
              {self ? (
                <div className="flex items-center gap-2 rounded-md bg-surface-raised px-1.5 py-1">
                  {row}
                </div>
              ) : (
                <Link
                  href={`/items/${p.item.id}${versionQuery}`}
                  className="flex items-center gap-2 rounded-md px-1.5 py-1 hover-glow"
                >
                  {row}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 裝備小卡清單（可合成、類似裝備）：圖示＋名稱＋價格，自動欄數。 */
export function ItemCardList({ items, versionQuery }: { items: Item[]; versionQuery: string }) {
  if (items.length === 0) return <p className="text-sm text-muted">無</p>;
  return (
    <ul className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(12rem,1fr))]">
      {items.map((i) => (
        <li key={i.id}>
          <Link
            href={`/items/${i.id}${versionQuery}`}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover-glow"
          >
            <ItemHover id={i.id} version={i.version}>
              <GameImage src={itemImageUrl(i.version, i.image)} alt="" label={i.name} size={28} />
            </ItemHover>
            <span className="min-w-0">
              <span className="block truncate text-sm">{i.name}</span>
              <Price item={i} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
