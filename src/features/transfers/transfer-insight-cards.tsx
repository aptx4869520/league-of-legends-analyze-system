/**
 * 轉會頁的懸停卡內容（ADR-512 階段 3）：選手卡（轉會評分、賽段分數、國際賽資歷、合約、相關消息）
 * 與隊伍轉會評分明細。只負責呈現，資料由 `transfer-insights.ts` 在伺服器組好；放進 `Tip` 的 card。
 * 隊伍與選手原則上不做懸停卡（UI_DESIGN 原則），轉會頁是使用者指定的例外（ADR-512）。
 */
import { CircleCheck, TrendingDown, TrendingUp, Users } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { scoreTone } from "@/lib/stats/metric-tone";
import { TRANSFER_ROLE_NAMES, TransferRoleIcon } from "@/features/transfers/transfer-role-icon";
import type {
  PersonStatus,
  RosterMember,
  TeamRef,
  TeamTransferScore,
  TransferNewsLite,
  TransferPlayerCard,
  TransferRosterCard,
  TransferRowCard,
} from "@/server/services/esports/transfer-insights";

export const NEWS_STATUS: Record<
  TransferNewsLite["status"],
  { label: string; zh: string; text: string; dot: string }
> = {
  official: { label: "Official", zh: "官方", text: "text-win", dot: "bg-win" },
  confirmed: { label: "Confirmed", zh: "證實", text: "text-accent", dot: "bg-accent" },
  rumor: { label: "Rumor", zh: "傳聞", text: "text-warn", dot: "bg-warn" },
  denied: { label: "Denied", zh: "謠言", text: "text-loss", dot: "bg-loss" },
};

const day = (iso: string) => iso.slice(5, 10).replace("-", "/");

/** 轉會評分的顏色：分數可破百（國際賽資歷另加），色階用參考站的 0～100 區間。 */
export const transferScoreTone = (v: number | null) =>
  scoreTone(v === null ? null : Math.min(v, 100));

const STATUS: Record<PersonStatus, { label: string; cls: string; name: string }> = {
  new: { label: "New", cls: "bg-win/15 text-win", name: "text-win" },
  renewed: { label: "Re-signed", cls: "bg-win/10 text-win/90", name: "text-foreground" },
  stay: { label: "Stays", cls: "bg-border/50 text-muted", name: "text-foreground" },
  maybe: { label: "May leave", cls: "bg-warn/15 text-warn", name: "text-warn" },
  rumor: { label: "Rumor", cls: "bg-warn/15 text-warn", name: "text-warn" },
  left: { label: "Left", cls: "bg-loss/15 text-loss", name: "text-muted" },
  pending: { label: "Unannounced", cls: "bg-border/50 text-muted", name: "text-foreground/80" },
};

const ym = (v: string) => v.slice(0, 7).replace("-", "/");
const ymd = (v: string) => v.slice(0, 10).replaceAll("-", "/");

/** 效力多久：未滿一年用月，滿一年用「N 年 M 個月」。 */
export function tenureText(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${months} 個月`;
  return m === 0 ? `${y} 年` : `${y} 年 ${m} 個月`;
}

function TeamChip({ t }: { t: TeamRef }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-foreground">
      {/* eslint-disable-next-line @next/next/no-img-element -- 本機快取的隊伍 Logo，小圖 */}
      {t.logo && <img src={t.logo} alt="" className="size-3.5 object-contain" />}
      {t.code ?? t.name}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-2 text-[11px]">
      <span className="w-12 shrink-0 text-muted">{label}</span>
      <span className="min-w-0 text-foreground/90">{children}</span>
    </span>
  );
}

/** 消息完整顯示（使用者 2026-11-24：原本單行截斷看不到重點）：上面一行日期、來源、狀態，下面全文換行。 */
function NewsBlock({ n }: { n: TransferNewsLite }) {
  const s = NEWS_STATUS[n.status];
  return (
    <span className="block rounded-r-md border-l-2 border-warn/60 bg-surface/70 px-2 py-1.5">
      <span className="block text-[10px] text-muted tabular-nums">
        {day(n.at)} · {n.sourceName} · <span className={s.text}>{s.zh}</span>
      </span>
      <span className="block text-[12px] leading-snug text-foreground/90">
        {n.title.replace(/^\[[^\]]+\]\s*/, "")}
      </span>
    </span>
  );
}

function Entry({ card }: { card: TransferPlayerCard }) {
  const st = STATUS[card.status];
  const t = card.tenure;
  return (
    <span className="block space-y-1.5 rounded-lg bg-surface/60 px-2.5 py-2">
      <span className="flex items-baseline gap-2">
        <span className={`text-sm font-semibold ${st.name}`}>{card.name}</span>
        {card.base !== null && (
          <span className="text-sm tabular-nums">
            <span className={transferScoreTone(card.base)}>{card.base.toFixed(1)}</span>
            {card.intl > 0 && <span className="ml-1 text-xs text-accent">+{card.intl}</span>}
          </span>
        )}
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${st.cls}`}>{st.label}</span>
      </span>
      {card.base !== null && (
        <Field label="Rating">
          選手評分 {card.base.toFixed(1)}
          <span className="text-muted">
            （{card.games} 場{card.pom > 0 && `，POM ${card.pom}`}）
          </span>
        </Field>
      )}
      {card.intl > 0 && (
        <Field label="Honors">
          成就 +{card.intl}
          {card.honors.length > 0 && (
            <span className="ml-2 inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5 align-middle text-muted">
              {card.honors.map((h) => (
                <span key={h.label} className="inline-flex items-center gap-1" title={h.label}>
                  {h.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                    <img src={h.logo} alt={h.event} className="size-3.5 object-contain" />
                  ) : (
                    <span>{h.event}</span>
                  )}
                  <span className="tabular-nums">
                    {h.year.slice(2)}
                    {h.place && <span className="text-foreground/85"> #{h.place}</span>}
                    <span className="text-accent"> +{h.points}</span>
                  </span>
                </span>
              ))}
            </span>
          )}
        </Field>
      )}
      {card.contractEnd && <Field label="Contract">到 {ymd(card.contractEnd)}</Field>}
      {card.from && (
        <Field label="From">
          <TeamChip t={card.from} />
        </Field>
      )}
      {t && (
        <Field label="Tenure">
          {card.status === "left" || !t.open ? (
            <>
              {ym(t.from)} – {ym(t.to)}
            </>
          ) : (
            <>
              {tenureText(t.months)}
              {t.capped && "以上"}
              <span className="text-muted">（{ym(t.from)} 起）</span>
            </>
          )}
        </Field>
      )}
      {card.to && (
        <Field label="Joined">
          <TeamChip t={card.to} />
        </Field>
      )}
      {card.news.slice(0, 3).map((n) => (
        <NewsBlock key={n.id} n={n} />
      ))}
    </span>
  );
}

/** 一個位置的懸停卡：隊伍、位置、賽區，下面是這個位置相關的人。 */
export function RowCardBody({ card }: { card: TransferRowCard }) {
  return (
    <span className="block w-[21rem] space-y-2 py-1">
      <span className="flex items-center gap-2 border-b border-border/60 pb-2 text-sm text-foreground">
        <TeamChip t={card.team} />
        <span className="text-muted">{TRANSFER_ROLE_NAMES[card.role] ?? card.role}</span>
        <span className="ml-auto rounded-full px-2 py-0.5 text-[10px] text-muted ring-1 ring-border">
          {card.league.toUpperCase()}
        </span>
      </span>
      {card.entries.map((e, i) => (
        <Entry key={`${e.name}-${i}`} card={e} />
      ))}
    </span>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline justify-between gap-2 text-[11px] leading-normal">
      <span className="text-muted">{label}</span>
      <span className="text-foreground/90 tabular-nums">{children}</span>
    </span>
  );
}

function Member({ m, year }: { m: RosterMember; year: "prev" | "next" }) {
  const nameCls = m.status ? STATUS[m.status].name : "text-foreground";
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="relative block aspect-square overflow-hidden rounded-md bg-surface">
        {m.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- 本機快取的選手照片
          <img src={m.photo} alt="" className="size-full object-cover object-top" />
        ) : (
          <span className="flex size-full items-center justify-center text-lg text-muted/50">
            {m.name ? m.name.slice(0, 1) : "–"}
          </span>
        )}
        <span className="absolute top-1 left-1 rounded bg-black/55 p-0.5">
          <TransferRoleIcon role={m.role} size={11} />
        </span>
      </span>
      <span
        className={`truncate text-center text-sm font-semibold ${nameCls} ${m.status === "rumor" ? "italic" : ""}`}
      >
        {m.name ?? "—"}
      </span>
      {m.name && (
        <>
          {/* 評分置中、不放標籤（六欄時每欄很窄，標籤會和數字疊在一起）；教練沒有評分，不顯示。 */}
          {m.role !== "coach" && (
            <span className="text-center text-xs leading-normal tabular-nums">
              {m.rating === null ? (
                <span className="text-muted">–</span>
              ) : (
                <>
                  <span className={transferScoreTone(m.rating)}>{m.rating.toFixed(1)}</span>
                  {m.intl > 0 && <span className="ml-1 text-accent">+{m.intl.toFixed(0)}</span>}
                </>
              )}
            </span>
          )}
          {m.coach ? (
            // 主教練（今年）：帶隊勝率與今年的名次。
            <>
              <Stat label="Win%">
                {m.coach.rate === null ? "–" : `${Math.round(m.coach.rate * 100)}%`}
              </Stat>
              {m.coach.results.map((r) => (
                <span key={r} className="text-right text-[11px] leading-normal text-foreground/85">
                  {r}
                </span>
              ))}
            </>
          ) : year === "prev" ? (
            <>
              <Stat label="Pool">{m.pool || "–"}</Stat>
              <Stat label="KDA">{m.kda === null ? "–" : m.kda.toFixed(1)}</Stat>
              <Stat label="POM">{m.pom}</Stat>
            </>
          ) : (
            <>
              <Stat label="Age">{m.age ?? "–"}</Stat>
              <Stat label="Exp">
                <span className="whitespace-nowrap">
                  {m.careerMonths === null
                    ? "–"
                    : `${Math.floor(m.careerMonths / 12)}y${m.careerMonths % 12 ? ` ${m.careerMonths % 12}m` : ""}${m.careerCapped ? "+" : ""}`}
                </span>
              </Stat>
              <span className="flex justify-center gap-1 pt-1">
                {m.champions.map((c) => (
                  // eslint-disable-next-line @next/next/no-img-element -- 本機快取的英雄圖示
                  <img key={c.src} src={c.src} alt={c.name} className="size-6 rounded-sm" />
                ))}
              </span>
            </>
          )}
        </>
      )}
    </span>
  );
}

/**
 * 戰隊評分（使用者 2026-11-24 比較四種樣式後選「點圖＋名次」）：
 * 一行到底：中間一條細線上畫出賽區各隊的戰隊評分（這隊金色大點、其他灰色小點，Avg 是賽區平均，懸空在線上方），
 * 接著是名次（大字名次＋小字總隊數，不用「#」）與比平均高多少，最右是數字與增減。
 * 刻度用這一排所有隊伍的最小～最大值，兩端各留一點空間。
 */
function RosterScore({
  total,
  others,
  avg,
  leagueCode,
  delta,
  scale,
}: {
  /** 兩排共用的刻度（最小～最大），換人後金點的移動才看得出來。 */
  scale: [number, number];
  total: number;
  /** 這一排比較的其他隊伍分數（不含這隊）。 */
  others: number[];
  avg?: number | null;
  leagueCode: string;
  /** 明年那排和今年相比的增減；今年那排為 null。 */
  delta: number | null;
}) {
  const all = [...others, total];
  const [lo, hi] = scale;
  const span = hi - lo || 1;
  const x = (v: number) => 4 + ((v - lo) / span) * 92;
  const rank = others.filter((v) => v > total).length + 1;
  const vsAvg = avg == null ? null : Math.round(total - avg);
  return (
    <>
      <span className="relative mx-3 h-6 min-w-0 flex-1">
        {/* 線用前景色的淡色（原本的邊框色和卡片背景太接近，使用者 2026-11-24）。 */}
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-foreground/25" />
        {avg != null && (
          <span
            aria-hidden="true"
            className="absolute -top-3 flex -translate-x-1/2 flex-col items-center text-[9px] leading-none text-muted"
            style={{ left: `${x(avg)}%` }}
          >
            <span className="tabular-nums">Avg {avg.toFixed(0)}</span>
            <span className="mt-0.5 size-0 border-x-[3px] border-t-[4px] border-x-transparent border-t-muted" />
          </span>
        )}
        {others.map((v, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted/70"
            style={{ left: `${x(v)}%` }}
          />
        ))}
        <span
          aria-hidden="true"
          className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_2px_var(--surface),0_0_8px_color-mix(in_oklab,var(--accent)_55%,transparent)]"
          style={{
            left: `${x(total)}%`,
            // 金屬光澤：左上一點高光、往右下轉深金（使用者 2026-11-24）。
            background:
              "radial-gradient(circle at 32% 28%, #fff6d8 0%, #f3d27a 22%, var(--accent) 55%, color-mix(in oklab, var(--accent) 55%, #3a2a08) 100%)",
          }}
        />
      </span>
      {/* 名次：賽區代碼、大字名次、小字總隊數，各自留白；比平均高多少用紅綠。 */}
      {/* 名次與數字區固定寬度：兩排的點圖一樣長，刻度才對得起來。 */}
      <span className="flex w-36 shrink-0 items-baseline gap-1 text-muted">
        <span className="text-[10px] tracking-wide">{leagueCode}</span>
        <span className="ml-0.5 text-sm font-semibold text-foreground tabular-nums">{rank}</span>
        <span className="text-[10px] tabular-nums">of {all.length}</span>
        {vsAvg !== null && (
          <span className="ml-2.5 text-[10px]">
            Avg{" "}
            <span className={`tabular-nums ${vsAvg >= 0 ? "text-win" : "text-loss"}`}>
              {vsAvg >= 0 ? "+" : ""}
              {vsAvg}
            </span>
          </span>
        )}
      </span>
      <span className="flex w-40 shrink-0 items-center justify-end gap-1.5 text-muted">
        <Users size={12} aria-hidden="true" />
        <span>Roster</span>
        <span className="text-sm font-semibold text-foreground tabular-nums">
          {total.toFixed(0)}
        </span>
        {delta !== null && delta !== 0 && (
          <span className={`inline-flex items-center gap-0.5 tabular-nums ${deltaTone(delta)}`}>
            {delta > 0 ? (
              <TrendingUp size={11} aria-hidden="true" />
            ) : (
              <TrendingDown size={11} aria-hidden="true" />
            )}
            {signed(delta)}
          </span>
        )}
      </span>
    </>
  );
}

/**
 * 懸停隊伍時的陣容對照（ADR-514）：上排今年、下排明年，各五個核心位置。
 * 今年列英雄池、KDA、POM；明年列年齡、職業年資與今年最常用的三隻英雄；兩排都有選手評分（＋成就）。
 */
export function RosterCardBody({
  card,
  score,
}: {
  card: TransferRosterCard;
  score?: TeamTransferScore;
}) {
  // 兩排共用的刻度：賽區各隊今年與明年的分數、這隊兩年的分數與平均，取最小～最大。
  const pool = [
    ...card.field.flatMap((f) => [f.prev, f.next]),
    score?.rosterPrev,
    score?.rosterNext,
    card.rosterAvg,
  ].filter((v): v is number => v != null);
  const scale: [number, number] = [Math.min(...pool), Math.max(...pool)];
  const row = (
    label: number,
    list: RosterMember[],
    year: "prev" | "next",
    total?: number | null,
  ) => (
    <span className="block space-y-3 rounded-xl bg-surface/60 p-4">
      {/* 上方多留空間：點圖的 Avg 標籤懸空在線上方，不要貼著卡片上緣。 */}
      <span className="flex items-center gap-2 pt-3 text-[11px]">
        <span
          className={`rounded-full px-2 py-0.5 ${year === "next" ? "bg-accent/20 text-accent" : "bg-border/50 text-muted"}`}
        >
          {label}
        </span>
        {total != null && (
          <RosterScore
            total={total}
            others={card.field
              .filter((f) => f.code !== (card.team.code ?? card.team.name))
              .map((f) => (year === "next" ? f.next : f.prev))
              .filter((v): v is number => v !== null)}
            avg={card.rosterAvg}
            scale={scale}
            leagueCode={card.leagueCode}
            delta={
              year === "next" && score?.rosterPrev != null
                ? Number(total.toFixed(0)) - Number(score.rosterPrev.toFixed(0))
                : null
            }
          />
        )}
      </span>
      <span
        className="grid gap-4"
        style={{ gridTemplateColumns: `repeat(${Math.max(5, list.length)}, minmax(0, 1fr))` }}
      >
        {list.map((m) => (
          <Member key={m.role} m={m} year={year} />
        ))}
      </span>
    </span>
  );
  return (
    <span className="block w-[42rem] max-w-full space-y-3 px-1 py-2">
      <span className="flex items-center gap-2 border-b border-border/60 pb-2 text-sm text-foreground">
        <TeamChip t={card.team} />
        <span className="truncate text-muted">{card.team.name}</span>
        {rosterSettled(score) && <RosterSetMark plain />}
        {score && score.lines.length > 0 && (
          <span className="ml-auto shrink-0 text-[11px] text-muted">
            Transfer{" "}
            <span className={`text-sm font-semibold tabular-nums ${deltaTone(score.total)}`}>
              {signed(score.total)}
            </span>
          </span>
        )}
      </span>
      {row(card.prevYear, card.prev, "prev", score?.rosterPrev)}
      {row(card.nextYear, card.next, "next", score?.rosterNext)}
      <span className="block text-[10px] text-muted">
        點圖＝賽區各隊的戰隊評分（金色＝這隊，Avg＝今年賽區平均；明年那排其他隊陣容未齊的用今年分數）；名字下方＝選手評分（淡金色為成就加分）；Pool＝今年用過的英雄數；Exp＝職業年資，幾年幾個月（一級聯賽出道至今，Leaguepedia；不含
        KeSPA Cup
        等盃賽）；最右是主教練，今年那排是帶隊勝率與今年的名次；斜體黃字＝傳言人選、未經官方證實。點擊進隊伍頁。
      </span>
    </span>
  );
}

/** 單一選手的懸停卡（自由球員清單用）。 */
export function PlayerCardBody({ card }: { card: TransferPlayerCard }) {
  return (
    <span className="block w-[21rem] py-1">
      <Entry card={card} />
    </span>
  );
}

export function NewsLine({ n, wrap = false }: { n: TransferNewsLite; wrap?: boolean }) {
  const s = NEWS_STATUS[n.status];
  return (
    <span className="flex items-baseline gap-1.5 text-[11px]">
      <span className={`h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full ${s.dot}`} />
      <span className={`shrink-0 ${s.text}`}>{s.zh}</span>
      <span className="shrink-0 text-muted tabular-nums">{day(n.at)}</span>
      <span className={`min-w-0 text-foreground/85 ${wrap ? "" : "truncate"}`}>{n.title}</span>
    </span>
  );
}

/** 隊伍轉會評分明細：每路新人−舊人、續約 2／續留 1、留隊人數兩兩一組各 1。 */
export function TeamScoreCard({ s }: { s: TeamTransferScore }) {
  return (
    <span className="block w-[20rem] space-y-1.5 py-1 text-[11px]">
      <span className="flex items-baseline">
        <span className="text-xs font-semibold text-foreground">Team transfer score</span>
        <span className={`ml-auto text-sm tabular-nums ${deltaTone(s.total)}`}>
          {signed(s.total)}
        </span>
      </span>
      {(s.rosterPrev !== null || s.rosterNext !== null) && (
        <span className="flex items-baseline text-muted">
          <span>Roster 戰隊評分</span>
          <span className="ml-auto text-foreground tabular-nums">
            {s.rosterPrev?.toFixed(0) ?? "–"} → {s.rosterNext?.toFixed(0) ?? "–"}
          </span>
        </span>
      )}
      {s.lines.map((l) => (
        <span
          key={l.role}
          className="grid grid-cols-[3.2rem_minmax(0,1fr)_3rem] items-baseline gap-1.5"
        >
          <span className="text-muted">{TRANSFER_ROLE_NAMES[l.role] ?? l.role}</span>
          <span className="min-w-0 truncate text-foreground/85">
            {l.kind === "change" || l.kind === "unscored" ? (
              <>
                {l.prev ?? "—"}
                <span className="text-muted"> {l.prevScore?.toFixed(0) ?? "?"}</span>
                <span className="text-muted"> → </span>
                {l.next}
                <span className="text-muted"> {l.nextScore?.toFixed(0) ?? "?"}</span>
              </>
            ) : (
              <>
                {l.next}
                <span className="text-muted">{l.kind === "renewed" ? " 續約" : " 續留"}</span>
              </>
            )}
          </span>
          <span
            className={`text-right tabular-nums ${l.kind === "unscored" ? "text-muted" : deltaTone(l.delta)}`}
          >
            {l.kind === "unscored" ? "不計" : signed(l.delta)}
          </span>
        </span>
      ))}
      {s.pairBonus > 0 && (
        <span className="grid grid-cols-[3.2rem_minmax(0,1fr)_3rem] gap-1.5">
          <span className="text-muted">Core</span>
          <span className="text-foreground/85">留隊人數兩兩一組各 1</span>
          <span className={`text-right tabular-nums ${deltaTone(s.pairBonus)}`}>
            {signed(s.pairBonus)}
          </span>
        </span>
      )}
      {s.pending.length > 0 && (
        <span className="block text-muted">
          未宣布：{s.pending.map((r) => TRANSFER_ROLE_NAMES[r] ?? r).join("、")}（不計分）
        </span>
      )}
      <span className="block border-t border-border/60 pt-1.5 text-muted">
        每人的分數＝選手評分（0～100，當年各賽段同位置表現為主、隊伍戰績為輔，已含賽區強度、跨賽區可比）＋成就（近三屆國際賽，最新一屆×1、上一屆×0.4、再上一屆×0.15，連續前四再×1.3）。轉會評分＝每路新人−舊人，續約
        2、續留 1；沒有評分的一方不計分。
        5%）與隊伍戰績各半，換賽區依國際賽強度調整，再加國際賽資歷。沒有評分的一方不計分。
      </span>
    </span>
  );
}

/** 五個先發都已官方確認（沒有未宣布、沒有傳言人選的位置）。 */
export const rosterSettled = (s: TeamTransferScore | undefined) =>
  !!s && s.pending.length === 0 && s.lines.length === 5;

/**
 * 陣容已確定的標示（使用者 2026-11-24）：隊名右邊的綠色勾勾，懸停說明。
 * 放在懸停卡裡時不能再包提示（卡片不接收滑鼠），用 plain 只畫圖示。
 */
export function RosterSetMark({ plain = false }: { plain?: boolean }) {
  const icon = <CircleCheck size={13} aria-hidden="true" className="shrink-0 text-win" />;
  if (plain) return icon;
  return (
    <Tip label="Roster set：五個先發都已官方確認" mode="float" className="shrink-0">
      {icon}
      <span className="sr-only">陣容已確定</span>
    </Tip>
  );
}

export const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(Number.isInteger(v) ? 0 : 1)}`;
export const deltaTone = (v: number) =>
  v > 0.05 ? "text-win" : v < -0.05 ? "text-loss" : "text-foreground";
