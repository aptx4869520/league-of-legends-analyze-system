/**
 * 地圖頁的 Rank 分頁（使用者 2026-11-11，ADR-390）：段位與分布、晉降級、掉分、各伺服器頂尖段位門檻、本季賽制。
 * 依 UI_DESIGN：無卡片、細線分隔；區塊小標英文主標＋淡色中文副標；數字附比例條（漸層），
 * 只讓最多人的段位用暗黃色；來源與資料日期放 InfoTip，沒有官方原文或資料不足的用 NoteTip。
 */
import { RankEmblem } from "@/features/rankings/rank-emblem";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import {
  APEX_NOTE,
  APEX_SEATS,
  DECAY_NOTE,
  DECAY_RULES,
  DISTRIBUTION_SOURCE,
  LADDER_RULES,
  RULES_SOURCE,
  SEASON_NOTE,
  SEASON_RULES,
  TIERS,
} from "@/lib/ranked/ranked-rules";
import type { ApexCutoffsFile, ApexLadder } from "@/server/services/rankings/apex-cutoffs-service";

/** Riot API 每區大師榜最多回 1 萬筆，剛好 1 萬代表實際更多。 */
const MASTER_CAP = 10_000;

const pct = (v: number) => (v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
const int = (v: number) => v.toLocaleString("en-US");
/** 台北時間「11/11 12:20」；自己算，不用 toLocaleString（伺服器與瀏覽器的 ICU 輸出不同會 hydration 失敗）。 */
const dateTime = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hm}`;
};

function Heading({ title, sub, tip }: { title: string; sub: string; tip?: React.ReactNode }) {
  return (
    <h2 className="section-label mb-3 flex items-center gap-1.5 text-sm text-muted">
      {title}
      <span className="section-sub">{sub}</span>
      {tip}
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

export function RankSection({ cutoffs }: { cutoffs: ApexCutoffsFile | null }) {
  const rulesTip = `來源：${RULES_SOURCE.name}（${RULES_SOURCE.verifiedAt} 查證，個人非商用）`;
  return (
    // 兩欄兩列（緊湊不撐寬）：每列左右的區塊小標切齊（使用者 2026-11-11：「全部的 TITLE 都對齊」）。
    // 第一列 Tiers｜Ladder＋Decay，第二列 Apex Cutoffs｜Season；手機改單欄、依原順序往下排。
    <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <TierLadder />
      </div>
      <div className="min-w-0 space-y-10">
        <section aria-label="晉降級">
          <Heading title="Ladder" sub="晉級與降級" tip={<InfoTip label={rulesTip} />} />
          <RuleList rules={LADDER_RULES} />
        </section>
        <section aria-label="掉分">
          <Heading title="Decay" sub="掉分" tip={<InfoTip label={DECAY_NOTE} />} />
          <DecayTable />
        </section>
      </div>
      <div className="min-w-0">
        <ApexTable cutoffs={cutoffs} />
      </div>
      <section aria-label="本季賽制" className="min-w-0">
        <Heading title="Season 2026" sub="本季賽制" tip={<NoteTip label={SEASON_NOTE} />} />
        <RuleList rules={SEASON_RULES} />
      </section>
    </div>
  );
}

/** 段位由高到低，附分級與玩家占比（比例條以最多人的段位為滿）。 */
function TierLadder() {
  const top = Math.max(...TIERS.map((t) => t.share));
  const tip = `來源：${DISTRIBUTION_SOURCE.name}，${DISTRIBUTION_SOURCE.asOf} 快照；${DISTRIBUTION_SOURCE.scope}。Riot 沒有公開段位分布，這是第三方從排位榜整理的數字，每天會變。`;
  return (
    <section aria-label="段位與分布">
      <Heading title="Tiers" sub="段位與分布" tip={<InfoTip label={tip} />} />
      <table className="data-table w-full text-sm">
        <thead>
          <tr>
            <th className="text-left">
              <TierHead emblemHeight={26} />
            </th>
            <th className="text-left">Players</th>
            <th className="text-right">Top</th>
          </tr>
        </thead>
        <tbody>
          {[...TIERS].reverse().map((t) => {
            const peak = t.share === top;
            return (
              <tr key={t.id}>
                <td className="whitespace-nowrap">
                  {/* 分級改放懸停（IV–I 或 LP 排名），表格不多一欄。外層 flex：Tip 是行內元素，
                      直接放在格內會落在文字基線上，比同列的百分比高一點。 */}
                  <span className="flex items-center">
                    <Tip
                      label={t.divisions ? "分 IV、III、II、I 四級" : "不分級，依 LP 排名"}
                      mode="float"
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <RankEmblem tier={t.id} height={26} />
                        {t.name}
                      </span>
                    </Tip>
                  </span>
                </td>
                <td className="w-1/2">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-foreground/5">
                      <span
                        className={`block h-full rounded-full bg-linear-to-r ${peak ? "from-accent/30 to-accent" : "from-foreground/10 to-foreground/45"}`}
                        style={{ width: `${Math.max((t.share / top) * 100, 1)}%` }}
                      />
                    </span>
                    <span
                      className={`w-14 text-right tabular-nums ${peak ? "font-semibold text-accent" : ""}`}
                    >
                      {t.estimated ? "≈" : ""}
                      {pct(t.share)}%
                    </span>
                  </span>
                </td>
                <td className="text-right text-muted tabular-nums">{pct(t.topShare)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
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
