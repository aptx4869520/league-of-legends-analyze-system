import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FilterMenu } from "@/features/common/filter-menu";
import { PageScrollEdges } from "@/features/common/page-scroll-edges";
import { CalendarDays, Globe, House, ListOrdered, Plane, UserRound } from "@/features/common/icons";
import { ProSoloqTableView, roleKey, type ChampionMeta } from "@/features/rankings/pro-soloq-view";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { championImageUrl } from "@/lib/catalog/images";
import { proSoloqTable } from "@/server/services/soloq/pro-soloq-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { MiniBar, RoleIcon } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { MedalTrophy } from "@/features/schedule/placement";
import { TeamMark } from "@/features/schedule/team-mark";
import { TeamSearch } from "@/features/schedule/team-search";
import { RankRow } from "@/features/rankings/rank-row";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { PageShell } from "@/features/shell/page-shell";
import type { GprInternational, GprLeague, GprSnapshot, GprTeam } from "@/lib/domain/gpr";
import { formatDateTime } from "@/lib/format";
import { pct } from "@/lib/stats/rates";
import type { Team } from "@/lib/domain/esports";
import { getTeamService } from "@/server/services/esports/team-service";
import { gprYears, pairGprTeams, readGpr } from "@/server/services/rankings/gpr-service";

export const metadata: Metadata = { title: "Rankings · LOL A.S" };

/**
 * 全球排行（LoL Esports Global Power Rankings，ADR-029）：名次、升降、分數、勝負、國際賽、近期走勢，
 * 右欄為賽區強度。資料為公開網頁擷取（npm run sync:gpr），非官方 API。
 */
export default function RankingsPage(props: PageProps<"/rankings">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <Rankings {...props} />
    </Suspense>
  );
}

/** 國際賽各占一欄；欄名放表頭，每列只放結果，文字才會上下對齊。 */
const EVENTS: Array<{ key: GprInternational["event"]; label: string; short: string }> = [
  { key: "first_stand", label: "First Stand", short: "FS" },
  { key: "msi", label: "MSI", short: "MSI" },
  { key: "ewc", label: "EWC", short: "EWC" },
  { key: "worlds", label: "Worlds", short: "WLD" },
];

/** GPR 賽區代稱 → 本站賽事 ID（用本機 Logo，和其他頁一樣）；對不到的改用 lolesports 的圖。 */
const LEAGUE_COMPETITION: Record<string, string> = {
  lck: "lck",
  lpl: "lpl",
  lec: "lec",
  lcs: "lcs",
  lcp: "lcp",
  "cblol-brazil": "cblol",
};

/** lolesports 圖片網址是 http，換成 https 避免混合內容。 */
const httpsImage = (src: string | null) => src?.replace(/^http:\/\//, "https://") ?? null;

async function Rankings({ searchParams }: PageProps<"/rankings">) {
  await connection();
  const sp = await searchParams;
  const years = gprYears();
  const year = years.includes(Number(sp.year)) ? Number(sp.year) : years[0];
  const data = year ? readGpr(year) : null;
  if (!data) {
    return (
      <PageShell>
        <h1 className="sr-only">Rankings</h1>
        <div className="mt-6 rounded-xl bg-surface p-6">
          <NoteTip label="尚未下載全球排行。執行 npm run sync:gpr（可加 -- --year 2025）。" />
        </div>
      </PageShell>
    );
  }
  const s = data.snapshot;
  const league = typeof sp.league === "string" ? sp.league : null;
  // Pro SoloQ 分頁（ADR-181）：職業選手個人單排，本地／賽事當地伺服器分開。
  const view = sp.view === "soloq" ? "soloq" : "teams";
  const scope = sp.scope === "event" ? "event" : "home";
  const role = typeof sp.role === "string" && ROLES.includes(sp.role) ? sp.role : null;
  const rows = league ? s.teams.filter((t) => t.league?.slug === league) : s.teams;
  const leagues = [
    ...new Map(s.teams.flatMap((t) => (t.league ? [[t.league.slug, t.league]] : []))).values(),
  ] as GprLeague[];
  const local = pairGprTeams(s, getTeamService().teams());
  // 官方 GPR 沒有 EWC：這一欄用本站賽果（ADR-106）。
  const ewcResults = getTeamService().eventResults("ewc", year);
  const ewcOf = (t: GprTeam): GprInternational | undefined => {
    const team = local.get(t.id);
    const r = team && ewcResults.get(team.id);
    if (!r) return undefined;
    return {
      event: "ewc",
      name: "Esports World Cup",
      state: "completed",
      placement: r.placement,
      placeLabel: r.placeLabel ?? undefined,
      record: { wins: r.wins, losses: r.losses },
    };
  };
  const href = (p: {
    year?: number;
    league?: string | null;
    view?: "teams" | "soloq";
    scope?: "home" | "event";
    role?: string | null;
  }) => {
    const q = new URLSearchParams();
    const v = p.view ?? view;
    if (v === "soloq") {
      q.set("view", "soloq");
      const sc = p.scope ?? scope;
      if (sc === "event") q.set("scope", sc);
      const r = p.role === undefined ? role : p.role;
      if (r) q.set("role", r);
    } else {
      const y = p.year ?? year;
      if (y !== years[0]) q.set("year", String(y));
    }
    const l = p.league === undefined ? league : p.league;
    if (l) q.set("league", l);
    const qs = q.toString();
    return qs ? `/rankings?${qs}` : "/rankings";
  };
  const maxScore = Math.max(...s.teams.map((t) => t.score));

  // Pro SoloQ 的資料只在這個分頁讀。
  const soloq = view === "soloq" ? proSoloqTable(scope) : null;
  const soloqRows = (soloq?.rows ?? []).filter(
    (r) => (!league || r.leagueSlug === league) && (!role || roleKey(r.position) === role),
  );
  const teamById: Record<string, Team> = {};
  const logoById: Record<string, string | null> = {};
  const championMeta: Record<string, ChampionMeta> = {};
  if (soloq) {
    for (const t of getTeamService().teams()) {
      teamById[t.id] = t;
      logoById[t.id] = teamLogoSrc(t.id);
    }
    const catalog = getCatalogService();
    const version = catalog.resolveVersion().version;
    if (version)
      for (const c of catalog.champions(version))
        championMeta[c.id] = {
          slug: c.slug,
          version: c.version,
          image: championImageUrl(c.version, c.image),
          name: c.name,
        };
  }

  const regionLink = "inline-flex h-9 items-center rounded-full px-2.5";
  return (
    <PageShell right={<LeagueStrength snapshot={s} />}>
      {/* 暗角從固定表頭的下緣開始（頂部列 3.5rem＋表頭），否則會被表頭蓋住。 */}
      <PageScrollEdges top="calc(3.5rem + 2rem)" />
      <h1 className="sr-only">Rankings</h1>
      <div id="ranking-directory" className="space-y-4">
        {/* 賽區只放 Logo、名稱懸停才出現，年份用選單、搜尋在最右側（UI_DESIGN 原則 21、26）。 */}
        <nav aria-label="Region" className="flex flex-wrap items-center gap-1">
          {/* 檢視切換：隊伍排行（GPR）／職業選手個人單排（ADR-181）。 */}
          <span role="group" aria-label="View" className="mr-2 flex gap-1">
            {(
              [
                ["teams", "Team Rankings", <ListOrdered key="t" size={17} aria-hidden="true" />],
                ["soloq", "Pro SoloQ", <UserRound key="s" size={17} aria-hidden="true" />],
              ] as const
            ).map(([v, label, icon]) => (
              <Link
                key={v}
                href={href({ view: v })}
                aria-current={view === v ? "page" : undefined}
                aria-label={label}
                className={`${regionLink} ${view === v ? "glow-on" : "hover-glow"}`}
              >
                {icon}
                <span aria-hidden="true" className="tip-label">
                  <span>{label}</span>
                </span>
              </Link>
            ))}
          </span>
          <Link
            href={href({ league: null })}
            aria-current={!league ? "page" : undefined}
            aria-label="All Regions"
            className={`${regionLink} ${!league ? "glow-on" : "hover-glow"}`}
          >
            <Globe size={18} aria-hidden="true" />
            <span aria-hidden="true" className="tip-label">
              <span>All Regions</span>
            </span>
          </Link>
          {leagues.map((l) => (
            <Link
              key={l.slug}
              href={href({ league: l.slug })}
              aria-current={league === l.slug ? "page" : undefined}
              aria-label={l.name}
              className={`${regionLink} ${league === l.slug ? "glow-on" : "hover-glow"}`}
            >
              <LeagueMark league={l} size={22} />
              <span aria-hidden="true" className="tip-label">
                <span>{l.name}</span>
              </span>
            </Link>
          ))}
          {view === "soloq" ? (
            <InfoTip
              label={`帳號對應：OP.GG 職業選手清單（公開網頁擷取，非官方 API），只列今年有替該隊出賽的選手。牌位與對局：Riot API（本機個人金鑰）。範圍：GPR 前 20 隊與今年參加過國際賽的隊伍。本地＝選手所屬賽區的伺服器（LPL 的國服不在 Riot API 範圍內，以韓服為本地）；賽事當地＝其他伺服器，也就是國際賽期間在當地用的帳號。每位選手取牌位最高的帳號，其他帳號懸停在牌位上可看。${soloq?.syncedAt ? `最後同步 ${formatDateTime(soloq.syncedAt)}。` : "尚未同步。"}`}
            />
          ) : (
            <InfoTip
              label={`來源：LoL Esports Global Power Rankings（公開網頁擷取，非官方 API）。計算時間 ${s.calculatedAt ? formatDateTime(s.calculatedAt) : "未知"}，取得時間 ${formatDateTime(data.meta.fetchedAt)}。分數綜合對戰強度、近期表現、遊戲內表現與對手強度，公式未公開。FS＝First Stand、WLD＝Worlds；國際賽欄位為最終名次，進行中顯示目前戰績。`}
            />
          )}
          <span className="ml-auto flex items-center gap-1">
            {view === "soloq" && (
              <>
                {/* 本地／賽事當地伺服器（使用者 2026-11-08：國際賽期間當地的帳號另列一類）。 */}
                {(
                  [
                    ["home", "Home Server", <House key="h" size={16} aria-hidden="true" />],
                    ["event", "Event Server", <Plane key="e" size={16} aria-hidden="true" />],
                  ] as const
                ).map(([sc, label, icon]) => (
                  <Link
                    key={sc}
                    href={href({ scope: sc })}
                    aria-current={scope === sc ? "page" : undefined}
                    aria-label={label}
                    className={`${regionLink} ${scope === sc ? "glow-on" : "hover-glow"}`}
                  >
                    {icon}
                    <span aria-hidden="true" className="tip-label">
                      <span>{label}</span>
                    </span>
                  </Link>
                ))}
                <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
                {ROLES.map((r) => (
                  <Link
                    key={r}
                    href={href({ role: role === r ? null : r })}
                    aria-current={role === r ? "page" : undefined}
                    aria-label={r.toUpperCase()}
                    className={`${regionLink} px-1.5 ${role === r ? "glow-on" : "hover-glow"}`}
                  >
                    <RoleIcon role={r} size={17} />
                  </Link>
                ))}
              </>
            )}
            {view === "teams" && (
              <FilterMenu
                label="Year"
                icon={<CalendarDays size={13} aria-hidden="true" />}
                align="right"
                plain
                items={years.map((y) => ({
                  key: String(y),
                  label: String(y),
                  href: href({ year: y, league: null }),
                  active: y === year,
                }))}
              />
            )}
            {/* 換年份或賽區時清單會重新產生：重設搜尋，輸入框才不會和結果不一致。 */}
            <TeamSearch
              key={`${view}-${scope}-${role ?? ""}-${year}-${league ?? "all"}`}
              rootId="ranking-directory"
              label={view === "soloq" ? "Search players" : "Search teams"}
              placeholder={view === "soloq" ? "Search players" : "Search teams"}
              emptyText={view === "soloq" ? "No players found" : "No teams found"}
            />
          </span>
        </nav>

        {view === "soloq" ? (
          soloq && soloq.rows.length > 0 ? (
            <ProSoloqTableView
              rows={soloqRows}
              champions={championMeta}
              teams={teamById}
              logos={logoById}
              scopeLabel={scope === "event" ? "Event Server" : "Home Server"}
              days={soloq.days}
            />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip
                label={
                  soloq?.syncedAt
                    ? "這一類目前沒有資料（例如沒有選手在國際賽當地伺服器打單排）。"
                    : "尚未同步職業選手單排。執行 npm run sync:pro-soloq（需要 Riot 金鑰）。"
                }
              />
            </div>
          )
        ) : (
          // overflow 會讓 sticky 只黏在這個容器裡：放得下表格的寬度（1280px 以上）就不捲動，表頭才能固定在頁面上。
          <div
            data-region
            className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
          >
            {/* 固定欄寬：每一欄的內容和表頭都用同一條線對齊。 */}
            <table className="w-full min-w-[52rem] table-fixed text-sm">
              <caption className="sr-only">{year} Global Power Rankings</caption>
              <colgroup>
                <col className="w-10" />
                <col className="w-9" />
                <col />
                <col className="w-44" />
                <col className="w-44" />
                <col className="w-36" />
                <col className="w-14" />
                <col className="w-14" />
                <col className="w-14" />
                <col className="w-14" />
              </colgroup>
              <thead className="sticky top-14 z-20">
                <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
                  <th scope="col" className={`${HEAD} text-right`}>
                    #
                  </th>
                  <th scope="col" className={HEAD}>
                    <span className="sr-only">Rank change</span>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Team
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Score
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Series
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Trend
                  </th>
                  {EVENTS.map((e) => (
                    <th key={e.key} scope="col" className={`${HEAD} text-center`}>
                      <span title={e.label}>{e.short}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <Row
                    key={t.id}
                    t={t}
                    local={local.get(t.id) ?? null}
                    maxScore={maxScore}
                    ewc={ewcOf(t)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}

const HEAD = "px-2 py-0 font-normal";
const ROLES: readonly string[] = ["top", "jungle", "mid", "bot", "support"];

/** 賽區標誌：本站有的賽事用本機 Logo，其餘（LTA 等舊賽區）用 lolesports 的圖。 */
function LeagueMark({ league, size }: { league: GprLeague; size: number }) {
  const id = LEAGUE_COMPETITION[league.slug];
  if (id) return <CompetitionMark competition={{ id }} size={size} />;
  if (!league.image) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- lolesports 外部小縮圖
    <img
      src={httpsImage(league.image)!}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

function Row({
  t,
  local,
  maxScore,
  ewc,
}: {
  t: GprTeam;
  local: Team | null;
  maxScore: number;
  ewc: GprInternational | undefined;
}) {
  const td = "px-2 py-1.5";
  const games = t.matchRecord.wins + t.matchRecord.losses;
  const rate = games > 0 ? t.matchRecord.wins / games : null;
  const name = (
    <>
      {local ? (
        <TeamMark team={local} size={26} />
      ) : t.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- lolesports 外部小縮圖，對不到本機隊伍時才用
        <img
          src={httpsImage(t.image)!}
          alt=""
          aria-hidden="true"
          width={26}
          height={26}
          loading="lazy"
          className="shrink-0 object-contain"
          style={{ width: 26, height: 26 }}
        />
      ) : (
        <TeamMark team={null} size={26} />
      )}
      <span className="min-w-0">
        <span className="block truncate">{local?.name ?? t.name}</span>
        <span className="block text-[0.6875rem] text-muted">{t.league?.name ?? "—"}</span>
      </span>
    </>
  );
  return (
    <RankRow
      logo={local ? teamLogoSrc(local.id) : null}
      search={[t.name, t.code, t.league?.name, local?.name, local?.code, ...(local?.aliases ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()}
    >
      <td className={`${td} text-right text-base font-semibold tabular-nums`}>{t.rank}</td>
      <td className="px-0.5 py-1.5">
        <Movement t={t} />
      </td>
      <td className={td}>
        {local ? (
          <Link href={`/teams/${local.id}`} className="flex items-center gap-2.5 hover:text-accent">
            {name}
          </Link>
        ) : (
          <span className="flex items-center gap-2.5">{name}</span>
        )}
      </td>
      <td className={`${td} tabular-nums`}>
        <span className="grid grid-cols-[2.5rem_1.75rem_minmax(0,1fr)] items-center gap-1">
          <span className="font-semibold">{t.score}</span>
          <ScoreDelta t={t} />
          <MiniBar ratio={t.score / maxScore} className="bg-accent" width="w-full" />
        </span>
      </td>
      <td className={`${td} tabular-nums`}>
        <Tip
          label={`Series ${t.matchRecord.wins}–${t.matchRecord.losses} · Games ${t.gameRecord.wins}–${t.gameRecord.losses}${t.averageOpponentScore ? ` · Avg. opponent ${t.averageOpponentScore} pts` : ""}`}
          mode="float"
        >
          {/* 固定寬度：懸停元件是 inline-flex，內容用 100% 寬會被壓到最小。 */}
          <span className="grid w-40 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-1">
            <span className="whitespace-nowrap">
              {t.matchRecord.wins}–{t.matchRecord.losses}
            </span>
            <MiniBar
              ratio={rate}
              width="w-full"
              className={rate !== null && rate >= 0.5 ? "fade-win" : "fade-loss"}
            />
            <span className="text-right text-xs text-muted">{rate === null ? "—" : pct(rate)}</span>
          </span>
        </Tip>
      </td>
      <td className={td}>
        <RankSparkline t={t} />
      </td>
      {EVENTS.map((e) => (
        <EventCell
          key={e.key}
          event={e}
          r={e.key === "ewc" ? ewc : t.international.find((i) => i.event === e.key)}
        />
      ))}
    </RankRow>
  );
}

/** 賽事名次前三用金銀銅獎盃（與隊伍頁相同）；# 欄是排序，不用獎盃（使用者 2026-11-06）。 */
const isMedal = (n: number | null | undefined): n is 1 | 2 | 3 => n === 1 || n === 2 || n === 3;

function Movement({ t }: { t: GprTeam }) {
  const d = t.previousRank === null ? 0 : t.previousRank - t.rank;
  if (d === 0) return <span className="block text-center text-xs text-muted">—</span>;
  return (
    <Tip label={`Previous: #${t.previousRank}`} mode="float">
      <span
        className={`block text-center text-xs tabular-nums ${d > 0 ? "text-win" : "text-loss"}`}
      >
        {d > 0 ? "▲" : "▼"}
        {Math.abs(d)}
      </span>
    </Tip>
  );
}

function ScoreDelta({ t }: { t: GprTeam }) {
  if (t.previousScore === null || t.previousScore === t.score) return <span />;
  const d = t.score - t.previousScore;
  return (
    <span className={`text-xs ${d > 0 ? "text-win" : "text-loss"}`}>
      {d > 0 ? "+" : ""}
      {d}
    </span>
  );
}

function EventCell({
  event,
  r,
}: {
  event: (typeof EVENTS)[number];
  r: GprInternational | undefined;
}) {
  const text = !r
    ? "–"
    : r.placement !== null
      ? `#${r.placeLabel ?? r.placement}`
      : `${r.record.wins}–${r.record.losses}`;
  const label = !r
    ? `${event.label}: Did not attend`
    : `${event.label}: ${r.placement !== null ? `#${r.placeLabel ?? r.placement}, ` : event.key === "ewc" ? "" : "Active, "}${r.record.wins}–${r.record.losses}${event.key === "ewc" ? "（本站賽果，不計入官方 GPR）" : ""}`;
  const tone = !r
    ? "text-muted/60"
    : r.placement !== null && r.placement <= 4
      ? "text-foreground"
      : "text-muted";
  return (
    <td className={`px-1 py-1.5 text-center text-xs tabular-nums ${tone}`}>
      <Tip label={label} mode="float">
        {isMedal(r?.placement) ? (
          <MedalTrophy place={r.placement} size={15} />
        ) : (
          <span>{text}</span>
        )}
      </Tip>
    </td>
  );
}

/** 名次走勢小圖：整季每次計算都畫（使用者 2026-11-06），名次越前面線越高。 */
function RankSparkline({ t }: { t: GprTeam }) {
  const pts = t.history;
  if (pts.length < 2) return <span className="text-xs text-muted">—</span>;
  const W = 120;
  const H = 22;
  const ranks = pts.map((p) => p.rank);
  const lo = Math.min(...ranks);
  const hi = Math.max(...ranks);
  const y = (r: number) => (hi === lo ? H / 2 : 2 + ((r - lo) / (hi - lo)) * (H - 4));
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const d = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.rank).toFixed(1)}`)
    .join("");
  const up = pts[0].rank >= pts.at(-1)!.rank;
  return (
    <Tip
      label={`Season (${pts.length} updates): #${pts[0].rank} → #${pts.at(-1)!.rank} (best #${lo})`}
      mode="float"
    >
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
        <path d={d} fill="none" stroke={up ? "var(--win)" : "var(--loss)"} strokeWidth={1.5} />
        <circle cx={W} cy={y(pts.at(-1)!.rank)} r={2} fill={up ? "var(--win)" : "var(--loss)"} />
      </svg>
    </Tip>
  );
}

/** 右欄：賽區強度（依國際賽戰績計算的賽區分數）。 */
function LeagueStrength({ snapshot }: { snapshot: GprSnapshot }) {
  if (snapshot.leagues.length === 0) return null;
  const max = Math.max(...snapshot.leagues.map((l) => l.score));
  return (
    // 標題放卡片外（與其他頁面的側欄區塊一致），頂端與主欄第一行切齊。
    <section aria-labelledby="league-strength">
      <h2
        id="league-strength"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        Region Strength
        <SubTip
          align="right"
          label="依各賽區隊伍在國際賽的戰績計算；長條右側為今年／去年的國際賽系列賽勝負。"
        >
          賽區強度
        </SubTip>
      </h2>
      <ul className="space-y-2.5 rounded-xl bg-surface p-4">
        {snapshot.leagues.map((l) => (
          <li key={l.league.id} className="text-sm">
            <span className="flex items-center gap-2">
              <LeagueMark league={l.league} size={18} />
              <span className="flex-1">{l.league.name}</span>
              <span className="font-semibold tabular-nums">{l.score}</span>
            </span>
            <span className="mt-1 flex items-center gap-2">
              <MiniBar ratio={l.score / max} className="bg-accent" width="w-full" />
              {/* 固定寬度：戰績長短不同時，長條才會一樣長。 */}
              <span className="w-[5.5rem] shrink-0 text-right text-[0.6875rem] text-muted tabular-nums">
                {l.currentYear.wins}–{l.currentYear.losses} / {l.previousYear.wins}–
                {l.previousYear.losses}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
