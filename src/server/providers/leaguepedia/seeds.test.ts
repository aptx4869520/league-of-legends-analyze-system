import { describe, expect, it } from "vitest";
import { buildTeamSeeds, parseSeedRows, parseTeamLinks } from "./seeds";

// 摘自 2026 世界賽頁的參賽名單（2026-11-04）。
const WIKITEXT = `== Participants ==
{| class="wikitable"
! colspan="7" |Qualified for Main Event
|-
!Region||Seed||Pool||Team||Qualification Date||Qualification Path
|-
| rowspan="2" |{{RegionIcon|CN}} China ||1||1|| {{team|AL CN}} || 2026-09-12 || [[LPL/2026 Season/Grand Finals|LPL 2026 Grand Finals]] Champion
|-
| 4||4|| {{team|IG}} || 2026-09-19 || [[LPL/2026 Season/Regional Finals|LPL 2026 Regional Finals]] Runner-Up
|-
| rowspan="1" |{{RegionIcon|int}} World Championship||Q||4|| {{team|KCorp}} || 2026-10-18 || Qualified from Play-In Stage
|}

{| class="wikitable"
!Region||Seed||Team||Qualification Date||Qualification Path
|-
| {{RegionIcon|emea}} EMEA||3|| {{team|KCORP}} || 2026-09-05 || [[LEC/2026 Season/Summer Playoffs|LEC 2026 Summer Playoffs]] 3rd Place
|-
| {{RegionIcon|br}} Brazil||2|| {{team|FURIA}} || 2026-10-03 || Runner-Up
|}

== Results ==
| 1 || {{team|NOT}} || not a seed table`;

describe("parseSeedRows", () => {
  it("reads seeds, carries the region over rowspan rows and takes the league from the link", () => {
    expect(parseSeedRows(WIKITEXT)).toEqual([
      { template: "AL CN", league: "LPL", seed: 1 },
      { template: "IG", league: "LPL", seed: 4 },
      { template: "KCorp", league: null, seed: null },
      { template: "KCORP", league: "LEC", seed: 3 },
      { template: "FURIA", league: "CBLOL", seed: 2 },
    ]);
  });
});

describe("parseTeamLinks", () => {
  it("extracts page and display names from expanded team templates", () => {
    const expanded =
      '<span class="teamname">[[Gen.G|Gen.G]]</span>\n' +
      '<span class="teamname">[[LYON (2024 American Team)|LYON]]</span>';
    expect(parseTeamLinks(expanded)).toEqual([
      { page: "Gen.G", name: "Gen.G" },
      { page: "LYON (2024 American Team)", name: "LYON" },
    ]);
  });
});

describe("buildTeamSeeds", () => {
  it("keeps the numbered seed when a team appears twice", () => {
    const rows = parseSeedRows(WIKITEXT);
    const links = [
      { page: "Anyone's Legend", name: "Anyone's Legend" },
      { page: "Invictus Gaming", name: "Invictus Gaming" },
      { page: "Karmine Corp", name: "Karmine Corp" },
      { page: "Karmine Corp", name: "Karmine Corp" },
      { page: "FURIA", name: "FURIA" },
    ];
    const seeds = buildTeamSeeds(rows, links, new Map([["Invictus Gaming", "IG"]]));
    expect(seeds.map((s) => [s.page, s.league, s.seed, s.short])).toEqual([
      ["Anyone's Legend", "LPL", 1, null],
      ["Invictus Gaming", "LPL", 4, "IG"],
      ["Karmine Corp", "LEC", 3, null],
      ["FURIA", "CBLOL", 2, null],
    ]);
  });
});
