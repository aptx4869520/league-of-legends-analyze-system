"use client";

import { Fragment, useRef, useState } from "react";
import { SummonerSpellIcon, type SummonerSpellRef } from "@/features/catalog/summoner-spell-icon";
import { ObjectiveIcon, RoleIcon, type ObjectiveKind } from "@/features/common/viz";
import {
  DragonIcon,
  DragonSoulIcon,
  SOUL_IN_ROW,
  soulInRow,
  dragonLabel,
  soulElement,
} from "@/features/common/dragon-icon";
import { ChampionIcon, championFromImage } from "@/features/catalog/champion-icon";
import { ItemIcon } from "@/features/catalog/item-icon";
import { LiveTeamLink } from "./team-links";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import {
  ROLE_LABEL,
  ROLE_ORDER,
  championDamageRows,
  damagePerGold,
  damageTakenRows,
  skillOrder,
  teamConversion,
  type DamageCell,
  type LiveEvent,
  type LiveGameView,
  type LivePlayerState,
  type LiveFirstBlood,
  type LivePostGameExtra,
  type LiveSide,
} from "@/lib/live/live-game";
import type { ChampionRef } from "./live-game-panel";
import { FoldTitle, useSectionFold } from "./section-fold";
import { LiveTeamLogo } from "./team-logo";
import { ScoreRing } from "@/features/stats/champion-stats-table";
import { gameScore, SCORE_LABELS, type GameScoreScale } from "@/lib/live/game-score";
import type { StatColumn, StatContext } from "@/lib/live/stat-modes";
import { StatModeHead, useStatModes, type ColumnMode } from "./stat-mode-head";
import { Missing, orMissing } from "@/features/common/missing";

/**
 * 即時分析的延伸面板（ADR-035）：只用 livestats 實際提供的欄位。
 * - 物件時間軸：由兩隊累計數字的變化推算，補齊的部分精度約 1 分鐘；
 * - 隊伍對比：擊殺、經濟、補刀、平均等級、插眼、排眼；
 * - 選手細節：符文、技能主升、隊內傷害佔比、視野與攻防屬性；
 * - 賽後統計：局結束後的總表，預示者、虛空幼蟲、禁用與傷害總量來自本機已匯入的賽後資料。
 * 即時來源沒有禁用、選角順序、擊殺事件、預示者、虛空幼蟲與傷害總量。
 */

/**
 * 上色原則（使用者 2026-11-04）：只讓關鍵處有顏色——隊名與比例條的領先段；
 * 領先方數字白色加粗、落後方轉灰、相同時一般字色。比例條只有領先段上色，另一段為中性底色。
 */
export function leadTone(x: number | null, y: number | null): string {
  if (x === null || y === null || Math.abs(x - y) < 1e-9) return "";
  return x > y ? "font-semibold text-foreground" : "text-muted";
}

/**
 * 雙方比例條：滿寬、左右分段（長度＝各自佔總和的比例）。
 * 配色收斂：只有領先段用半透明的隊伍色，落後段為很淡的灰；線條 2px。
 */
export function LeadBar({ left, right }: { left: number | null; right: number | null }) {
  const total = (left ?? 0) + (right ?? 0);
  if (left === null || right === null || total <= 0)
    return <div aria-hidden="true" className="h-0.5 rounded-full bg-foreground/10" />;
  const lead = left === right ? null : left > right;
  return (
    <div aria-hidden="true" className="flex h-0.5 gap-0.5 overflow-hidden rounded-full">
      <span
        className={`motion-grow-x rounded-full ${lead === true ? "bg-blue-side/60" : "bg-foreground/10"}`}
        style={{ width: `${(left / total) * 100}%` }}
      />
      <span
        className={`motion-grow-x flex-1 rounded-full ${lead === false ? "bg-red-side/60" : "bg-foreground/10"}`}
        style={{ transformOrigin: "right" }}
      />
    </div>
  );
}

/**
 * 分析文字上色：隊名用隊伍色，`emphasis` 片段（重點數字、選手名）用暗黃色，其餘一般字色。
 */
export function TeamText({
  text,
  blue,
  red,
  emphasis = [],
}: {
  text: string;
  blue: string;
  red: string;
  emphasis?: readonly string[];
}) {
  const tokens = [blue, red, ...emphasis].filter(Boolean).sort((a, b) => b.length - a.length);
  if (tokens.length === 0) return <>{text}</>;
  const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${tokens.map(escape).join("|")})`);
  return (
    <>
      {text.split(re).map((part, i) =>
        part === blue ? (
          <span key={i} className="font-semibold text-foreground">
            {part}
          </span>
        ) : part === red ? (
          <span key={i} className="font-semibold text-foreground">
            {part}
          </span>
        ) : emphasis.includes(part) ? (
          <span key={i} className="font-medium text-warn/85">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export interface RuneRef {
  name: string;
  icon: string;
}

const OBJECTIVE_LABEL: Record<LiveEvent["kind"], string> = {
  dragon: "小龍",
  baron: "巴龍",
  tower: "推塔",
  inhibitor: "兵營",
};

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** 前後兩筆相差 15 秒以上（補齊的走勢）時標示「約」。 */
const eventTime = (e: LiveEvent) =>
  e.gameTimeMs - e.sinceMs > 15_000
    ? `約 ${clock(e.sinceMs)}–${clock(e.gameTimeMs)}`
    : clock(e.gameTimeMs);

const NTH_UNIT: Partial<Record<LiveEvent["kind"], string>> = {
  tower: "座",
  inhibitor: "座",
  dragon: "條",
};

/** 局內頁的區塊：卡片外英文主標＋淡色中文副標（使用者 2026-11-07），卡片本身用 className 調內距。 */
/**
 * 對英雄傷害（使用者 2026-11-07，參考轉播）：藍左紅右、比例條由外往中線長。比賽進行中來源只有隊內佔比，
 * 每隊各自加總 100%，兩隊不能直接比，要標清楚；匯入賽後資料後才是絕對傷害。
 */
export function ChampionDamage({
  view,
  extra,
  champions,
}: {
  view: LiveGameView;
  extra: LivePostGameExtra | null;
  champions: Record<string, ChampionRef>;
}) {
  const data = championDamageRows(view.players, extra);
  if (!data) return null;
  const share = data.mode === "share";
  return (
    <LiveSection title="Champion Damage" sub="對英雄傷害" className="p-4">
      <div className="mb-3 flex items-center justify-end gap-1.5 text-xs text-muted">
        {share ? "Team Share" : "Total"}
        <NoteOrInfo share={share} />
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:gap-x-12">
        {data.rows.map((row) => (
          <Fragment key={row.role}>
            <DamageBar cell={row.blue} side="blue" champions={champions} />
            <DamageBar cell={row.red} side="red" champions={champions} />
          </Fragment>
        ))}
      </ul>
    </LiveSection>
  );
}

/**
 * 承受傷害（使用者 2026-11-09）：版面同對英雄傷害。只有 Oracle's Elixir 匯入後才有（隔天），
 * 即時來源與 Leaguepedia 都沒有這項。沒有資料時保留標題並說明何時會有（使用者 2026-11-16：
 * 對英雄傷害下方要一直看得到承受傷害，ADR-475），不再整塊隱藏。
 */
export function DamageTaken({
  view,
  extra,
  champions,
}: {
  view: LiveGameView;
  extra: LivePostGameExtra | null;
  champions: Record<string, ChampionRef>;
}) {
  const rows = damageTakenRows(view.players, extra, view.elapsedMs / 60_000);
  if (view.players.length === 0) return null;
  if (!rows)
    return (
      <LiveSection title="Damage Taken" sub="承受傷害" className="p-4">
        <p className="flex items-center gap-1.5 text-xs text-muted">
          <NoteTip label="即時來源與 Leaguepedia 都沒有承受傷害；Oracle's Elixir 通常在賽後隔天更新，同步（npm run sync:oracles，每日排程）後才會出現。" />
          {view.state === "finished"
            ? "Oracle's Elixir 尚未收錄這一局，賽後資料更新後顯示。"
            : "比賽進行中沒有承受傷害資料，賽後隔天由 Oracle's Elixir 補上。"}
        </p>
      </LiveSection>
    );
  return (
    <LiveSection title="Damage Taken" sub="承受傷害" className="p-4">
      <div className="mb-3 flex items-center justify-end gap-1.5 text-xs text-muted">
        Total
        <InfoTip label="承受傷害總量：Oracle's Elixir 的每分鐘承傷 × 局內時間，所以是推算值；比例條相對全場最高，同隊最高暗黃色。" />
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:gap-x-12">
        {rows.map((row) => (
          <Fragment key={row.role}>
            <DamageBar cell={row.blue} side="blue" champions={champions} />
            <DamageBar cell={row.red} side="red" champions={champions} />
          </Fragment>
        ))}
      </ul>
    </LiveSection>
  );
}

function NoteOrInfo({ share }: { share: boolean }) {
  return share ? (
    <NoteTip label="即時來源只有隊內傷害佔比，每隊各自加總 100%，所以只適合比同隊，兩隊的數字不能直接比。匯入賽後資料後會改成絕對傷害。" />
  ) : (
    <InfoTip label="賽後匯入的對英雄傷害總量；比例條相對全場最高，同隊最高暗黃色。" />
  );
}

function DamageBar({
  cell,
  side,
  champions,
}: {
  cell: DamageCell | null;
  side: LiveSide;
  champions: Record<string, ChampionRef>;
}) {
  const red = side === "red";
  if (!cell) return <li aria-hidden="true" className="h-9" />;
  const champion = champions[cell.champion];
  return (
    <li className={`flex min-w-0 items-center gap-2 ${red ? "flex-row-reverse" : ""}`}>
      {champion ? (
        <ChampionIcon
          slug={champion.slug}
          version={champion.version}
          src={champion.image}
          name={champion.name}
          size={36}
          className="rounded"
        />
      ) : (
        <span className="size-9 shrink-0 rounded bg-surface-raised" />
      )}
      <span className={`flex min-w-0 flex-1 flex-col gap-1 ${red ? "items-end" : ""}`}>
        <span
          className={`text-sm leading-none font-semibold tabular-nums ${cell.top ? "text-kw-gold" : ""}`}
        >
          {cell.label}
        </span>
        <span aria-hidden="true" className={`flex h-1.5 w-full ${red ? "justify-end" : ""}`}>
          <span
            className={`rounded-full ${red ? "bg-linear-to-l from-red-side/40 to-red-side" : "bg-linear-to-r from-blue-side/40 to-blue-side"} ${cell.top ? "bar-peak" : "bar-rest"}`}
            style={{ width: `${Math.max(cell.ratio * 100, 3)}%` }}
          />
        </span>
      </span>
    </li>
  );
}

export function LiveSection({
  title,
  sub,
  className,
  fixed = false,
  children,
}: {
  title: string;
  sub: string;
  className?: string;
  /** 不能收合（Game Score 是這頁的主體）。 */
  fixed?: boolean;
  children: React.ReactNode;
}) {
  const fold = useSectionFold(title);
  const open = fixed || fold.open;
  return (
    <section aria-label={sub}>
      <h3 className="mb-2 flex items-center gap-2 text-sm text-muted">
        {fixed ? (
          <span className="section-label flex min-w-0 flex-1 items-center gap-1">
            {title}
            <span className="section-sub">{sub}</span>
          </span>
        ) : (
          <FoldTitle title={title} sub={sub} open={open} onToggle={fold.toggle} />
        )}
      </h3>
      <div
        hidden={!open}
        className={`rounded-xl bg-surface ${className ?? ""} ${fixed ? "" : fold.bodyClass}`}
      >
        {children}
      </div>
    </section>
  );
}

/**
 * 物件時間軸：藍方在上、紅方在下，橫軸為局內時間。
 * 互動與雷達圖相同（UI_DESIGN 原則 28）：游標在軸內移動時吸附最近的物件、該圖示閃動，
 * 資訊卡（時間、隊伍、第幾個同類物件）緩慢跟在游標旁，移出時間軸才消失。
 */
export function ObjectiveTimeline({ view }: { view: LiveGameView }) {
  const objectiveFold = useSectionFold("Objectives");
  const trackRef = useRef<HTMLDivElement>(null);
  const blueRef = useRef<HTMLDivElement>(null);
  const redRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [pointer, setPointer] = useState<{ left: number; top: number } | null>(null);
  const end = Math.max(view.elapsedMs, ...view.events.map((e) => e.gameTimeMs), 60_000);
  const ticks: number[] = [];
  for (let t = 5 * 60_000; t < end; t += 5 * 60_000) ticks.push(t);
  const label = (e: LiveEvent) =>
    e.kind === "dragon" ? dragonLabel(e.dragon ?? "") : OBJECTIVE_LABEL[e.kind];
  const team = (side: "blue" | "red") => (side === "blue" ? view.blue! : view.red!);

  // 以像素距離吸附：橫向依時間、縱向依所在軌道（藍上紅下）。
  const onMove = (e: React.PointerEvent) => {
    const box = trackRef.current?.getBoundingClientRect();
    const b = blueRef.current?.getBoundingClientRect();
    const r = redRef.current?.getBoundingClientRect();
    if (!box || !b || !r || view.events.length === 0) return;
    let best = 0;
    let bestD = Infinity;
    for (const [i, ev] of view.events.entries()) {
      const ex = box.left + (ev.gameTimeMs / end) * box.width;
      const lane = ev.side === "blue" ? b : r;
      const ey = lane.top + lane.height / 2;
      const d = Math.hypot(ex - e.clientX, (ey - e.clientY) * 1.5);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best !== active) setActive(best);
    const w = cardRef.current?.offsetWidth ?? 160;
    const h = cardRef.current?.offsetHeight ?? 64;
    setPointer({
      left: Math.max(16, Math.min(e.clientX + 16, window.innerWidth - w - 16)),
      top: Math.max(16, Math.min(e.clientY + 16, window.innerHeight - h - 16)),
    });
  };
  const hit = active !== null ? view.events[active] : null;
  // 同一隊同類物件的第幾個（小龍不分元素）。
  const nth = hit
    ? view.events.slice(0, active! + 1).filter((e) => e.side === hit.side && e.kind === hit.kind)
        .length
    : 0;

  const lane = (side: "blue" | "red") => (
    <div ref={side === "blue" ? blueRef : redRef} className="relative h-6">
      <span className="pointer-events-none absolute top-1/2 left-0 -translate-y-1/2">
        <SideLabel code={team(side).code} image={team(side).image} />
      </span>
      {view.events.map((e, i) =>
        e.side !== side ? null : (
          <span
            key={i}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${(e.gameTimeMs / end) * 100}%` }}
          >
            <span className="sr-only">{`${eventTime(e)} ${team(side).code} ${label(e)}`}</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex transition-transform duration-300 ${i === active ? "scale-125" : ""}`}
            >
              {i === active && (
                <span
                  className={`absolute inset-[-3px] animate-ping rounded-full ring-1 ${side === "blue" ? "ring-blue-side" : "ring-red-side"}`}
                />
              )}
              {e.kind === "dragon" ? (
                <DragonIcon type={e.dragon ?? ""} size={16} tip={false} />
              ) : (
                <ObjectiveIcon
                  kind={e.kind}
                  size={18}
                  className={side === "blue" ? "text-blue-side" : "text-red-side"}
                />
              )}
            </span>
          </span>
        ),
      )}
    </div>
  );
  return (
    <section aria-label="物件時間軸">
      <h3 className="mb-2 flex items-center gap-2 text-sm text-muted">
        <FoldTitle
          title="Objectives"
          sub="物件時間軸"
          open={objectiveFold.open}
          onToggle={objectiveFold.toggle}
        />
        <span className="tabular-nums">{view.events.length} Events</span>
      </h3>
      <div
        hidden={objectiveFold.bodyHidden}
        className={`rounded-xl bg-surface p-4 ${objectiveFold.bodyClass}`}
      >
        {view.events.length === 0 ? (
          <p className="text-xs text-muted">還沒有小龍、巴龍、推塔或兵營。</p>
        ) : (
          // 軌道撐滿卡片、左右置中（使用者 2026-11-07）：隊名疊在軌道最左，開局幾分鐘內不會有物件；
          // 藍方在上、紅方在下，刻度放在中線上，上下對稱。
          <div
            className="space-y-1"
            onPointerMove={onMove}
            onPointerLeave={() => {
              setActive(null);
              setPointer(null);
            }}
          >
            {lane("blue")}
            <div ref={trackRef} className="relative h-4">
              {/* 線在刻度處斷開：卡片底色有漸層，用底色遮線會看到方框。 */}
              {[0, ...ticks].map((t, i, all) => {
                const from = (t / end) * 100;
                const to = ((all[i + 1] ?? end) / end) * 100;
                const start = i === 0 ? 0 : 12;
                const stop = i === all.length - 1 ? 0 : 12;
                return (
                  <span
                    key={t}
                    className="absolute top-1/2 h-px bg-border"
                    style={{
                      left: `calc(${from}% + ${start}px)`,
                      width: `calc(${to - from}% - ${start + stop}px)`,
                    }}
                  />
                );
              })}
              {ticks.map((t) => (
                <span
                  key={t}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] text-muted tabular-nums"
                  style={{ left: `${(t / end) * 100}%` }}
                >
                  {t / 60_000}
                </span>
              ))}
              {hit && (
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 h-16 -translate-y-1/2 border-l border-dashed border-foreground/30"
                  style={{ left: `${(hit.gameTimeMs / end) * 100}%` }}
                />
              )}
            </div>
            {lane("red")}
          </div>
        )}
        {hit && pointer && (
          <div
            ref={cardRef}
            aria-hidden="true"
            className="pointer-events-none fixed z-50 w-max min-w-36 rounded-lg bg-surface-raised px-3 py-2.5 text-xs shadow-xl ring-1 shadow-black/40 ring-border transition-[left,top] duration-500 ease-[cubic-bezier(0.2,0.8,0.25,1)]"
            style={{ left: pointer.left, top: pointer.top }}
          >
            <p className="text-muted tabular-nums">{eventTime(hit)}</p>
            <p className="mt-1.5 flex items-center gap-1.5 border-t border-border/60 pt-1.5">
              <LiveTeamLogo src={team(hit.side).image} size={14} />
              <span
                className={`font-semibold ${hit.side === "blue" ? "text-blue-side" : "text-red-side"}`}
              >
                {team(hit.side).code}
              </span>
              <span className="text-foreground">{label(hit)}</span>
              <span className="ml-auto pl-3 font-semibold text-warn tabular-nums">
                第 {nth} {NTH_UNIT[hit.kind] ?? "次"}
              </span>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** 面板上方的隊伍列：藍方 Logo＋隊名在左、紅方在右（鏡像）。 */
export function TeamHeader({ view }: { view: LiveGameView }) {
  return (
    <div className="flex items-center justify-between px-2 pt-1 pb-2 text-xs font-semibold">
      <span className="flex items-center gap-1.5">
        <LiveTeamLogo src={view.blue?.image} size={16} />
        {view.blue?.code}
      </span>
      <span className="flex flex-row-reverse items-center gap-1.5">
        <LiveTeamLogo src={view.red?.image} size={16} />
        {view.red?.code}
      </span>
    </div>
  );
}

/** 時間軸軌道的隊伍標籤：Logo＋隊名（白色；上方軌道為藍方、下方為紅方）。 */
function SideLabel({ code, image }: { code: string; image?: string | null }) {
  return (
    <span className="flex items-center gap-1 text-xs">
      <LiveTeamLogo src={image} size={16} />
      <span className="font-semibold">{code}</span>
    </span>
  );
}

/** 隊伍對比：每列左右數字，較好的一方綠色，下方比例條。 */
export function TeamCompare({ view }: { view: LiveGameView }) {
  const side = (s: "blue" | "red") => view.players.filter((p) => p.side === s);
  const sum = (list: LivePlayerState[], f: (p: LivePlayerState) => number | null) =>
    list.some((p) => f(p) !== null) ? list.reduce((a, p) => a + (f(p) ?? 0), 0) : null;
  const b = side("blue");
  const r = side("red");
  const avgLevel = (list: LivePlayerState[]) =>
    list.length ? list.reduce((a, p) => a + p.level, 0) / list.length : null;
  const rows: Array<{
    label: string;
    l: number | null;
    r: number | null;
    fmt: (n: number) => string;
  }> = [
    { label: "Kills", l: view.blue!.kills, r: view.red!.kills, fmt: String },
    {
      label: "Gold",
      l: view.blue!.gold,
      r: view.red!.gold,
      fmt: (n) => `${(n / 1000).toFixed(1)}k`,
    },
    { label: "CS", l: sum(b, (p) => p.cs), r: sum(r, (p) => p.cs), fmt: String },
    { label: "Avg Level", l: avgLevel(b), r: avgLevel(r), fmt: (n) => n.toFixed(1) },
    {
      label: "Wards Placed",
      l: sum(b, (p) => p.wardsPlaced),
      r: sum(r, (p) => p.wardsPlaced),
      fmt: String,
    },
    {
      label: "Wards Destroyed",
      l: sum(b, (p) => p.wardsDestroyed),
      r: sum(r, (p) => p.wardsDestroyed),
      fmt: String,
    },
  ];
  return (
    <LiveSection title="Team Stats" sub="隊伍對比" className="p-4">
      <div className="mb-3 flex justify-between text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-blue-side">
          <LiveTeamLogo src={view.blue!.image} size={16} />
          {view.blue!.code}
        </span>
        <span className="text-muted">Team Compare</span>
        <span className="flex items-center gap-1.5 font-semibold text-red-side">
          {view.red!.code}
          <LiveTeamLogo src={view.red!.image} size={16} />
        </span>
      </div>
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="grid grid-cols-[1fr_auto_1fr] items-baseline text-sm tabular-nums">
              <span className={leadTone(row.l, row.r)}>
                {row.l === null ? <Missing /> : row.fmt(row.l)}
              </span>
              <span className="text-xs text-muted">{row.label}</span>
              <span className={`text-right ${leadTone(row.r, row.l)}`}>
                {row.r === null ? <Missing /> : row.fmt(row.r)}
              </span>
            </div>
            <div className="mt-1">
              <LeadBar left={row.l} right={row.r} />
            </div>
          </div>
        ))}
      </div>
    </LiveSection>
  );
}

/** 選手細節：依位置對位，左藍右紅。 */
export function PlayerDetails({
  view,
  champions,
  runes,
  spells,
  extra,
}: {
  view: LiveGameView;
  champions: Record<string, ChampionRef>;
  runes: Record<number, RuneRef>;
  spells: Record<string, SummonerSpellRef>;
  /** 本機匯入的賽後資料（召喚師技能）；即時來源沒有召喚師技能。 */
  extra: LivePostGameExtra | null;
}) {
  const tops = (side: LiveSide) => ({
    damageShare: teamTop(view.players, side, (p) => p.damageShare),
    wardsPlaced: teamTop(view.players, side, (p) => p.wardsPlaced),
    wardsDestroyed: teamTop(view.players, side, (p) => p.wardsDestroyed),
    conversion: teamTop(view.players, side, (p) => teamConversion(p, view.players)),
  });
  const spellsOf = (p: LivePlayerState) =>
    (extra?.[p.side].spellsByChampion[p.champion] ?? []).map((k) => spells[k] ?? null);
  return (
    <LiveSection title="Player Details" sub="選手細節" className="@container p-2">
      <TeamHeader view={view} />
      {ROLE_ORDER.map((role) => {
        const b = view.players.find((p) => p.side === "blue" && p.role === role);
        const r = view.players.find((p) => p.side === "red" && p.role === role);
        return (
          <div key={role} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 py-1.5">
            {b ? (
              <DetailCell
                p={b}
                champions={champions}
                runes={runes}
                spells={spellsOf(b)}
                top={tops("blue")}
                conversion={teamConversion(b, view.players)}
              />
            ) : (
              <span />
            )}
            <Tip label={ROLE_LABEL[role]} mode="float">
              <RoleIcon role={role === "bottom" ? "bot" : role} size={14} />
            </Tip>
            {r ? (
              <DetailCell
                p={r}
                champions={champions}
                runes={runes}
                spells={spellsOf(r)}
                top={tops("red")}
                conversion={teamConversion(r, view.players)}
                mirror
              />
            ) : (
              <span />
            )}
          </div>
        );
      })}
    </LiveSection>
  );
}

/**
 * 隊內傷害佔比條：4px 粗、軌道淡灰；左側從左往右長、右側從右往左長（鏡像對稱）。
 * 滿格＝50%（隊內佔比很少超過一半），讓 10%、30% 的差距看得出來。
 */
/** 同一隊五人中某項數據的最高值（沒有資料為 0，0 不標示）。 */
function teamTop(
  players: readonly LivePlayerState[],
  side: LiveSide,
  f: (p: LivePlayerState) => number | null,
): number {
  return Math.max(0, ...players.filter((p) => p.side === side).map((p) => f(p) ?? 0));
}

/** KDA 比值：(擊殺＋助攻)／死亡（死亡 0 視為 1）。 */
const kdaRatio = (p: LivePlayerState) => (p.kills + p.assists) / Math.max(1, p.deaths);

/** 同隊最高者用暗黃色（UI_DESIGN 原則 16），兩隊分別計算。 */
const bestTone = (value: number | null, top: number) =>
  value !== null && top > 0 && value === top ? "text-warn/85" : "";

function ShareBar({
  ratio,
  className,
  mirror,
  full = 0.5,
  width: widthClass = "w-16",
  peak = false,
}: {
  ratio: number | null;
  className: string;
  mirror: boolean;
  /** 幾成算滿格（預設 0.5）；已正規化的比例傳 1。 */
  full?: number;
  width?: string;
  /** 同隊最高：較鮮豔並低調地呼吸；其他條稍微調暗。 */
  peak?: boolean;
}) {
  const width = ratio === null ? 0 : Math.min(1, ratio / full) * 100;
  return (
    <span
      aria-hidden="true"
      className={`flex h-1 shrink-0 rounded-full bg-foreground/10 ${peak ? "" : "overflow-hidden"} ${widthClass} ${mirror ? "justify-end" : ""}`}
    >
      <span
        className={`motion-grow-x h-full rounded-full ${className} ${peak ? "bar-peak" : "bar-rest"}`}
        style={{ width: `${width}%`, transformOrigin: mirror ? "right" : "left" }}
      />
    </span>
  );
}

/**
 * 懸停看的完整加點順序：每列一個技能、每欄一次加點，格子裡的數字是第幾次加點。
 * 通常等於等級；Viktor、Aphelios 等有額外升級事件的英雄次數會多於等級，所以欄數跟著實際次數走，不截斷。
 */
function SkillGrid({ skills }: { skills: readonly string[] }) {
  const columns = Math.max(18, skills.length);
  return (
    <span
      className="grid items-center gap-0.5 py-0.5 text-[9px] tabular-nums"
      style={{ gridTemplateColumns: `auto repeat(${columns}, 0.875rem)` }}
    >
      {(["Q", "W", "E", "R"] as const).map((key) => (
        <Fragment key={key}>
          <span className="pr-1 text-[10px] font-semibold text-muted">{key}</span>
          {Array.from({ length: columns }, (_, level) => (
            <span
              key={level}
              className={`flex size-3.5 items-center justify-center rounded-[2px] font-semibold ${
                skills[level] !== key
                  ? "bg-foreground/5"
                  : key === "R"
                    ? "bg-accent text-background"
                    : "bg-foreground/85 text-background"
              }`}
            >
              {skills[level] === key ? level + 1 : ""}
            </span>
          ))}
        </Fragment>
      ))}
    </span>
  );
}

/** 英雄頭像、召喚師技能、符文、技能順序；局內的選手細節與賽後 Build 表共用。 */
function LoadoutIcons({
  p,
  champions,
  runes,
  spells,
  mirror,
}: {
  p: LivePlayerState;
  champions: Record<string, ChampionRef>;
  runes: Record<number, RuneRef>;
  /** 兩格召喚師技能；沒有資料（即時來源沒有、尚未匯入）時顯示空位。 */
  spells: Array<SummonerSpellRef | null>;
  mirror: boolean;
}) {
  const c = champions[p.champion];
  const keystone = p.runes ? runes[p.runes.perks[0]] : undefined;
  const sub = p.runes ? runes[p.runes.subStyle] : undefined;
  const runeNames = p.runes
    ? p.runes.perks
        .map((id) => runes[id]?.name)
        .filter(Boolean)
        .join("、")
    : "";
  const skills = skillOrder(p.skills);
  const s = p.stats;
  const statLabel = s
    ? `物攻 ${s.attackDamage} · 魔攻 ${s.abilityPower} · 護甲 ${s.armor} · 魔抗 ${s.magicResistance} · 攻速 ${(s.attackSpeed / 100).toFixed(2)} · 暴擊 ${s.criticalChance}% · 吸血 ${s.lifeSteal}% · 韌性 ${s.tenacity}%`
    : "沒有屬性資料";
  return (
    <>
      {/* 英雄卡片的補充欄放選手名稱與攻防屬性（原本的懸停說明內容）。 */}
      {c ? (
        <ChampionIcon
          slug={c.slug}
          version={c.version}
          src={c.image}
          name={c.name}
          note={`${p.name}：${statLabel}`}
          size={24}
          className="rounded"
        />
      ) : (
        <Tip
          label={`${p.champion}（${p.name}）：${statLabel}`}
          mode="float"
          align={mirror ? "right" : "left"}
          className="shrink-0"
        >
          <span className="flex size-6 items-center justify-center rounded bg-surface-raised text-[9px]">
            {p.champion.slice(0, 3)}
          </span>
        </Tip>
      )}
      <span className="flex shrink-0 flex-col gap-0.5">
        {[0, 1].map((i) => {
          const sp = spells[i];
          return sp ? (
            <SummonerSpellIcon key={i} spell={sp} size={12} />
          ) : (
            <Tip
              key={i}
              label="召喚師技能：即時來源沒有這項資料，匯入 Leaguepedia 賽後資料後補上"
              mode="float"
              align={mirror ? "right" : "left"}
            >
              <span className="block size-3 rounded-sm bg-surface-raised/60" />
            </Tip>
          );
        })}
      </span>
      {keystone && (
        <Tip
          label={runeNames || keystone.name}
          mode="float"
          align={mirror ? "right" : "left"}
          className="shrink-0"
        >
          <span className={`flex items-center gap-0.5 ${mirror ? "flex-row-reverse" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
            <img src={keystone.icon} alt="" width={20} height={20} className="size-5" />
            {sub && (
              // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文系圖示
              <img src={sub.icon} alt="" width={12} height={12} className="size-3 opacity-80" />
            )}
          </span>
        </Tip>
      )}
      {skills.order.length > 0 && (
        <Tip
          label={`技能主升順序 ${skills.order.join("、")}；加點順序 ${p.skills.join(" ")}`}
          mode="float"
          align={mirror ? "right" : "left"}
          // 整組往中線靠一點、和符文拉開（使用者 2026-11-09）；右隊鏡像，邊距在另一側。
          className={`shrink-0 ${mirror ? "mr-2" : "ml-2"}`}
          card={<SkillGrid skills={p.skills} />}
        >
          {/* 字鍵方塊依主升順序排，第一個是主升（使用者 2026-11-06：比箭頭整齊；完整 18 級在懸停）。 */}
          {/* 字鍵之間一律放 >，前後留間隔（使用者 2026-11-09：不要因為面板窄就藏起來）。右隊鏡像：主升靠英雄那側，箭頭改 < 仍指向後升的技能。 */}
          <span className={`flex items-center gap-0.5 ${mirror ? "flex-row-reverse" : ""}`}>
            {skills.order.map((key, i) => (
              <Fragment key={key}>
                {i > 0 && (
                  <span aria-hidden="true" className="px-1 text-[10px] leading-none text-muted/60">
                    {mirror ? "<" : ">"}
                  </span>
                )}
                <span
                  className={`flex size-4 items-center justify-center rounded-[3px] text-[10px] ${
                    i === 0
                      ? "bg-foreground font-bold text-background"
                      : "bg-foreground/8 font-semibold text-foreground/55"
                  }`}
                >
                  {key}
                </span>
              </Fragment>
            ))}
          </span>
        </Tip>
      )}
    </>
  );
}

function DetailCell({
  p,
  champions,
  runes,
  spells,
  top,
  conversion,
  mirror = false,
}: {
  p: LivePlayerState;
  champions: Record<string, ChampionRef>;
  runes: Record<number, RuneRef>;
  /** 兩格召喚師技能；沒有資料（即時來源沒有、尚未匯入）時顯示空位。 */
  spells: Array<SummonerSpellRef | null>;
  /** 同隊最高值：相同者標暗黃色。 */
  top: { damageShare: number; wardsPlaced: number; wardsDestroyed: number; conversion: number };
  /** 隊內傷轉比（傷害佔比 ÷ 經濟佔比）。 */
  conversion: number | null;
  mirror?: boolean;
}) {
  const barClass = p.side === "blue" ? "bg-blue-side" : "bg-red-side";
  return (
    <div
      className={`flex min-w-0 items-center gap-1 text-xs tabular-nums @min-[784px]:gap-2.5 ${mirror ? "flex-row-reverse text-right" : ""}`}
    >
      <LoadoutIcons p={p} champions={champions} runes={runes} spells={spells} mirror={mirror} />
      {/* 這段吃掉剩餘寬度、傷害條跟著伸長（有上限），面板窄時退回最短的 w-8。 */}
      <span
        className={`flex min-w-0 flex-1 items-center gap-1 @min-[784px]:gap-2.5 ${mirror ? "flex-row-reverse @min-[784px]:pl-2" : "@min-[784px]:pr-2"}`}
      >
        <Tip label="隊內傷害佔比" mode="float" align={mirror ? "right" : "left"}>
          <span className={`w-7 ${bestTone(p.damageShare, top.damageShare)}`}>
            {p.damageShare === null ? <Missing /> : pct(p.damageShare)}
          </span>
        </Tip>
        <ShareBar
          ratio={p.damageShare}
          className={barClass}
          mirror={mirror}
          width="min-w-8 max-w-32 flex-1"
          peak={p.damageShare !== null && p.damageShare > 0 && p.damageShare === top.damageShare}
        />
        {conversion !== null && (
          <Tip
            label="隊內傷轉比：隊內傷害佔比 ÷ 隊內經濟佔比，只適合同隊互相比較"
            mode="float"
            align={mirror ? "right" : "left"}
          >
            <span
              className={`w-7 text-[11px] ${bestTone(conversion, top.conversion) || "text-muted"}`}
            >
              {conversion.toFixed(2)}
            </span>
          </Tip>
        )}
      </span>
      {p.wardsPlaced !== null && (
        <Tip
          label="插眼／排眼"
          mode="float"
          align={mirror ? "right" : "left"}
          // 推到靠中線那一側，各列的斜線上下對齊。
          className={mirror ? "mr-auto" : "ml-auto"}
        >
          {/* 斜線固定在同一欄：左右兩段各自定寬，個位數也不會讓整欄歪掉。 */}
          <span className="flex text-muted">
            <span className={`w-5 text-right ${bestTone(p.wardsPlaced, top.wardsPlaced)}`}>
              {p.wardsPlaced}
            </span>
            <span className="px-0.5">/</span>
            <span
              className={`w-5 text-left ${bestTone(p.wardsDestroyed ?? 0, top.wardsDestroyed)}`}
            >
              {p.wardsDestroyed ?? 0}
            </span>
          </span>
        </Tip>
      )}
    </div>
  );
}

const k1 = (n: number) => `${(n / 1000).toFixed(1)}k`;
/** 賽後表的總經濟：白混金的漸層數字，領先加粗、落後調暗（顏色固定，靠明暗分領先）。 */
export const goldTone = (mine: number, theirs: number) =>
  `num-gold ${mine > theirs ? "font-semibold" : mine < theirs ? "opacity-60" : ""}`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`;

/**
 * 賽後統計（局結束後顯示於最上方）：雙方 KDA、經濟、物件一行、禁用，下方分成兩種表
 * （使用者 2026-11-06：把局內的選手對位併進來，不左右捲動也不塞滿）：
 * Stats＝藍紅各一塊的數字欄；Build＝雙方鏡像的符文、召喚師技能、技能順序與裝備。
 * 即時來源沒有的欄位取本機匯入資料；沒有匯入時顯示「–」並提示。
 */
export function PostGamePanel({
  view,
  extra,
  winnerCode = null,
  champions,
  itemVersion,
  runes,
  spells,
  scoreScale = null,
}: {
  view: LiveGameView;
  extra: LivePostGameExtra | null;
  winnerCode?: string | null;
  /** 單局 Score 的比較基準；沒有就不顯示 Score。 */
  scoreScale?: GameScoreScale | null;
  champions: Record<string, ChampionRef>;
  itemVersion: string | null;
  runes: Record<number, RuneRef>;
  spells: Record<string, SummonerSpellRef>;
}) {
  const blue = view.blue!;
  const red = view.red!;
  const players = (side: LiveSide) =>
    ROLE_ORDER.map((role) => view.players.find((p) => p.side === side && p.role === role));
  const sum = (side: LiveSide, f: (p: LivePlayerState) => number) =>
    view.players.filter((p) => p.side === side).reduce((a, p) => a + f(p), 0);
  const kda = (side: LiveSide) =>
    `${sum(side, (p) => p.kills)}/${sum(side, (p) => p.deaths)}/${sum(side, (p) => p.assists)}`;
  const nonElder = (d: string[]) => d.filter((x) => x !== "elder").length;
  const elder = (d: string[]) => d.filter((x) => x === "elder").length;
  const rows: Array<{ kind: ObjectiveKind; label: string; b: number | null; r: number | null }> = [
    { kind: "tower", label: "推塔", b: blue.towers, r: red.towers },
    { kind: "inhibitor", label: "兵營", b: blue.inhibitors, r: red.inhibitors },
    { kind: "dragon", label: "小龍", b: nonElder(blue.dragons), r: nonElder(red.dragons) },
    // 其餘野怪物件依生成時間排列。
    { kind: "grubs", label: "虛空幼蟲", b: extra?.blue.grubs ?? null, r: extra?.red.grubs ?? null },
    {
      kind: "herald",
      label: "預示者",
      b: extra?.blue.heralds ?? null,
      r: extra?.red.heralds ?? null,
    },
    { kind: "baron", label: "巴龍", b: blue.barons, r: red.barons },
    { kind: "elder", label: "遠古龍", b: elder(blue.dragons), r: elder(red.dragons) },
  ];
  // 勝方：優先用匯入的賽後資料，沒有時用即時資料推斷的結果（只在推斷得出時）。
  const winner: LiveSide | null =
    extra?.winner ?? (winnerCode === blue.code ? "blue" : winnerCode === red.code ? "red" : null);
  const damage = (p: LivePlayerState | undefined) =>
    p ? (extra?.[p.side].damageByChampion[p.champion] ?? null) : null;
  const hasDamage = view.players.some((p) => damage(p) !== null);
  /** 傷轉：匯入後為傷害 ÷ 經濟（傷轉率），否則為隊內傷轉比。 */
  const conv = (p: LivePlayerState) =>
    hasDamage ? damagePerGold(damage(p), p.gold) : teamConversion(p, view.players);
  const missing = !extra;
  // 可切換算法的欄位（總量／分均／佔全隊，使用者 2026-11-09）：分均用局內時鐘，不含 BP。
  const statCtx: StatContext = {
    players: view.players,
    extra,
    minutes: view.elapsedMs > 0 ? view.elapsedMs / 60_000 : null,
  };
  const stat = useStatModes(statCtx);
  // 單局 Score 與匯入後才有的資料（ADR-177）。
  const playerExtras = new Map<number, PlayerExtra>();
  for (const p of view.players) {
    const mine = view.players.filter((x) => x.side === p.side);
    const teamGold = mine.reduce((a, x) => a + x.gold, 0);
    const teamDeaths = mine.reduce((a, x) => a + x.deaths, 0);
    const opp = view.players.find((x) => x.side !== p.side && x.role === p.role);
    const vision = extra?.[p.side].visionByChampion?.[p.champion] ?? null;
    const minutes = extra?.minutes ?? null;
    const role = p.role === "bottom" ? "bot" : p.role;
    playerExtras.set(p.participantId, {
      vision,
      gd15: extra?.[p.side].gd15ByChampion?.[p.champion] ?? null,
      firstBlood: extra?.[p.side].firstBloodByChampion?.[p.champion] ?? null,
      score: scoreScale
        ? gameScore(
            {
              kda: kdaRatio(p),
              kp: p.killParticipation,
              damageShare: p.damageShare,
              conv:
                p.damageShare !== null && teamGold > 0 && p.gold > 0
                  ? p.damageShare / (p.gold / teamGold)
                  : null,
              gd: opp ? p.gold - opp.gold : null,
              deathShare: teamDeaths > 0 ? p.deaths / teamDeaths : 0,
              vspm: vision !== null && minutes ? vision / minutes : null,
            },
            role,
            scoreScale,
          )
        : null,
    });
  }
  const flags = {
    vision: [...playerExtras.values()].some((x) => x.vision !== null),
    firstBlood: [...playerExtras.values()].some((x) => x.firstBlood !== null),
    gd15: [...playerExtras.values()].some((x) => x.gd15 !== null),
    taken: !!stat.modes.taken,
    score: [...playerExtras.values()].some((x) => x.score !== null),
  };
  const mvp = (() => {
    if (!winner) return null;
    let best: { id: number; score: number } | null = null;
    for (const p of view.players) {
      const s = playerExtras.get(p.participantId)?.score?.score;
      if (p.side === winner && s !== undefined && (!best || s > best.score))
        best = { id: p.participantId, score: s };
    }
    return best?.id ?? null;
  })();
  const fold = useSectionFold("Game Stats");

  return (
    <section aria-label="賽後統計">
      <h3 className="mb-2 flex items-center gap-2 text-sm text-muted">
        <span className="flex min-w-0 flex-1 items-center gap-1">
          <FoldTitle
            title={`Game ${view.gameNumber} Stats`}
            sub="賽後統計"
            open={fold.open}
            onToggle={fold.toggle}
          />
          {missing && (
            <NoteTip label="預示者、虛空幼蟲、禁用與傷害總量要等本機匯入這一局的 Leaguepedia 賽後資料（npm run import:leaguepedia）後才會出現" />
          )}
        </span>
        <span className="tabular-nums">
          {Math.floor(view.elapsedMs / 60_000)}:
          {String(Math.floor((view.elapsedMs % 60_000) / 1000)).padStart(2, "0")}
        </span>
      </h3>
      <div hidden={fold.bodyHidden} className={`rounded-xl bg-surface p-5 ${fold.bodyClass}`}>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-2.5">
          <p className="flex items-center gap-2 text-lg font-semibold">
            <LiveTeamLink code={blue.code} className="flex items-center gap-2">
              <LiveTeamLogo src={blue.image} size={22} />
              {blue.code}
            </LiveTeamLink>
            {winner && (
              <span
                className={`ml-2 text-xs tracking-wide ${winner === "blue" ? "font-semibold text-foreground" : "font-normal text-muted"}`}
              >
                {winner === "blue" ? "WIN" : "LOSS"}
              </span>
            )}
          </p>
          <span className="text-xs text-muted">KDA</span>
          <p className="flex items-center justify-end gap-2 text-lg font-semibold">
            {winner && (
              <span
                className={`mr-2 text-xs tracking-wide ${winner === "red" ? "font-semibold text-foreground" : "font-normal text-muted"}`}
              >
                {winner === "red" ? "WIN" : "LOSS"}
              </span>
            )}
            <LiveTeamLink code={red.code} className="flex items-center gap-2">
              {red.code}
              <LiveTeamLogo src={red.image} size={22} />
            </LiveTeamLink>
          </p>
          <span className="num-metal text-xl font-bold tabular-nums">{kda("blue")}</span>
          <span />
          <span className="num-metal text-right text-xl font-bold tabular-nums">{kda("red")}</span>
        </div>

        <div className="mt-5">
          <div className="flex justify-between text-sm tabular-nums">
            <span className={goldTone(blue.gold, red.gold)}>{k1(blue.gold)}</span>
            <span className="text-xs text-muted">Gold</span>
            <span className={goldTone(red.gold, blue.gold)}>{k1(red.gold)}</span>
          </div>
          <div className="mt-2">
            <LeadBar left={blue.gold} right={red.gold} />
          </div>
        </div>

        {/* 物件：每隊一行「圖示＋數字」，左藍右紅鏡像（推塔在最外側）。 */}
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 text-sm tabular-nums">
          <ObjectiveLine rows={rows} side="blue" dragons={blue.dragons} />
          <span className="text-xs text-muted">Objectives</span>
          <ObjectiveLine rows={rows} side="red" dragons={red.dragons} />
        </div>

        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-x-4">
          <BanSlots bans={extra?.blue.bans ?? []} />
          <span className="text-xs text-muted">Bans</span>
          <BanSlots bans={extra?.red.bans ?? []} reverse />
        </div>

        {/* 選手數據：藍方、紅方各一張表（同隊最高者暗黃色），兩隊之間留白分開。 */}
        <div className="mt-4 space-y-6">
          {(["blue", "red"] as const).map((side) => (
            <TeamTable
              key={side}
              side={side}
              team={side === "blue" ? blue : red}
              won={winner === null ? null : winner === side}
              players={players(side)}
              opponents={players(side === "blue" ? "red" : "blue")}
              allPlayers={view.players}
              champions={champions}
              hasDamage={hasDamage}
              conv={conv}
              flags={flags}
              extras={playerExtras}
              mvp={mvp}
              stat={stat.modes}
              onCycle={stat.cycle}
              statCtx={statCtx}
              rolled={stat.rolled}
              rollCount={stat.rollCount}
              rolledFrom={stat.rolledFrom}
            />
          ))}
        </div>

        <BuildTable
          view={view}
          champions={champions}
          itemVersion={itemVersion}
          runes={runes}
          spells={spells}
          extra={extra}
        />
      </div>
    </section>
  );
}

/** 賽後 Build 表：依位置對位、左藍右紅鏡像，裝備排在靠中線那側。 */
function BuildTable({
  view,
  champions,
  itemVersion,
  runes,
  spells,
  extra,
}: {
  view: LiveGameView;
  champions: Record<string, ChampionRef>;
  itemVersion: string | null;
  runes: Record<number, RuneRef>;
  spells: Record<string, SummonerSpellRef>;
  extra: LivePostGameExtra | null;
}) {
  const cell = (p: LivePlayerState | undefined, mirror: boolean) => {
    if (!p) return <span />;
    const items = p.items.filter((id) => id > 0 && !String(id).startsWith("33")).slice(0, 7);
    return (
      <div
        className={`flex min-w-0 items-center gap-1 @min-[784px]:gap-2.5 ${mirror ? "flex-row-reverse" : ""}`}
      >
        <LoadoutIcons
          p={p}
          champions={champions}
          runes={runes}
          spells={(extra?.[p.side].spellsByChampion[p.champion] ?? []).map(
            (k) => spells[k] ?? null,
          )}
          mirror={mirror}
        />
        {itemVersion && (
          <span
            className={`flex shrink-0 gap-0.5 ${mirror ? "mr-auto flex-row-reverse" : "ml-auto"}`}
          >
            {items.map((id, j) => (
              <ItemIcon key={`${id}-${j}`} id={id} version={itemVersion} size={18} />
            ))}
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="@container mt-6 rounded-lg bg-background/40 px-3 py-2">
      {/* 區段標題而非隊名的同層級（使用者 2026-11-06：跟隊名同樣式會像第三支隊伍）：同 Game Stats 的小標＋副標＋淡出細線。 */}
      <p className="section-label mb-2 min-h-9 flex items-center gap-1 text-xs text-muted">
        Build<span className="section-sub">符文與出裝</span>
      </p>
      {ROLE_ORDER.map((role) => (
        <div
          key={role}
          className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-border/60 py-1.5 text-xs tabular-nums"
        >
          {cell(
            view.players.find((p) => p.side === "blue" && p.role === role),
            false,
          )}
          <Tip label={ROLE_LABEL[role]} mode="float">
            <RoleIcon role={role === "bottom" ? "bot" : role} size={14} />
          </Tip>
          {cell(
            view.players.find((p) => p.side === "red" && p.role === role),
            true,
          )}
        </div>
      ))}
    </div>
  );
}

type ObjectiveRow = { kind: ObjectiveKind; label: string; b: number | null; r: number | null };

/** 一隊的物件一行：圖示＋數字；領先方白色加粗。紅方整行反向，與藍方鏡像。 */
function ObjectiveLine({
  rows,
  side,
  dragons,
}: {
  rows: ObjectiveRow[];
  side: LiveSide;
  dragons: readonly string[];
}) {
  const soul = soulElement(dragons);
  return (
    // 維持一行（使用者 2026-11-09：龍魂被擠到第二行）：不換行，間距隨視窗縮小，最寬 18px。
    <div
      className={`flex flex-nowrap items-center gap-x-[min(1.125rem,1.1vw)] ${side === "red" ? "flex-row-reverse" : ""}`}
    >
      {rows.map((row) => {
        const mine = side === "blue" ? row.b : row.r;
        const theirs = side === "blue" ? row.r : row.b;
        return (
          <Tip
            key={row.kind}
            label={row.label}
            mode="float"
            align={side === "red" ? "right" : "left"}
          >
            <span
              className={`flex items-center gap-0.5 ${side === "red" ? "flex-row-reverse" : ""} ${leadTone(mine, theirs)}`}
            >
              <ObjectiveIcon kind={row.kind} size={18} />
              {/* 數字緊貼自己的圖示、組與組之間拉開，才不會配錯；沒有資料用短橫線（使用者 2026-11-06）。 */}
              <span className="num-trim">{mine ?? <Missing />}</span>
            </span>
          </Tip>
        );
      })}
      {soul && (
        <Tip
          label={`${dragonLabel(soul)}魂`}
          mode="float"
          align={side === "red" ? "left" : "right"}
        >
          <DragonSoulIcon element={soul} size={soulInRow(18)} className={SOUL_IN_ROW} />
        </Tip>
      )}
    </div>
  );
}

/** 賽後表的單人補充資料（Leaguepedia／Oracle's Elixir 匯入後才有）與 Score。 */
interface PlayerExtra {
  vision: number | null;
  gd15: number | null;
  firstBlood: LiveFirstBlood | null;
  score: ReturnType<typeof gameScore>;
}

/**
 * Stats 表的欄位：藍紅兩張表共用同一組，上下才對齊。比賽中抓不到的欄位（VSPM、FB、GD@15）先不顯示，
 * 匯入賽後資料後才淡入（使用者 2026-11-08）；VSPM 還沒有時先放插眼／排眼。
 */
interface TableFlags {
  vision: boolean;
  firstBlood: boolean;
  gd15: boolean;
  taken: boolean;
  score: boolean;
}

function tableColumns(flags: TableFlags) {
  const cols: Array<{ key: string; weight: number }> = [
    // 可切換欄位的小點在標題右側（ADR-270）：CS、DMG 各從 Player 撥 1，整張表不加寬。
    { key: "player", weight: 20 },
    { key: "kda", weight: 9 },
    { key: "cs", weight: 7 },
    { key: "gold", weight: 7 },
    { key: "kp", weight: 6 },
    { key: "dmg", weight: 8 },
    { key: "conv", weight: 8 },
  ];
  if (flags.taken) cols.push({ key: "taken", weight: 6 });
  cols.push({ key: "gd", weight: 9 }, { key: "death", weight: 6 });
  if (flags.firstBlood) cols.push({ key: "fb", weight: 6 });
  cols.push(flags.vision ? { key: "vspm", weight: 6 } : { key: "wards", weight: 7 });
  if (flags.score) cols.push({ key: "score", weight: 7 });
  const total = cols.reduce((a, c) => a + c.weight, 0);
  return cols.map((c) => ({ ...c, width: `${((c.weight / total) * 100).toFixed(2)}%` }));
}

const FIRST_BLOOD_TEXT: Record<LiveFirstBlood, { text: string; tone: string; tip: string }> = {
  kill: { text: "Kill", tone: "text-win", tip: "拿下首殺" },
  assist: { text: "Assist", tone: "text-win/70", tip: "助攻首殺" },
  victim: { text: "Died", tone: "text-loss", tip: "被首殺" },
  none: { text: "", tone: "", tip: "" },
};

/** 一隊的選手表：表頭為隊伍 Logo、名稱、勝負與藍紅方。 */
function TeamTable({
  side,
  team,
  won,
  players,
  opponents,
  allPlayers,
  champions,
  hasDamage,
  conv,
  flags,
  extras,
  mvp,
  stat,
  onCycle,
  statCtx,
  rolled,
  rollCount,
  rolledFrom,
}: {
  side: LiveSide;
  team: NonNullable<LiveGameView["blue"]>;
  won: boolean | null;
  players: Array<LivePlayerState | undefined>;
  opponents: Array<LivePlayerState | undefined>;
  allPlayers: readonly LivePlayerState[];
  champions: Record<string, ChampionRef>;
  hasDamage: boolean;
  conv: (p: LivePlayerState) => number | null;
  flags: TableFlags;
  extras: ReadonlyMap<number, PlayerExtra>;
  /** 全場 MVP（勝方最高 Score）的 participantId。 */
  mvp: number | null;
  /** 可切換算法的欄位與目前的算法（藍紅兩張表共用）。 */
  stat: Partial<Record<StatColumn, ColumnMode>>;
  onCycle: (col: StatColumn) => void;
  statCtx: StatContext;
  /** 剛切換的欄位（播往下轉的動畫）。 */
  rolled: StatColumn | null;
  /** 點擊次數（小點重播亮起再淡出）。 */
  rollCount: number;
  /** 切換前的算法 id（畫出舊值往下滑出）。 */
  rolledFrom: string | null;
}) {
  const top = (f: (x: LivePlayerState) => number | null) => teamTop(allPlayers, side, f);
  /** 可切換欄位的格子：依目前算法取值與文字，同隊最高暗黃色。 */
  const statValue = (col: StatColumn, p: LivePlayerState) => {
    const c = stat[col];
    if (!c) return null;
    const v = c.mode.value(p, statCtx);
    return {
      text: v === null ? "–" : c.mode.text(v, p, statCtx),
      tone: bestTone(
        v,
        top((x) => c.mode.value(x, statCtx)),
      ),
    };
  };
  /**
   * 切換算法時數字往下轉（使用者 2026-11-09）：只有剛切換的欄位播，新數字從上方捲進格子，各列錯開一點；
   * key 跟著算法變，換算法才重新掛載、重播。
   */
  const statSpan = (col: StatColumn, p: LivePlayerState, i: number) => {
    const v = statValue(col, p);
    if (!v) return null;
    const roll = rolled === col;
    const c = stat[col]!;
    // 動畫 B「捲動一格」（使用者 2026-11-09 選定，ADR-276）：舊值往下滑出、新值同時從上方補進。
    const from = roll ? c.all.find((m) => m.id === rolledFrom && m !== c.mode) : undefined;
    const oldValue = from ? from.value(p, statCtx) : null;
    const delay = roll
      ? { animationDelay: `${(side === "red" ? 5 : 0) * 35 + i * 35}ms` }
      : undefined;
    return (
      <span className="relative inline-flex justify-center overflow-hidden align-bottom">
        {from && (
          <span
            key={`out-${c.mode.id}`}
            aria-hidden="true"
            className="stat-roll-out absolute inset-x-0 top-0 text-center whitespace-nowrap"
            style={delay}
          >
            {oldValue === null ? <Missing /> : from.text(oldValue, p, statCtx)}
          </span>
        )}
        <span key={c.mode.id} className={`${v.tone} ${roll ? "stat-roll" : ""}`} style={delay}>
          {orMissing(v.text)}
        </span>
      </span>
    );
  };
  const statTd = (col: StatColumn, p: LivePlayerState, i: number, className = "") => (
    <td className={`text-center ${className}`}>{statSpan(col, p, i)}</td>
  );
  const head = (col: StatColumn, className = "", align: "left" | "right" = "left") => (
    <StatModeHead
      column={stat[col]}
      onCycle={() => onCycle(col)}
      flash={rolled === col ? rollCount : 0}
      className={className}
      align={align}
    />
  );
  const gdOf = (i: number) => {
    const p = players[i];
    const o = opponents[i];
    return p && o ? p.gold - o.gold : null;
  };
  const topGd = Math.max(0, ...players.map((_, i) => gdOf(i) ?? 0));
  const teamDeaths = players.reduce((a, p) => a + (p?.deaths ?? 0), 0);
  const deathShare = (p: LivePlayerState) => (teamDeaths > 0 ? p.deaths / teamDeaths : 0);
  const worstDeath = Math.max(0, ...players.map((p) => (p ? deathShare(p) : 0)));
  const cols = tableColumns(flags);
  const has = (key: string) => cols.some((c) => c.key === key);
  // 資料到位後才出現的欄位淡入（只有後來才出現的欄位會播，第一次就有的也會播一次，時間很短）。
  const late = "col-in";
  return (
    <div className="overflow-x-auto rounded-lg bg-background/40">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <LiveTeamLink code={team.code} className="flex items-center gap-2 text-sm font-semibold">
          <LiveTeamLogo src={team.image} size={20} />
          <span>{team.name}</span>
        </LiveTeamLink>
        {/* 勝者標在藍方／紅方左邊（參考官方賽後表）。 */}
        <span className="flex items-center gap-3 text-xs">
          {won && <span className="font-semibold tracking-wide text-foreground">Winner</span>}
          <span className="text-muted">{side === "blue" ? "Blue Side" : "Red Side"}</span>
        </span>
      </div>
      {/* 最小寬只為手機保留橫向捲動；桌面版一律放得下。 */}
      <table className="w-full min-w-[38rem] table-fixed text-xs tabular-nums">
        <colgroup>
          {cols.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead className="text-muted">
          <tr>
            <th className="px-2 py-1 text-left font-normal">Player</th>
            {head("kda")}
            {head("cs")}
            {head("gold")}
            <th className="font-normal">
              <Tip label="參團率" mode="float">
                KP
              </Tip>
            </th>
            {head("dmg")}
            <th className="font-normal">
              <Tip
                label={
                  hasDamage
                    ? "傷轉率：對英雄傷害 ÷ 經濟"
                    : "隊內傷轉比：隊內傷害佔比 ÷ 隊內經濟佔比（匯入賽後資料後改為傷害 ÷ 經濟）"
                }
                mode="float"
              >
                DMG/Gold
              </Tip>
            </th>
            {has("taken") && head("taken", late)}
            <th className="font-normal">
              <Tip
                label={
                  flags.gd15
                    ? "終局對位經濟差；下方小字是 15 分鐘對位經濟差（對線結果）"
                    : "終局對位經濟差（15 分鐘經濟差要等 Oracle's Elixir 隔天更新）"
                }
                mode="float"
              >
                GD
              </Tip>
            </th>
            <th className="font-normal">
              <Tip label="死亡佔全隊死亡的比例：看誰是被突破的點" mode="float">
                DTH%
              </Tip>
            </th>
            {has("fb") && (
              <th className={`font-normal ${late}`}>
                <Tip label="首殺：拿下、助攻或被首殺" mode="float">
                  FB
                </Tip>
              </th>
            )}
            {has("vspm") && head("vision", late, "right")}
            {has("wards") && (
              <th className="font-normal">
                <Tip
                  label="插眼／排眼（匯入賽後資料後改成每分鐘視野分）"
                  mode="float"
                  align="right"
                >
                  Wards
                </Tip>
              </th>
            )}
            {has("score") && (
              <th className={`font-normal ${late}`}>
                <Tip
                  label="單局評分：KDA、KP、DMG%、DMG/Gold、GD、DTH%（低較好）、VSPM 和同路線選手過去一年的單局表現比較，取平均百分位。本專案自訂，不是官方數據。勝方最高分標 MVP。"
                  mode="float"
                  align="right"
                >
                  Score
                </Tip>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {players.map((p, i) => {
            if (!p) return null;
            const c = champions[p.champion];
            const gd = gdOf(i);
            const ex = extras.get(p.participantId);
            const share = deathShare(p);
            const fb = ex?.firstBlood ? FIRST_BLOOD_TEXT[ex.firstBlood] : null;
            const wards =
              p.wardsPlaced === null
                ? null
                : `插眼 ${p.wardsPlaced}／排眼 ${p.wardsDestroyed ?? 0}`;
            return (
              <tr key={p.participantId} className="border-t border-border/60">
                <td className="px-2 py-1.5">
                  <span className="flex items-center gap-1.5">
                    <Tip label={ROLE_LABEL[p.role]} mode="float">
                      <RoleIcon role={p.role === "bottom" ? "bot" : p.role} size={14} />
                    </Tip>
                    {c && (
                      <span className="relative shrink-0">
                        <ChampionIcon
                          slug={c.slug}
                          version={c.version}
                          src={c.image}
                          name={c.name}
                          note={p.name}
                          size={24}
                          className="rounded"
                        />
                        {/* 等級比照遊戲內疊在頭像右下角，不多占一欄。 */}
                        <span className="pointer-events-none absolute right-0 bottom-0 text-[9px] leading-none font-bold text-white tabular-nums [text-shadow:0_0_2px_#000,0_0_2px_#000]">
                          {p.level}
                        </span>
                      </span>
                    )}
                    <span className="min-w-0 truncate text-sm">{p.name}</span>
                    {mvp === p.participantId && (
                      <Tip label="MVP：勝方 Score 最高" mode="float">
                        <span className="text-[10px] font-semibold tracking-wide text-kw-gold">
                          MVP
                        </span>
                      </Tip>
                    )}
                  </span>
                </td>
                {statTd("kda", p, i)}
                {statTd("cs", p, i)}
                {statTd("gold", p, i)}
                <td
                  className={`text-center ${bestTone(
                    p.killParticipation,
                    top((x) => x.killParticipation),
                  )}`}
                >
                  {p.killParticipation === null ? <Missing /> : pct(p.killParticipation)}
                </td>
                {/* 比例條拿掉（使用者 2026-11-08）：旁邊已有數字，傷害比例另有「對英雄傷害」區塊。 */}
                {statTd("dmg", p, i)}
                <td className={`text-center ${bestTone(conv(p), top(conv))}`}>
                  {conv(p) === null ? <Missing /> : conv(p)!.toFixed(2)}
                </td>
                {has("taken") && statTd("taken", p, i, late)}
                <td className="text-center">
                  <span className="flex flex-col items-center gap-0.5 leading-none">
                    <span
                      className={
                        bestTone(gd, topGd) ||
                        (gd === null || gd === 0 ? "" : gd > 0 ? "text-win" : "text-loss")
                      }
                    >
                      {gd === null ? <Missing /> : signed(gd)}
                    </span>
                    {flags.gd15 && ex?.gd15 !== null && ex?.gd15 !== undefined && (
                      <span className={`text-[10px] text-muted ${late}`}>
                        @15 {signed(ex.gd15)}
                      </span>
                    )}
                  </span>
                </td>
                <td
                  className={`text-center ${share > 0 && share === worstDeath && share >= 0.3 ? "text-loss" : ""}`}
                >
                  {pct(share)}
                </td>
                {has("fb") && (
                  <td className={`text-center ${late}`}>
                    {fb && fb.text ? (
                      <Tip label={fb.tip} mode="float">
                        <span className={fb.tone}>{fb.text}</span>
                      </Tip>
                    ) : (
                      ""
                    )}
                  </td>
                )}
                {has("vspm") && (
                  <td className={`text-center ${late}`}>
                    {ex?.vision === null || ex?.vision === undefined ? (
                      <Missing />
                    ) : (
                      <Tip
                        label={`視野分 ${ex.vision}${wards ? `；${wards}` : ""}`}
                        mode="float"
                        align="right"
                      >
                        {statSpan("vision", p, i)}
                      </Tip>
                    )}
                  </td>
                )}
                {has("wards") && (
                  <td className="text-center text-muted">
                    {p.wardsPlaced === null ? (
                      <Missing />
                    ) : (
                      `${p.wardsPlaced}/${p.wardsDestroyed ?? 0}`
                    )}
                  </td>
                )}
                {has("score") && (
                  <td className={`text-center ${late}`}>
                    {ex?.score ? (
                      <Tip
                        label={ex.score.parts
                          .map((x) => `${SCORE_LABELS[x.metric]} ${Math.round(x.percentile * 100)}`)
                          .join("、")}
                        mode="float"
                        align="right"
                      >
                        <span className="inline-flex justify-center">
                          <ScoreRing score={Math.round(ex.score.score)} />
                        </span>
                      </Tip>
                    ) : (
                      <Missing />
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 一方的 5 個禁用格：即時來源沒有禁用，未匯入賽後資料時顯示空位（之後匯入 Leaguepedia 補上）。
 */
export function BanSlots({
  bans,
  reverse = false,
  size = 24,
}: {
  bans: LivePostGameExtra["blue"]["bans"];
  reverse?: boolean;
  size?: number;
}) {
  const style = { width: size, height: size };
  return (
    <div className={`flex gap-1 ${reverse ? "flex-row-reverse" : ""}`}>
      {Array.from({ length: 5 }, (_, i) => {
        const b = bans[i];
        if (!b)
          return (
            <Tip
              key={i}
              label="禁用：即時來源沒有這項資料，匯入 Leaguepedia 賽後資料後補上"
              mode="float"
              align={reverse ? "right" : "left"}
            >
              <span className="block rounded bg-surface-raised/60" style={style} />
            </Tip>
          );
        return (
          // 禁用圖示從 Data Dragon 網址取出英雄代稱，套用英雄卡片；取不出時保留文字提示。
          b.image && championFromImage(b.image) ? (
            <ChampionIcon
              key={i}
              slug={championFromImage(b.image)!.slug}
              version={championFromImage(b.image)!.version}
              src={b.image}
              name={b.name}
              note="禁用"
              size={size}
              className="rounded grayscale"
            />
          ) : (
            <Tip key={i} label={`禁用：${b.name}`} mode="float" align={reverse ? "right" : "left"}>
              <span
                className="flex items-center justify-center rounded bg-surface-raised text-[9px]"
                style={style}
              >
                {b.name.slice(0, 2)}
              </span>
            </Tip>
          )
        );
      })}
    </div>
  );
}
