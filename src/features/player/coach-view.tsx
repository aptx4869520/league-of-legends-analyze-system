/**
 * 教練頁（使用者 2026-11-26 選草稿方向）：教練點進選手頁時改用這套版面——選手頁的近期對局、英雄池、
 * 同位置表現對教練都是空的。中間：執教經歷（時間軸＋各段戰績）、逐年教練分數、帶過的選手；
 * 左欄：資料與戰績；右欄：成績（新聞由頁面另外放）。中間最上面是生涯成就分（和選手同一套計分）。伺服器端元件，資料來自 coach-profile。
 */
import Link from "next/link";
import { ChartLine, CoachHeadset, History, Podium, Trophy, Users } from "@/features/common/icons";
import { RecordText } from "@/features/common/record-text";
import { NoteTip, Tip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { CareerHonorsList } from "@/features/player/player-rating";
import { Panel } from "@/features/shell/page-shell";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { scoreTone } from "@/lib/stats/metric-tone";
import type { CoachProfileView } from "@/server/services/esports/coach-profile";
import { Missing } from "@/features/common/missing";

const SEG_LABEL: Record<string, string> = {
  S1: "S1",
  S2: "S2",
  S3: "S3",
  F: "FST",
  M: "MSI",
  W: "WLD",
};
/** 國際賽賽段對應的賽事（顯示 Logo）；聯賽 S1–S3 用當年執教隊伍的聯賽。 */
const SEG_COMPETITION: Record<string, string> = { F: "first-stand", M: "msi", W: "worlds" };
const SHORT_EVENT: Record<string, string> = { worlds: "WLD", "first-stand": "FST" };
const eventCode = (id: string) =>
  SHORT_EVENT[id] ?? SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id.toUpperCase();
const ym = (d: string) => d.slice(0, 7).replace("-", "/");
const yy = (y: number) => `'${String(y).slice(2)}`;
const monthsText = (m: number) => {
  const y = Math.floor(m / 12);
  return `${y}y${m % 12 ? ` ${m % 12}m` : ""}`;
};
const monthsBetween = (from: string, to: string) => {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1));
};

/** 勝負＋勝率（勝率綠／紅，AGENTS 第 9 條）；沒有比賽時一條細線。 */
/**
 * 勝負與勝率。full：Record 卡用的三欄（勝負、總局數、勝率，使用者 2026-11-28：中間加總局數、彼此空一點，
 * 局數與勝率固定寬度靠右、各列對齊）；任期列空間窄，維持精簡的「勝負 勝率」。
 */
function Rec({ r, full = false }: { r: { wins: number; games: number }; full?: boolean }) {
  if (r.games === 0) return <Missing />;
  const rate = r.wins / r.games;
  const tone = rate >= 0.5 ? "text-win" : "text-loss";
  if (!full)
    return (
      <span className="tabular-nums whitespace-nowrap">
        <RecordText wins={r.wins} losses={r.games - r.wins} />
        <span className={`ml-2.5 ${tone}`}>{Math.round(rate * 100)}%</span>
      </span>
    );
  return (
    <span className="tabular-nums whitespace-nowrap">
      <RecordText wins={r.wins} losses={r.games - r.wins} />
      <span className="ml-3 inline-block w-11 text-right text-muted">{r.games} G</span>
      <span className={`ml-3 inline-block w-9 text-right ${tone}`}>{Math.round(rate * 100)}%</span>
    </span>
  );
}

/**
 * 帶過的選手懸停卡（使用者 2026-11-28 選 C，取代幾乎都一樣的局數）：第一行共事期間各年的選手評分（綠色），
 * 第二行任期內一起拿到的成績（賽事用 Logo）；兩項都沒有時退回局數。label 給螢幕閱讀器。
 */
type Starter = CoachProfileView["stints"][number]["starters"][number];

function starterLabel(p: Starter): string {
  const lines: string[] = [p.handle];
  if (p.ratings.length > 0)
    lines.push(`評分：${p.ratings.map((r) => `${r.year} ${r.rating.toFixed(1)}`).join("、")}`);
  if (p.shared.length > 0)
    lines.push(
      `一起拿到：${p.shared.map((h) => `${h.year} ${h.event}${h.split ? ` ${h.split}` : ""}${h.place ? ` #${h.place}` : ""}`).join("、")}`,
    );
  if (p.ratings.length === 0 && p.shared.length === 0)
    lines.push(`這段任期出賽 ${p.games} 局（該位置最多）`);
  return lines.join("\n");
}

function StarterCard({ p }: { p: Starter }) {
  return (
    <span className="flex max-w-[26rem] flex-col gap-1.5 text-xs">
      <span className="font-semibold text-foreground">{p.handle}</span>
      {p.ratings.length > 0 && (
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
          <span className="text-muted">Rating</span>
          {p.ratings.map((r) => (
            <span key={r.year} className="flex items-baseline gap-1">
              <span className="text-muted">{r.year}</span>
              <span className="font-semibold text-win">{r.rating.toFixed(1)}</span>
            </span>
          ))}
        </span>
      )}
      {p.shared.length > 0 && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          <span className="text-muted">Together</span>
          {p.shared.map((h, i) => (
            <span key={`${h.year}${h.event}${h.split}${i}`} className="flex items-center gap-1">
              <span className="text-muted">{h.year}</span>
              {h.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                <img src={h.logo} alt={h.event} className="size-3.5 object-contain" />
              ) : (
                <span>{h.event}</span>
              )}
              {h.split && <span className="text-[0.625rem] text-muted">{h.split}</span>}
              {h.place && (
                <span className={h.place === "1" ? "font-semibold text-accent" : "text-foreground"}>
                  #{h.place}
                </span>
              )}
            </span>
          ))}
        </span>
      )}
      {p.ratings.length === 0 && p.shared.length === 0 && (
        <span className="text-muted">這段任期出賽 {p.games} 局（該位置最多）</span>
      )}
    </span>
  );
}

/**
 * 逐年教練分數的懸停卡（使用者 2026-11-28：分數上色、賽事用 Logo，同帶過的選手懸停卡）：
 * 年份與總分、局數與職位權重、League／Intl 兩個分數，再列全部賽段（Logo＋分數）。
 */
function YearScoreCard({ y }: { y: CoachProfileView["years"][number] }) {
  if (!y.score) return null;
  const sc = y.score;
  const segs = Object.entries(sc.segments).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  const num = (v: number | null) =>
    v === null ? (
      <Missing />
    ) : (
      <span className={`font-semibold ${scoreTone(v)}`}>{v.toFixed(1)}</span>
    );
  return (
    <span className="flex max-w-[24rem] flex-col gap-1.5 text-xs tabular-nums">
      <span className="flex items-baseline gap-2">
        <span className="text-muted">{y.year}</span>
        <span className={`text-base font-semibold ${scoreTone(sc.base)}`}>
          {sc.base.toFixed(1)}
        </span>
        <span className="text-muted">
          {sc.games} G · {sc.head ? "Head coach" : "Staff ×0.5"}
        </span>
      </span>
      <span className="flex items-center gap-4">
        <span className="flex items-center gap-1">
          {y.league ? <CompetitionMark competition={{ id: y.league }} size={13} /> : null}
          <span className="text-muted">League</span> {num(sc.league)}
        </span>
        <span className="flex items-center gap-1">
          <span className="text-muted">Intl</span> {num(sc.international)}
        </span>
      </span>
      {segs.length > 0 && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-1.5">
          {segs.map(([k, v]) => {
            const comp = SEG_COMPETITION[k] ?? y.league;
            return (
              <span key={k} className="flex items-center gap-1">
                {comp ? <CompetitionMark competition={{ id: comp }} size={13} /> : null}
                {(!SEG_COMPETITION[k] || !comp) && (
                  <span className="text-[0.625rem] text-muted">{SEG_LABEL[k] ?? k}</span>
                )}
                <span className={`font-semibold ${scoreTone(v ?? 0)}`}>{Math.round(v ?? 0)}</span>
              </span>
            );
          })}
        </span>
      )}
    </span>
  );
}

/** 大卡右側：教練分數（最近一個有分數的年份），聯賽／國際分開。 */
export function CoachHeroScore({ profile }: { profile: CoachProfileView }) {
  const latest = profile.years.find((y) => y.score)?.score ?? null;
  if (!latest)
    return (
      <div className="hidden px-6 pb-6 text-right md:block">
        <Tip label="本站收錄的比賽裡沒有他執教的紀錄，算不出教練分數" mode="float" align="right">
          <span className="text-sm text-muted">No rating</span>
        </Tip>
      </div>
    );
  const thisYear = new Date().getFullYear();
  return (
    <div className="hidden px-6 pb-6 text-right tabular-nums md:block">
      <Tip
        label={`${latest.year} 教練分數：執教隊伍各賽段的單局勝率加權（權重同選手評分），主教練時期全額、其他教練算一半；${latest.games} 局`}
        mode="float"
        align="right"
      >
        <span className={`text-5xl leading-none font-bold ${scoreTone(latest.base)}`}>
          {latest.base.toFixed(1)}
        </span>
      </Tip>
      <p className="mt-2 text-sm text-muted">
        {latest.intl > 0 && (
          <Tip
            label={`成就加分 +${Math.round(latest.intl)}：近三屆國際賽名次（越近權重越高），乘職位權重（主教練全額、其他教練一半）；轉會頁戰隊評分用，不含在上面的分數裡`}
            mode="float"
            align="right"
          >
            <span className="mr-1 text-accent">+{Math.round(latest.intl)}</span>
          </Tip>
        )}
        {latest.year < thisYear - 1 && (
          <Tip
            label={`近兩年沒有執教紀錄，顯示最近一個有分數的年份（${latest.year}）`}
            mode="float"
            align="right"
          >
            <span className="mr-1">{yy(latest.year)}</span>
          </Tip>
        )}
        Rating
      </p>
      <p className="mt-1 text-xs text-muted">
        <Tip
          label="聯賽分數：只算聯賽賽段（S1／S2／S3）的單局勝率加權，往平均收斂；50＝平均"
          mode="float"
          align="right"
        >
          League{" "}
          <span className={`ml-1 ${latest.league === null ? "" : scoreTone(latest.league)}`}>
            {latest.league?.toFixed(1) ?? <Missing />}
          </span>
        </Tip>
        <span aria-hidden="true"> · </span>
        <Tip
          label={
            latest.international === null
              ? "國際分數：這一年沒有打國際賽"
              : "國際分數：只算國際賽（First Stand／MSI／Worlds）的單局勝率加權，往平均收斂；50＝平均"
          }
          mode="float"
          align="right"
        >
          Intl{" "}
          <span
            className={`ml-1 ${latest.international === null ? "" : scoreTone(latest.international)}`}
          >
            {latest.international?.toFixed(1) ?? <Missing />}
          </span>
        </Tip>
      </p>
    </div>
  );
}

/** 左欄一列；tip 是懸停在數值上的說明。 */
function Row({ label, tip, children }: { label: string; tip?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-muted">{label}</span>
      <span className="min-w-0 truncate text-right">
        {tip ? (
          <Tip label={tip} mode="float" align="right">
            {children}
          </Tip>
        ) : (
          children
        )}
      </span>
    </div>
  );
}

/** 左欄：資料（職稱、年資）與生涯戰績。 */
export function CoachLeft({ profile }: { profile: CoachProfileView }) {
  const today = new Date().toISOString().slice(0, 10);
  const total = {
    wins: profile.record.domestic.wins + profile.record.international.wins,
    games: profile.record.domestic.games + profile.record.international.games,
  };
  return (
    <>
      <Panel label="Profile" sub="教練資料" id="coach-profile-heading" icon={CoachHeadset}>
        <Row
          label="Role"
          tip={
            profile.current
              ? `目前職稱（Leaguepedia 名單異動，${ym(profile.current.from)} 起）`
              : "目前沒有在任的教練職位"
          }
        >
          {profile.current ? (
            <span className={profile.current.role.match(/head coach/i) ? "text-accent" : ""}>
              {profile.current.role}
            </span>
          ) : (
            <span className="text-muted">目前未在任</span>
          )}
        </Row>
        <Row label="Team">
          {profile.current?.teamRef ? (
            <Link
              href={`/teams/${profile.current.teamRef.id}`}
              className="inline-flex items-center gap-1.5 hover:text-accent"
            >
              <TeamMark team={profile.current.teamRef} size={16} />
              {profile.current.teamRef.code}
            </Link>
          ) : (
            (profile.current?.team ?? <Missing />)
          )}
        </Row>
        <Row label="Since" tip="第一次擔任教練的時間">
          {ym(profile.since)}
        </Row>
        <Row
          label="Exp"
          tip={`從第一次執教到現在；實際在任合計 ${monthsText(profile.months)}（扣掉空窗期）`}
        >
          {monthsText(monthsBetween(profile.since, today))}
        </Row>
        <Row label="Head" tip="擔任主教練（含代理）的時間合計">
          <span>{monthsText(profile.headMonths)}</span>
        </Row>
      </Panel>
      <Panel
        label="Record"
        sub="執教戰績"
        subTip="任期內執教隊伍的單局勝負（本站收錄的比賽，盃賽不算）"
        id="coach-record-heading"
        icon={Podium}
      >
        <Row label="Domestic" tip="國內聯賽的單局勝負與勝率（盃賽不算）">
          <Rec r={profile.record.domestic} full />
        </Row>
        <Row label="Intl" tip="國際賽（First Stand、MSI、Worlds、EWC）的單局勝負與勝率">
          <Rec r={profile.record.international} full />
        </Row>
        <Row
          label="Total"
          tip={
            total.games > 0
              ? `合計 ${total.games} 局：${total.wins} 勝 ${total.games - total.wins} 敗、勝率 ${Math.round((total.wins / total.games) * 100)}%`
              : "本站沒有收錄他執教期間的比賽"
          }
        >
          {/* 合計也顯示勝負與勝率（使用者 2026-11-28），局數放懸停說明。 */}
          <Rec r={total} full />
        </Row>
      </Panel>
    </>
  );
}

/** 右欄：執教期間的成績（冠軍暗黃加流光，同全站第一名）。 */
export function CoachHonors({ profile }: { profile: CoachProfileView }) {
  return (
    <Panel label="Honors" sub="執教成績" id="coach-honors-heading" icon={Trophy}>
      {profile.honors.length === 0 ? (
        <p className="text-sm text-muted">執教期間沒有收錄的決勝名次。</p>
      ) : (
        <ul className="space-y-1.5">
          {profile.honors.slice(0, 8).map((h) => (
            <li
              key={`${h.competitionId}${h.year}${h.split ?? ""}${h.place}`}
              className="flex items-center gap-2 text-sm"
            >
              <CompetitionMark competition={{ id: h.competitionId }} size={16} />
              <Tip
                label={`${h.year} ${eventCode(h.competitionId)}${h.split ? ` ${h.split}` : ""}：執教隊伍第 ${h.place} 名`}
                mode="float"
                className="min-w-0 flex-1"
              >
                <span className="block truncate text-muted">
                  {yy(h.year)} {eventCode(h.competitionId)}
                  {h.split && <span className="text-xs"> {h.split}</span>}
                </span>
              </Tip>
              <span
                className={`tabular-nums ${h.place === "1" ? "rank-first font-semibold text-accent" : "text-foreground/90"}`}
              >
                #{h.place}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** 中間：執教經歷、逐年分數、帶過的選手。 */
export function CoachMain({ profile }: { profile: CoachProfileView }) {
  const today = new Date().toISOString().slice(0, 10);
  const first = Number(profile.since.slice(0, 4));
  const last = Number(today.slice(0, 4));
  const span = Date.parse(`${last + 1}-01-01`) - Date.parse(`${first}-01-01`);
  const pos = (d: string) => ((Date.parse(d) - Date.parse(`${first}-01-01`)) / span) * 100;
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const withPlayers = profile.stints.filter((s) => s.starters.length > 0);
  return (
    <div className="mt-4 space-y-6">
      {/* 生涯成就分（使用者 2026-11-28：教練也比照選手），版面和選手經歷分頁的 Career Honors 同一個元件。 */}
      {profile.career && (
        <div className="[&>section]:mt-0">
          <CareerHonorsList
            career={profile.career}
            who="教練"
            record={{
              wins: profile.record.domestic.wins + profile.record.international.wins,
              games: profile.record.domestic.games + profile.record.international.games,
            }}
          />
        </div>
      )}
      <Panel
        label="Coaching Career"
        sub="執教經歷"
        subTip="Leaguepedia 名單異動的教練任期；同隊同職稱、間隔不到四個月的任期合併成一段。戰績是任期內那支隊伍在本站收錄比賽的單局勝負"
        id="coach-career-heading"
        icon={History}
      >
        {/* 時間軸：主教練時期暗黃、其他教練時期灰色，空白是沒有執教的期間。 */}
        <div className="relative mb-4 h-10">
          <span className="absolute inset-x-0 top-3 h-px bg-border" />
          {[...profile.stints].reverse().map((s) => {
            const l = pos(s.from);
            const w = Math.max(0.8, pos(s.to ?? today) - l);
            return (
              <span
                key={`${s.team}${s.from}`}
                className="absolute top-1.5 flex h-3"
                style={{ left: `${l}%`, width: `${w}%` }}
              >
                <Tip
                  label={`${s.team} · ${s.role}（${ym(s.from)}–${s.to ? ym(s.to) : "至今"}）`}
                  mode="float"
                  className="flex h-3 w-full [&>span:first-child]:w-full"
                >
                  <span
                    className={`block h-3 w-full rounded-sm ${s.head ? "bg-accent/80" : "bg-foreground/25"}`}
                  />
                </Tip>
              </span>
            );
          })}
          <span className="absolute inset-x-0 top-6 flex text-[0.6875rem] text-muted tabular-nums">
            {years.map((y) => (
              <span key={y} className="flex-1">
                {yy(y)}
              </span>
            ))}
          </span>
        </div>
        <ul className="divide-y divide-border/50">
          {profile.stints.map((s) => (
            <li key={`${s.team}${s.from}`} className="flex items-center gap-3 py-2 text-sm">
              <TeamMark team={s.teamRef} size={20} />
              <span className="min-w-0 flex-1">
                {s.teamRef ? (
                  <Link href={`/teams/${s.teamRef.id}`} className="hover:text-accent">
                    {s.team}
                  </Link>
                ) : (
                  s.team
                )}
                <Tip
                  label={s.head ? "主教練：教練分數全額計入" : "教練團成員：教練分數算一半"}
                  mode="float"
                >
                  <span className={`ml-2 text-xs ${s.head ? "text-accent" : "text-muted"}`}>
                    {s.role}
                  </span>
                </Tip>
              </span>
              <Tip
                label={`任期 ${monthsText(monthsBetween(s.from, s.to ?? today))}`}
                mode="float"
                align="right"
              >
                {/* 以「–」對齊（使用者 2026-11-28）：結束月份固定寬度靠左，各列的分隔號落在同一條線上。 */}
                <span className="text-xs text-muted tabular-nums whitespace-nowrap">
                  {ym(s.from)} –{" "}
                  <span className={`inline-block w-[7ch] text-left ${s.to ? "" : "pl-1"}`}>
                    {s.to ? ym(s.to) : "NOW"}
                  </span>
                </span>
              </Tip>
              <span className="w-28 text-right text-xs">
                <Tip
                  label={
                    s.domestic.games > 0
                      ? "國內聯賽的單局勝負與勝率"
                      : "國內聯賽：本站沒有收錄這段任期的比賽（例如二軍、次級聯賽）"
                  }
                  mode="float"
                  align="right"
                >
                  <Rec r={s.domestic} />
                </Tip>
              </span>
              <span className="w-24 text-right text-xs">
                <Tip
                  label={
                    s.international.games > 0
                      ? "國際賽的單局勝負與勝率"
                      : "國際賽：這段任期沒有打國際賽"
                  }
                  mode="float"
                  align="right"
                >
                  <Rec r={s.international} />
                </Tip>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        label="Rating by Year"
        sub="逐年教練分數"
        subTip="每年的教練分數（0～100，50＝平均）與表現最好的兩個賽段；主教練時期全額、其他教練算一半"
        id="coach-years-heading"
        icon={ChartLine}
      >
        {profile.years.length === 0 && (
          <p className="text-sm text-muted">執教期間早於本站的比賽資料（2015 年起），沒有分數。</p>
        )}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3 text-center">
          {[...profile.years].reverse().map((y) => {
            const segs = y.score
              ? Object.entries(y.score.segments)
                  .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                  .slice(0, 2)
              : [];
            return (
              <div key={y.year} className="py-1">
                <p className="text-xs text-muted tabular-nums">{y.year}</p>
                {y.score ? (
                  <Tip
                    label={`${y.year} 教練分數 ${y.score.base.toFixed(1)}（${y.score.games} 局${y.score.head ? "，當過主教練" : "，教練團成員算一半"}）· League ${y.score.league?.toFixed(1) ?? "–"} · Intl ${y.score.international?.toFixed(1) ?? "–"}；下方是表現最好的兩個賽段（S1–S3 聯賽、FST／MSI／WLD 國際賽）`}
                    card={<YearScoreCard y={y} />}
                    mode="float"
                  >
                    <span className="flex flex-col items-center">
                      <span
                        className={`block mt-1 text-lg leading-tight font-semibold tabular-nums ${scoreTone(y.score.base)}`}
                      >
                        {y.score.base.toFixed(1)}
                      </span>
                      {/* 賽段改用賽事 Logo（使用者 2026-11-28）：聯賽 Logo＋分段（S1–S3），國際賽只放 Logo；不同賽事之間細線分隔。 */}
                      <span className="mt-1 flex items-center text-[0.6875rem] text-muted tabular-nums [&>*+*]:ml-2 [&>*+*]:border-l [&>*+*]:border-border [&>*+*]:pl-2">
                        {segs.map(([k, v]) => {
                          const comp = SEG_COMPETITION[k] ?? y.league;
                          return (
                            <span key={k} className="flex items-center gap-0.5">
                              {comp ? (
                                <CompetitionMark competition={{ id: comp }} size={13} />
                              ) : null}
                              {(!SEG_COMPETITION[k] || !comp) && (
                                <span className="text-[0.5625rem]">{SEG_LABEL[k] ?? k}</span>
                              )}
                              <span className="ml-1 text-foreground/80">{Math.round(v ?? 0)}</span>
                            </span>
                          );
                        })}
                      </span>
                    </span>
                  </Tip>
                ) : (
                  // 使用者 2026-11-28：標籤改英文，說明放懸停。
                  <Tip
                    label={
                      y.coached
                        ? "這一年有執教，但本站沒有收錄他隊伍的比賽（例如二軍、次級聯賽）"
                        : "這一年沒有擔任教練"
                    }
                    mode="float"
                  >
                    <span className="flex flex-col items-center">
                      <Missing className="mt-1 text-lg leading-tight" />
                      <span className="block mt-0.5 text-[0.6875rem] text-muted">
                        {y.coached ? "No data" : "Not coaching"}
                      </span>
                    </span>
                  </Tip>
                )}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel
        label="Players Coached"
        sub="帶過的選手"
        subTip="每段任期內各位置出賽最多的選手（本站收錄的比賽）"
        id="coach-players-heading"
        icon={Users}
      >
        {withPlayers.length === 0 ? (
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <NoteTip label="任期內的隊伍本站沒有收錄比賽（例如二軍、次級聯賽）" />
            沒有可列出的選手。
          </p>
        ) : (
          <ul className="divide-y divide-border/50">
            {withPlayers.map((s) => (
              <li key={`${s.team}${s.from}`} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex w-36 shrink-0 items-center gap-2 text-muted">
                  <TeamMark team={s.teamRef} size={18} />
                  <span className="tabular-nums">
                    {yy(Number(s.from.slice(0, 4)))}–{yy(Number((s.to ?? today).slice(0, 4)))}
                  </span>
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1">
                  {s.starters.map((p) => (
                    <Tip
                      key={p.playerId}
                      label={starterLabel(p)}
                      card={<StarterCard p={p} />}
                      mode="float"
                    >
                      <Link
                        href={`/players/${p.playerId}`}
                        className="flex items-center gap-1 hover:text-accent"
                      >
                        <RoleIcon role={p.role} size={13} />
                        {p.handle}
                      </Link>
                    </Tip>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
