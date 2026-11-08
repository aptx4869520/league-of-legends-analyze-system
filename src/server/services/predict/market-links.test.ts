import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { marketSlugFor } from "./market-service";

describe("marketSlugFor", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "market-links-")), "links.json");
  writeFileSync(
    file,
    JSON.stringify({
      ev1: "lol-tes-ig1-2026-11-06",
      "lp-series-1": "lol-gen-lyon-2026-11-05",
      excluded: null,
      bad: "not a slug!",
    }),
  );

  it("looks up the lolesports event first, then the local series", () => {
    expect(marketSlugFor(["ev1", "lp-series-1"], file)).toBe("lol-tes-ig1-2026-11-06");
    expect(marketSlugFor(["ev2", "lp-series-1"], file)).toBe("lol-gen-lyon-2026-11-05");
  });

  it("returns null for missing, excluded or malformed entries", () => {
    expect(marketSlugFor(["nope", null], file)).toBeNull();
    expect(marketSlugFor(["excluded"], file)).toBeNull();
    expect(marketSlugFor(["bad"], file)).toBeNull();
    expect(marketSlugFor(["ev1"], path.join(tmpdir(), "missing-links.json"))).toBeNull();
  });
});
