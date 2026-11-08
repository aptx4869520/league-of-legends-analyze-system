import { describe, expect, it } from "vitest";
import { cutoutUrl, parseTeamRoster, teamSlugs } from "./team-roster";

const card = (handle: string, name: string, file: string) =>
  `<article class="x"><div><img alt="${name}" srcSet="https://am-a.akamaihd.net/image?resize=32:&amp;f=http%3A%2F%2Fstatic.lolesports.com%2Fplayers%2F${file} 32w" src="https://am-a.akamaihd.net/image?resize=640:&amp;f=http%3A%2F%2Fstatic.lolesports.com%2Fplayers%2F${file}"/></div><span>${handle}</span><span>${name}</span></article>`;

describe("lolesports team roster", () => {
  it("parses handles and cutout images, skipping default headshots", () => {
    const html =
      card("Faker", "SANGHYEOK LEE", "1769087499078_LCK_T1_Faker_F.PNG") +
      card("Carim", "JAESEUNG OH", "default-headshot.png");
    expect(parseTeamRoster(html)).toEqual([
      {
        handle: "Faker",
        image: "https://static.lolesports.com/players/1769087499078_LCK_T1_Faker_F.PNG",
      },
    ]);
  });

  it("derives slugs from team names", () => {
    expect(teamSlugs({ name: "Gen.G", code: "GEN" })).toEqual(["geng", "gen"]);
    expect(teamSlugs({ name: "Hanwha Life Esports", code: "HLE" })).toEqual([
      "hanwha-life-esports",
      "hle",
    ]);
  });

  it("builds a resized download URL", () => {
    expect(cutoutUrl("https://static.lolesports.com/players/a.PNG")).toBe(
      "https://am-a.akamaihd.net/image?resize=512:&f=http%3A%2F%2Fstatic.lolesports.com%2Fplayers%2Fa.PNG",
    );
  });
});
