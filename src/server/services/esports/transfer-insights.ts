/**
 * 轉會頁的附加資訊（ADR-512 階段 3）：把轉會評分（transfer-score）與轉會消息（transfer-news）
 * 對到轉會看板的每個位置，產生選手懸停卡、隊伍轉會評分明細、分類篩選標記與賽區消息清單。
 * 只組資料，不碰 UI；全部可序列化，直接傳給用戶端元件。
 */
import {
  matchEntities,
  type EntityKey,
  type TransferNewsItem,
  type TransferNewsStatus,
} from "@/lib/esports/transfer-news";
import type { TransferRole } from "@/lib/esports/transfers";
import { entityDict, readTransferNews } from "./transfer-news-service";
import {
  transferScores,
  type PlayerTransferScore,
  type Segment,
  type TransferScoreBoard,
} from "./transfer-score";
import { memoByStamp } from "@/server/db/change-stamp";
import { pomTallies } from "./match-mvps";
import { ageOn, playerBirthdates } from "./player-birthdates";
import { newcomerProfile } from "./newcomer-profiles";
import { monthsBetween, playerDebuts } from "./player-debuts";
import { expandTeamNames, readResults } from "./tournament-results";
import { teamNameKey } from "@/lib/esports/placements";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { championImageUrl } from "@/lib/catalog/images";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { playerPhotoSrc, teamLogoSrc } from "@/server/services/media/media-service";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import {
  teamCodesByName,
  teamIdsByName,
  type TransferBoard,
  type TransferPerson,
  type TransferRow,
} from "./transfers-service";
import { coachCareers, coachTenureKey } from "./coach-careers";
import { latestCoachScore } from "./coach-score";

const CORE: TransferRole[] = ["top", "jungle", "mid", "bot", "support"];
export const INTL_NAMES: Record<string, string> = {
  worlds: "Worlds",
  msi: "MSI",
  "first-stand": "First Stand",
};

export interface TransferNewsLite {
  id: string;
  status: TransferNewsStatus;
  title: string;
  /** 本站組的標題的英文版（Leaguepedia 官方異動）；原文消息沒有。 */
  titleEn?: string;
  url: string;
  at: string;
  sourceName: string;
  lang: "zh" | "en";
}

export interface TransferPlayerCard {
  name: string;
  playerId: string | null;
  role: TransferRole;
  /** 上季所屬聯賽（評分換算用），查不到為 null。 */
  league: string | null;
  team: string | null;
  games: number;
  /** 選手評分＋成就（戰隊評分與轉會評分加總用）；沒有評分資料為 null。 */
  score: number | null;
  /** 選手評分（0～100，只看當年表現與戰績）。 */
  base: number | null;
  /** 同位置名次（全部支援賽區、出賽 20 局以上）。 */
  roleRank: { rank: number; of: number } | null;
  /** 成就加分（近三屆國際賽，以屆折舊）。 */
  intl: number;
  /** 上季那一年的 POM 次數（Leaguepedia，npm run sync:poms）；沒有資料為 0。 */
  pom: number;
  segments: Partial<Record<Segment, number>>;
  /** 國際賽資歷（有加分的前幾筆），例如「2026 Worlds 2nd +4」。 */
  honors: Array<{
    /** 完整說明（懸停與鍵值用），例如「2026 MSI 1 +6」。 */
    label: string;
    event: string;
    logo: string | null;
    year: string;
    place: string | null;
    points: number;
  }>;
  contractEnd: string | null;
  /** 提到這位選手的消息（新到舊，最多 6 則）。 */
  news: TransferNewsLite[];
  /** 在這一列的狀態（懸停卡右上的標籤）。 */
  status: PersonStatus;
  /** 新加入的人原本的隊伍。 */
  from: TeamRef | null;
  /** 離隊的人官方加入的隊伍。 */
  to: TeamRef | null;
  /** 在這支隊伍連續效力的期間（依出賽紀錄，資料自 2015 年）；教練或沒有出賽紀錄為 null。 */
  tenure: { from: string; to: string; months: number; open: boolean; capped: boolean } | null;
}

export interface TeamRef {
  name: string;
  code: string | null;
  logo: string | null;
}

/**
 * maybe（可能轉會）：人還在名單上（續留或合約中），但有去其他隊的傳言或消息。
 * rumor：傳出要加入這一隊、未經官方證實。
 */
export type PersonStatus =
  "new" | "renewed" | "stay" | "maybe" | "rumor" | "left" | "expired" | "pending";

/** 陣容對照裡的一個人（今年或明年的某個位置）。 */
export interface RosterMember {
  role: TransferRole;
  name: string | null;
  playerId: string | null;
  photo: string | null;
  /** 明年陣容用：new／renewed／stay／maybe／rumor（傳言人選，未經官方證實）；今年陣容為 null。 */
  status: PersonStatus | null;
  rating: number | null;
  /** 同位置名次（全部支援賽區、出賽 20 局以上）。 */
  roleRank: { rank: number; of: number } | null;
  intl: number;
  /** 今年出賽用過幾隻英雄、KDA、POM 次數、最常用的三隻英雄。 */
  pool: number;
  kda: number | null;
  pom: number;
  champions: Array<{ name: string; src: string }>;
  age: number | null;
  /**
   * 職業年資（月）：一級賽事出道日（Leaguepedia，npm run sync:debuts）算到今天；沒有出道日資料時退回本機最早一場出賽
   * （資料自 2015 年，capped＝實際可能更早）；都沒有為 null。
   */
  careerMonths: number | null;
  careerCapped: boolean;
  /** 主教練才有：近兩年（今年＋去年）帶隊勝率、局數與生涯最好的三項成績（使用者 2026-11-25；沒有任期資料時為這隊今年的戰績與名次）。 */
  /** rank：上述勝率在這個賽區主教練裡排第幾（勝率相同同名次）。 */
  coach?: {
    rate: number | null;
    games: number;
    /** 教練評分（coach-score，使用者 2026-11-26：主教練欄改放分數）與成就加分；沒有執教紀錄時為 null。 */
    /** year：分數是哪一年的（近兩年沒執教時往回找，UI 在分數旁標年份）。 */
    score: { base: number; intl: number; year: number; stale: boolean } | null;
    /** 今年最近三項賽事成績：賽事代碼、名次與賽事 Logo（使用者 2026-11-24：Logo＋文字）。 */
    results: Array<{ event: string; place: string; logo: string | null }>;
    rank?: { rank: number; of: number };
  };
}

/** 懸停隊伍時的陣容對照：今年（上季）與明年（新賽季）五個核心位置。 */
/** 教練成績用的短賽事代號（同排行頁欄位標題）。 */
const SHORT_EVENT: Record<string, string> = { worlds: "WLD", "first-stand": "FST" };

export interface TransferRosterCard {
  team: TeamRef;
  /** 這個賽區今年各隊戰隊評分的平均（點圖上的基準線，使用者 2026-11-24 由中位數改成平均）；隊伍不足時為 null。 */
  rosterAvg: number | null;
  /** 賽區代碼（名次文字用，例如「LCK」）。 */
  leagueCode: string;
  /** 賽區 Logo（名次前面用 Logo 取代文字，AGENTS 第 9 條）；查不到時退回 leagueCode 文字。 */
  leagueLogo: string | null;
  /**
   * 賽區各隊的戰隊評分（點圖用，使用者 2026-11-24 選「點圖＋名次」）：prev＝今年；
   * next＝明年，陣容還沒補齊的隊伍沿用今年的分數當比較對象。
   */
  field: Array<{ teamId: string; code: string; prev: number | null; next: number | null }>;
  prevYear: number;
  nextYear: number;
  prev: RosterMember[];
  next: RosterMember[];
}

/** 一個位置的懸停卡：這一列的隊伍與位置，以及這個位置相關的人（新賽季人選在前，離隊的在後）。 */
export interface TransferRowCard {
  team: TeamRef;
  role: TransferRole;
  league: string;
  /** 賽區 Logo（標題右側，使用者 2026-11-24：用 Logo 取代「LCK」文字）。 */
  leagueLogo: string | null;
  entries: TransferPlayerCard[];
}

/** 篩選分類（UI 上的 chip）。 */
/** expired＝合約到期、未宣布（使用者 2026-11-24 從 pending 分出來）。 */
export type TransferCategory = "new" | "stay" | "expired" | "pending" | "rumor" | "maybe" | "left";

export interface TeamTransferScore {
  total: number;
  lines: Array<{
    role: TransferRole;
    prev: string | null;
    prevScore: number | null;
    next: string | null;
    nextScore: number | null;
    delta: number;
    /** unscored：有一方沒有評分資料（今年沒出賽、新秀或沒收錄的聯賽），不計分。 */
    kind: "change" | "renewed" | "stay" | "unscored";
  }>;
  /** 留隊人數兩兩一組各 1 分。 */
  pairBonus: number;
  /** 戰隊評分：五個核心位置的（選手評分＋成就）加總；有位置沒人或沒評分時為 null。 */
  rosterPrev: number | null;
  rosterNext: number | null;
  /** 還沒宣布人選的核心位置（不計分）。 */
  pending: TransferRole[];
}

/**
 * 自由球員（FA）：上季核心位置選手、還沒有新隊伍。
 * - fa：已確定離開原隊（官方離隊，或位置已由別人補上），沒有官方加入他隊。
 * - pending：還沒有任何官方消息、合約也沒有延到下季之後（到期或查不到），去留未定。
 */
export interface FreeAgent {
  key: string;
  kind: "fa" | "pending";
  name: string;
  playerId: string | null;
  role: TransferRole;
  league: string;
  teamId: string;
  teamName: string;
  score: number | null;
  /** 傳出的去向（Leaguepedia 傳言）。 */
  rumorTeams: string[];
  /** 消息提到他的傳聞則數。 */
  rumorNews: number;
  card: TransferPlayerCard | null;
}

export interface TransferInsights {
  /** 鍵：`${隊伍ID}|${列序}|prev` 或 `|next`（列序＝TransferTeam.rows 的索引）。 */
  cards: Record<string, TransferPlayerCard>;
  /** 鍵：`${隊伍ID}|${列序}`。 */
  rowCards: Record<string, TransferRowCard>;
  /** 鍵：隊伍 ID。 */
  rosterCards: Record<string, TransferRosterCard>;
  /** 鍵：`${隊伍ID}|${列序}`。 */
  categories: Record<string, TransferCategory[]>;
  teams: Record<string, TeamTransferScore>;
  /** 提到這個賽區隊伍的消息（新到舊）。 */
  news: TransferNewsLite[];
  newsFetchedAt: string | null;
  newsSources: Array<{ source: string; ok: boolean; at: string | null; error?: string }>;
  /** 依位置（上→輔）再依評分高到低。 */
  freeAgents: FreeAgent[];
}

const lite = (i: TransferNewsItem): TransferNewsLite => ({
  id: i.id,
  status: i.status,
  title: i.title,
  ...(i.titleEn ? { titleEn: i.titleEn } : {}),
  url: i.url,
  at: i.at,
  sourceName: i.sourceName,
  lang: i.lang,
});

const round1 = (n: number) => Math.round(n * 10) / 10;

export function transferInsights(board: TransferBoard): TransferInsights {
  const league = board.competition.id;
  const scores = transferScores(board.previous.year);
  const byHandle = new Map<string, PlayerTransferScore>();
  for (const p of scores.players.values()) byHandle.set(p.handle.toLowerCase(), p);
  const find = (p: TransferPerson | null) =>
    !p
      ? undefined
      : ((p.playerId ? scores.players.get(p.playerId) : undefined) ??
        byHandle.get(p.name.toLowerCase()));

  const file = board.historical ? null : readTransferNews();
  const items = file?.items ?? [];
  /** 標題直接提到這位選手的消息（內文順帶提到的不算，避免卡片塞滿無關的討論）。 */
  const newsOf = (id: string | null | undefined, name?: string) =>
    id
      ? items
          .filter(
            (i) =>
              i.players.includes(id) &&
              (!name || i.title.toLowerCase().includes(name.toLowerCase())),
          )
          .slice(0, 6)
          .map(lite)
      : [];

  const codes = teamCodesByName();
  const ids = teamIdsByName();
  const refOf = (name: string | null | undefined, id?: string | null): TeamRef | null => {
    if (!name) return null;
    const teamId = id ?? ids[name] ?? null;
    return { name, code: codes[name] ?? null, logo: teamId ? teamLogoSrc(teamId) : null };
  };
  const spans = playerSpans();
  /**
   * 傳出要去其他隊（使用者 2026-11-24 放寬：一則就算）：傳聞消息的「標題」同時提到這位選手和本隊以外的隊伍。
   * 先前要求兩則消息，Ruler 傳 JDG 這類只有一則的抓不到。只看標題是因為內文常順帶提到一長串隊伍；
   * 拿他當比喻的標題（「下一個 Keria」「Keria 的接班人」）不算。
   */
  const teamDict = teamEntityDict();
  const rumoredAway = (id: string | null | undefined, name: string, ownTeamId: string) =>
    !!id &&
    items.some(
      (i) =>
        i.status === "rumor" &&
        i.players.includes(id) &&
        mentionsAsSubject(i.title, name) &&
        matchEntities(i.title, teamDict).teams.some((t) => t !== ownTeamId) &&
        // 傳聞之後又有提到他的官方消息（例如續約公告）：這則傳聞已經過時（DK 的 Smash 傳 KT 之後官方續約）。
        !items.some(
          (o) =>
            (o.status === "official" || o.status === "confirmed") &&
            o.at >= i.at &&
            o.players.includes(id) &&
            o.title.toLowerCase().includes(name.toLowerCase()),
        ),
    );

  const yearStats = playerYearStats(board.previous.year);
  const birthdates = playerBirthdates();
  const debuts = playerDebuts();
  const records = teamYearRecords(board.previous.year);
  const results = readResults();
  const competitionCode = (id: string) =>
    SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id.toUpperCase();
  /** 這支隊伍今年的名次（新到舊，最多 3 項），例如「Worlds #2」。 */
  const careers = coachCareers();
  const teamResults = (team: { name: string; aliases: string[] }) => {
    const keys = new Set(expandTeamNames([team.name, ...team.aliases], results.renames));
    return results.rows
      .filter(
        (r) =>
          r.decisive &&
          r.dateStart.startsWith(String(board.previous.year)) &&
          [r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((x) =>
            keys.has(teamNameKey(x)),
          ),
      )
      .sort((a, b) => b.dateStart.localeCompare(a.dateStart))
      .slice(0, 3)
      .map((r) => ({
        event: competitionCode(r.competitionId),
        place: `#${r.place}`,
        logo: competitionLogoSrc(r.competitionId),
      }));
  };
  const today = new Date().toISOString().slice(0, 10);
  const member = (
    role: TransferRole,
    person: { name: string; playerId: string | null } | null,
    status: PersonStatus | null,
  ): RosterMember => {
    const sc = person ? find(person) : undefined;
    // 沒有 Leaguepedia 代號的人（比賽資料來自 Oracle's Elixir 的老選手或教練，例如回鍋 T1 的 Roach）用名字比對本站選手；
    // 原本只有傳聞人選有這一步，官方確定後就查不到照片（使用者 2026-11-24：Roach 的照片又不見了）。
    const pid =
      person?.playerId ??
      sc?.playerId ??
      (person ? idByName.get(person.name.toLowerCase()) : undefined) ??
      null;
    // 本站沒有紀錄的新人：用 sync:newcomers 從 Leaguepedia 補的照片與生日（使用者 2026-11-26）。
    const nc = !pid && person ? newcomerProfile(person.name) : null;
    const st = pid ? yearStats.get(pid) : undefined;
    // 教練的資歷改算執教年資（第一次擔任教練起，教練任期資料；使用者 2026-11-26：教練沒變但 Exp 是「–」）。
    const coachSince = role === "coach" && pid ? (careers.get(pid)?.since ?? undefined) : undefined;
    const debut = coachSince ?? (pid ? debuts[pid] : undefined);
    const first = debut ?? (pid && role !== "coach" ? spans.get(pid)?.[0]?.first : undefined);
    const careerMonths = first ? monthsBetween(first.slice(0, 10), today) : null;
    return {
      role,
      name: person?.name ?? null,
      playerId: pid,
      photo: pid ? playerPhotoSrc(pid) : nc?.photoId ? playerPhotoSrc(nc.photoId) : null,
      status,
      rating: sc ? round1(sc.base) : null,
      roleRank: sc?.roleRank ?? null,
      intl: sc?.intl ?? 0,
      pool: st?.pool ?? 0,
      kda: st?.kda ?? null,
      pom: (pid ? pomTallies().get(pid)?.byYear[String(board.previous.year)] : undefined) ?? 0,
      champions: st?.top ?? [],
      age:
        pid && birthdates[pid]
          ? ageOn(birthdates[pid], today)
          : nc?.birthdate
            ? ageOn(nc.birthdate, today)
            : null,
      careerMonths,
      careerCapped: !debut && !!first && Number(first.slice(0, 4)) <= DATA_FROM_YEAR,
    };
  };
  /** 名稱 → 選手代號（不重名的才算），傳言人選（例如傳聞中的新教練）用來找照片與年齡。 */
  const idByName = handleIndex();
  const rosterCards: TransferInsights["rosterCards"] = {};
  const rowCards: TransferInsights["rowCards"] = {};
  const cards: TransferInsights["cards"] = {};
  const categories: TransferInsights["categories"] = {};
  const teams: TransferInsights["teams"] = {};
  const teamIds = new Set<string>();
  const freeAgents: FreeAgent[] = [];

  for (const t of board.teams) {
    teamIds.add(t.team.id);
    const lines: TeamTransferScore["lines"] = [];
    const pending: TransferRole[] = [];
    let staying = 0;
    for (const [i, r] of t.rows.entries()) {
      // 同一隊可能有多個 staff 列，用列序當鍵。
      const key = `${t.team.id}|${i}`;
      const prevScore = find(r.prev);
      const nextScore = find(r.next);
      const samePerson = !!r.prev && !!r.next && r.prev.name === r.next.name;
      const maybe =
        samePerson &&
        // Leaguepedia 的離隊傳言在官方續約後就不算（多半是續約前的舊傳言，例如 DK 的 Smash）；
        // 消息標題明確提到去向的仍然算（例如續約後又傳出轉隊的 Zest）。
        ((r.status !== "renewed" && r.out.rumors.some((x) => !x.self)) ||
          rumoredAway(r.next!.playerId ?? nextScore?.playerId, r.next!.name, t.team.id));
      const extra = (person: TransferPerson, side: "prev" | "next", sc?: PlayerTransferScore) => {
        const pid = person.playerId ?? sc?.playerId ?? null;
        const left = side === "prev" && !samePerson;
        const kept: PersonStatus = maybe ? "maybe" : r.status === "renewed" ? "renewed" : "stay";
        const status: PersonStatus =
          side === "next"
            ? r.status === "new"
              ? "new"
              : kept
            : samePerson
              ? kept
              : r.status === "left" || !!r.next
                ? "left"
                : r.expiredContract
                  ? "expired"
                  : "pending";
        return {
          status,
          from: side === "next" && r.status === "new" ? refOf(r.from?.name, r.from?.teamId) : null,
          to: left && r.out.kind === "joined" ? refOf(r.out.team) : null,
          tenure: pid ? tenureOf(spans.get(pid), t.team.id, debuts[pid], today) : null,
        };
      };
      if (r.prev)
        cards[`${key}|prev`] = {
          ...card(r.prev, r, prevScore, league, scores, newsOf),
          ...extra(r.prev, "prev", prevScore),
        };
      if (r.next)
        cards[`${key}|next`] = {
          ...card(r.next, r, nextScore, league, scores, newsOf),
          ...extra(r.next, "next", nextScore),
        };
      // 懸停卡：新賽季人選（沒有官方人選時列傳言人選）在前，離隊或未定的上季選手在後。
      const entries: TransferPlayerCard[] = [];
      if (r.next) entries.push(cards[`${key}|next`]);
      else
        for (const x of r.rumors.slice(0, 3))
          entries.push({
            ...blankCard(x.name, r.role),
            from: refOf(x.team),
            news: items
              .filter((i) => i.title.toLowerCase().includes(x.name.toLowerCase()))
              .slice(0, 3)
              .map(lite),
          });
      if (r.prev && !samePerson) entries.push(cards[`${key}|prev`]);
      rowCards[key] = {
        team: refOf(t.team.name, t.team.id)!,
        role: r.role,
        league,
        leagueLogo: competitionLogoSrc(league),
        entries,
      };
      categories[key] = [
        ...categorize(r, (id) => newsOf(id).some((x) => x.status === "rumor")),
        ...(maybe ? (["maybe"] as const) : []),
      ];
      const fa = CORE.includes(r.role) && r.prev ? freeAgentKind(r) : null;
      if (fa && r.prev) {
        const c = cards[`${key}|prev`] ?? null;
        freeAgents.push({
          key: `${key}|prev`,
          kind: fa,
          name: r.prev.name,
          playerId: c?.playerId ?? r.prev.playerId,
          role: r.role,
          league,
          teamId: t.team.id,
          teamName: t.team.name,
          score: c?.score ?? null,
          rumorTeams: r.out.rumors.filter((x) => !x.self).map((x) => x.team),
          rumorNews: c?.news.filter((x) => x.status === "rumor").length ?? 0,
          card: c,
        });
      }

      if (!CORE.includes(r.role)) continue;
      const ps = prevScore ? round1(prevScore.score) : null;
      const ns = nextScore ? round1(nextScore.score) : null;
      if (!r.next) {
        pending.push(r.role);
        continue;
      }
      const same = !!r.prev && r.status !== "new";
      if (same) {
        staying++;
        const renewed = r.status === "renewed";
        lines.push({
          role: r.role,
          prev: r.prev!.name,
          prevScore: ps,
          next: r.next.name,
          nextScore: ns,
          delta: renewed ? 2 : 1,
          kind: renewed ? "renewed" : "stay",
        });
      } else {
        lines.push({
          role: r.role,
          prev: r.prev?.name ?? null,
          prevScore: ps,
          next: r.next.name,
          nextScore: ns,
          // 有一方沒有評分（今年沒出賽、新秀、沒收錄的聯賽）：以 0 計會讓分數大跌，改成不計分並標示。
          delta: ps === null && r.prev ? 0 : ns === null ? 0 : round1(ns - (ps ?? 0)),
          kind: (ps === null && r.prev) || ns === null ? "unscored" : "change",
        });
      }
    }
    const core = t.rows.filter((r) => CORE.includes(r.role));
    // 主教練資料（使用者 2026-11-25／26）：勝率是近兩年（今年＋去年，跨隊合計），成績是生涯最好的三項
    // （coach-careers，Leaguepedia 教練任期）；今年那排沒有任期資料時退回這隊今年的戰績與成績。
    // 明年那排的主教練也附上同樣的資料，上下兩排一致。
    const coachInfo = (personId: string | null, name: string | null, thisTeamFallback: boolean) => {
      // 任期檔的索引：本站選手 ID、名字對到的 Leaguepedia 選手、名字索引依序試（使用者 2026-11-26，coachTenureKey）。
      const playerId = coachTenureKey(personId, name);
      const cc = playerId ? careers.get(playerId) : undefined;
      // 近兩年沒帶隊（例如休息後回鍋的 Roach）改用生涯勝率（使用者 2026-11-26：沒有勝率和名次）。
      // 轉會頁看的是聯賽陣容，勝率只算國內聯賽（使用者 2026-11-26：各頁面依內容分國內／國際）。
      const recent =
        cc && cc.domesticRecent.games > 0
          ? cc.domesticRecent
          : cc && cc.domestic.games > 0
            ? cc.domestic
            : null;
      const fallback = thisTeamFallback && rec && rec.games > 0;
      // 最近一個有分數的年份（最多回看 4 年；休息後回鍋的教練用他上次執教那年，UI 標年份）。
      const cs = playerId ? latestCoachScore(playerId, board.previous.year) : null;
      return {
        score: cs
          ? {
              base: cs.base,
              intl: cs.intl,
              year: cs.year,
              stale: cs.year < board.previous.year - 1,
            }
          : null,
        rate: recent ? recent.rate : fallback ? rec!.wins / rec!.games : null,
        games: recent ? recent.games : fallback ? rec!.games : 0,
        results:
          cc && cc.best.length > 0
            ? cc.best.map((b) => ({
                // 短代號（使用者 2026-11-25：教練欄窄，「'24 Worlds」被截成「'24 W…」）。
                event: `'${String(b.year).slice(2)} ${SHORT_EVENT[b.competitionId] ?? competitionCode(b.competitionId)}`,
                place: b.place.startsWith("#") ? b.place : `#${b.place}`,
                logo: competitionLogoSrc(b.competitionId),
              }))
            : thisTeamFallback
              ? teamResults(t.team)
              : [],
      };
    };
    // 主教練（第六格）：今年那排附帶隊勝率與名次，明年那排是新賽季的主教練。
    const headCoach = t.rows.find((r) => r.role === "coach") ?? null;
    const rec = records.get(t.team.id);
    rosterCards[t.team.id] = {
      team: refOf(t.team.name, t.team.id)!,
      rosterAvg: null,
      leagueCode: competitionCode(league),
      leagueLogo: competitionLogoSrc(league),
      field: [],
      prevYear: board.previous.year,
      nextYear: board.next?.year ?? board.previous.year + 1,
      prev: [
        ...core.map((r) => member(r.role, r.prev, null)),
        ...(headCoach
          ? [
              {
                ...member("coach", headCoach.prev, null),
                // 主教練（使用者 2026-11-25）：勝率改近兩年（今年＋去年，跨隊合計），成績改生涯最好的三項
                // （coach-careers，Leaguepedia 教練任期）；沒有任期資料時退回這隊今年的戰績與成績。
                coach: coachInfo(
                  headCoach.prev?.playerId ?? null,
                  headCoach.prev?.name ?? null,
                  true,
                ),
              },
            ]
          : []),
      ],
      next: core.map((r) => {
        if (r.next) {
          const same = r.prev?.name === r.next.name;
          const st: PersonStatus =
            r.status === "new" || !same
              ? "new"
              : categories[`${t.team.id}|${t.rows.indexOf(r)}`]?.includes("maybe")
                ? "maybe"
                : r.status === "renewed"
                  ? "renewed"
                  : "stay";
          return member(r.role, r.next, st);
        }
        // 沒有官方人選：列最新的傳言人選（未經證實），沒有就留空。
        const rumor = r.rumors[0];
        return member(
          r.role,
          rumor
            ? {
                name: rumor.name,
                playerId:
                  byHandle.get(rumor.name.toLowerCase())?.playerId ??
                  idByName.get(rumor.name.toLowerCase()) ??
                  null,
              }
            : null,
          rumor ? "rumor" : null,
        );
      }),
    };
    if (headCoach) {
      const same = headCoach.prev?.name === headCoach.next?.name;
      const rumor = headCoach.rumors[0];
      const nextCoach = headCoach.next
        ? member(
            "coach",
            // 續任的教練：新賽季那筆常沒有選手代號，沿用上季那筆的（照片、年齡才查得到）。
            {
              name: headCoach.next.name,
              playerId:
                headCoach.next.playerId ?? (same ? (headCoach.prev?.playerId ?? null) : null),
            },
            headCoach.status === "new" || !same
              ? "new"
              : headCoach.status === "renewed"
                ? "renewed"
                : "stay",
          )
        : member(
            "coach",
            rumor
              ? { name: rumor.name, playerId: idByName.get(rumor.name.toLowerCase()) ?? null }
              : null,
            rumor ? "rumor" : null,
          );
      rosterCards[t.team.id].next.push({
        ...nextCoach,
        coach: nextCoach.name ? coachInfo(nextCoach.playerId, nextCoach.name, false) : undefined,
      });
    }
    const pairBonus = staying > 1 ? (staying * (staying - 1)) / 2 : 0;
    const roster = (side: "prev" | "next") => {
      const vals = t.rows
        .filter((r) => CORE.includes(r.role))
        .map((r) => find(side === "prev" ? r.prev : r.next)?.score ?? null);
      return vals.length === 5 && vals.every((v) => v !== null)
        ? round1(vals.reduce<number>((a, v) => a + (v ?? 0), 0))
        : null;
    };
    teams[t.team.id] = {
      total: round1(lines.reduce((a, l) => a + l.delta, 0) + pairBonus),
      lines,
      pairBonus,
      pending,
      rosterPrev: roster("prev"),
      rosterNext: roster("next"),
    };
  }

  // 賽區今年的戰隊評分平均：陣容對照點圖的基準線。
  const prevRosters = Object.values(teams)
    .map((x) => x.rosterPrev)
    .filter((v): v is number => v !== null);
  const rosterAvg =
    prevRosters.length < 3
      ? null
      : round1(prevRosters.reduce((sum, v) => sum + v, 0) / prevRosters.length);
  const field = board.teams.map((t) => ({
    teamId: t.team.id,
    code: rosterCards[t.team.id]?.team.code ?? t.team.name,
    prev: teams[t.team.id]?.rosterPrev ?? null,
    next: teams[t.team.id]?.rosterNext ?? teams[t.team.id]?.rosterPrev ?? null,
  }));
  for (const c of Object.values(rosterCards)) {
    c.rosterAvg = rosterAvg;
    c.field = field;
  }
  // 主教練名次（使用者 2026-11-24：Win% 下方補教練排第幾）：賽區內近兩年帶隊勝率由高到低（使用者 2026-11-25 改近兩年）。
  // 2026-11-26 改依教練評分排（使用者：主教練欄改放分數）。
  const coaches = Object.values(rosterCards)
    .map((c) => c.prev.find((m) => m.coach)?.coach)
    .filter((c): c is NonNullable<RosterMember["coach"]> => c?.score != null);
  for (const c of coaches)
    c.rank = {
      rank: coaches.filter((o) => o.score!.base > c.score!.base).length + 1,
      of: coaches.length,
    };
  // 明年那排的主教練也排名次（同樣依勝率，和明年各隊主教練比）。
  const nextCoaches = Object.values(rosterCards)
    .map((c) => c.next.find((m) => m.role === "coach")?.coach)
    .filter((c): c is NonNullable<RosterMember["coach"]> => c?.score != null);
  for (const c of nextCoaches)
    c.rank = {
      rank: nextCoaches.filter((o) => o.score!.base > c.score!.base).length + 1,
      of: nextCoaches.length,
    };

  const news = items.filter((i) => i.teams.some((id) => teamIds.has(id))).map(lite);
  return {
    freeAgents: sortFreeAgents(freeAgents),
    cards,
    rowCards,
    rosterCards,
    categories,
    teams,
    news,
    newsFetchedAt: file?.fetchedAt ?? null,
    newsSources: Object.entries(file?.sources ?? {}).map(([source, s]) => ({
      source,
      ok: !!s?.ok,
      at: s?.at ?? null,
      ...(s?.error ? { error: s.error } : {}),
    })),
  };
}

function card(
  person: TransferPerson,
  r: TransferRow,
  s: PlayerTransferScore | undefined,
  league: string,
  scores: TransferScoreBoard,
  newsOf: (id: string | null | undefined, name?: string) => TransferNewsLite[],
): Omit<TransferPlayerCard, "status" | "from" | "to" | "tenure"> {
  const id = person.playerId ?? s?.playerId ?? null;
  return {
    name: person.name,
    playerId: id,
    role: r.role,
    league: s?.league ?? null,
    team: s?.team?.name ?? null,
    games: s?.games ?? 0,
    score: s ? round1(s.score) : null,
    base: s ? round1(s.base) : null,
    roleRank: s?.roleRank ?? null,
    intl: s?.intl ?? 0,
    pom: (id ? pomTallies().get(id)?.byYear[String(scores.year)] : undefined) ?? 0,
    segments: Object.fromEntries(
      Object.entries(s?.segments ?? {}).map(([k, v]) => [k, Math.round(v)]),
    ),
    honors: (s?.intlEvents ?? [])
      .filter((e) => e.points * e.weight >= 1)
      .slice(0, 3)
      .map((e) => {
        const event = INTL_NAMES[e.competitionId] ?? e.competitionId;
        const points = round1(e.points * e.weight);
        return {
          label: `${e.year} ${event}${e.place ? ` ${e.place}` : ""} +${points}`,
          event,
          logo: competitionLogoSrc(e.competitionId),
          year: String(e.year),
          place: e.place,
          points,
        };
      }),
    contractEnd: r.next?.name === person.name ? r.contractEnd : null,
    news: newsOf(id, person.name),
  };
}

/**
 * 分類：新加入、續約／續留、合約到期未宣布、未宣布（上季選手沒有消息）、傳聞、離隊。
 * 可同時屬於多類（例如未宣布＋傳聞）。
 */
export function categorize(
  r: TransferRow,
  hasRumorNews: (playerId: string) => boolean,
): TransferCategory[] {
  const out: TransferCategory[] = [];
  if (r.next && r.status === "new") out.push("new");
  else if (r.next) out.push("stay");
  else if (r.status === "left") out.push("left");
  else if (r.prev) out.push(r.expiredContract ? "expired" : "pending");
  const ids = [r.prev?.playerId, r.next?.playerId].filter((x): x is string => !!x);
  if (r.rumors.length > 0 || r.out.kind === "rumor" || ids.some(hasRumorNews)) out.push("rumor");
  return out;
}

/** 這位上季選手是不是自由球員（見 `FreeAgent`）。 */
export function freeAgentKind(r: TransferRow): FreeAgent["kind"] | null {
  const o = r.out.kind;
  if (o === "joined" || o === "stay") return null;
  const replaced = !!r.next && r.next.name !== r.prev?.name;
  if (o === "left" || r.status === "left" || replaced) return "fa";
  // 還沒有消息、合約也沒延到下季（transfers-service 判斷合約夠長的會是 stay）。
  if (!r.next) return "pending";
  return null;
}

/**
 * 排序並去重：同一人上季在兩隊出賽（中途轉隊）會出現兩次，保留確定離隊（fa）的那筆，其次評分較高的。
 */
export function sortFreeAgents(list: FreeAgent[]): FreeAgent[] {
  const best = new Map<string, FreeAgent>();
  for (const f of list) {
    const k = f.playerId ?? `${f.league}|${f.name.toLowerCase()}`;
    const cur = best.get(k);
    if (!cur || (cur.kind !== "fa" && f.kind === "fa")) best.set(k, f);
  }
  return [...best.values()].sort(
    (a, b) =>
      CORE.indexOf(a.role) - CORE.indexOf(b.role) ||
      (b.score ?? -1) - (a.score ?? -1) ||
      a.name.localeCompare(b.name),
  );
}

function blankCard(name: string, role: TransferRole): TransferPlayerCard {
  return {
    name,
    playerId: null,
    role,
    league: null,
    team: null,
    games: 0,
    score: null,
    base: null,
    roleRank: null,
    intl: 0,
    pom: 0,
    segments: {},
    honors: [],
    contractEnd: null,
    news: [],
    status: "rumor",
    from: null,
    to: null,
    tenure: null,
  };
}

type Span = { teamId: string; first: string; last: string };

/** 每位選手各年效力的隊伍（依時間排序）；約 1 秒，依資料庫變更戳記快取。 */
function playerSpans(): Map<string, Span[]> {
  const db = getDatabase();
  return memoByStamp(db, "transferInsights:playerSpans", () => {
    const out = new Map<string, Span[]>();
    for (const r of new EsportsRepository(db).teamSpans())
      out.set(r.playerId, [...(out.get(r.playerId) ?? []), r]);
    return out;
  });
}

/** 比賽資料最早的年份：效力期間從這年開始的，實際可能更早。 */
const DATA_FROM_YEAR = 2015;

/**
 * 在某隊最近一段連續效力的期間：從最後一次為這隊出賽往回，中間沒有為別隊出賽的年份都算同一段。
 * open＝這段就是他最近的出賽紀錄（還在隊上或剛離隊）。
 */
export function tenureOf(
  spans: readonly Span[] | undefined,
  teamId: string,
  /** 一級賽事出道日（Leaguepedia，YYYY-MM-DD）；本機資料從 2015 年開始，被截斷的效力期間用它補回起點。 */
  debut?: string,
  /** 今天（YYYY-MM-DD）：還在隊上的算到今天，和陣容對照的 Exp 同一種算法（滿幾個月）。 */
  today?: string,
): TransferPlayerCard["tenure"] {
  if (!spans || spans.length === 0) return null;
  let end = -1;
  for (let i = spans.length - 1; i >= 0; i--)
    if (spans[i].teamId === teamId) {
      end = i;
      break;
    }
  if (end < 0) return null;
  let start = end;
  while (start > 0 && spans[start - 1].teamId === teamId) start--;
  const firstInData = Number(spans[start].first.slice(0, 4)) <= DATA_FROM_YEAR && start === 0;
  // 效力期間從本機資料的第一年就開始（被截斷）、出道日又更早：視為出道就在這隊（使用者 2026-11-24：
  // Faker 應為 2013 起，和陣容對照的 Exp 一致）。2015 年前在別隊、2015 年起一直待同一隊的現役選手會被多算，實務上幾乎沒有。
  const extend = firstInData && !!debut && debut.slice(0, 7) < spans[start].first.slice(0, 7);
  const fromDate = extend ? debut!.slice(0, 10) : spans[start].first.slice(0, 10);
  const open = end === spans.length - 1;
  const toDate = open && today ? today : spans[end].last.slice(0, 10);
  return {
    from: fromDate.slice(0, 7),
    to: spans[end].last.slice(0, 7),
    // 滿幾個月（同 Exp 的 monthsBetween）；至少算 1 個月，避免剛加入的人顯示 0m。
    months: Math.max(1, monthsBetween(fromDate, toDate)),
    open,
    capped: firstInData && !debut,
  };
}

interface YearStat {
  pool: number;
  kda: number | null;
  top: Array<{ name: string; src: string }>;
}

/** 某一年每位選手的英雄池大小、KDA 與最常用的三隻英雄；依資料庫變更戳記快取。 */
function playerYearStats(year: number): Map<string, YearStat> {
  const db = getDatabase();
  return memoByStamp(db, `transferInsights:yearStats:${year}`, () => {
    const catalog = getCatalogService();
    const version = catalog.resolveVersion().version;
    const names = version ? catalog.championNamesEnglish(version) : new Map();
    const byPlayer = new Map<
      string,
      Array<{ championId: string; games: number; k: number; d: number; a: number }>
    >();
    for (const r of new EsportsRepository(db).yearPlayerChampions(year))
      byPlayer.set(r.playerId, [...(byPlayer.get(r.playerId) ?? []), r]);
    const out = new Map<string, YearStat>();
    for (const [id, rows] of byPlayer) {
      const k = rows.reduce((s, r) => s + r.k, 0);
      const d = rows.reduce((s, r) => s + r.d, 0);
      const a = rows.reduce((s, r) => s + r.a, 0);
      out.set(id, {
        pool: rows.length,
        kda: Math.round(((k + a) / Math.max(1, d)) * 10) / 10,
        top: [...rows]
          .sort((x, y) => y.games - x.games)
          .slice(0, 3)
          .flatMap((r) => {
            const c = names.get(r.championId) as { name: string; image: string } | undefined;
            return c && version
              ? [{ name: `${c.name} ${r.games} 場`, src: championImageUrl(version, c.image) }]
              : [];
          }),
      });
    }
    return out;
  });
}

/** 某一年每支隊伍的局數與勝場；依資料庫變更戳記快取。 */
function teamYearRecords(year: number): Map<string, { games: number; wins: number }> {
  const db = getDatabase();
  return memoByStamp(
    db,
    `transferInsights:teamYearRecords:${year}`,
    () =>
      new Map(
        new EsportsRepository(db)
          .teamYearRecords(year)
          .map((r) => [r.teamId, { games: r.games, wins: r.wins }]),
      ),
  );
}

/** 隊伍名稱的比對字典（近一年半出賽過的隊伍）；依資料庫變更戳記快取。 */
function teamEntityDict(): EntityKey[] {
  const db = getDatabase();
  return memoByStamp(db, "transferInsights:teamDict", () =>
    entityDict(db).filter((e) => e.kind === "team"),
  );
}

/**
 * 標題是在講這位選手本人，不是拿他當比喻：名字前面不是「下一個／第二個／小／像」，後面也不是「的接班人／二世／第二」。
 */
export function mentionsAsSubject(title: string, name: string): boolean {
  const t = title.toLowerCase();
  const n = name.toLowerCase();
  const at = t.indexOf(n);
  if (at < 0) return false;
  const before = t.slice(Math.max(0, at - 4), at);
  const after = t.slice(at + n.length, at + n.length + 6);
  if (/(下一個|下個|第二個|小|像|版)\s*$/.test(before)) return false;
  if (/^\s*(的(接班人|繼承者|翻版)|二世|第二|2\.0)/.test(after)) return false;
  return true;
}

/** 選手名稱（小寫）→ 選手代號；同名多人的不收。依資料庫變更戳記快取。 */
function handleIndex(): Map<string, string> {
  const db = getDatabase();
  return memoByStamp(db, "transferInsights:handleIndex", () => {
    const out = new Map<string, string | null>();
    for (const p of db.prepare("SELECT id, handle FROM player").all() as Array<{
      id: string;
      handle: string;
    }>) {
      const k = p.handle.toLowerCase();
      out.set(k, out.has(k) ? null : p.id);
    }
    return new Map([...out].filter((e): e is [string, string] => e[1] !== null));
  });
}
