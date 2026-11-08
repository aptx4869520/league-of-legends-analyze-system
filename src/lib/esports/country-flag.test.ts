import { describe, expect, it } from "vitest";
import { countryFlag } from "./country-flag";

describe("countryFlag", () => {
  it("maps Leaguepedia country names to flag emoji", () => {
    expect(countryFlag("South Korea")).toBe("🇰🇷");
    expect(countryFlag("Denmark")).toBe("🇩🇰");
    expect(countryFlag("Atlantis")).toBeNull();
    expect(countryFlag(null)).toBeNull();
  });
});
