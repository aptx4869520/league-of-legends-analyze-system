/**
 * 轉會傳言：Leaguepedia Cargo `RosterRumors`（2026-11-05 實測可查；先前回 MWException 是欄位名踩到
 * Date／Player 等保留字，改用別名後正常）。傳言未經官方證實，轉會頁必須標示為 Rumor 並列出消息來源。
 */
import type { LeaguepediaClient } from "./client";

export interface RosterRumor {
  /** YYYY-MM-DD。 */
  date: string;
  /** Leaguepedia 選手頁名。 */
  player: string;
  /** 原隊伍（隊伍頁名；自由球員為 "Free Agent"）。 */
  from: string;
  /** 傳言的新隊伍。 */
  to: string;
  /** 傳言的新職位原始文字，例如 "Jungle"、"Head Coach"。 */
  role: string;
  /** 消息來源網站，例如 "Sheep Esports"、"X"。 */
  site: string;
  /** 消息來源網址（舊檔沒有）。 */
  link?: string;
}

/**
 * 傳言職位：Leaguepedia 常把教練只記成通用的「Coach」，主教練的傳言也一樣（例如 Roach → T1，2026-11-17
 * Sheep Esports 標題是「rejoin T1 as head coach」）。來源網址含 head-coach 時改記為 Head Coach（ADR-500）。
 */
export function rumorRole(role: string, link: string): string {
  if (role.trim().toLowerCase() !== "coach") return role;
  return /head[-_ ]?coach/i.test(link) ? "Head Coach" : role;
}

const text = (v: string | null | undefined) => (v ?? "").trim();
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** 讀取指定日期（含）之後、尚未作罷也尚未結束的傳言。 */
export async function fetchRosterRumors(
  client: Pick<LeaguepediaClient, "query">,
  since: string,
): Promise<RosterRumor[]> {
  const rows = await client.query({
    tables: "RosterRumors=RR",
    fields:
      "RR.Date=RumorDate,RR.Player=PlayerName,RR.TeamStart=FromTeam,RR.TeamEnd=ToTeam,RR.RoleEnd=ToRole,RR.SourceSite=Site,RR.SourceLink=Link,RR.IsOver=IsDone,RR.NotHappening=IsDead",
    where: `RR.Date >= ${quote(since)}`,
    orderBy: "RR.Date DESC",
  });
  return rows
    .filter((r) => text(r.IsDone) !== "1" && text(r.IsDead) !== "1")
    .map((r) => ({
      date: text(r.RumorDate).slice(0, 10),
      player: text(r.PlayerName),
      from: text(r.FromTeam),
      to: text(r.ToTeam),
      role: rumorRole(text(r.ToRole), text(r.Link)),
      site: text(r.Site),
      link: text(r.Link) || undefined,
    }))
    .filter((r) => !!r.date && !!r.player && (!!r.from || !!r.to));
}
