/**
 * BP 頁「Records」分頁（ADR-459）：選定隊伍近期對局的 BP。依系列賽分組，每局一列，
 * 左邊是該隊（底色＝藍紅方、先後選、5 禁、依路線 5 選，金色數字＝選角順位 1–7），右邊對手鏡像。
 * 伺服器元件：資料在伺服器組好，英雄圖示（懸停資訊卡、點擊進英雄頁）與篩選控制項是用戶端元件。
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { FilterMenu, type FilterMenuItem } from "@/features/common/filter-menu";
import { CalendarDays, Crown, ListOrdered, Tag, Trophy } from "@/features/common/icons";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { MiniBar, RoleIcon, formatPct, probabilityTone } from "@/features/common/viz";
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
  RecordsDefaultTeam,
  RecordsTeamPicker,
  type RecordTeamOption,
} from "./bp-records-controls";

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
    <section aria-label="BP 紀錄" className="mt-3">
      {!query.team && <RecordsDefaultTeam teams={teams} />}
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
        <p className="mt-6 text-sm text-muted">搜尋並選擇一支隊伍，查看近期對局的 BP。</p>
      ) : !data || data.series.length === 0 ? (
        <p className="mt-6 text-sm text-muted">這些條件下沒有已完成的對局。</p>
      ) : (
        <>
          <Summary summary={data.summary} code={team.code} />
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

/** 一個摘要數字：英文標籤＋數字＋比例條；說明懸停才出現。 */
function Stat({ label, tip, children }: { label: string; tip?: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="bp-label">{label}</span>
      {children}
      {tip && <InfoTip label={tip} />}
    </div>
  );
}

function Summary({ summary: s, code }: { summary: RecordSummary; code: string }) {
  const wr = s.games > 0 ? s.wins / s.games : null;
  const blue = s.games > 0 ? s.blue / s.games : null;
  const first = s.orderKnown > 0 ? s.firstPick / s.orderKnown : null;
  const p = s.priority;
  const pBlue = p.games > 0 ? p.blue / p.games : null;
  const pFirstN = p.first + p.second;
  const pFirst = pFirstN > 0 ? p.first / pFirstN : null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm tabular-nums">
      <Stat label="Games">
        <span className="font-semibold">{s.games}</span>
      </Stat>
      <Stat label="Avg Time" tip="開始到結束的時間；開始時間不可靠的局不計入。">
        <span>{mmss(s.avgDurationS)}</span>
      </Stat>
      <Stat label="WR">
        <span className={`font-semibold ${wr === null ? "" : probabilityTone(wr)}`}>
          {wr === null ? "–" : formatPct(wr, 0)}
        </span>
        <MiniBar
          ratio={wr}
          className={wr !== null && wr < 0.5 ? "fade-loss" : "fade-win"}
          width="w-12"
        />
        <span className="text-xs text-muted">
          {s.wins}W {s.games - s.wins}L
        </span>
      </Stat>
      <Stat label="Blue" tip={`${code} 在藍方的場次比例（所有場次）。`}>
        <span>{blue === null ? "–" : formatPct(blue, 0)}</span>
        <MiniBar ratio={blue} className="bg-blue-side/75" width="w-12" />
        <span className="text-xs text-muted">
          {s.blue}/{s.games}
        </span>
      </Stat>
      <Stat label="1st Pick" tip={`${code} 拿到第一手選用的比例（有完整 BP 順序的場次）。`}>
        <span>{first === null ? "–" : formatPct(first, 0)}</span>
        <MiniBar ratio={first} className="bg-foreground/60" width="w-12" />
        <span className="text-xs text-muted">
          {s.firstPick}/{s.orderKnown}
        </span>
      </Stat>
      <div className="flex items-center gap-2">
        <span className="bp-label">Priority</span>
        <NoteTip label={PRIORITY_NOTE} />
        {p.games === 0 ? (
          <span className="text-xs text-muted">–</span>
        ) : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs whitespace-nowrap text-muted">
            <span>
              <span className="font-semibold text-foreground">{p.games}</span> Games
            </span>
            <Tip
              label={`有選邊權時最後在藍方：${p.blue} 場、紅方：${p.red} 場`}
              mode="float"
              nowrap
            >
              <span className="flex items-center gap-1.5">
                <span className="text-blue-side">
                  Blue {pBlue === null ? "–" : formatPct(pBlue, 0)}
                </span>
                <span className="text-muted/60">/</span>
                <span className="text-red-side">
                  Red {pBlue === null ? "–" : formatPct(1 - pBlue, 0)}
                </span>
              </span>
            </Tip>
            <Tip
              label={`有選邊權時最後先選：${p.first} 場、後選：${p.second} 場`}
              mode="float"
              nowrap
            >
              <span className="flex items-center gap-1.5">
                <span className="text-foreground">
                  1st {pFirst === null ? "–" : formatPct(pFirst, 0)}
                </span>
                <MiniBar ratio={pFirst} className="bg-foreground/60" width="w-10" />
              </span>
            </Tip>
          </span>
        )}
      </div>
    </div>
  );
}

/** 依路線的選用欄（右側鏡像時反向）。 */
const ROLES_LTR = [...RECORD_ROLES];
const ROLES_RTL = [...RECORD_ROLES].reverse();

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
  const head = "px-1 pb-2 text-center font-normal";
  return (
    // 寬度不夠時表格橫向捲動，不擠壓圖示。
    <div className="mt-4 overflow-x-auto pb-2">
      <table className="w-full min-w-[1120px] border-collapse text-xs tabular-nums">
        <thead>
          <tr className="border-b border-border/60 text-muted">
            <th className={`${head} text-left`}>
              <span className="bp-label">Game</span>
            </th>
            <th className={head}>
              <span className="bp-label">Time</span>
            </th>
            <th className={head}>
              <span className="bp-label">Win</span>
            </th>
            <th className={head}>
              <span className="bp-label">Team</span>
            </th>
            <th className={head}>
              <span className="bp-label">Order</span>
            </th>
            <th className={head} colSpan={5}>
              <span className="bp-label">Bans</span>
            </th>
            {ROLES_LTR.map((r) => (
              <th key={r} className={head}>
                <span className="inline-flex justify-center">
                  <RoleIcon role={r} size={14} />
                </span>
              </th>
            ))}
            {ROLES_RTL.map((r) => (
              <th key={`o-${r}`} className={head}>
                <span className="inline-flex justify-center">
                  <RoleIcon role={r} size={14} />
                </span>
              </th>
            ))}
            <th className={head} colSpan={5}>
              <span className="bp-label">Bans</span>
            </th>
            <th className={head}>
              <span className="bp-label">Order</span>
            </th>
            <th className={head}>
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
        <td colSpan={27} className="pt-4 pb-1.5">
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
              <span className={won ? "font-semibold text-foreground" : "text-muted"}>
                {us.code}
              </span>
              <span className="text-foreground">
                {us.score ?? "–"}-{them.score ?? "–"}
              </span>
              <span className={decided && !won ? "font-semibold text-foreground" : "text-muted"}>
                {them.code}
              </span>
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
  const winner = g.winnerId === g.us.teamId ? g.us : g.winnerId === g.them.teamId ? g.them : null;
  const winnerLogo = winner ? logos.get(winner.teamId) : null;
  const cell = "px-1 py-1 text-center";
  return (
    <tr className="border-t border-border/30 hover-glow">
      <td className={`${cell} text-left text-muted`}>
        <Link href={`/series/${seriesId}?tab=bp`} className="hover:text-foreground">
          G{g.ordinal}
        </Link>
      </td>
      <td className={`${cell} text-muted`}>{mmss(g.durationS)}</td>
      <td className={cell}>
        {winner ? (
          <span className="inline-flex items-center justify-center">
            <span className="sr-only">勝方 {winner.code}</span>
            {winnerLogo ? (
              <AdaptiveLogo src={winnerLogo} size={18} />
            ) : (
              <span className="font-semibold text-foreground">{winner.code}</span>
            )}
          </span>
        ) : (
          <span className="text-muted">–</span>
        )}
      </td>
      <TeamCell side={g.us} won={g.winnerId === g.us.teamId} />
      <OrderCell side={g.us} />
      {g.us.bans.slice(0, 5).map((c, i) => (
        <td key={`ub${i}`} className={cell}>
          <Ban id={c} champions={champions} version={version} />
        </td>
      ))}
      {ROLES_LTR.map((r) => (
        <td key={`up-${r}`} className={cell}>
          <Pick pick={g.us.picks[r]} champions={champions} version={version} />
        </td>
      ))}
      {ROLES_RTL.map((r) => (
        <td
          key={`tp-${r}`}
          className={`${cell} ${r === "support" ? "border-l border-border/50" : ""}`}
        >
          <Pick pick={g.them.picks[r]} champions={champions} version={version} />
        </td>
      ))}
      {[...g.them.bans.slice(0, 5)].reverse().map((c, i) => (
        <td key={`tb${i}`} className={cell}>
          <Ban id={c} champions={champions} version={version} />
        </td>
      ))}
      <OrderCell side={g.them} />
      <TeamCell side={g.them} won={g.winnerId === g.them.teamId} />
    </tr>
  );
}

/** 隊伍代碼：藍紅方用淡底色＋陣營色文字；勝方加粗。 */
function TeamCell({ side, won }: { side: RecordSide; won: boolean }) {
  const tone =
    side.side === "blue" ? "bg-blue-side/12 text-blue-side" : "bg-red-side/12 text-red-side";
  return (
    <td className="px-1 py-1 text-center">
      <Tip
        label={`${side.side === "blue" ? "藍方" : "紅方"}${won ? "・勝" : ""}`}
        mode="float"
        nowrap
      >
        <Link
          href={`/teams/${side.teamId}`}
          className={`inline-flex min-w-12 justify-center rounded-md px-2 py-1 ${tone} ${won ? "font-semibold" : "opacity-80"} hover:brightness-125`}
        >
          {side.code}
        </Link>
      </Tip>
    </td>
  );
}

/** 先選／後選（職業圈用語 1st／2nd），推算有選邊權的一方加皇冠。 */
function OrderCell({ side }: { side: RecordSide }) {
  const label =
    side.firstPick === null ? "沒有 BP 順序資料" : side.firstPick ? "先選（第一手選用）" : "後選";
  return (
    <td className="px-1 py-1 text-center">
      <span className="inline-flex items-center gap-1">
        <Tip label={label} mode="float" nowrap>
          <span className={side.firstPick ? "text-foreground" : "text-muted"}>
            {side.firstPick === null ? "–" : side.firstPick ? "1st" : "2nd"}
          </span>
        </Tip>
        {side.priority && (
          <Tip label={`選邊權（推算：前一局敗方）`} mode="float" nowrap>
            <Crown size={11} className="text-muted" aria-hidden="true" />
          </Tip>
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
    return <span aria-hidden="true" className="inline-block size-[22px] rounded bg-foreground/5" />;
  return (
    <span className="inline-flex align-middle">
      <ChampionIcon
        slug={c.slug}
        version={version}
        src={c.image}
        name={`禁用 ${c.name}`}
        size={22}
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
    return <span aria-hidden="true" className="inline-block size-7 rounded bg-foreground/5" />;
  return (
    <span className="relative inline-flex align-middle">
      <ChampionIcon
        slug={c.slug}
        version={version}
        src={c.image}
        name={c.name}
        size={28}
        className="rounded"
        lit
      />
      {pick.turn !== null && (
        <span
          aria-label={`第 ${pick.turn} 順位`}
          className="pointer-events-none absolute -top-1 -right-1 text-[10px] leading-none font-bold text-kw-gold [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]"
        >
          {pick.turn}
        </span>
      )}
    </span>
  );
}
