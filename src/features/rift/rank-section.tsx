"use client";

/**
 * 地圖頁的 Rank 分頁（使用者 2026-11-11，ADR-390／394）：段位卡（主視覺）、段位分布圖、晉降級、掉分、
 * 各伺服器頂尖段位門檻、本季賽制。區塊小標英文主標＋淡色中文副標；來源與資料時間放 InfoTip，
 * 沒有官方原文或資料不足的用 NoteTip。
 */
import { useState } from "react";
import { RankEmblem } from "@/features/rankings/rank-emblem";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { InfoTip, NoteTip } from "@/features/common/tip";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import {
  APEX_NOTE,
  APEX_SEATS,
  DECAY_NOTE,
  DECAY_RULES,
  LADDER_RULES,
  RULES_SOURCE,
  SEASON_NOTE,
  SEASON_RULES,
  type RankedTier,
} from "@/lib/ranked/ranked-rules";
import type { ApexCutoffsFile, ApexLadder } from "@/server/services/rankings/apex-cutoffs-service";
import type { RankDistributionFile } from "@/server/services/rankings/rank-distribution-service";
import { DistributionChart, TierCards, useRankDistribution } from "./rank-visuals";
import { HeroBackdrop, RankFrame, TierDetail } from "./rank-stage";
import { Missing } from "@/features/common/missing";

/** Riot API 每區大師榜最多回 1 萬筆，剛好 1 萬代表實際更多。 */
const MASTER_CAP = 10_000;

const int = (v: number) => v.toLocaleString("en-US");
/** 台北時間「11/11 12:20」；自己算，不用 toLocaleString（伺服器與瀏覽器的 ICU 輸出不同會 hydration 失敗）。 */
const dateTime = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hm}`;
};

function Heading({
  title,
  sub,
  tip,
  extra,
  spacing = "mb-3",
}: {
  title: string;
  sub: string;
  tip?: React.ReactNode;
  /** 標題列右側的控制項（例如伺服器切換）；有它時不畫淡出細線。 */
  extra?: React.ReactNode;
  /** 與下方內容的間距；段位卡頂端的小徽記、分布圖頂端刻度會往上凸，要多留一點（ADR-396）。 */
  spacing?: string;
}) {
  return (
    <h2
      className={`${spacing} flex items-center gap-1.5 text-sm text-muted ${extra ? "" : "section-label"}`}
    >
      {title}
      <span className="section-sub">{sub}</span>
      {tip}
      {extra}
    </h2>
  );
}

/** 表頭「Tier」與下方段位名稱切齊：讓出徽章寬度（RankEmblem 寬為高度的 1.6 倍）加 gap-2。 */
function TierHead({ emblemHeight }: { emblemHeight: number }) {
  return <span style={{ paddingLeft: Math.round(emblemHeight * 1.6) + 8 }}>Tier</span>;
}

function RuleList({ rules }: { rules: ReadonlyArray<{ label: string; text: string }> }) {
  return (
    <dl className="divide-y divide-border/40 text-sm">
      {rules.map((r) => (
        <div key={r.label} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 py-2">
          <dt className="text-muted">{r.label}</dt>
          <dd className="leading-relaxed text-foreground/85">
            <HighlightNumbers text={r.text} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function RankSection({
  cutoffs,
  distribution,
}: {
  cutoffs: ApexCutoffsFile | null;
  distribution: RankDistributionFile | null;
}) {
  const rulesTip = `來源：${RULES_SOURCE.name}（${RULES_SOURCE.verifiedAt} 查證，個人非商用）`;
  const { region, setRegion, summary } = useRankDistribution(distribution);
  // hovered：目前指著的段位（段位卡與分布直條連動）；pinned：手機點按選中的段位（再點一次取消）。
  // 整頁外框、中央大徽章與詳情跟著目前的段位，桌機移開就恢復預設，不停在最後一個（ADR-397）。
  const [hovered, setHovered] = useState<RankedTier | null>(null);
  const [pinned, setPinned] = useState<RankedTier | null>(null);
  const active = hovered ?? pinned;
  const togglePinned = (t: RankedTier) => setPinned((p) => (p === t ? null : t));
  // 詳情預設顯示最多人的段位；沒有指著任何段位時外框是中性灰。
  const peak = summary.tiers.reduce<RankedTier>(
    (a, b) => (b.share > (summary.tiers.find((x) => x.tier === a)?.share ?? 0) ? b.tier : a),
    "gold",
  );
  return (
    <RankFrame tier={active}>
      <div className="space-y-10">
        <section aria-label="段位" className="relative">
          <HeroBackdrop tier={active} />
          <Heading
            title="Tiers"
            sub="段位"
            spacing="mb-7"
            tip={
              <InfoTip label="懸停段位卡（手機點按）：整頁外框、中央徽章與下方詳情換成該段位，分布圖的同一段位也會亮起。Top 是該段位以上的累計比例。卡片說明依 boostroyal.cn 段位介紹改寫（實力描述為該頁經驗說法），規則數字對照 Riot 官方支援頁，2026-11-11 查證。" />
            }
          />
          <TierCards
            summary={summary}
            hovered={hovered}
            active={pinned}
            onHover={setHovered}
            onSelect={togglePinned}
          />
          <div className="mt-10">
            <TierDetail tier={active ?? peak} summary={summary} cutoffs={cutoffs} />
          </div>
        </section>
        {/* 兩欄兩列：每列左右的區塊小標切齊（ADR-393）。第一列 Distribution｜Ladder，第二列 Apex Cutoffs｜Decay＋Season。 */}
        <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <DistributionChart
              file={distribution}
              region={region}
              setRegion={setRegion}
              summary={summary}
              hovered={hovered}
              onHover={setHovered}
              heading={(tip, extra) => (
                <Heading
                  title="Distribution"
                  sub="段位分布"
                  tip={tip}
                  extra={extra}
                  spacing="mb-7"
                />
              )}
            />
          </div>
          <section aria-label="晉降級" className="min-w-0">
            <Heading
              title="Ladder"
              sub="晉級與降級"
              spacing="mb-7"
              tip={<InfoTip label={rulesTip} />}
            />
            <RuleList rules={LADDER_RULES} />
          </section>
          <div className="min-w-0">
            <ApexTable cutoffs={cutoffs} distribution={distribution} />
          </div>
          <div className="min-w-0 space-y-10">
            <section aria-label="掉分">
              <Heading title="Decay" sub="掉分" tip={<InfoTip label={DECAY_NOTE} />} />
              <DecayTable />
            </section>
            <section aria-label="本季賽制">
              <Heading title="Season 2026" sub="本季賽制" tip={<NoteTip label={SEASON_NOTE} />} />
              <RuleList rules={SEASON_RULES} />
            </section>
          </div>
        </div>
      </div>
    </RankFrame>
  );
}

function DecayTable() {
  return (
    <table className="data-table w-full text-sm">
      <thead>
        <tr>
          <th className="text-left">
            <TierHead emblemHeight={22} />
          </th>
          <th className="text-right">Days / Game</th>
          <th className="text-right">Max Days</th>
          <th className="text-right">LP / Day</th>
        </tr>
      </thead>
      <tbody>
        {DECAY_RULES.map((d) => (
          <tr key={d.label}>
            <td>
              <span className="flex items-center gap-2 font-semibold">
                <RankEmblem tier={d.tiers[0]} height={22} />
                {d.label}
              </span>
            </td>
            <td className="text-right tabular-nums">+{d.daysPerGame}</td>
            <td className="text-right tabular-nums">{d.maxDays}</td>
            <td className="text-right text-loss tabular-nums">−{d.lpPerDay}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type ApexSortKey = "challenger" | "grandmaster" | "master" | "share";

/**
 * 各伺服器目前的菁英、宗師門檻（榜上最低 LP）與人數。預設依菁英門檻由高到低（使用者 2026-11-11，ADR-396）；
 * 表頭可點擊換排序（同欄再點切換高低），寫法同站內排行表的 ↓↑。
 * 「Chall %」＝菁英人數 ÷ 該伺服器有段位的單雙排人數（OP.GG 分布），比單看 LP 更能比較擠進菁英的難度。
 */
function ApexTable({
  cutoffs,
  distribution,
}: {
  cutoffs: ApexCutoffsFile | null;
  distribution: RankDistributionFile | null;
}) {
  const [sort, setSort] = useState<{ key: ApexSortKey; desc: boolean }>({
    key: "challenger",
    desc: true,
  });
  const totals = new Map(
    (distribution?.regions ?? []).map((r) => [
      r.platform,
      r.rows.reduce((n, x) => n + x.players, 0),
    ]),
  );
  const rows = (cutoffs?.platforms ?? []).map((r) => {
    const total = totals.get(r.platform);
    return { ...r, share: total ? (r.challenger.players / total) * 100 : null };
  });
  const label = (id: string) => RIOT_PLATFORMS.find((p) => p.id === id)?.label ?? id;
  const times = [...new Set(rows.map((r) => dateTime(r.fetchedAt)))];
  const tip = `${APEX_NOTE}來源：Riot API league-v4（個人非商用），取得時間 ${times.join("、") || "–"}（台北）。門檻是榜上最低 LP；名額上限依 Riot 官方表，表上沒列的伺服器只顯示人數。Chall % 是菁英人數除以該伺服器有段位的單雙排人數（OP.GG），越小越難擠進菁英。點表頭可換排序。`;
  const value = (r: (typeof rows)[number], key: ApexSortKey) =>
    key === "share" ? r.share : key === "master" ? r.master.players : r[key].minLp;
  const sorted = [...rows].sort((a, b) => {
    const [x, y] = [value(a, sort.key) ?? -Infinity, value(b, sort.key) ?? -Infinity];
    return sort.desc ? y - x : x - y;
  });
  // 各欄最該注意的值用暗黃色（UI_DESIGN 第 16、40 條）：門檻最高、占比最小（最難）。
  const extreme = (key: ApexSortKey, pick: "max" | "min") => {
    const vals = rows.map((r) => value(r, key)).filter((v): v is number => v !== null);
    return vals.length ? (pick === "max" ? Math.max(...vals) : Math.min(...vals)) : null;
  };
  const topC = extreme("challenger", "max");
  const topG = extreme("grandmaster", "max");
  const minShare = extreme("share", "min");
  /** 門檻 LP 在上、人數（／名額上限）在下，一格一個段位。 */
  const cell = (ladder: ApexLadder, seats: number | undefined, top: number | null) => (
    <td className="text-right tabular-nums">
      <span className="flex flex-col items-end gap-1 leading-none">
        <span className={`font-semibold ${ladder.minLp === top ? "text-accent" : ""}`}>
          {ladder.minLp === null ? <Missing /> : `${int(ladder.minLp)} LP`}
        </span>
        <span className="text-[11px] text-muted">
          {int(ladder.players)}
          {seats ? ` / ${seats}` : ""} 人
        </span>
      </span>
    </td>
  );
  // 換欄時：LP 與人數預設高到低，占比預設低到高（最難的在上）。
  const toggle = (key: ApexSortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "share" }));
  const head = (key: ApexSortKey, content: React.ReactNode, title: string) => (
    <th
      className="text-right"
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined}
    >
      <button
        type="button"
        onClick={() => toggle(key)}
        aria-label={`依 ${title} 排序`}
        className={`group/sort relative inline-flex items-center gap-1 ${sort.key === key ? "glow-on" : "hover:text-foreground"}`}
      >
        {content}
        {/* 目前排序的欄位顯示 ↓／↑；其他欄滑過時淡淡顯示 ↕。箭頭浮在右側、不佔寬度，表頭仍與數字對齊。 */}
        <span
          aria-hidden="true"
          className={`absolute left-full ml-0.5 ${sort.key === key ? "" : "opacity-0 transition-opacity group-hover/sort:opacity-50"}`}
        >
          {sort.key === key ? (sort.desc ? "↓" : "↑") : "↕"}
        </span>
      </button>
    </th>
  );
  const tierHead = (tier: "challenger" | "grandmaster" | "master", name: string) => (
    <>
      <RankEmblem tier={tier} height={18} />
      {/* 手機只留徽章。 */}
      <span className="hidden sm:inline">{name}</span>
    </>
  );
  return (
    <section aria-label="頂尖段位門檻">
      <Heading title="Apex Cutoffs" sub="頂尖段位門檻" tip={<InfoTip label={tip} />} />
      {rows.length === 0 ? (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          還沒有門檻資料
          <NoteTip label="執行 npm run sync:apex-cutoffs 從 Riot API 抓取（需要 RIOT_API_KEY）。" />
        </p>
      ) : (
        <div className="overflow-x-auto">
          {/* 最後一欄右側留箭頭空間（同站內可排序表格）。 */}
          <table className="data-table w-full min-w-[26rem] text-sm whitespace-nowrap [&_tr>*:last-child]:pr-6">
            <thead>
              <tr>
                <th className="text-left">Server</th>
                {head("challenger", tierHead("challenger", "Challenger"), "菁英門檻")}
                {head("grandmaster", tierHead("grandmaster", "GM"), "宗師門檻")}
                {head("master", tierHead("master", "Master"), "大師人數")}
                {head("share", "Chall %", "菁英占比")}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const seats = APEX_SEATS[r.platform];
                // 台灣（本站使用者所在伺服器）不固定在第一列，只把名稱加微光方便找到。
                const home = r.platform === "tw2";
                return (
                  <tr key={r.platform}>
                    <td className={`font-semibold ${home ? "glow-on" : ""}`}>
                      {label(r.platform)}
                    </td>
                    {cell(r.challenger, seats?.challenger, topC)}
                    {cell(r.grandmaster, seats?.grandmaster, topG)}
                    <td className="text-right text-muted tabular-nums">
                      {r.master.players >= MASTER_CAP
                        ? `${int(MASTER_CAP)}+`
                        : int(r.master.players)}
                    </td>
                    <td
                      className={`text-right tabular-nums ${r.share !== null && r.share === minShare ? "font-semibold text-accent" : ""}`}
                    >
                      {r.share === null ? <Missing /> : `${r.share.toFixed(3)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
