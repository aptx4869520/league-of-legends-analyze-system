/**
 * 賽事最終名次（Leaguepedia Cargo `TournamentResults`，2026-11-04 實測欄位）。
 * 與 `Tournaments`（年份、起訖日、是否季後賽、賽區）及 `Leagues`（聯盟簡稱）合併查詢；
 * `TeamRedirects` 把當年隊名（例如 SK Telecom T1）對到現在的隊伍頁（T1）。
 */
import type { LeaguepediaClient } from "./client";

export interface ResultRow {
  /** 賽事頁（OverviewPage），例如 "LCK/2026 Season/Season Playoffs"。 */
  page: string;
  /** 當年隊名。 */
  team: string;
  /** 隊伍頁名（經 TeamRedirects 解析，查不到時為 null）。 */
  teamPage: string | null;
  /** 名次文字，例如 "1"、"3-4"；晉級資格賽為 "Q"。 */
  place: string;
  /** 名次數字（並列取較前者）；沒有數字名次時為 null。 */
  placeNumber: number | null;
  /** 聯盟簡稱，例如 "LCK"、"EU LCS"、"WCS"。 */
  league: string;
  region: string;
  /** 分段，例如 "Spring"、"Rounds 1-2"；沒有時為 null。 */
  split: string | null;
  isPlayoffs: boolean;
  dateStart: string;
  dateEnd: string | null;
}

const text = (v: string | null | undefined) => (v ?? "").trim();

/** 讀取指定聯盟（簡稱）自 fromYear 起的一級賽事名次。 */
export async function fetchTournamentResults(
  client: Pick<LeaguepediaClient, "query">,
  leagues: readonly string[],
  fromYear: number,
): Promise<ResultRow[]> {
  const list = leagues.map((l) => `'${l.replace(/'/g, "\\'")}'`).join(",");
  const rows = await client.query({
    tables: "TournamentResults=TR,Tournaments=T,Leagues=L,TeamRedirects=TRed",
    joinOn: "TR.OverviewPage=T.OverviewPage,T.League=L.League,TR.Team=TRed.AllName",
    fields:
      "TR.OverviewPage=Page,TR.Team=Team,TRed._pageName=TeamPage,TR.Place=Place,TR.Place_Number=PlaceNumber,L.League_Short=League,T.Region=Region,T.Split=Split,T.IsPlayoffs=IsPlayoffs,T.DateStart=DateStart,T.Date=DateEnd",
    // 世界賽主頁（名次記在這頁）沒有填 TournamentLevel 與 Year，所以等級允許空白、年份改用開始日。
    where: `(T.TournamentLevel='Primary' OR T.TournamentLevel IS NULL OR T.TournamentLevel='') AND T.DateStart>='${fromYear}-01-01' AND L.League_Short IN (${list})`,
    orderBy: "T.DateStart",
  });
  return rows
    .map((r) => {
      const n = Number(text(r.PlaceNumber));
      return {
        page: text(r.Page),
        team: text(r.Team),
        teamPage: text(r.TeamPage) || null,
        place: text(r.Place),
        placeNumber: Number.isFinite(n) && n > 0 ? n : null,
        league: text(r.League),
        region: text(r.Region),
        split: text(r.Split) || null,
        isPlayoffs: text(r.IsPlayoffs) === "1",
        dateStart: text(r.DateStart),
        dateEnd: text(r.DateEnd) || null,
      };
    })
    .filter((r) => r.page && r.team && r.place && r.dateStart);
}

/** 讀取指定賽事頁的名次（盃賽用：不限等級，Demacia Cup Global Invitational、亞運在 Leaguepedia 是 Secondary）。 */
export async function fetchPageResults(
  client: Pick<LeaguepediaClient, "query">,
  pages: readonly string[],
): Promise<ResultRow[]> {
  if (pages.length === 0) return [];
  const list = pages.map((p) => `'${p.replace(/'/g, "\\'")}'`).join(",");
  const rows = await client.query({
    tables: "TournamentResults=TR,Tournaments=T,Leagues=L,TeamRedirects=TRed",
    joinOn: "TR.OverviewPage=T.OverviewPage,T.League=L.League,TR.Team=TRed.AllName",
    fields:
      "TR.OverviewPage=Page,TR.Team=Team,TRed._pageName=TeamPage,TR.Place=Place,TR.Place_Number=PlaceNumber,L.League_Short=League,T.Region=Region,T.Split=Split,T.IsPlayoffs=IsPlayoffs,T.DateStart=DateStart,T.Date=DateEnd",
    where: `TR.OverviewPage IN (${list})`,
    orderBy: "T.DateStart",
  });
  return rows
    .map((r) => {
      const n = Number(text(r.PlaceNumber));
      return {
        page: text(r.Page),
        team: text(r.Team),
        teamPage: text(r.TeamPage) || null,
        place: text(r.Place),
        placeNumber: Number.isFinite(n) && n > 0 ? n : null,
        league: text(r.League),
        region: text(r.Region),
        split: text(r.Split) || null,
        isPlayoffs: text(r.IsPlayoffs) === "1",
        dateStart: text(r.DateStart),
        dateEnd: text(r.DateEnd) || null,
      };
    })
    .filter((r) => r.page && r.team && r.place && r.dateStart);
}

export interface TeamRename {
  from: string;
  to: string;
  /** rename、rebrand、acquire… */
  verb: string;
  date: string;
}

/** 隊伍改名紀錄（Leaguepedia `TeamRenames`，例如 SK Telecom T1 → T1）。 */
export async function fetchTeamRenames(
  client: Pick<LeaguepediaClient, "query">,
): Promise<TeamRename[]> {
  const rows = await client.query({
    tables: "TeamRenames=R",
    // 別名不可用 From／To／Date（SQL 保留字，Cargo 回 MWException，2026-11-04 實測）。
    fields: "R.OriginalName=OldName,R.NewName=NewName,R.Verb=Verb,R.Date=RenamedAt",
  });
  return rows
    .map((r) => ({
      from: text(r.OldName),
      to: text(r.NewName),
      verb: text(r.Verb),
      date: text(r.RenamedAt),
    }))
    .filter((r) => r.from && r.to);
}
