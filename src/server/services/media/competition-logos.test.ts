import { describe, expect, it } from "vitest";
import type { Competition } from "@/lib/domain/esports";
import { parseLolesportsLeagues } from "@/server/providers/lolesports-gpr/client";
import { matchCompetition } from "./competition-logos";

const comp = (id: string, code: string, name: string): Competition => ({
  id,
  code,
  name,
  kind: "league",
  region: null,
  season: null,
});
const competitions = [
  comp("worlds", "Worlds", "World Championship"),
  comp("first-stand", "FST", "First Stand"),
  comp("ewc", "EWC", "Esports World Cup"),
  comp("cblol", "CBLOL", "Circuit Brazilian League of Legends"),
  comp("lck", "LCK", "League of Legends Champions Korea"),
];
const league = (slug: string, name: string) => ({ id: slug, slug, name, image: "x.png" });

describe("matchCompetition", () => {
  it("依代稱、別名、名稱對應到本機賽事", () => {
    expect(matchCompetition(league("worlds", "Worlds"), competitions)?.id).toBe("worlds");
    expect(matchCompetition(league("first_stand", "First Stand"), competitions)?.id).toBe(
      "first-stand",
    );
    expect(matchCompetition(league("ewc_lol", "Esports World Cup"), competitions)?.id).toBe("ewc");
    expect(matchCompetition(league("cblol-brazil", "CBLOL"), competitions)?.id).toBe("cblol");
    expect(matchCompetition(league("lfl", "LFL"), competitions)).toBeNull();
  });
});

describe("parseLolesportsLeagues", () => {
  it("取出有圖片的賽事並去重", () => {
    const block = {
      rehydrate: {
        a: {
          data: {
            leagues: [
              {
                __typename: "League",
                id: "1",
                name: "LCK",
                slug: "lck",
                image: "http://x/lck.png",
              },
              {
                __typename: "League",
                id: "1",
                name: "LCK",
                slug: "lck",
                image: "http://x/lck.png",
              },
              { __typename: "League", id: "2", name: "NoImg", slug: "no", image: "" },
            ],
          },
        },
      },
    };
    const html = `<script>(window[Symbol.for("ApolloSSRDataTransport")] ??= []).push(${JSON.stringify(block)})</script>`;
    expect(parseLolesportsLeagues(html).map((l) => l.slug)).toEqual(["lck"]);
  });
});
