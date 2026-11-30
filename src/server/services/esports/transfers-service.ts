/**
 * 轉會頁（ADR-055）：某聯賽每隊「上季陣容 → 新賽季陣容」。
 * - 上季陣容：本機資料庫中該隊在此聯賽最近一個分段實際上場的選手（每個位置取出場最多者）；教練取目前的名單。
 * - 新賽季陣容：Leaguepedia 名單異動（`npm run sync:transfers`）中，該聯賽最後一場比賽之後的加入／離隊／續約。
 * - 官方確認的異動優先；沒有官方消息的位置若有傳言（RosterRumors），附上傳言並標示 Rumor 與來源；都沒有顯示「–」。
 */
import path from "node:path";
import { coachRoleOn, effectiveStaffTitles, readCoachTenures } from "./coach-careers";
import { statSync } from "node:fs";
import { coachRank, staffTitleKey, staffTitlesFile } from "./staff-titles";
import { memoByStamp } from "@/server/db/change-stamp";

/** 模組載入時間：放進快取鍵，程式改動（熱更新）後就不會拿到舊程式的結果。 */
const MODULE_TOKEN = Date.now().toString(36);
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import type { Competition, Team } from "@/lib/domain/esports";
import { splitOf } from "@/lib/esports/tournament";
import {
  TRANSFER_ROLES,
  displayName,
  nameKey,
  nextRoster,
  slotStatus,
  transferRole,
  coachRole,
  type NextSlot,
  type TransferRole,
  type TransferStatus,
} from "@/lib/esports/transfers";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import type { RosterChange } from "@/server/providers/leaguepedia/roster-changes";
import type { RosterRumor } from "@/server/providers/leaguepedia/roster-rumors";
import { readRosterChanges, rosterChangesFile } from "./roster-changes-store";
import { TeamService } from "./team-service";
import { TransferHistory } from "./transfers-history";

export interface TransferPerson {
  name: string;
  /** 本機選手 ID（對得到時，可連到選手頁）。 */
  playerId: string | null;
}

/**
 * 未經證實的傳言：傳出 name 要從 team 加入這個位置。上季選手要去哪裡不列
 * （使用者 2026-11-06：只顯示換誰，否則很亂）。
 */
export interface TransferRumor {
  name: string;
  team: string;
  date: string;
  site: string;
}

/** 「去哪」檢視：上季選手的下一步（使用者 2026-11-06 加的整頁切換）。 */
export interface TransferOut {
  /** stay＝續約或合約 60 天後才到期；joined＝官方異動加入他隊；rumor＝傳言；left＝確定離隊、去向未知。 */
  kind: "stay" | "joined" | "rumor" | "left" | "unknown";
  /** joined／rumor 的隊伍（rumor 取最新一筆）。 */
  team: string | null;
  contractEnd: string | null;
  /** 去向傳言（新到舊）；self＝傳言是續留本隊（ADR-500）。 */
  rumors: Array<{ team: string; date: string; site: string; self: boolean }>;
}

export interface TransferRow {
  role: TransferRole;
  prev: TransferPerson | null;
  next: TransferPerson | null;
  status: TransferStatus;
  /** 沒有官方消息時的傳言（新到舊）；有官方消息時為空。 */
  rumors: TransferRumor[];
  /** 新賽季選手的合約到期日（YYYY-MM-DD，Leaguepedia Contracts）；查不到時為 null。 */
  contractEnd: string | null;
  /**
   * 合約到期、未宣布（使用者 2026-11-24）：新賽季還沒有人選、上季選手也沒確定離隊，而他在本隊的合約已到期
   * 或 60 天內到期（不算留隊的那種）；值是到期日。其他情況為 null。
   */
  expiredContract: string | null;
  /** 上季選手的去向（「去哪」檢視）。 */
  out: TransferOut;
  /**
   * 合約內離隊（ADR-495）：上季選手有離開此隊的官方異動、之後沒有再回到此隊（排除續約），
   * 而且此隊的合約到期日比離隊日晚 30 天以上。分不出是解約、合意解約或被買斷，只能說「合約未到期就離隊」。
   */
  released: { date: string; contractEnd: string } | null;
  /**
   * 新簽入選手原本所屬的戰隊（ADR-498）：名單異動中他最近一次離開的他隊；查不到時用本機比賽資料中他最近一場效力的隊伍。
   * name 是 Leaguepedia 或本機隊名，teamId 只有從本機比賽資料查到時才有。
   */
  from: { name: string; teamId: string | null } | null;
}

export interface TransferTeam {
  team: Team;
  rows: TransferRow[];
  /** 有任何異動（續約、換人、離隊）。 */
  changed: boolean;
}

export interface TransferBoard {
  competition: Competition;
  /** 上季所屬年份與分段（例如 2026 Rounds 3-4）。 */
  previous: { year: number; split: string | null };
  /** 歷年轉會期（ADR-500）：比對的下一季年份與分段；本季為 undefined（下一季還沒開打）。 */
  next?: { year: number; split: string | null };
  /** 歷年轉會期（本機比賽資料比對兩季陣容，dataMode historical）；本季為 false。 */
  historical: boolean;
  /** 異動起算日（此聯賽最後一場比賽的日期）。 */
  since: string;
  teams: TransferTeam[];
  /** 名單異動資料的取得時間；尚未同步時為 null。 */
  fetchedAt: string | null;
}

/** 世界賽資格賽、升降級賽等附屬賽段：不算「上季」的正式分段。 */
const isSideEvent = (stage: string | null) => !!stage && /regional|qualif|promotion/i.test(stage);

/** 轉會頁的聯賽（設定檔順序）。 */
/** 一隊可以有多人的位置（每人一列）。 */
const MULTI_ROLES: ReadonlySet<TransferRole> = new Set(["strategic", "staff"]);

export const TRANSFER_LEAGUES = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map(
  (c) => c.id,
);

export class TransfersService {
  private readonly esports: EsportsRepository;
  private readonly provenance: ProvenanceRepository;
  private readonly teamService: TeamService;
  private readonly db: Database.Database;
  private readonly history: TransferHistory;

  constructor(db: Database.Database) {
    this.db = db;
    this.esports = new EsportsRepository(db);
    this.provenance = new ProvenanceRepository(db);
    this.teamService = new TeamService(db);
    this.history = new TransferHistory(db, this.esports);
  }

  /** 可選的轉會期（上季年份，新到舊；第一個是本季），年份下拉選單用（ADR-500）。 */
  years(competitionId: string): number[] {
    return this.history.years(competitionId);
  }

  /**
   * year：上季年份；省略或為本季時回傳本季轉會期，過去的年份改用本機比賽資料比對兩季陣容（ADR-500）。
   * 結果快取（每個賽區約 1 秒，頁面的選手搜尋要算全部六個賽區）：資料庫寫入、名單異動檔或教練職稱檔更新、
   * 換日（合約到期判斷用今天）都會失效。回傳值唯讀使用。
   */
  board(competitionId: string, year?: number): TransferBoard | null {
    const mtime = (file: string) => {
      try {
        return statSync(file).mtimeMs;
      } catch {
        return 0;
      }
    };
    const key = [
      "transferBoard",
      competitionId,
      year ?? "",
      mtime(rosterChangesFile()),
      mtime(staffTitlesFile()),
      // 教練任期檔（上季主教練、職稱依它判斷）更新後要重算（使用者 2026-11-26：Tom 一直變回 Easyhoon）。
      mtime(path.join(process.cwd(), "data", "cache", "coach-tenures.json")),
      // 這個模組載入的時間：開發時改了程式（熱更新重新載入本模組），舊程式算出的看板不能再沿用。
      MODULE_TOKEN,
      new Date().toISOString().slice(0, 10),
    ].join("|");
    return memoByStamp(this.db, key, () => this.computeBoard(competitionId, year));
  }

  private computeBoard(competitionId: string, year?: number): TransferBoard | null {
    const competition = this.esports.competition(competitionId);
    if (!competition) return null;
    if (year !== undefined) {
      const years = this.years(competitionId);
      if (years.length > 0 && year !== years[0])
        return years.includes(year) ? this.history.board(competition, year) : null;
    }
    const all = this.esports
      .listSeries({ competitionIds: [competitionId] })
      .filter((s) => s.status === "completed" && !isSideEvent(s.stage));
    if (all.length === 0) return null;
    const last = all.reduce((a, b) => (b.scheduledAt > a.scheduledAt ? b : a));
    const since = last.scheduledAt.slice(0, 10);
    const data = readRosterChanges();
    const changes = (data?.changes ?? []).filter((c) => c.date > since);
    const rumors = (data?.rumors ?? []).filter((r) => r.date > since);
    const today = new Date().toISOString().slice(0, 10);
    // 「沒有消息但合約未到期＝留隊」只認 60 天後才到期的合約：休賽季前後到期的舊約（例如 11/16）不算留隊。
    const heldCutoff = new Date(Date.now() + 60 * 24 * 3_600_000).toISOString().slice(0, 10);
    const allContracts = data?.contracts ?? [];
    const contracts = allContracts.filter((c) => c.end > today);

    const group = this.teamService.teamsByLeague().find((g) => g.competitionId === competitionId);
    const teams = (group?.active ?? []).map(({ team }) => {
      const keys = new Set(
        [
          team.name,
          ...team.aliases,
          ...this.esports
            .teamExternalIds(team.id, "leaguepedia")
            .map((id) => id.replace(/^lp:team:/, "")),
        ].map(nameKey),
      );
      const own = changes.filter((c) => keys.has(nameKey(c.team)));
      const roster = nextRoster(own);
      // 休賽季才新加入、在本隊沒有離隊紀錄的人不是「上季」的人（續約是同一天離隊又加入，不排除，ADR-496）。
      const leftKeys = new Set(
        own.filter((c) => c.direction === "leave").map((c) => nameKey(displayName(c.player))),
      );
      const newcomers = new Set(
        own
          .filter((c) => c.direction === "join")
          .map((c) => nameKey(displayName(c.player)))
          .filter((k) => !leftKeys.has(k)),
      );
      const prev = this.previousLineup(team.id, competitionId, newcomers);
      // 建一列：p＝上季的人、n＝新賽季在這個位置的異動；quiet＝不附傳言（多人位置的傳言另外放一列）。
      const build = (
        role: TransferRole,
        p: TransferPerson | null,
        n: NextSlot | null,
        opts: { quiet?: boolean; skipNames?: ReadonlySet<string> } = {},
      ): TransferRow => {
        const status = slotStatus(p?.name ?? null, n, roster);
        // 傳言只補在還沒有官方人選的位置（沒有消息，或上季選手已確定離隊但還沒補人，ADR-500），
        // 而且只列「誰要加入這個位置」（同一人同隊只留最新一筆）；上季選手本人的傳言（續留或離開）在「去哪」檢視。
        const slotRumors: TransferRumor[] =
          (status !== "unknown" && status !== "left") || opts.quiet
            ? []
            : rumors
                .filter(
                  (r) =>
                    keys.has(nameKey(r.to)) &&
                    transferRole(r.role) === role &&
                    !(p && nameKey(displayName(r.player)) === nameKey(p.name)),
                )
                .filter((r) => !opts.skipNames?.has(nameKey(displayName(r.player))))
                .map((r) => ({
                  name: displayName(r.player),
                  team: r.from,
                  date: r.date,
                  site: r.site,
                }))
                .filter(
                  (r, i, all) => all.findIndex((x) => x.name === r.name && x.team === r.team) === i,
                );
        // 合約：同隊同人取最晚到期日。沒有異動也沒有傳言、但上季選手合約未到期時，視為留隊（顯示名字＋到期年）。
        const contractOf = (name: string) =>
          contracts
            .filter(
              (c) => keys.has(nameKey(c.team)) && nameKey(displayName(c.player)) === nameKey(name),
            )
            .reduce<string | null>((m, c) => (!m || c.end > m ? c.end : m), null);
        let next = n ? { name: displayName(n.player), playerId: this.playerId(n.player) } : null;
        let contractEnd = next ? contractOf(next.name) : null;
        // 新賽季已經在同隊別的位置（例如一般教練升任主教練）就不算留任原位置（ADR-496）。
        const elsewhere =
          !!p &&
          TRANSFER_ROLES.some(
            (r2) =>
              r2 !== role &&
              roster.slots[r2].some((x) => nameKey(displayName(x.player)) === nameKey(p.name)),
          );
        if (!next && status === "unknown" && slotRumors.length === 0 && p && !elsewhere) {
          const held = contractOf(p.name);
          if (held && held > heldCutoff) {
            next = p;
            contractEnd = held;
          }
        }
        // 合約內離隊：離隊日之後 30 天以上合約才到期，且沒有再加入同一隊（同一天離隊又加入＝續約）。
        const released = (() => {
          if (!p) return null;
          const me = nameKey(p.name);
          const mine = changes.filter(
            (c) => nameKey(displayName(c.player)) === me && keys.has(nameKey(c.team)),
          );
          const leave = mine
            .filter((c) => c.direction === "leave")
            .sort((a, b) => b.date.localeCompare(a.date))[0];
          if (!leave || mine.some((c) => c.direction === "join" && c.date >= leave.date))
            return null;
          const end = contractOf(p.name);
          if (!end) return null;
          const days = (Date.parse(end) - Date.parse(leave.date)) / 86_400_000;
          return days > 30 ? { date: leave.date, contractEnd: end } : null;
        })();
        // 合約到期、未宣布：同隊同人最晚的一筆合約（含已到期的）不晚於留隊門檻。
        const expiredContract = (() => {
          if (!p || next || status === "left" || elsewhere) return null;
          const me = nameKey(p.name);
          const end = allContracts
            .filter((c) => keys.has(nameKey(c.team)) && nameKey(displayName(c.player)) === me)
            .reduce<string | null>((m, c) => (!m || c.end > m ? c.end : m), null);
          return end && end <= heldCutoff ? end : null;
        })();
        return {
          role,
          prev: p,
          next,
          status,
          rumors: slotRumors,
          contractEnd,
          expiredContract,
          released,
          from: status === "new" && next ? this.fromTeam(next, keys, n?.date ?? null) : null,
          out: this.outOf(p, keys, { changes, rumors, n, contractOf, heldCutoff }),
        };
      };
      const allRows: TransferRow[] = [];
      for (const role of TRANSFER_ROLES) {
        const prevs = prev.get(role) ?? [];
        if (!MULTI_ROLES.has(role)) {
          allRows.push(build(role, prevs[0] ?? null, roster.slots[role][0] ?? null));
          continue;
        }
        // 多人位置（BP 教練、其他教練，使用者 2026-11-21：全部列出，ADR-498）：上季每人一列，新賽季同一人配同一列；
        // 沒配到的新人各一列；傳言另放一列（排除已確認加入的人），不在每一列重複。
        // 沒配到同一人的新人先補進空出來的列（使用者 2026-11-26：新教練要像選手一樣顯示成「換人」，
        // 不是多一格「— → 新人」）：上季的人確定離隊（Left）的列優先，其次是沒有消息、也沒有合約留隊的列；
        // 合約留隊（右邊仍是本人）的列不動。補不完的新人才各自另起一列。
        const slots = roster.slots[role];
        const matched = new Set<string>();
        const roleRows: TransferRow[] = [];
        const vacant: number[] = [];
        for (const p of prevs) {
          const n = slots.find((x) => nameKey(displayName(x.player)) === nameKey(p.name)) ?? null;
          if (n) matched.add(nameKey(displayName(n.player)));
          const row = build(role, p, n, { quiet: true });
          if (!row.next) vacant.push(roleRows.length);
          roleRows.push(row);
        }
        const newcomers = slots.filter((n) => !matched.has(nameKey(displayName(n.player))));
        vacant.sort(
          (a, b) =>
            Number(roleRows[b].status === "left") - Number(roleRows[a].status === "left") || a - b,
        );
        for (const i of vacant) {
          const n = newcomers.shift();
          if (!n) break;
          roleRows[i] = build(role, roleRows[i].prev, n, { quiet: true });
        }
        for (const n of newcomers) roleRows.push(build(role, null, n, { quiet: true }));
        allRows.push(...roleRows);
        const rumorRow = build(role, null, null, {
          skipNames: new Set(slots.map((x) => nameKey(displayName(x.player)))),
        });
        if (rumorRow.rumors.length > 0) allRows.push(rumorRow);
      }
      // BP 教練與其他教練只在上季或新賽季有人（或有傳言）時列出，免得卡片多出整排「–」（ADR-496）。
      const rows = allRows.filter(
        (r) =>
          (r.role !== "strategic" && r.role !== "staff") ||
          !!r.prev ||
          !!r.next ||
          r.rumors.length > 0,
      );
      return {
        team,
        rows,
        changed: rows.some((r) => r.status !== "unknown" || r.rumors.length > 0),
      };
    });
    const prevYear = Number(last.scheduledAt.slice(0, 4));
    return {
      competition,
      previous: { year: prevYear, split: splitOf(last.stage, last.competition.kind) },
      historical: false,
      since,
      // 有異動的隊伍排前面，其餘維持賽區頁的順序。
      teams: teams.sort((a, b) => Number(b.changed) - Number(a.changed)),
      fetchedAt: data?.fetchedAt ?? null,
    };
  }

  /**
   * 上季選手的去向：官方續約 ＞ 官方異動加入他隊 ＞ 傳言 ＞ 確定離隊（沒有回鍋）＞ 合約 60 天後才到期（留隊）＞ 沒有消息。
   * 合約在身仍可能被買斷轉隊，所以傳言排在合約之前（例如 Cuzz 合約到 2027，但傳出轉 DN SOOPers）。
   * 異動資料只涵蓋支援聯賽的隊伍，去其他聯賽的官方消息可能查不到（會落到傳言或 Left）。
   */
  private outOf(
    p: TransferPerson | null,
    keys: Set<string>,
    ctx: {
      changes: readonly RosterChange[];
      rumors: readonly RosterRumor[];
      n: { player: string } | null;
      contractOf: (name: string) => string | null;
      heldCutoff: string;
    },
  ): TransferOut {
    const none: TransferOut = { kind: "unknown", team: null, contractEnd: null, rumors: [] };
    if (!p) return none;
    const me = nameKey(p.name);
    const isMe = (player: string) => nameKey(displayName(player)) === me;
    const held = ctx.contractOf(p.name);
    if (ctx.n && isMe(ctx.n.player))
      return { kind: "stay", team: null, contractEnd: held, rumors: [] };
    const joined = ctx.changes
      .filter((c) => c.direction === "join" && isMe(c.player) && !keys.has(nameKey(c.team)))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (joined) return { kind: "joined", team: joined.team, contractEnd: null, rumors: [] };
    // 有官方離隊紀錄、之後沒有再加入同一隊（同一天離隊又加入＝續約）：確定離隊，即使合約還沒到期
    // （合約內離隊，ADR-495）。原本合約判斷排在前面，會把已離隊的人誤判為 Stays（例如 Daglas、Denathor）。
    const mine = ctx.changes.filter((c) => isMe(c.player) && keys.has(nameKey(c.team)));
    const lastLeave = mine
      .filter((c) => c.direction === "leave")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const left =
      !!lastLeave && !mine.some((c) => c.direction === "join" && c.date >= lastLeave.date);
    // 傳言（ADR-500 擴大）：原隊伍是本隊的去向傳言，加上兩種原本漏掉的——已確定離隊、以自由球員身分傳出的去向，
    // 以及續留本隊的傳言（self，例如續約談判中）。
    const rumors = ctx.rumors
      .filter(
        (r) =>
          isMe(r.player) &&
          (keys.has(nameKey(r.from)) || (left && (!r.from || /^free agent$/i.test(r.from)))),
      )
      .map((r) => ({ team: r.to, date: r.date, site: r.site, self: keys.has(nameKey(r.to)) }))
      .filter((r, i, all) => all.findIndex((x) => x.team === r.team) === i);
    // 已確定離隊時，續留的傳言已經過時，不列。
    const live = left ? rumors.filter((r) => !r.self) : rumors;
    if (live.length > 0)
      return { kind: "rumor", team: live[0].team, contractEnd: held, rumors: live };
    if (left) return { kind: "left", team: null, contractEnd: null, rumors: [] };
    if (held && held > ctx.heldCutoff)
      return { kind: "stay", team: null, contractEnd: held, rumors: [] };
    return none;
  }

  /** 該隊在此聯賽最近一個分段（同年份＋分段）每個位置出場最多的選手；教練取目前的名單。 */
  private previousLineup(
    teamId: string,
    competitionId: string,
    /** 休賽季新加入的人（比對鍵）：教練名單取的是今天，要排除他們才是上季的教練。 */
    newcomers: ReadonlySet<string> = new Set(),
  ) {
    const out = new Map<TransferRole, TransferPerson[]>();
    const series = this.esports
      .seriesOfTeam(teamId)
      .filter(
        (s) =>
          s.competitionId === competitionId && s.status === "completed" && !isSideEvent(s.stage),
      );
    if (series.length === 0) return out;
    const latest = series[0];
    const key = (s: (typeof series)[number]) =>
      `${s.scheduledAt.slice(0, 4)}|${splitOf(s.stage, s.competition.kind)}`;
    const ids = new Set(series.filter((s) => key(s) === key(latest)).map((s) => s.id));
    const gameIds = new Set(
      this.esports
        .teamGames(teamId)
        .filter((g) => ids.has(g.seriesId))
        .map((g) => g.id),
    );
    const counts = new Map<string, { role: TransferRole; name: string; id: string; n: number }>();
    for (const p of this.esports.teamParticipants(teamId)) {
      if (!gameIds.has(p.gameId)) continue;
      const k = `${p.role}|${p.player.id}`;
      const c = counts.get(k) ?? {
        role: p.role as TransferRole,
        name: p.player.handle,
        id: p.player.id,
        n: 0,
      };
      c.n += 1;
      counts.set(k, c);
    }
    for (const c of [...counts.values()].sort((a, b) => b.n - a.n))
      if (!out.has(c.role)) out.set(c.role, [{ name: c.name, playerId: c.id }]);
    // 教練名單是同步當天才建立（staff-sync），取今天的名單（ADR-366）；長期休假等已不在職的人由 staff-sync 依賽事登錄
    // 排除（ADR-499）。依職稱分成主教練、BP 教練、其他教練
    // （ADR-496）；沒有標主教練職稱的隊伍沿用舊規則，排序最前的教練當主教練，免得主教練那列空掉。
    // 上季的教練取上季最後一場比賽那天的名單與職稱（使用者 2026-11-26：T1 上季主教練是代理總教練 Tom，
    // 取今天的名單會因為他已離隊而抓成 Easyhoon）；職稱優先用那天的任期職稱，沒有才用職稱檔。
    const asOf = latest.scheduledAt.slice(0, 10);
    const current = effectiveStaffTitles();
    const titles = new Proxy(current, {
      get: (t, key: string) => {
        const playerId = key.slice(key.indexOf("|") + 1);
        return coachRoleOn(playerId, asOf) ?? t[key];
      },
    });
    // 教練名單從同步那天才有紀錄、離隊的人結束日是同步當天，所以收集上季最後一場到今天之間每週出現過的教練，
    // 再排除休賽季新加入的人與那天沒有在任何隊伍任教的人。
    const today = new Date().toISOString().slice(0, 10);
    const days: string[] = [];
    for (
      let d = new Date(`${asOf}T00:00:00Z`);
      d.toISOString().slice(0, 10) <= today;
      d.setUTCDate(d.getUTCDate() + 7)
    )
      days.push(d.toISOString().slice(0, 10));
    days.push(today);
    const seen = new Map<string, ReturnType<EsportsRepository["roster"]>[number]>();
    for (const day of days)
      for (const r of this.esports.roster(teamId, day))
        if (r.role === "coach" && !seen.has(r.playerId)) seen.set(r.playerId, r);
    const interim = (c: { playerId: string }) =>
      /interim/i.test(titles[staffTitleKey(teamId, c.playerId)] ?? "") ? 1 : 0;
    const coaches = [...seen.values()]
      .filter(
        (r) =>
          !newcomers.has(nameKey(r.player.handle)) &&
          (readCoachTenures() === null || coachRoleOn(r.playerId, asOf) !== null),
      )
      .sort(
        (a, b) =>
          coachRank(titles[staffTitleKey(teamId, a.playerId)]) -
            coachRank(titles[staffTitleKey(teamId, b.playerId)]) ||
          // 同時有總教練與代理總教練時，代理的才是實際帶隊的人（總教練休假，例如 T1 2026 的 kkOma／Tom）。
          interim(b) - interim(a),
      );
    const kind = (c: (typeof coaches)[number]) =>
      coachRole(titles[staffTitleKey(teamId, c.playerId)]);
    const person = (c: (typeof coaches)[number]) => ({
      name: c.player.handle,
      playerId: c.playerId,
    });
    const head = coaches.find((c) => kind(c) === "coach") ?? coaches[0];
    if (head) out.set("coach", [person(head)]);
    // BP 教練、其他教練全部列出（ADR-498）。
    const rest = coaches.filter((c) => c !== head);
    out.set("strategic", rest.filter((c) => kind(c) === "strategic").map(person));
    out.set("staff", rest.filter((c) => kind(c) !== "strategic").map(person));
    return out;
  }

  /** 新簽入選手原本所屬的戰隊（ADR-498）。 */
  private fromTeam(
    p: TransferPerson,
    keys: Set<string>,
    joinDate: string | null,
  ): { name: string; teamId: string | null } | null {
    const me = nameKey(p.name);
    const leave = (readRosterChanges()?.changes ?? [])
      .filter(
        (c) =>
          c.direction === "leave" &&
          nameKey(displayName(c.player)) === me &&
          !keys.has(nameKey(c.team)) &&
          (!joinDate || c.date <= joinDate),
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (leave) return { name: leave.team, teamId: null };
    if (!p.playerId) return null;
    const row = this.db
      .prepare(
        `SELECT t.id, t.name FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN team t ON t.id = gp.team_id
          WHERE gp.player_id = ? ORDER BY g.started_at DESC LIMIT 1`,
      )
      .get(p.playerId) as { id: string; name: string } | undefined;
    if (!row || keys.has(nameKey(row.name))) return null;
    return { name: row.name, teamId: row.id };
  }

  private playerId(page: string): string | null {
    return this.provenance.resolveExternalId("leaguepedia", "player", `lp:player:${page}`);
  }
}

export function getTransfersService(): TransfersService {
  return new TransfersService(getDatabase());
}

/**
 * 隊名（含別名）→ 隊伍代碼（例如 Nongshim RedForce → NS）。轉會卡去向欄的長隊名縮到最小字級仍放不下時，
 * 改顯示代碼（使用者 2026-11-12：Nongshim RedForce 放不下）。
 */
export function teamCodesByName(db: Database.Database = getDatabase()): Record<string, string> {
  const out: Record<string, string> = {};
  const rows = db
    .prepare("SELECT name, code, aliases_json FROM team WHERE code IS NOT NULL AND code <> ''")
    .all() as Array<{
    name: string;
    code: string;
    aliases_json: string | null;
  }>;
  for (const r of rows) {
    out[r.name] = r.code;
    try {
      for (const a of JSON.parse(r.aliases_json ?? "[]") as string[]) out[a] ??= r.code;
    } catch {
      // 別名格式錯誤時只用正式名稱。
    }
  }
  return out;
}

/**
 * 隊名（含別名）→ 本機隊伍 ID（轉會卡去向欄在隊名前放隊伍 Logo 用，ADR-495）。
 */
export function teamIdsByName(db: Database.Database = getDatabase()): Record<string, string> {
  const out: Record<string, string> = {};
  const rows = db.prepare("SELECT id, name, aliases_json FROM team").all() as Array<{
    id: string;
    name: string;
    aliases_json: string | null;
  }>;
  for (const r of rows) {
    out[r.name] ??= r.id;
    try {
      for (const a of JSON.parse(r.aliases_json ?? "[]") as string[]) out[a] ??= r.id;
    } catch {
      // 別名格式錯誤時只用正式名稱。
    }
  }
  return out;
}
