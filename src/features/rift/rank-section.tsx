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
}: {
  title: string;
  sub: string;
  tip?: React.ReactNode;
  /** 標題列右側的控制項（例如伺服器切換）；有它時不畫淡出細線。 */
  extra?: React.ReactNode;
}) {
  return (
    <h2
      className={`mb-3 flex items-center gap-1.5 text-sm text-muted ${extra ? "" : "section-label"}`}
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
  // 段位卡與分布直條共用懸停：指到其中一個，另一個對應的段位也亮起。
  const [hovered, setHovered] = useState<RankedTier | null>(null);
  return (
    <div className="space-y-10">
      <section aria-label="段位">
        <Heading
          title="Tiers"
          sub="段位"
          tip={
            <InfoTip label="懸停卡片外框會亮起，下方分布圖的同一段位也會跟著亮。Top 是該段位以上的累計比例。" />
          }
        />
        <TierCards summary={summary} hovered={hovered} onHover={setHovered} />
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
              <Heading title="Distribution" sub="段位分布" tip={tip} extra={extra} />
            )}
          />
        </div>
        <section aria-label="晉降級" className="min-w-0">
          <Heading title="Ladder" sub="晉級與降級" tip={<InfoTip label={rulesTip} />} />
          <RuleList rules={LADDER_RULES} />
        </section>
        <div className="min-w-0">
          <ApexTable cutoffs={cutoffs} />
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

/** 各伺服器目前的菁英、宗師門檻（榜上最低 LP）與人數。 */
function ApexTable({ cutoffs }: { cutoffs: ApexCutoffsFile | null }) {
  const rows = cutoffs?.platforms ?? [];
  const label = (id: string) => RIOT_PLATFORMS.find((p) => p.id === id)?.label ?? id;
  const times = [...new Set(rows.map((r) => dateTime(r.fetchedAt)))];
  const tip = `${APEX_NOTE}來源：Riot API league-v4（個人非商用），取得時間 ${times.join("、") || "–"}（台北）。門檻是榜上最低 LP；名額上限依 Riot 官方表，表上沒列的伺服器只顯示人數。`;
  // 各欄門檻最高的伺服器用暗黃色（UI_DESIGN 第 16、40 條：只讓該注意的數字跳出來）。
  const highest = (pick: (r: (typeof rows)[number]) => number | null) =>
    Math.max(...rows.map((r) => pick(r) ?? -1));
  const topC = highest((r) => r.challenger.minLp);
  const topG = highest((r) => r.grandmaster.minLp);
  /** 門檻 LP 在上、人數（／名額上限）在下，一格一個段位。 */
  const cell = (ladder: ApexLadder, seats: number | undefined, top: number) => (
    <td className="text-right tabular-nums">
      <span className="flex flex-col items-end gap-1 leading-none">
        <span className={`font-semibold ${ladder.minLp === top ? "text-accent" : ""}`}>
          {ladder.minLp === null ? "–" : `${int(ladder.minLp)} LP`}
        </span>
        <span className="text-[11px] text-muted">
          {int(ladder.players)}
          {seats ? ` / ${seats}` : ""} 人
        </span>
      </span>
    </td>
  );
  const head = (tier: "challenger" | "grandmaster" | "master", name: string) => (
    <th className="text-right">
      <span className="inline-flex items-center gap-1">
        <RankEmblem tier={tier} height={18} />
        {/* 手機只留徽章（名稱放懸停的 aria-label 用不到，表頭徽章本身可辨識）。 */}
        <span className="hidden sm:inline">{name}</span>
      </span>
    </th>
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
          <table className="data-table w-full min-w-[22rem] text-sm whitespace-nowrap">
            <thead>
              <tr>
                <th className="text-left">Server</th>
                {head("challenger", "Challenger")}
                {head("grandmaster", "GM")}
                {head("master", "Master")}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const seats = APEX_SEATS[r.platform];
                return (
                  <tr key={r.platform}>
                    <td className="font-semibold">{label(r.platform)}</td>
                    {cell(r.challenger, seats?.challenger, topC)}
                    {cell(r.grandmaster, seats?.grandmaster, topG)}
                    <td className="text-right text-muted tabular-nums">
                      {r.master.players >= MASTER_CAP
                        ? `${int(MASTER_CAP)}+`
                        : int(r.master.players)}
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
