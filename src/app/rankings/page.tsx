import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FilterMenu } from "@/features/common/filter-menu";
import { PageScrollEdges } from "@/features/common/page-scroll-edges";
import {
  CalendarDays,
  CalendarRange,
  Globe,
  House,
  Plane,
  Trophy,
  UserRound,
  Users,
} from "@/features/common/icons";
import { ProSoloqTableView, roleKey, type ChampionMeta } from "@/features/rankings/pro-soloq-view";
import { DailyBoardView } from "@/features/rankings/daily-board";
import {
  DAILY_PERIODS,
  proSoloqDaily,
  type DailyPeriod,
} from "@/server/services/soloq/pro-soloq-daily";
import { loadRuneCatalog } from "@/server/services/catalog/rune-catalog";
import { Activity } from "lucide-react";
import { DEFAULT_LOCALE, getCatalogService } from "@/server/services/catalog/catalog-service";
import { championImageUrl } from "@/lib/catalog/images";
import { proSoloqTable } from "@/server/services/soloq/pro-soloq-service";
import { NoteTip, Tip, InfoTip, SubTip } from "@/features/common/tip";
import { MiniBar, RoleIcon, roleName } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { MedalTrophy } from "@/features/schedule/placement";
import { TeamMark } from "@/features/schedule/team-mark";
import { TeamSearch, type SearchElsewhere } from "@/features/schedule/team-search";
import { RankRow } from "@/features/rankings/rank-row";
import { CompareToggle, CompareTray } from "@/features/compare/compare-select";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { PageShell } from "@/features/shell/page-shell";
import type { GprInternational, GprLeague, GprSnapshot, GprTeam } from "@/lib/domain/gpr";
import { formatDateTime } from "@/lib/format";
import { pct } from "@/lib/stats/rates";
import type { Team } from "@/lib/domain/esports";
import { getTeamService, type FormEntry } from "@/server/services/esports/team-service";
import { RankTrend } from "@/features/rankings/rank-trend";
import { FormStrip } from "@/features/schedule/form-strip";
import { RankMovement } from "@/features/rankings/rank-movement";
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
  // Pro SoloQ 分頁（ADR-181）：職業選手個人單排，本地／International（海外伺服器、對到國際賽，ADR-186）分開。
  // 舊網址的 scope=abroad、scope=event 也視同 International；內部仍以 abroad 表示「非本地伺服器」。
  const view = sp.view === "soloq" ? "soloq" : sp.view === "daily" ? "daily" : "teams";
  // 每日戰況（ADR-218）：近 1／3／7／14 天，預設 7 天；賽事篩選看國際賽期間的海外單排。
  const days: DailyPeriod = DAILY_PERIODS.includes(Number(sp.days) as DailyPeriod)
    ? (Number(sp.days) as DailyPeriod)
    : 7;
  // 每日戰況的賽區選單也有國際賽（使用者 2026-11-08）：值含「:」時是國際賽（例如 worlds:2026）。
  const dailyCompetition = view === "daily" && league?.includes(":") ? league : null;
  const dailyEvent = null;
  const scope = ["international", "abroad", "event"].includes(String(sp.scope)) ? "abroad" : "home";
  // International 依國際賽篩選（ADR-184）：賽事 key（例如 worlds:2026）或 other（沒對到賽事）。
  const event = scope === "abroad" && typeof sp.event === "string" ? sp.event : null;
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
    view?: "teams" | "soloq" | "daily";
    scope?: "home" | "abroad";
    role?: string | null;
    event?: string | null;
    days?: DailyPeriod;
  }) => {
    const q = new URLSearchParams();
    const v = p.view ?? view;
    if (v === "daily") {
      q.set("view", "daily");
      const d = p.days ?? days;
      if (d !== 7) q.set("days", String(d));
      const r = p.role === undefined ? role : p.role;
      if (r) q.set("role", r);
      const e = p.event === undefined ? (p.view ? null : dailyEvent) : p.event;
      if (e) q.set("event", e);
    } else if (v === "soloq") {
      q.set("view", "soloq");
      const sc = p.scope ?? scope;
      if (sc === "abroad") q.set("scope", "international");
      const r = p.role === undefined ? role : p.role;
      if (r) q.set("role", r);
      // 換分類時清掉賽事篩選。
      const e = p.event === undefined ? (p.scope ? null : event) : p.event;
      if (sc === "abroad" && e) q.set("event", e);
    } else {
      const y = p.year ?? year;
      if (y !== years[0]) q.set("year", String(y));
    }
    const l = p.league === undefined ? league : p.league;
    if (l) q.set("league", l);
    const qs = q.toString();
    return qs ? `/rankings?${qs}` : "/rankings";
  };
  // 長條用本表的最低到最高（使用者 2026-11-08：以最高分為基準時長度幾乎一樣，看不出差距）。
  const rangeOf = (values: number[]) =>
    values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 };
  const scoreRange = rangeOf(rows.map((t) => t.score));
  const oppRange = rangeOf(
    rows.map((t) => t.averageOpponentScore).filter((v): v is number => v !== null),
  );
  // 近 5 場系列賽（本機賽程）；只在隊伍排行讀。
  const formById = new Map(
    view === "teams"
      ? rows.flatMap((t) => {
          const lt = local.get(t.id);
          return lt ? [[t.id, getTeamService().form(lt.id, undefined, 5)] as const] : [];
        })
      : [],
  );

  // Pro SoloQ 的資料只在這個分頁讀。
  const soloq = view === "soloq" ? proSoloqTable(scope, { event }) : null;
  const board =
    view === "daily"
      ? proSoloqDaily({
          days,
          league: dailyCompetition ? null : league,
          role,
          competition: dailyCompetition,
        })
      : null;
  // 每日戰況的隊伍卡片依隊伍強度排名（全球排行 GPR 名次）排序（使用者 2026-11-09）；沒有名次的排在後面，
  // 維持原本的場數多到少。
  const gprRank = new Map(s.teams.map((t) => [t.id, t.rank]));
  const dailyTeams = board
    ? [...board.teams].sort(
        (a, b) => (gprRank.get(a.gprTeamId) ?? Infinity) - (gprRank.get(b.gprTeamId) ?? Infinity),
      )
    : [];
  const soloqRows = (soloq?.rows ?? []).filter(
    (r) => (!league || r.leagueSlug === league) && (!role || roleKey(r.position) === role),
  );

  // 搜尋找不到時提示在哪裡（使用者 2026-11-08）：目前篩選下看不到、但其他賽區／路線／分類有的列。
  const leagueName = new Map(leagues.map((l) => [l.slug, l.name]));
  const elsewhere: SearchElsewhere[] = [];
  if (soloq) {
    const rowKey = (r: { gprTeamId: string | null; teamName: string; playerName: string }) =>
      `${r.gprTeamId ?? r.teamName}|${r.playerName}`;
    const visible = new Set(soloqRows.map(rowKey));
    for (const sc of ["home", "abroad"] as const) {
      const table = sc === scope && !event ? soloq : proSoloqTable(sc);
      for (const r of table.rows) {
        if (sc === scope && visible.has(rowKey(r))) continue;
        const rk = roleKey(r.position);
        elsewhere.push({
          search: [r.playerName, r.teamName, ...r.accounts.map((a) => a.gameName)]
            .join(" ")
            .toLowerCase(),
          label: r.playerName,
          where: [
            r.teamName,
            r.leagueSlug ? leagueName.get(r.leagueSlug) : null,
            rk ? roleName(rk, "en") : null,
            sc === "abroad" ? "International" : "Home Server",
          ]
            .filter(Boolean)
            .join(" · "),
          href: href({ scope: sc, league: r.leagueSlug, role: rk }),
        });
      }
    }
  } else if (league) {
    for (const t of s.teams) {
      if (t.league?.slug === league) continue;
      const lt = local.get(t.id);
      elsewhere.push({
        search: [t.name, t.code, t.league?.name, lt?.name, lt?.code, ...(lt?.aliases ?? [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase(),
        label: lt?.name ?? t.name,
        where: t.league?.name ?? "—",
        href: href({ league: t.league?.slug ?? null }),
      });
    }
  }
  const teamById: Record<string, Team> = {};
  const logoById: Record<string, string | null> = {};
  const championMeta: Record<string, ChampionMeta> = {};
  const runeInfo: Record<number, { name: string; icon: string }> = {};
  if (soloq || board) {
    for (const t of getTeamService().teams()) {
      teamById[t.id] = t;
      logoById[t.id] = teamLogoSrc(t.id);
    }
    const catalog = getCatalogService();
    const version = catalog.resolveVersion().version;
    if (version && board) {
      const runes = await loadRuneCatalog(version, DEFAULT_LOCALE).catch(() => null);
      for (const [id, r] of Object.entries(runes?.runes ?? {})) runeInfo[Number(id)] = r;
    }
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
      {/* 暗角從固定表頭的下緣開始（頂部列 3.5rem＋表頭），否則會被表頭蓋住。每日戰況沒有固定表頭，
          要貼齊頂部列（使用者 2026-11-09：多空 2rem 時隊名列沒被霧化、暗角從下面才開始）。 */}
      <PageScrollEdges top={view === "daily" ? "3.5rem" : "calc(3.5rem + 2rem)"} />
      <h1 className="sr-only">Rankings</h1>
      {/* 勾選兩列後從底部進比對頁（ADR-188）。 */}
      <CompareTray />
      <div id="ranking-directory" className="space-y-4">
        {/* 賽區只放 Logo、名稱懸停才出現，年份用選單、搜尋在最右側（UI_DESIGN 原則 21、26）。 */}
        <nav aria-label="Region" className="flex flex-wrap items-center gap-1">
          {/* 檢視切換：隊伍排行（GPR）／職業選手個人單排（ADR-181）。 */}
          <span role="group" aria-label="View" className="mr-2 flex gap-1">
            {(
              [
                ["teams", "Team Rankings", <Users key="t" size={17} aria-hidden="true" />],
                ["soloq", "Pro SoloQ", <UserRound key="s" size={17} aria-hidden="true" />],
                ["daily", "Daily", <Activity key="d" size={17} aria-hidden="true" />],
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
          {/* 賽區收成下拉選單（使用者 2026-11-08）：按鈕顯示目前賽區的 Logo 與名稱。 */}
          <FilterMenu
            label="Region"
            icon={<Globe size={16} aria-hidden="true" />}
            plain
            items={[
              {
                key: "all",
                label: "All Regions",
                href: href({ league: null }),
                active: !league || !!dailyCompetition,
                icon: <Globe size={16} aria-hidden="true" />,
              },
              ...leagues.map((l) => ({
                key: l.slug,
                label: l.name,
                href: href({ league: l.slug }),
                active: league === l.slug,
                icon: <LeagueMark league={l} size={18} />,
              })),
            ]}
          />
          {/* 每日戰況：國際賽另成一個選單（使用者 2026-11-08：賽區和國際賽分開），選了只列參賽隊伍。 */}
          {view === "daily" && (
            <FilterMenu
              label="International"
              icon={<Trophy size={16} aria-hidden="true" />}
              plain
              items={[
                {
                  key: "all",
                  label: "All Events",
                  // 選了賽區時保留賽區；選了國際賽時回到全部。
                  href: href({ league: dailyCompetition ? null : league }),
                  active: !dailyCompetition,
                  icon: <Trophy size={16} aria-hidden="true" />,
                },
                ...(board?.internationals ?? []).map((w) => ({
                  key: w.key,
                  label: `${w.code} ${w.year}`,
                  href: href({ league: w.key }),
                  active: league === w.key,
                  icon: <CompetitionMark competition={{ id: w.competitionId }} size={18} />,
                })),
              ]}
            />
          )}
          {view === "daily" ? (
            <InfoTip
              label={`近期單排戰況：職業選手近 ${days === 1 ? "1 天" : `${days} 天`}的單排（本地與海外帳號都算），依隊伍分組；英雄依場數、勝場排序，圖示右下是場數、下方是勝敗，懸停看 KDA、GD@15、常遇對位與基石。範圍：各一級聯賽全部隊伍、GPR 前段與國際賽隊伍。LP 變化和${board?.lpBaseDate ? ` ${board.lpBaseDate} ` : "當天"}的快照比${board?.lpBaseDate ? "" : "（快照還沒累積到這麼多天，先不顯示）"}；GD@15、對位與基石只有 2026-11-08 之後同步的對局才有。${board?.syncedAt ? `最後同步 ${formatDateTime(board.syncedAt)}。` : "尚未同步。"}`}
            />
          ) : view === "soloq" ? (
            <InfoTip
              label={`帳號對應：OP.GG 職業選手清單（公開網頁擷取，非官方 API），只列今年有替該隊出賽的選手。牌位與對局：Riot API（本機個人金鑰）。範圍：各一級聯賽全部隊伍、GPR 前段與今年參加過國際賽的隊伍（與每日戰況同一份名單）。點近期場數可跳到該選手的每日戰況。本地＝選手所屬賽區的伺服器（LPL 的國服不在 Riot API 範圍內，以韓服為本地）；International＝國際賽期間在當地用的帳號：其他伺服器的對局，時間在賽程前 10 天到結束後 2 天、在推定的主辦伺服器（參賽選手海外對局最集中的伺服器）、隊伍有參賽；其他伺服器上沒對到賽事的帳號放在 Event 選單的 Other。這些帳號只在國際賽期間同步，其他時間沿用上次的資料。每位選手取牌位最高的帳號，其他帳號懸停在牌位上可看。${soloq?.syncedAt ? `最後同步 ${formatDateTime(soloq.syncedAt)}。` : "尚未同步。"}`}
            />
          ) : (
            <InfoTip
              label={`來源：LoL Esports Global Power Rankings（公開網頁擷取，非官方 API）。計算時間 ${s.calculatedAt ? formatDateTime(s.calculatedAt) : "未知"}，取得時間 ${formatDateTime(data.meta.fetchedAt)}。分數綜合對戰強度、近期表現、遊戲內表現與對手強度，公式未公開。FS＝First Stand、WLD＝Worlds；國際賽欄位為最終名次，進行中顯示目前戰績。`}
            />
          )}
          <span className="ml-auto flex items-center gap-1">
            {view === "daily" && (
              <>
                {/* 期間：收成橫向展開（使用者 2026-11-08）。平常只顯示目前的期間，滑過或鍵盤移入時其他期間往橫向展開。 */}
                <span
                  role="group"
                  aria-label="Period"
                  tabIndex={0}
                  className="group/period mr-1 flex items-center rounded-full text-xs text-muted focus-visible:outline-none"
                >
                  <CalendarDays size={13} aria-hidden="true" className="mr-1 ml-2" />
                  {DAILY_PERIODS.map((d) => (
                    <Link
                      key={d}
                      href={href({ days: d })}
                      aria-current={days === d ? "page" : undefined}
                      className={`inline-flex h-8 items-center overflow-hidden rounded-full tabular-nums whitespace-nowrap transition-all duration-200 ${
                        days === d
                          ? "glow-on px-2"
                          : "max-w-0 px-0 opacity-0 group-focus-within/period:max-w-12 group-focus-within/period:px-2 group-focus-within/period:opacity-100 group-hover/period:max-w-12 group-hover/period:px-2 group-hover/period:opacity-100 hover:text-foreground"
                      }`}
                    >
                      {`${d}D`}
                    </Link>
                  ))}
                </span>
                <FilterMenu
                  label="Role"
                  icon={<RoleIcon role="all" size={16} />}
                  align="right"
                  plain
                  items={[
                    {
                      key: "all",
                      label: "All Roles",
                      href: href({ role: null }),
                      active: !role,
                      icon: <RoleIcon role="all" size={16} />,
                    },
                    ...ROLES.map((r) => ({
                      key: r,
                      label: roleName(r, "en"),
                      href: href({ role: r }),
                      active: role === r,
                      icon: <RoleIcon role={r} size={16} />,
                    })),
                  ]}
                />
              </>
            )}
            {view === "soloq" && (
              <>
                {/* 本地／International（使用者 2026-11-08：國際賽期間當地的帳號另列一類，ADR-186）。 */}
                {(
                  [
                    ["home", "Home Server", <House key="h" size={16} aria-hidden="true" />],
                    ["abroad", "International", <Trophy key="a" size={16} aria-hidden="true" />],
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
                {/* International 依國際賽篩選（ADR-184）；Other 只在有沒對到賽事的選手時出現。 */}
                {scope === "abroad" &&
                  soloq &&
                  (soloq.events.length > 0 || soloq.otherCount > 0) && (
                    <FilterMenu
                      label="Event"
                      icon={<CalendarRange size={14} aria-hidden="true" />}
                      align="right"
                      plain
                      items={[
                        {
                          key: "all",
                          label: "All Events",
                          href: href({ event: null }),
                          active: !event,
                          icon: <CalendarRange size={14} aria-hidden="true" />,
                        },
                        ...soloq.events.map((w) => ({
                          key: w.key,
                          label: `${w.code} ${w.year}`,
                          href: href({ event: w.key }),
                          active: event === w.key,
                          icon: <CompetitionMark competition={{ id: w.competitionId }} size={16} />,
                        })),
                        ...(soloq.otherCount > 0 || event === "other"
                          ? [
                              {
                                key: "other",
                                label: `Other (${soloq.otherCount})`,
                                href: href({ event: "other" }),
                                active: event === "other",
                                icon: <Plane size={14} aria-hidden="true" />,
                              },
                            ]
                          : []),
                      ]}
                    />
                  )}
                {/* 路線收成下拉選單（使用者 2026-11-08）。 */}
                <FilterMenu
                  label="Role"
                  icon={<RoleIcon role="all" size={16} />}
                  align="right"
                  plain
                  items={[
                    {
                      key: "all",
                      label: "All Roles",
                      href: href({ role: null }),
                      active: !role,
                      icon: <RoleIcon role="all" size={16} />,
                    },
                    ...ROLES.map((r) => ({
                      key: r,
                      label: roleName(r, "en"),
                      href: href({ role: r }),
                      active: role === r,
                      icon: <RoleIcon role={r} size={16} />,
                    })),
                  ]}
                />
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
              key={`${view}-${scope}-${event ?? ""}-${dailyEvent ?? ""}-${days}-${role ?? ""}-${year}-${league ?? "all"}`}
              rootId="ranking-directory"
              label={view !== "teams" ? "Search players" : "Search teams"}
              placeholder={view !== "teams" ? "Search players" : "Search teams"}
              emptyText={view !== "teams" ? "No players found" : "No teams found"}
              elsewhere={elsewhere}
            />
          </span>
        </nav>

        {view === "daily" ? (
          board && board.teams.length > 0 ? (
            <DailyBoardView
              board={{ ...board, teams: dailyTeams }}
              champions={championMeta}
              teams={teamById}
              runes={runeInfo}
            />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip
                label={
                  board?.syncedAt
                    ? "這段期間、這個篩選沒有單排紀錄。"
                    : "尚未同步職業選手單排。執行 npm run sync:pro-soloq（需要 Riot 金鑰）。"
                }
              />
            </div>
          )
        ) : view === "soloq" ? (
          soloq && soloq.rows.length > 0 ? (
            <ProSoloqTableView
              rows={soloqRows}
              champions={championMeta}
              teams={teamById}
              logos={logoById}
              scopeLabel={scope === "abroad" ? "International" : "Home Server"}
              showEvents={scope === "abroad"}
              eventFilter={event}
              days={soloq.days}
            />
          ) : (
            <div className="rounded-xl bg-surface p-6">
              <NoteTip
                label={
                  soloq?.syncedAt
                    ? "這一類目前沒有資料（例如目前沒有對到國際賽的單排）。"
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
            <table className="w-full min-w-[60rem] table-fixed text-sm">
              <caption className="sr-only">{year} Global Power Rankings</caption>
              <colgroup>
                <col className="w-10" />
                <col className="w-9" />
                <col />
                <col className="w-44" />
                <col className="w-44" />
                <col className="w-24" />
                <col className="w-44" />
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
                    {/* Form 對齊下方 5 格近況方塊（16px＋間距 2px），只在方塊有顯示的寬度出現（使用者 2026-11-08）。 */}
                    <span className="flex items-center">
                      <span className="flex-1">Team</span>
                      <span className="hidden w-[5.5rem] justify-center min-[1280px]:flex">
                        <Tip label="近 5 場系列賽，左舊右新；點方塊進系列賽頁" mode="float">
                          <span>Form</span>
                        </Tip>
                      </span>
                    </span>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Score
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    Series
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    <Tip
                      label="賽程強度：交手過的對手平均 GPR 分數；越高代表打的對手越強"
                      mode="float"
                    >
                      <span>Opp.</span>
                    </Tip>
                  </th>
                  <th scope="col" className={`${HEAD} text-left`}>
                    <Tip
                      label="今年每次更新的全球名次；點是今年最好名次，懸停看日期與分數"
                      mode="float"
                    >
                      <span>Trend</span>
                    </Tip>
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
                    scoreRange={scoreRange}
                    oppRange={oppRange}
                    form={formById.get(t.id) ?? []}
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
  scoreRange,
  oppRange,
  form,
  ewc,
}: {
  t: GprTeam;
  local: Team | null;
  scoreRange: { min: number; max: number };
  oppRange: { min: number; max: number };
  form: FormEntry[];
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
        <RankMovement rank={t.rank} previous={t.previousRank} />
      </td>
      <td className={td}>
        {local ? (
          <span className="flex items-center gap-1">
            <Link
              href={`/teams/${local.id}`}
              className="flex min-w-0 flex-1 items-center gap-2.5 hover:text-accent"
            >
              {name}
            </Link>
            <CompareToggle kind="team" id={local.id} label={local.name} />
            <FormStrip form={form} className="ml-auto hidden shrink-0 pl-2 min-[1280px]:flex" />
          </span>
        ) : (
          <span className="flex items-center gap-2.5">{name}</span>
        )}
      </td>
      <td className={`${td} tabular-nums`}>
        <span className="grid grid-cols-[2.5rem_1.75rem_minmax(0,1fr)] items-center gap-1">
          <span className="font-semibold">{t.score}</span>
          <ScoreDelta t={t} />
          <MiniBar ratio={spread(t.score, scoreRange)} className="bg-accent" width="w-full" />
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
        {/* 第二行：單局戰績與單局勝率（使用者 2026-11-08：原本只在懸停說明裡）。 */}
        <span className="mt-0.5 block text-[0.6875rem] text-muted">
          Games {t.gameRecord.wins}–{t.gameRecord.losses}
          {t.gameRecord.wins + t.gameRecord.losses > 0 &&
            ` · ${pct(t.gameRecord.wins / (t.gameRecord.wins + t.gameRecord.losses))}`}
        </span>
      </td>
      <td className={`${td} tabular-nums`}>
        {t.averageOpponentScore === null ? (
          <span className="text-muted">—</span>
        ) : (
          <span className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-1.5">
            <span>{t.averageOpponentScore}</span>
            <MiniBar
              ratio={spread(t.averageOpponentScore, oppRange)}
              className="bg-foreground/50"
              width="w-full"
            />
          </span>
        )}
      </td>
      <td className={td}>
        <RankTrend points={t.history} />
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

/** 長條比例：本表最低到最高之間，最低仍留一小段（不會整條消失）。 */
const spread = (v: number, r: { min: number; max: number }) =>
  r.max === r.min ? 1 : 0.08 + 0.92 * ((v - r.min) / (r.max - r.min));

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
        {/* 只有冠軍用金獎盃（使用者 2026-11-08：金、銀、銅在小尺寸分不清，三欄擠滿獎盃效益不大）；其餘名次一律文字。 */}
        {r?.placement === 1 ? <MedalTrophy place={1} size={15} /> : <span>{text}</span>}
      </Tip>
    </td>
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
        // 高度與主欄篩選列相同（h-9）、間距同 space-y-4：標題與篩選列置中對齊，卡片頂端與表格頂端切齊。
        className="section-label mb-4 flex h-9 items-center gap-1.5 text-sm text-muted"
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
