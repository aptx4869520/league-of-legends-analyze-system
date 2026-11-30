/**
 * BP 頁「Records」分頁（ADR-459）：選定隊伍近期對局的 BP。依系列賽分組，每局一列，
 * 左邊是該隊（底色＝藍紅方、先後選、5 禁、依路線 5 選，金色數字＝選角順位 1–7），右邊對手鏡像。
 * 伺服器元件：資料在伺服器組好，英雄圖示（懸停資訊卡、點擊進英雄頁）與篩選控制項是用戶端元件。
 */
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { FilterMenu, type FilterMenuItem } from "@/features/common/filter-menu";
import { CalendarDays, Crown, ListOrdered, Tag, Trophy } from "@/features/common/icons";
import { SubTip, Tip } from "@/features/common/tip";
import { MiniBar, RoleIcon, SplitBar, formatPct, probabilityTone } from "@/features/common/viz";
import { ChampionIcon } from "@/features/catalog/champion-icon";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import type {
  RecordGame,
  RecordOptions,
  RecordSeries,
  RecordSide,
  RecordSummary,
} from "@/server/services/draft/bp-records";
import { RECORD_ROLES } from "@/server/services/draft/bp-records";
import {
  RecordsDateRange,
  RecordsNoTeam,
  RecordsTeamPicker,
  type RecordTeamOption,
} from "./bp-records-controls";
import { Missing, orMissing } from "@/features/common/missing";

export interface RecordChampion {
  name: string;
  slug: string;
  image: string;
}

export interface RecordQuery {
  team: string;
  comp: string;
  season: string;
  patch: string;
  from: string;
  to: string;
  n: string;
}

/** 場數上限選項（局）；0＝不限。 */
export const RECORD_LIMITS = [0, 20, 50, 100] as const;

const PRIORITY_NOTE =
  "選邊權（First Selection）資料庫沒有記錄，依賽制推算：第 2 局起由前一局敗方取得，可選藍紅方或先後選，另一隊再選另一項；第 1 局不明。";

const mmss = (s: number | null) =>
  s === null ? "–" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** 「Main Event · Semifinals」只留最後一段。 */
const stageOf = (stage: string | null) => stage?.split("·").at(-1)?.trim() ?? null;

export function BpRecordsView({
  query,
  hrefOf,
  teams,
  team,
  options,
  data,
  champions,
  version,
  logos,
}: {
  query: RecordQuery;
  /** 改參數後的網址（伺服器組好給篩選選單）。 */
  hrefOf: (patch: Partial<RecordQuery>) => string;
  teams: RecordTeamOption[];
  team: RecordTeamOption | null;
  options: RecordOptions | null;
  data: { series: RecordSeries[]; summary: RecordSummary } | null;
  champions: Map<string, RecordChampion>;
  version: string;
  logos: Map<string, string | null>;
}) {
  const menu = (
    key: keyof RecordQuery,
    first: { label: string; value: string },
    values: Array<{ label: string; value: string; icon?: ReactNode }>,
  ): FilterMenuItem[] =>
    [first as { label: string; value: string; icon?: ReactNode }, ...values].map((v) => ({
      key: v.value || "all",
      label: v.label,
      href: hrefOf({ [key]: v.value }),
      active: query[key] === v.value,
      icon: v.icon,
    }));

  return (
    <section
      aria-label="BP 紀錄"
      // 寬螢幕（≥1320）整塊撐滿、左緣對齊分頁列，圖示放大；較窄時收成表格寬並置中（使用者 2026-11-14 選 C，ADR-468）。
      className="mx-auto mt-3 w-fit max-w-full min-[1320px]:w-full"
    >
      {/* 篩選列：隊伍、賽事、賽季、版本、日期、場數（UI_DESIGN 原則 18：次要篩選用下拉圖示）。 */}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <RecordsTeamPicker teams={teams} current={team} />
        {options && (
          <>
            <span aria-hidden="true" className="mx-1 h-4 v-rule" />
            <FilterMenu
              label="賽事"
              icon={<Trophy size={15} aria-hidden="true" />}
              items={menu(
                "comp",
                { label: "All competitions", value: "" },
                options.competitions.map((c) => ({
                  label: `${c.code} · ${c.name}`,
                  value: c.id,
                  icon: <CompetitionMark competition={c} size={15} />,
                })),
              )}
            />
            <FilterMenu
              label="賽季"
              icon={<CalendarDays size={15} aria-hidden="true" />}
              items={menu(
                "season",
                { label: "All seasons", value: "all" },
                options.seasons.map((y) => ({ label: y, value: y })),
              ).map((i) => (i.key === "all" ? { ...i, active: query.season === "all" } : i))}
            />
            <FilterMenu
              label="版本"
              icon={<Tag size={15} aria-hidden="true" />}
              items={menu(
                "patch",
                { label: "All patches", value: "" },
                options.patches.map((p) => ({ label: p, value: p })),
              )}
            />
            <FilterMenu
              label="場數"
              icon={<ListOrdered size={15} aria-hidden="true" />}
              items={menu(
                "n",
                { label: "All games", value: "" },
                RECORD_LIMITS.filter((n) => n > 0).map((n) => ({
                  label: `Last ${n} games`,
                  value: String(n),
                })),
              )}
            />
            <span aria-hidden="true" className="mx-1 h-4 v-rule" />
            <RecordsDateRange from={query.from} to={query.to} />
          </>
        )}
      </div>

      {!team ? (
        <RecordsNoTeam teams={teams} checkSaved={!query.team} />
      ) : !data || data.series.length === 0 ? (
        <p className="mt-6 text-sm text-muted">這些條件下沒有已完成的對局。</p>
      ) : (
        <>
          <Summary
            summary={data.summary}
            code={team.code}
            top={topChampions(data.series, champions)}
            version={version}
          />
          <RecordsTable
            teamId={team.id}
            series={data.series}
            champions={champions}
            version={version}
            logos={logos}
          />
        </>
      )}
    </section>
  );
}

/**
 * 摘要的一格（使用者 2026-11-14：一長串數字太亂）：上方英文標籤＋淡色中文副標（說明收進副標懸停），
 * 中間一個主要數字，下方一行比例條＋次要數字。格與格之間細直線分隔。
 */
function Stat({
  label,
  sub,
  tip,
  value,
  children,
}: {
  label: string;
  sub: string;
  tip?: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 px-3 first:pl-0 last:pr-0">
      <span className="flex items-center gap-1.5">
        <span className="bp-label">{label}</span>
        {tip ? <SubTip label={tip}>{sub}</SubTip> : <span className="section-sub">{sub}</span>}
      </span>
      <span className="text-lg leading-tight font-semibold">{orMissing(value)}</span>
      <span className="flex h-4 items-center gap-2 text-[11px] whitespace-nowrap text-muted">
        {children}
      </span>
    </div>
  );
}

/** 摘要比例條長度（使用者 2026-11-14：拉長）：寬螢幕 96px；窄版要放下七格，維持 48px。 */
const BAR_W = "w-12 min-[1320px]:w-24";

/** 藍紅方比例條：藍由左、紅由右，中間留縫（陣營色，不是好壞）。 */
function SideSplit({ blue, red }: { blue: number; red: number }) {
  return (
    <span className={BAR_W}>
      <SplitBar
        left={blue}
        right={red}
        leftClass="bg-blue-side/75"
        rightClass="bg-red-side/75"
        height="h-0.5"
      />
    </span>
  );
}

function Summary({
  summary: s,
  code,
  top,
  version,
}: {
  summary: RecordSummary;
  code: string;
  top: { picks: TopChampion[]; bans: TopChampion[] };
  version: string;
}) {
  const wr = s.games > 0 ? s.wins / s.games : null;
  const blue = s.games > 0 ? s.blue / s.games : null;
  const first = s.orderKnown > 0 ? s.firstPick / s.orderKnown : null;
  const p = s.priority;
  const pBlue = p.games > 0 ? p.blue / p.games : null;
  const pFirstN = p.first + p.second;
  const pFirst = pFirstN > 0 ? p.first / pFirstN : null;
  const pct = (v: number | null) => (v === null ? "–" : formatPct(v, 0));
  return (
    // 撐滿表格寬度、平均分散（使用者 2026-11-14：右邊空著），窄時換行。
    <div className="mt-4 flex flex-wrap items-start justify-between gap-y-3 divide-v-rule tabular-nums">
      <Stat
        label="Games"
        sub="場數"
        tip="開始到結束的時間；開始時間不可靠的局不計入平均。"
        value={s.games}
      >
        <span>Avg {orMissing(mmss(s.avgDurationS), true)}</span>
      </Stat>
      <Stat
        label="WR"
        sub="勝率"
        value={<span className={wr === null ? "" : probabilityTone(wr)}>{orMissing(pct(wr))}</span>}
      >
        <MiniBar
          ratio={wr}
          className={wr !== null && wr < 0.5 ? "fade-loss" : "fade-win"}
          width={BAR_W}
        />
        <span>
          {s.wins}W {s.games - s.wins}L
        </span>
      </Stat>
      <Stat
        label="Blue Side"
        sub="藍方"
        tip={`${code} 在藍方的場次比例（所有場次）。`}
        value={pct(blue)}
      >
        <SideSplit blue={s.blue} red={s.games - s.blue} />
        <span>
          {s.blue} / {s.games - s.blue}
        </span>
      </Stat>
      <Stat
        label="1st Pick"
        sub="先選"
        tip={`${code} 拿到第一手選用的比例（有完整 BP 順序的場次）。`}
        value={pct(first)}
      >
        <MiniBar ratio={first} className="bg-foreground/60" width={BAR_W} />
        <span>
          {s.firstPick} / {s.orderKnown}
        </span>
      </Stat>
      <Stat
        label="Priority"
        sub="選邊權"
        tip={PRIORITY_NOTE}
        value={p.games > 0 ? `${p.games} G` : "–"}
      >
        {p.games > 0 && (
          <>
            <Tip label={`有選邊權時最後在藍方 ${p.blue} 場、紅方 ${p.red} 場`} mode="float" nowrap>
              <span className="flex items-center gap-1.5">
                <SideSplit blue={p.blue} red={p.red} />
                <span>Blue {orMissing(pct(pBlue), true)}</span>
              </span>
            </Tip>
            <Tip
              label={`有選邊權時最後先選 ${p.first} 場、後選 ${p.second} 場`}
              mode="float"
              nowrap
            >
              <span>1st {orMissing(pct(pFirst), true)}</span>
            </Tip>
          </>
        )}
      </Stat>
      <TopStat
        label="Top Picks"
        sub="常用"
        tip={`${code} 選用次數最多的英雄；上排場數（G），下排勝率（%）。`}
        list={top.picks}
        version={version}
        games={s.games}
        kind="pick"
      />
      <TopStat
        label="Top Bans"
        sub="常禁"
        tip={`${code} 自己禁用次數最多的英雄；上排禁用場數（G），下排禁用率（%，佔全部場次）。`}
        list={top.bans}
        version={version}
        games={s.games}
        kind="ban"
      />
    </div>
  );
}

interface TopChampion {
  id: string;
  champion: RecordChampion;
  count: number;
  wins: number;
}

/** 該隊選用、禁用次數最多的前 3 名（同次數依勝場、再依 id，結果固定）。 */
function topChampions(
  series: RecordSeries[],
  champions: Map<string, RecordChampion>,
): { picks: TopChampion[]; bans: TopChampion[] } {
  const picks = new Map<string, { count: number; wins: number }>();
  const bans = new Map<string, { count: number; wins: number }>();
  for (const s of series)
    for (const g of s.games) {
      const won = g.winnerId === g.us.teamId ? 1 : 0;
      for (const p of Object.values(g.us.picks)) {
        if (!p) continue;
        const v = picks.get(p.championId) ?? { count: 0, wins: 0 };
        picks.set(p.championId, { count: v.count + 1, wins: v.wins + won });
      }
      for (const b of g.us.bans) {
        if (!b) continue;
        const v = bans.get(b) ?? { count: 0, wins: 0 };
        bans.set(b, { count: v.count + 1, wins: v.wins + won });
      }
    }
  const rank = (m: Map<string, { count: number; wins: number }>) =>
    [...m.entries()]
      .filter(([id]) => champions.has(id))
      .sort((a, b) => b[1].count - a[1].count || b[1].wins - a[1].wins || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([id, v]) => ({ id, champion: champions.get(id)!, ...v }));
  return { picks: rank(picks), bans: rank(bans) };
}

/**
 * 前 3 名英雄（使用者 2026-11-14：置中、G 與 % 上下排）：圖示一排（懸停資訊卡、點擊進英雄頁），
 * 下方逐欄對齊兩排數字：上排場數 G，下排百分比。選用的 % 是勝率（紅綠）；禁用的 % 是禁用率（禁用場數 ÷ 總場數，
 * 使用量不上色，UI_DESIGN 原則 40）。
 */
function TopStat({
  label,
  sub,
  tip,
  list,
  version,
  games,
  kind,
}: {
  label: string;
  sub: string;
  tip: string;
  list: TopChampion[];
  version: string;
  /** 總場數（禁用率的分母）。 */
  games: number;
  kind: "pick" | "ban";
}) {
  return (
    <div className="flex flex-col items-center gap-1 px-3 first:pl-0 last:pr-0">
      <span className="flex items-center gap-1.5">
        <span className="bp-label">{label}</span>
        <SubTip label={tip}>{sub}</SubTip>
      </span>
      {list.length === 0 ? (
        <Missing className="text-lg leading-tight font-semibold" />
      ) : (
        <span className="flex gap-1">
          {list.map((t) => {
            const rate = kind === "pick" ? t.wins / t.count : games > 0 ? t.count / games : 0;
            const note =
              kind === "pick"
                ? `${t.champion.name}：選用 ${t.count} 場、${t.wins} 勝，勝率 ${formatPct(rate, 0)}`
                : `${t.champion.name}：禁用 ${t.count} 場，佔 ${games} 場的 ${formatPct(rate, 0)}`;
            return (
              <span key={t.id} className="flex w-10 flex-col items-center gap-0.5">
                <ChampionIcon
                  slug={t.champion.slug}
                  version={version}
                  src={t.champion.image}
                  name={t.champion.name}
                  size={26}
                  className="rounded"
                />
                <Tip label={note} mode="float" nowrap>
                  <span className="flex flex-col items-center text-[11px] leading-tight whitespace-nowrap">
                    <span className="text-muted">{t.count} G</span>
                    <span
                      className={kind === "pick" ? probabilityTone(rate) : "text-foreground/80"}
                    >
                      {formatPct(rate, 0)}
                    </span>
                  </span>
                </Tip>
              </span>
            );
          })}
        </span>
      )}
    </div>
  );
}

/** 依路線的選用欄（右側鏡像時反向）。 */
const ROLES_LTR = [...RECORD_ROLES];
const ROLES_RTL = [...RECORD_ROLES].reverse();

/** 表格欄數（系列賽標題列跨欄用）：局、時長、勝、隊、Order、禁用、5 選、中線、5 選、禁用、Order、隊。 */
const COLUMNS = 18;

function RecordsTable({
  teamId,
  series,
  champions,
  version,
  logos,
}: {
  teamId: string;
  series: RecordSeries[];
  champions: Map<string, RecordChampion>;
  version: string;
  logos: Map<string, string | null>;
}) {
  // 表頭文字與圖示垂直置中，頭尾圓角（全站 thead 有底色）。
  const head = "px-1 py-1.5 text-center align-middle font-normal whitespace-nowrap";
  const roleHead = (r: string, key: string) => (
    <th key={key} className={head}>
      <span className="inline-flex justify-center align-middle">
        <RoleIcon role={r} size={14} />
      </span>
    </th>
  );
  return (
    // 緊湊、不撐寬（UI_DESIGN 原則 15）；比這個寬度還窄時才在區塊內橫向捲動。
    <div className="mt-4 max-w-full overflow-x-auto pb-2">
      <table className="w-max border-separate [border-spacing:0_4px] text-xs tabular-nums [--ban:24px] [--pick:32px] min-[1320px]:w-full min-[1320px]:text-[13px] min-[1320px]:[--ban:30px] min-[1320px]:[--pick:40px]">
        <thead>
          <tr className="text-muted">
            <th className={`${head} rounded-l-md pl-3 text-left`}>
              <span className="bp-label">Game</span>
            </th>
            <th className={head}>
              <span className="bp-label">Time</span>
            </th>
            <th className={`${head} pr-6 pl-2`}>
              <span className="bp-label">W/L</span>
            </th>
            <th className={head}>
              <span className="bp-label">Team</span>
            </th>
            <th className={head}>
              <span className="bp-label">Order</span>
            </th>
            <th className={`${head} pl-7`}>
              <span className="bp-label">Bans</span>
            </th>
            {ROLES_LTR.map((r) => roleHead(r, r))}
            <th className={head} aria-hidden="true" />
            {ROLES_RTL.map((r) => roleHead(r, `o-${r}`))}
            <th className={`${head} pr-7`}>
              <span className="bp-label">Bans</span>
            </th>
            <th className={head}>
              <span className="bp-label">Order</span>
            </th>
            <th className={`${head} rounded-r-md pr-3`}>
              <span className="bp-label">Opponent</span>
            </th>
          </tr>
        </thead>
        {series.map((s) => (
          <SeriesBlock
            key={s.id}
            teamId={teamId}
            series={s}
            champions={champions}
            version={version}
            logos={logos}
          />
        ))}
      </table>
    </div>
  );
}

function SeriesBlock({
  teamId,
  series: s,
  champions,
  version,
  logos,
}: {
  teamId: string;
  series: RecordSeries;
  champions: Map<string, RecordChampion>;
  version: string;
  logos: Map<string, string | null>;
}) {
  // 比分以該隊在前（截圖：BLG 3-1 T1）。
  const [us, them] = s.left.id === teamId ? [s.left, s.right] : [s.right, s.left];
  const decided = us.score !== null && them.score !== null && us.score !== them.score;
  const won = decided && us.score! > them.score!;
  const date = s.scheduledAt.slice(5, 10).replace("-", "/");
  return (
    <tbody>
      <tr>
        <td colSpan={COLUMNS} className="pt-4 pb-1.5 pl-3">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-foreground">{date}</span>
            {s.patch && <span className="text-muted">{s.patch}</span>}
            <span className="flex items-center gap-1.5 text-muted">
              <CompetitionMark competition={{ id: s.competitionId }} size={14} />
              {s.competitionCode}
            </span>
            {stageOf(s.stage) && <span className="text-muted">{stageOf(s.stage)}</span>}
            <Link
              href={`/series/${s.id}`}
              className="flex items-center gap-1.5 hover:text-foreground"
            >
              {/* 隊名改 Logo（使用者 2026-11-14）；敗方 Logo 變淡，沒有 Logo 才寫代碼。 */}
              <TeamMark code={us.code} logo={logos.get(us.id) ?? null} on={won} />
              <span className="text-foreground">
                {us.score ?? <Missing inline />}-{them.score ?? <Missing inline />}
              </span>
              <TeamMark code={them.code} logo={logos.get(them.id) ?? null} on={decided && !won} />
            </Link>
            <StatusBadge status="completed" dataMode={s.dataMode} />
          </div>
        </td>
      </tr>
      {s.games.map((g) => (
        <GameRow
          key={g.id}
          seriesId={s.id}
          game={g}
          champions={champions}
          version={version}
          logos={logos}
        />
      ))}
    </tbody>
  );
}

function GameRow({
  seriesId,
  game: g,
  champions,
  version,
  logos,
}: {
  seriesId: string;
  game: RecordGame;
  champions: Map<string, RecordChampion>;
  version: string;
  logos: Map<string, string | null>;
}) {
  const cell =
    "bg-foreground/[0.035] transition-colors group-hover:bg-foreground/[0.07] px-1 py-1 text-center align-middle";
  const pickCell =
    "bg-foreground/[0.035] transition-colors group-hover:bg-foreground/[0.07] px-0.5 py-1 text-center align-middle";
  const bans = (side: RecordSide, reverse: boolean) => {
    const list = side.bans.slice(0, 5);
    // 表格分三塊（使用者 2026-11-14）：基本資訊｜我方禁選｜對手禁選，塊與塊之間留白。
    return (
      <td className={`${cell} ${reverse ? "pr-7" : "pl-7"}`}>
        <span className="flex gap-0.5">
          {(reverse ? [...list].reverse() : list).map((c, i) => (
            <Ban key={i} id={c} champions={champions} version={version} />
          ))}
        </span>
      </td>
    );
  };
  return (
    // 每局一個區塊（使用者 2026-11-14：更好閱讀）：整列淡底色、頭尾圓角，列與列之間留 4px，取代分隔細線。
    <tr className="group">
      <td className={`${cell} rounded-l-lg pl-3 text-left text-muted`}>
        <Link href={`/series/${seriesId}?tab=bp`} className="hover:text-foreground">
          G{g.ordinal}
        </Link>
      </td>
      <td className={`${cell} text-muted`}>{orMissing(mmss(g.durationS))}</td>
      {/* 該隊這局的勝負（使用者 2026-11-14：用 W／L，紅綠字）：W 綠、L 紅；原則 37 的使用者指定例外（ADR-466）。 */}
      <td className={`${cell} pr-6 pl-2`}>
        {g.winnerId === null ? (
          <Missing />
        ) : g.winnerId === g.us.teamId ? (
          <span className="font-semibold text-win">W</span>
        ) : (
          <span className="font-semibold text-loss">L</span>
        )}
      </td>
      <TeamCell
        side={g.us}
        won={g.winnerId === g.us.teamId}
        logo={logos.get(g.us.teamId) ?? null}
      />
      <OrderCell side={g.us} />
      {bans(g.us, false)}
      {ROLES_LTR.map((r) => (
        <td key={`up-${r}`} className={pickCell}>
          <Pick pick={g.us.picks[r]} champions={champions} version={version} />
        </td>
      ))}
      {/* 兩隊選用之間的中線（使用者 2026-11-14：分割明顯一點）：留白＋中間粗兩端細的直線。 */}
      <td
        aria-hidden="true"
        className="bg-foreground/[0.035] transition-colors group-hover:bg-foreground/[0.07] px-6 align-middle"
      >
        <span className="mx-auto block h-8 v-rule" />
      </td>
      {ROLES_RTL.map((r) => (
        <td key={`tp-${r}`} className={pickCell}>
          <Pick pick={g.them.picks[r]} champions={champions} version={version} />
        </td>
      ))}
      {bans(g.them, true)}
      <OrderCell side={g.them} mirrored />
      <TeamCell
        side={g.them}
        won={g.winnerId === g.them.teamId}
        className="rounded-r-lg pr-3"
        logo={logos.get(g.them.teamId) ?? null}
      />
    </tr>
  );
}

function TeamMark({ code, logo, on }: { code: string; logo: string | null; on: boolean }) {
  return logo ? (
    <span className={`inline-flex ${on ? "" : "opacity-45"}`}>
      <span className="sr-only">{code}</span>
      <AdaptiveLogo src={logo} size={16} />
    </span>
  ) : (
    <span className={on ? "font-semibold text-foreground" : "text-muted"}>{code}</span>
  );
}

/** 隊伍代碼：藍紅方用淡底色＋陣營色文字；勝方加粗。 */
function TeamCell({
  side,
  won,
  logo,
  className = "",
}: {
  side: RecordSide;
  won: boolean;
  /** 隊伍 Logo（使用者 2026-11-14：名稱全部改 Logo）；沒有時才顯示代碼。 */
  logo: string | null;
  className?: string;
}) {
  // 立體徽章（使用者 2026-11-16：立體、更像一個整體的圖示，ADR-474）：陣營色上亮下暗漸層當底座，
  // 內緣上方高光、下方暗影做出厚度，外圍同色柔光；Logo 開啟立體光影並加投影，與底座合成一枚徽章。不畫邊框（原則 13）。
  const color = side.side === "blue" ? "var(--blue-side)" : "var(--red-side)";
  const badge: CSSProperties = {
    background: `linear-gradient(180deg, color-mix(in oklab, ${color} 42%, transparent), color-mix(in oklab, ${color} 14%, transparent) 70%)`,
    boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.18), inset 0 -3px 6px rgb(0 0 0 / 0.35), 0 2px 8px -3px color-mix(in oklab, ${color} 70%, transparent)`,
  };
  const tone = side.side === "blue" ? "text-blue-side" : "text-red-side";
  return (
    <td
      className={`bg-foreground/[0.035] transition-colors group-hover:bg-foreground/[0.07] px-1 py-1 text-center align-middle ${className}`}
    >
      <Tip
        label={`${side.code}・${side.side === "blue" ? "藍方" : "紅方"}${won ? "・勝" : ""}`}
        mode="float"
        nowrap
      >
        <Link
          href={`/teams/${side.teamId}`}
          aria-label={side.code}
          style={badge}
          className={`inline-flex h-8 min-w-12 items-center justify-center rounded-lg px-2 ${tone} ${won ? "font-semibold" : ""} transition-[filter] hover:brightness-125`}
        >
          {logo ? (
            <span className="flex drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.7)]">
              <AdaptiveLogo src={logo} size={20} lit />
            </span>
          ) : (
            <span className="[text-shadow:0_1px_1px_rgb(0_0_0/0.6)]">{side.code}</span>
          )}
        </Link>
      </Tip>
    </td>
  );
}

/** 先選／後選（職業圈用語 1st／2nd），推算有選邊權的一方加皇冠。 */
function OrderCell({ side, mirrored = false }: { side: RecordSide; mirrored?: boolean }) {
  const label =
    side.firstPick === null ? "沒有 BP 順序資料" : side.firstPick ? "先選（第一手選用）" : "後選";
  return (
    <td className="bg-foreground/[0.035] transition-colors group-hover:bg-foreground/[0.07] px-4 py-1 text-center align-middle">
      {/* 文字固定置中，皇冠浮在右側不佔寬（使用者 2026-11-14：1st／2nd 要對齊）。 */}
      <span className="relative inline-block">
        <Tip label={label} mode="float" nowrap>
          <span className={side.firstPick ? "text-foreground" : "text-muted"}>
            {side.firstPick === null ? <Missing /> : side.firstPick ? "1st" : "2nd"}
          </span>
        </Tip>
        {side.priority && (
          // 皇冠朝中線（使用者 2026-11-14：鏡像）：該隊在文字右邊、對手在文字左邊。
          <span
            className={`absolute top-1/2 flex -translate-y-1/2 ${mirrored ? "right-full mr-1" : "left-full ml-1"}`}
          >
            <Tip label={`選邊權（推算：前一局敗方）`} mode="float" nowrap>
              <Crown size={11} className="text-muted" aria-hidden="true" />
            </Tip>
          </span>
        )}
      </span>
    </td>
  );
}

function Ban({
  id,
  champions,
  version,
}: {
  id: string | null;
  champions: Map<string, RecordChampion>;
  version: string;
}) {
  const c = id ? champions.get(id) : null;
  if (!c)
    return (
      <span aria-hidden="true" className="inline-block size-(--ban) rounded bg-foreground/5" />
    );
  return (
    // 尺寸跟著表格的 --ban（寬螢幕放大）：圖片用大尺寸載入，再以 CSS 覆蓋元件的固定寬高。
    <span className="inline-flex align-middle [&_img]:!size-(--ban)">
      <ChampionIcon
        slug={c.slug}
        version={version}
        src={c.image}
        name={`禁用 ${c.name}`}
        size={30}
        className="rounded opacity-55 grayscale hover:opacity-100 hover:grayscale-0"
      />
    </span>
  );
}

function Pick({
  pick,
  champions,
  version,
}: {
  pick: RecordSide["picks"][keyof RecordSide["picks"]];
  champions: Map<string, RecordChampion>;
  version: string;
}) {
  const c = pick ? champions.get(pick.championId) : null;
  if (!pick || !c)
    return (
      <span aria-hidden="true" className="inline-block size-(--pick) rounded bg-foreground/5" />
    );
  return (
    <span className="relative inline-flex align-middle [&_.icon-lit]:!size-(--pick) [&_img]:!size-(--pick)">
      <ChampionIcon
        slug={c.slug}
        version={version}
        src={c.image}
        name={c.name}
        size={40}
        className="rounded"
        lit
      />
      {/* 順位數字收在圖示右上角內，加深色底襯（使用者 2026-11-14：凸出圖示看起來像爆版）。 */}
      {pick.turn !== null && (
        <span
          aria-label={`第 ${pick.turn} 順位`}
          className="pointer-events-none absolute top-0 right-0 rounded-tr rounded-bl bg-black/65 px-[3px] py-px text-[9px] leading-none font-bold text-kw-gold min-[1320px]:text-[10px]"
        >
          {pick.turn}
        </span>
      )}
    </span>
  );
}
