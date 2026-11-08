import { describe, expect, it } from "vitest";
import { importBundleSchema } from "@/lib/esports/import-schema";
import { convertLeaguepedia, lpDateTime } from "./adapter";

// 自製假資料：欄位名稱與 Leaguepedia 實際 Cargo 欄位一致，隊伍與選手為虛構。
const schedule = [
  {
    MatchId: "W26_QF1",
    DateTime_UTC: "2026-11-04 06:00:00",
    BestOf: "5",
    Team1: "Alpha Esports",
    Team2: "Beta Gaming",
    Team1Score: "3",
    Team2Score: "1",
    Winner: "1",
    Round: "Quarterfinals",
    Tab: "Knockout Stage",
  },
  {
    MatchId: "W26_SF1",
    DateTime_UTC: "2026-11-08 06:00:00",
    BestOf: "5",
    Team1: "TBD",
    Team2: "TBD",
    Team1Score: null,
    Team2Score: null,
    Winner: null,
    Round: "Semifinals",
    Tab: "Knockout Stage",
  },
];
const games = [
  {
    MatchId: "W26_QF1",
    GameId: "W26_QF1_1",
    N_GameInMatch: "1",
    DateTime_UTC: "2026-11-04 06:10:00",
    Gamelength_Number: "31.5",
    Team1: "Beta Gaming",
    Team2: "Alpha Esports",
    Winner: "2",
    Patch: "26.20",
    Team1Kills: "8",
    Team2Kills: "19",
    Team1Towers: "3",
    Team2Towers: "10",
    Team1Dragons: "1",
    Team2Dragons: "4",
    Team1Barons: "0",
    Team2Barons: "1",
    Team1RiftHeralds: "0",
    Team2RiftHeralds: "1",
    Team1VoidGrubs: "2",
    Team2VoidGrubs: "4",
    Team1Inhibitors: "0",
    Team2Inhibitors: "2",
    Team1Gold: "52000",
    Team2Gold: "63000",
    Team1Bans: "Ashe, Ahri",
    Team2Bans: "Lee Sin, Notachampion",
  },
];
const players = [
  {
    GameId: "W26_QF1_1",
    Name: "Cometa",
    Link: "Cometa",
    Team: "Alpha Esports",
    Role: "Mid",
    Champion: "Ahri",
    Kills: "7",
    Deaths: "1",
    Assists: "6",
    CS: "301",
    Gold: "14200",
    DamageToChampions: "28000",
    VisionScore: "31",
    Items: ";Luden's Echo;Sorcerer's Shoes;Mystery Relic;;",
    SummonerSpells: "Flash,Teleport",
  },
  {
    GameId: "W26_QF1_1",
    Name: "Kite",
    Link: "Kite (Beta Player)",
    Team: "Beta Gaming",
    Role: "Bot",
    Champion: "Ezreal",
    Kills: "3",
    Deaths: "5",
    Assists: "2",
    CS: "290",
    Gold: "11800",
    DamageToChampions: "19000",
    VisionScore: "22",
    Items: "",
    SummonerSpells: "Flash,Mystery Spell",
  },
];
const teams = [{ Name: "Alpha Esports", Short: "ALP" }];

const champions: Record<string, string> = { ahri: "103", ashe: "22", leesin: "64", ezreal: "81" };
const options = {
  competition: {
    id: "worlds",
    name: "World Championship",
    code: "Worlds",
    kind: "international" as const,
    region: null,
  },
  season: "2026",
  resolveChampion: (n: string) => champions[n.toLowerCase().replace(/[^a-z]/g, "")] ?? null,
  now: new Date("2026-11-05T00:00:00Z"),
};

describe("convertLeaguepedia", () => {
  const result = convertLeaguepedia({ schedule, games, players, teams }, options);

  it("produces a bundle that passes the import schema", () => {
    expect(importBundleSchema.safeParse(result.bundle).success).toBe(true);
    expect(result.stats).toEqual({ series: 2, games: 1, players: 2, teams: 2 });
  });

  it("maps sides, winner, scores, stage and duration", () => {
    const qf = result.bundle.series[0];
    expect(qf).toMatchObject({
      stage: "Quarterfinals",
      bestOf: 5,
      status: "completed",
      team1: "lp:team:Alpha Esports",
      team1Score: 3,
    });
    const g = qf.games[0];
    expect(g.blue).toBe("lp:team:Beta Gaming");
    expect(g.winner).toBe("lp:team:Alpha Esports");
    expect(g.endedAt).toBe("2026-11-04T06:41:30.000Z");
    expect(g.teamStats?.[1]).toMatchObject({ team: "lp:team:Alpha Esports", kills: 19, grubs: 4 });
  });

  it("uses short names when known and infers otherwise", () => {
    const codes = Object.fromEntries(result.bundle.teams.map((t) => [t.name, t.code]));
    expect(codes).toEqual({ "Alpha Esports": "ALP", "Beta Gaming": "BG" });
  });

  it("shows the display name for teams referenced by their page name", () => {
    const paged = convertLeaguepedia(
      {
        schedule,
        games,
        players,
        teams: [
          { Name: "Alpha Esports", Short: "ALP" },
          { Name: "Beta", Short: "BETA", OverviewPage: "Beta Gaming" },
        ],
      },
      options,
    );
    const beta = paged.bundle.teams.find((t) => t.externalId === "lp:team:Beta Gaming");
    expect(beta).toMatchObject({ name: "Beta", code: "BETA", aliases: ["Beta Gaming"] });
  });

  it("leaves TBD teams empty and marks future matches scheduled", () => {
    const sf = result.bundle.series[1];
    expect(sf).toMatchObject({ team1: null, team2: null, status: "scheduled", games: [] });
  });

  it("resolves champions, players and rosters; reports unknown champions", () => {
    const p = result.bundle.series[0].games[0].participants;
    expect(p.map((x) => [x.player, x.role, x.champion])).toEqual([
      ["lp:player:Cometa", "mid", "103"],
      ["lp:player:Kite (Beta Player)", "bot", "81"],
    ]);
    expect(result.bundle.players.find((x) => x.externalId.endsWith("Beta Player)"))?.handle).toBe(
      "Kite",
    );
    expect(result.bundle.rosters).toContainEqual({
      team: "lp:team:Alpha Esports",
      player: "lp:player:Cometa",
      role: "mid",
      startDate: "2026-11-04",
    });
    expect(result.bundle.series[0].games[0].teamStats?.[1].bans).toEqual(["64"]);
    expect(result.warnings.join()).toContain("Notachampion");
  });

  it("maps final items to Data Dragon ids only when an item resolver is given", () => {
    const itemIds: Record<string, string> = { "Luden's Echo": "6655", "Sorcerer's Shoes": "3020" };
    const withItems = convertLeaguepedia(
      { schedule, games, players, teams },
      { ...options, resolveItem: (n) => itemIds[n] ?? null },
    );
    const [cometa, kite] = withItems.bundle.series[0].games[0].participants;
    expect(cometa.items).toEqual(["6655", "3020"]);
    expect(kite.items).toEqual([]);
    expect(withItems.warnings.join()).toContain("Mystery Relic");
    expect(result.bundle.series[0].games[0].participants[0].items).toBeUndefined();
  });

  it("maps summoner spells to Data Dragon keys and warns about unknown names", () => {
    const [cometa, kite] = result.bundle.series[0].games[0].participants;
    expect(cometa.spells).toEqual(["4", "12"]);
    expect(kite.spells).toEqual(["4"]);
    expect(result.warnings.join()).toContain("Mystery Spell");
  });

  it("prefixes every stage with its subpage when the event has several", () => {
    const row = (id: string, page: string, tab: string) => ({
      MatchId: id,
      DateTime_UTC: "2026-10-16 02:00:00",
      BestOf: "3",
      Team1: "TBD",
      Team2: "TBD",
      Round: "",
      Tab: tab,
      OverviewPage: `2026 Season World Championship/${page}`,
    });
    const r = convertLeaguepedia(
      {
        schedule: [
          row("a", "Play-In", "Round 1"),
          row("b", "Main Event", "Round 1"),
          row("c", "Main Event", "Quarterfinals"),
          row("d", "Main Event", "Round 4"),
        ],
        games: [],
        players: [],
        teams: [],
      },
      options,
    );
    expect(r.bundle.series.map((x) => x.stage)).toEqual([
      "Play-In · Round 1",
      "Main Event · Round 1",
      "Main Event · Quarterfinals",
      "Main Event · Round 4",
    ]);
  });

  it("names subpages relative to the imported page", () => {
    const row = (id: string, page: string, tab: string) => ({
      MatchId: id,
      DateTime_UTC: "2026-01-14 08:00:00",
      BestOf: "3",
      Team1: "TBD",
      Team2: "TBD",
      Tab: tab,
      OverviewPage: page,
    });
    const r = convertLeaguepedia(
      {
        schedule: [
          row("a", "LCK/2026 Season/Cup", "Week 1"),
          row("b", "LCK/2026 Season/Rounds 1-2", "Week 1"),
        ],
        games: [],
        players: [],
        teams: [],
      },
      { ...options, page: "LCK/2026 Season" },
    );
    expect(r.bundle.series.map((x) => x.stage)).toEqual(["Cup · Week 1", "Rounds 1-2 · Week 1"]);
  });

  it("parses Leaguepedia date times as UTC", () => {
    expect(lpDateTime("2026-11-04 06:00:00")).toBe("2026-11-04T06:00:00+00:00");
    expect(lpDateTime("")).toBeNull();
  });
});
