/**
 * 轉會頁的懸停卡內容（ADR-512 階段 3）：選手卡（轉會評分、賽段分數、國際賽資歷、合約、相關消息）
 * 與隊伍轉會評分明細。只負責呈現，資料由 `transfer-insights.ts` 在伺服器組好；放進 `Tip` 的 card。
 * 隊伍與選手原則上不做懸停卡（UI_DESIGN 原則），轉會頁是使用者指定的例外（ADR-512）。
 */
import { Fragment } from "react";
import { CircleCheck, TrendingDown, TrendingUp, Users } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { scoreTone } from "@/lib/stats/metric-tone";
import {
  TRANSFER_ROLE_NAMES,
  TransferRoleIcon,
  roleShort,
  transferRoleName,
} from "@/features/transfers/transfer-role-icon";
import { lab, tr, type Lang } from "@/features/transfers/transfer-i18n";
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
  { label: string; zh: string; text: string; dot: string; color: string }
> = {
  official: { label: "Official", zh: "官方", text: "text-win", dot: "bg-win", color: "var(--win)" },
  confirmed: {
    label: "Confirmed",
    zh: "證實",
    text: "text-accent",
    dot: "bg-accent",
    color: "var(--accent)",
  },
  rumor: { label: "Rumor", zh: "傳聞", text: "text-warn", dot: "bg-warn", color: "var(--warn)" },
  denied: { label: "Denied", zh: "謠言", text: "text-loss", dot: "bg-loss", color: "var(--loss)" },
};

const day = (iso: string) => iso.slice(5, 10).replace("-", "/");

/** 轉會評分的顏色：分數可破百（國際賽資歷另加），色階用參考站的 0～100 區間。 */
export const transferScoreTone = (v: number | null) =>
  scoreTone(v === null ? null : Math.min(v, 100));

export const STATUS: Record<PersonStatus, { label: string; cls: string; name: string }> = {
  new: { label: "New", cls: "bg-win/15 text-win", name: "text-win" },
  renewed: { label: "Re-signed", cls: "bg-win/10 text-win/90", name: "text-foreground" },
  stay: { label: "Stays", cls: "bg-border/50 text-muted", name: "text-foreground" },
  maybe: { label: "May leave", cls: "bg-kw-magic/15 text-kw-magic", name: "text-kw-magic" },
  expired: {
    label: "Contract ended",
    cls: "bg-kw-mana/15 text-kw-mana",
    name: "text-foreground/80",
  },
  rumor: { label: "Rumor", cls: "bg-warn/15 text-warn", name: "text-warn" },
  left: { label: "Left", cls: "bg-loss/15 text-loss", name: "text-muted" },
  pending: { label: "Unannounced", cls: "bg-border/50 text-muted", name: "text-foreground/80" },
};

const ym = (v: string) => v.slice(0, 7).replace("-", "/");
const ymd = (v: string) => v.slice(0, 10).replaceAll("-", "/");

/** 效力多久，比照陣容對照的年資寫法「2y 10m」（使用者 2026-11-24）。 */
export function tenureText(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m}m`;
  return m === 0 ? `${y}y` : `${y}y ${m}m`;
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

/**
 * 同位置名次標籤（使用者 2026-11-24）：評分是「和平均差多少」，名次補上「在同位置排第幾」。
 * 前三名用金色。名次的母體是全部支援賽區、出賽 20 局以上的同位置選手。
 */
function RankTag({ role, rank }: { role: string; rank: { rank: number; of: number } }) {
  return (
    // 位置名改成路線圖示（使用者 2026-11-24）：卡片標題已寫位置，這裡只要標出「同位置」名次。
    <span className="ml-1.5 inline-flex items-baseline gap-1 text-muted tabular-nums">
      ·
      <span className="self-center" aria-label={TRANSFER_ROLE_NAMES[role] ?? role}>
        <TransferRoleIcon role={role} size={11} />
      </span>
      <span>
        <span className={rank.rank <= 3 ? "text-accent" : "text-foreground/85"}>{rank.rank}</span>
        <span className="text-[10px]">/{rank.of}</span>
      </span>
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
function NewsBlock({ n, lang = "zh" }: { n: TransferNewsLite; lang?: Lang }) {
  const s = NEWS_STATUS[n.status];
  return (
    // 左側色線比照選手頁近期對局（使用者 2026-11-24）：1.5px、上下內縮、兩端漸隱收尖、離邊 3px，
    // 顏色跟著消息狀態（官方綠、證實金、傳聞橘、謠言紅），不再是粗的實心邊框。
    <span className="relative block rounded-md bg-surface/70 py-1.5 pr-2 pl-3">
      <span
        aria-hidden="true"
        className="absolute top-1.5 bottom-1.5 left-[3px] w-[1.5px] rounded-full"
        style={{
          background: `linear-gradient(to bottom, transparent, ${s.color} 30%, ${s.color} 70%, transparent)`,
        }}
      />
      <span className="block text-[10px] text-muted tabular-nums">
        {day(n.at)} · {n.sourceName} ·{" "}
        <span className={s.text}>{lang === "en" ? s.label : s.zh}</span>
      </span>
      <span className="block text-[12px] leading-snug text-foreground/90">
        {(lang === "en" && n.titleEn ? n.titleEn : n.title).replace(/^\[[^\]]+\]\s*/, "")}
      </span>
    </span>
  );
}

function Entry({ card, lang = "zh" }: { card: TransferPlayerCard; lang?: Lang }) {
  const t$ = tr(lang);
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
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${st.cls}`}>
          {lab(st.label, lang)}
        </span>
      </span>
      {card.base !== null && (
        <Field label={lab("Rating", lang)}>
          {t$("選手評分", "Player rating")} {card.base.toFixed(1)}
          {card.roleRank && <RankTag role={card.role} rank={card.roleRank} />}
          <span className="text-muted">
            {lang === "en"
              ? ` (${card.games} games${card.pom > 0 ? `, POM ${card.pom}` : ""})`
              : `（${card.games} 場${card.pom > 0 ? `，POM ${card.pom}` : ""}）`}
          </span>
        </Field>
      )}
      {card.intl > 0 && (
        <Field label={lab("Honors", lang)}>
          {t$("成就", "Honors")} +{card.intl}
          {card.honors.length > 0 && (
            // 各賽事另起一行、和「成就」左側切齊（使用者 2026-11-24：換行時不再錯位）。
            <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-muted">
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
      {card.contractEnd && (
        <Field label={lab("Contract", lang)}>
          {t$("到", "Until")} {ymd(card.contractEnd)}
        </Field>
      )}
      {card.from && (
        <Field label={lab("From", lang)}>
          <TeamChip t={card.from} />
        </Field>
      )}
      {t && (
        <Field label={lab("Tenure", lang)}>
          {card.status === "left" || !t.open ? (
            // 年資在前、期間淡色在後（使用者 2026-11-24），和還在隊上的「4y 11m（2022/01 起）」同一種讀法。
            <>
              {tenureText(t.months)}
              <span className="text-muted tabular-nums">
                {lang === "en"
                  ? ` (${ym(t.from)} – ${ym(t.to)})`
                  : `（${ym(t.from)} – ${ym(t.to)}）`}
              </span>
            </>
          ) : (
            <>
              {tenureText(t.months)}
              {t.capped && "+"}
              <span className="text-muted">
                {lang === "en" ? ` (since ${ym(t.from)})` : `（${ym(t.from)} 起）`}
              </span>
            </>
          )}
        </Field>
      )}
      {card.to && (
        <Field label={lab("Joined", lang)}>
          <TeamChip t={card.to} />
        </Field>
      )}
      {card.news.slice(0, 3).map((n) => (
        <NewsBlock key={n.id} n={n} lang={lang} />
      ))}
    </span>
  );
}

/** 一個位置的懸停卡：隊伍、位置、賽區，下面是這個位置相關的人。 */
export function RowCardBody({ card, lang = "zh" }: { card: TransferRowCard; lang?: Lang }) {
  return (
    <span className="block w-[21rem] space-y-2 py-1">
      <span className="flex items-center gap-2 border-b border-border/60 pb-2 text-sm text-foreground">
        <TeamChip t={card.team} />
        {/* 位置與賽區改用圖示（使用者 2026-11-24）：路線圖示＋位置名，右側是賽區 Logo。 */}
        <span className="flex items-center gap-1.5 text-muted">
          <TransferRoleIcon role={card.role} size={14} />
          {transferRoleName(card.role, lang)}
        </span>
        {card.leagueLogo ? (
          // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
          <img
            src={card.leagueLogo}
            alt={card.league.toUpperCase()}
            className="ml-auto h-4 w-auto object-contain"
          />
        ) : (
          <span className="ml-auto text-[10px] text-muted">{card.league.toUpperCase()}</span>
        )}
      </span>
      {card.entries.map((e, i) => (
        <Entry key={`${e.name}-${i}`} card={e} lang={lang} />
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

function Member({ m, year, lang = "zh" }: { m: RosterMember; year: "prev" | "next"; lang?: Lang }) {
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
        {/* 路線圖示不加底色（使用者 2026-11-24：要透明），只加一點陰影，疊在照片上也看得清楚。 */}
        <span className="absolute top-1.5 left-1.5 flex drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.8)]">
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
          {m.role === "coach" && (
            // 主教練（使用者 2026-11-24）：Win% 放在選手評分的位置、下一行是賽區主教練名次；
            // 沒有資料（明年那排、沒帶過隊）也留兩行空位，下面的 Age、Exp 才和選手切齊。
            <>
              <span className="text-center text-xs leading-normal tabular-nums">
                {m.coach && m.coach.rate !== null ? (
                  <>
                    <span className="mr-1 text-[10px] text-muted">{lab("Win%", lang)}</span>
                    <span className={m.coach.rate >= 0.5 ? "text-win" : "text-loss"}>
                      {Math.round(m.coach.rate * 100)}%
                    </span>
                  </>
                ) : (
                  <span aria-hidden="true" className="invisible">
                    –
                  </span>
                )}
              </span>
              <span className="-mt-1 text-center text-[10px] text-muted tabular-nums">
                {m.coach?.rank ? (
                  <>
                    {lab("Coach", lang)}{" "}
                    <span className={m.coach.rank.rank <= 3 ? "text-accent" : "text-foreground/80"}>
                      {m.coach.rank.rank}
                    </span>
                    <span className="text-[9px]">/{m.coach.rank.of}</span>
                  </>
                ) : (
                  <span aria-hidden="true" className="invisible">
                    –
                  </span>
                )}
              </span>
            </>
          )}
          {/* 評分置中、不放標籤（六欄時每欄很窄，標籤會和數字疊在一起）。 */}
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
          {m.role !== "coach" && (
            // 同位置名次（全部支援賽區）：分數之外再告訴你他在同位置排第幾。
            // 沒有名次的人（今年沒出賽、場數不足）也留同樣高度的空行，下面的 Age、Exp 才和其他人對齊。
            <span className="-mt-1 text-center text-[10px] text-muted tabular-nums">
              {m.roleRank ? (
                <>
                  {roleShort(m.role, lang)}{" "}
                  <span className={m.roleRank.rank <= 3 ? "text-accent" : "text-foreground/80"}>
                    {m.roleRank.rank}
                  </span>
                  <span className="text-[9px]">/{m.roleRank.of}</span>
                </>
              ) : (
                <span aria-hidden="true" className="invisible">
                  –
                </span>
              )}
            </span>
          )}
          {m.coach ? (
            // 主教練（今年）：今年各賽事的名次，從 Pool 那一行開始對齊。
            // 賽事 Logo＋淡色賽事名靠左（在 Pool、KDA 標籤的位置），名次一欄靠在右側、欄內靠左讓「#」上下對齊
            // （使用者 2026-11-24 試過只留 Logo 後加回文字）。
            <span className="grid grid-cols-[1fr_auto] items-center gap-x-1 gap-y-1.5 text-[11px] leading-normal">
              {m.coach.results.map((r) => (
                <Fragment key={`${r.event}${r.place}`}>
                  <span className="flex min-w-0 items-center gap-1 text-muted">
                    {r.logo && (
                      // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                      <img src={r.logo} alt="" className="size-3.5 shrink-0 object-contain" />
                    )}
                    <span className="truncate">{r.event}</span>
                  </span>
                  <span className="text-foreground/90 tabular-nums">{r.place}</span>
                </Fragment>
              ))}
            </span>
          ) : year === "prev" ? (
            <>
              <Stat label={lab("Pool", lang)}>{m.pool || "–"}</Stat>
              <Stat label="KDA">{m.kda === null ? "–" : m.kda.toFixed(1)}</Stat>
              <Stat label="POM">{m.pom}</Stat>
            </>
          ) : (
            <>
              <Stat label={lab("Age", lang)}>{m.age ?? "–"}</Stat>
              <Stat label={lab("Exp", lang)}>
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
  leagueLogo,
  delta,
  scale,
  lang = "zh",
}: {
  lang?: Lang;
  /** 兩排共用的刻度（最小～最大），換人後金點的移動才看得出來。 */
  scale: [number, number];
  total: number;
  /** 這一排比較的其他隊伍分數（不含這隊）。 */
  others: number[];
  avg?: number | null;
  leagueCode: string;
  leagueLogo: string | null;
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
        {/*
          線用前景色的淡色（原本的邊框色和卡片背景太接近）；線的兩端剛好是刻度的最低與最高分，
          端點各一條短直線、上方寫出分數（使用者 2026-11-24 選「端點細直線＋端點數值」）。
        */}
        <span
          aria-hidden="true"
          className="absolute top-1/2 h-px bg-foreground/25"
          style={{ left: `${x(lo)}%`, right: `${100 - x(hi)}%` }}
        />
        {[lo, hi].map((v, i) => (
          <span
            key={i}
            aria-hidden="true"
            className="absolute top-1/2 flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${x(v)}%`, transform: "translate(-50%, -50%)" }}
          >
            {/* 分數放在形狀外面（形狀用 clip-path 裁切，放裡面會被一起裁掉）。 */}
            <span className="absolute bottom-full mb-1 text-[9px] leading-none text-muted tabular-nums">
              {v.toFixed(0)}
            </span>
            {/* 端點：短的紡錘形，中間粗、上下收細（使用者 2026-11-24）。 */}
            <span className="block h-3 w-[2px] bg-foreground/60 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
          </span>
        ))}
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
            // 其他隊伍的點淡一點、小一點，主角是這隊的金球（使用者 2026-11-24）。
            className="absolute top-1/2 size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted/40"
            style={{ left: `${x(v)}%` }}
          />
        ))}
        <span
          aria-hidden="true"
          // 立體金球（使用者 2026-11-24：不要黑框、要立體）：左上高光、往右下轉深金的球面漸層，
          // 下緣一道內陰影做出球體底部，外面只留很淡的金色光暈與落在下方的小投影。
          className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[inset_-1px_-1px_1.5px_rgb(0_0_0/0.45),0_1px_2px_rgb(0_0_0/0.5),0_0_5px_color-mix(in_oklab,var(--accent)_45%,transparent)]"
          style={{
            left: `${x(total)}%`,
            background:
              "radial-gradient(circle at 34% 30%, #fffbe8 0%, #f6dc8c 18%, var(--accent) 48%, color-mix(in oklab, var(--accent) 60%, #2e2006) 88%, #2e2006 100%)",
          }}
        />
      </span>
      {/*
        名次（使用者 2026-11-24 比較五種寫法後選 D）：賽區代碼做成小標籤、大字名次、緊貼的小字「/總隊數」，
        不用「#」也不用序數（字尾寬度會跳、上標太小）；比平均高多少用紅綠。
        名次與數字區固定寬度：兩排的點圖一樣長，刻度才對得起來。
      */}
      <span className="flex w-36 shrink-0 items-center gap-1 leading-none text-muted">
        {/* 賽區用 Logo（使用者 2026-11-24），查不到才用文字標籤。 */}
        {leagueLogo ? (
          // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
          <img src={leagueLogo} alt={leagueCode} className="h-3.5 w-auto object-contain" />
        ) : (
          <span className="rounded-[3px] bg-foreground/[0.07] px-1 py-0.5 text-[9px] tracking-wider text-foreground/70">
            {leagueCode}
          </span>
        )}
        {/* 前三名金色，和選手、教練的名次同一套（使用者 2026-11-24）。 */}
        <span
          className={`ml-1 text-sm font-semibold tabular-nums ${rank <= 3 ? "text-accent" : "text-foreground"}`}
        >
          {rank}
        </span>
        <span className="-ml-0.5 self-end pb-px text-[9px] tabular-nums">/{all.length}</span>
        {vsAvg !== null && (
          <span className="ml-2.5 text-[10px]">
            {lab("Avg", lang)}{" "}
            <span className={`tabular-nums ${vsAvg >= 0 ? "text-win" : "text-loss"}`}>
              {vsAvg >= 0 ? "+" : ""}
              {vsAvg}
            </span>
          </span>
        )}
      </span>
      <span className="flex w-40 shrink-0 items-center justify-end gap-1.5 text-muted">
        <Users size={12} aria-hidden="true" />
        <span>{lab("Roster", lang)}</span>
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
  lang = "zh",
  linked = true,
}: {
  card: TransferRosterCard;
  score?: TeamTransferScore;
  lang?: Lang;
  /** 站內版點隊名進隊伍頁；公開版沒有隊伍頁，說明不提點擊。 */
  linked?: boolean;
}) {
  // 兩排共用的刻度：賽區各隊今年與明年的分數、這隊兩年的分數與平均，取最小～最大。
  const pool = [
    ...card.field.flatMap((f) => [f.prev, f.next]),
    score?.rosterPrev,
    score?.rosterNext,
    card.rosterAvg,
  ].filter((v): v is number => v != null);
  // 兩端往外取到 50 的倍數、且至少留 10 分（使用者 2026-11-24：原本兩端剛好是最低與最高的隊伍，
  // 那兩隊的點會疊在端點上）。LCK 275～502 → 250～550。
  const STEP = 50;
  const scale: [number, number] = [
    Math.floor((Math.min(...pool) - 10) / STEP) * STEP,
    Math.ceil((Math.max(...pool) + 10) / STEP) * STEP,
  ];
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
            leagueLogo={card.leagueLogo}
            lang={lang}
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
          <Member key={m.role} m={m} year={year} lang={lang} />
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
            {lab("Transfer", lang)}{" "}
            <span className={`text-sm font-semibold tabular-nums ${deltaTone(score.total)}`}>
              {signed(score.total)}
            </span>
          </span>
        )}
      </span>
      {row(card.prevYear, card.prev, "prev", score?.rosterPrev)}
      {row(card.nextYear, card.next, "next", score?.rosterNext)}
      <span className="block text-[10px] text-muted">
        {lang === "en"
          ? `Dot plot = Roster score of every team in the league (gold = this team, Avg = this year's league average; next season's row uses this year's score for teams whose rosters are not set yet). Under each name = player rating (light gold = honors bonus). Pool = champions played this year; Exp = career length (since first top-league match, Leaguepedia; cups such as KeSPA Cup excluded). Rightmost is the head coach: win rate and league rank this year. Italic yellow = rumored, not officially confirmed.${linked ? " Click to open the team page." : ""}`
          : `點圖＝賽區各隊的戰隊評分（金色＝這隊，Avg＝今年賽區平均；明年那排其他隊陣容未齊的用今年分數）；名字下方＝選手評分（淡金色為成就加分）；Pool＝今年用過的英雄數；Exp＝職業年資，幾年幾個月（一級聯賽出道至今，Leaguepedia；不含 KeSPA Cup 等盃賽）；最右是主教練，今年那排是帶隊勝率與今年的名次；斜體黃字＝傳言人選、未經官方證實。${linked ? "點擊進隊伍頁。" : ""}`}
      </span>
    </span>
  );
}

/** 單一選手的懸停卡（自由球員清單用）。 */
export function PlayerCardBody({ card, lang = "zh" }: { card: TransferPlayerCard; lang?: Lang }) {
  return (
    <span className="block w-[21rem] py-1">
      <Entry card={card} lang={lang} />
    </span>
  );
}

export function NewsLine({
  n,
  wrap = false,
  lang = "zh",
}: {
  n: TransferNewsLite;
  wrap?: boolean;
  lang?: Lang;
}) {
  const s = NEWS_STATUS[n.status];
  return (
    <span className="flex items-baseline gap-1.5 text-[11px]">
      <span className={`h-1.5 w-1.5 shrink-0 translate-y-[-1px] rounded-full ${s.dot}`} />
      <span className={`shrink-0 ${s.text}`}>{lang === "en" ? s.label : s.zh}</span>
      <span className="shrink-0 text-muted tabular-nums">{day(n.at)}</span>
      <span className={`min-w-0 text-foreground/85 ${wrap ? "" : "truncate"}`}>
        {lang === "en" && n.titleEn ? n.titleEn : n.title}
      </span>
    </span>
  );
}

/** 隊伍轉會評分明細：每路新人−舊人、續約 2／續留 1、留隊人數兩兩一組各 1。 */
export function TeamScoreCard({ s, lang = "zh" }: { s: TeamTransferScore; lang?: Lang }) {
  const t$ = tr(lang);
  return (
    <span className="block w-[20rem] space-y-1.5 py-1 text-[11px]">
      <span className="flex items-baseline">
        <span className="text-xs font-semibold text-foreground">
          {lab("Team transfer score", lang)}
        </span>
        <span className={`ml-auto text-sm tabular-nums ${deltaTone(s.total)}`}>
          {signed(s.total)}
        </span>
      </span>
      {(s.rosterPrev !== null || s.rosterNext !== null) && (
        <span className="flex items-baseline text-muted">
          <span>{lang === "zh-all" ? "戰隊評分" : t$("Roster 戰隊評分", "Roster score")}</span>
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
          <span className="text-muted">{roleShort(l.role, lang)}</span>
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
                <span className="text-muted">
                  {l.kind === "renewed" ? t$(" 續約", " re-signed") : t$(" 續留", " stays")}
                </span>
              </>
            )}
          </span>
          <span
            className={`text-right tabular-nums ${l.kind === "unscored" ? "text-muted" : deltaTone(l.delta)}`}
          >
            {l.kind === "unscored" ? t$("不計", "n/a") : signed(l.delta)}
          </span>
        </span>
      ))}
      {s.pairBonus > 0 && (
        <span className="grid grid-cols-[3.2rem_minmax(0,1fr)_3rem] gap-1.5">
          <span className="text-muted">Core</span>
          <span className="text-foreground/85">
            {t$("留隊人數兩兩一組各 1", "+1 per pair of returning players")}
          </span>
          <span className={`text-right tabular-nums ${deltaTone(s.pairBonus)}`}>
            {signed(s.pairBonus)}
          </span>
        </span>
      )}
      {s.pending.length > 0 && (
        <span className="block text-muted">
          {lang === "en"
            ? `Unannounced: ${s.pending.map((r) => TRANSFER_ROLE_NAMES[r] ?? r).join(", ")} (not scored)`
            : `未宣布：${s.pending.map((r) => TRANSFER_ROLE_NAMES[r] ?? r).join("、")}（不計分）`}
        </span>
      )}
      <span className="block border-t border-border/60 pt-1.5 text-muted">
        {t$(
          "每人的分數＝選手評分（0～100，當年各賽段同位置表現為主、隊伍戰績為輔，已含賽區強度、跨賽區可比）＋成就（近三屆國際賽，最新一屆×1、上一屆×0.4、再上一屆×0.15，連續前四再×1.3）。轉會評分＝每路新人−舊人，續約 2、續留 1；沒有評分的一方不計分。",
          "Each player's score = player rating (0–100, mainly this year's performance against others in the same role across splits, with team results as a smaller factor; adjusted for league strength so it compares across leagues) + honors (last three international events: latest ×1, previous ×0.4, the one before ×0.15; consecutive top-four finishes ×1.3). Transfer score = new player − old player for each role, +2 for a re-signing and +1 for staying; a side without a rating is not scored.",
        )}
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
export function RosterSetMark({ plain = false, lang = "zh" }: { plain?: boolean; lang?: Lang }) {
  const icon = <CircleCheck size={13} aria-hidden="true" className="shrink-0 text-win" />;
  if (plain) return icon;
  return (
    <Tip
      label={
        lang === "en"
          ? "Roster set: all five starters officially confirmed"
          : lang === "zh-all"
            ? "陣容已確定：五個先發都已官方確認"
            : "Roster set：五個先發都已官方確認"
      }
      mode="float"
      className="shrink-0"
    >
      {icon}
      <span className="sr-only">{lang === "en" ? "Roster set" : "陣容已確定"}</span>
    </Tip>
  );
}

export const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(Number.isInteger(v) ? 0 : 1)}`;
export const deltaTone = (v: number) =>
  v > 0.05 ? "text-win" : v < -0.05 ? "text-loss" : "text-foreground";
