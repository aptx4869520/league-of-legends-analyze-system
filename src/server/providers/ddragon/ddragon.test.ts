import { describe, expect, it } from "vitest";
import { DataDragonClient, DataDragonError, type JsonFetcher } from "./client";
import { fixtureFetcher } from "./fixture-fetcher";
import { stripMarkup } from "./normalize";
import { compareVersions, selectVersion } from "./versions";

describe("versions", () => {
  const versions = ["16.20.1", "16.21.1", "16.21.2", "16.9.1"];
  it("compares numerically", () => {
    expect(compareVersions("16.10.1", "16.9.1")).toBeGreaterThan(0);
  });
  it("picks the newest build", () => {
    expect(selectVersion(versions)).toBe("16.21.2");
    expect(selectVersion(versions, "16.21")).toBe("16.21.2");
  });
  it("requires exact match for full versions and never substitutes", () => {
    expect(selectVersion(versions, "16.21.1")).toBe("16.21.1");
    expect(selectVersion(versions, "16.22.1")).toBeNull();
    expect(selectVersion(versions, "16.22")).toBeNull();
  });
});

describe("stripMarkup", () => {
  it("removes tags and keeps line breaks", () => {
    expect(
      stripMarkup(
        "<mainText><stats><attention>65</attention> 攻擊力<br>25% 暴擊</stats></mainText>",
      ),
    ).toBe("65 攻擊力\n25% 暴擊");
  });
});

describe("DataDragonClient with fixtures", () => {
  const client = new DataDragonClient(fixtureFetcher());

  it("normalizes champions with stable numeric ids and five abilities", async () => {
    const champions = await client.champions("16.21.1", "zh_TW");
    const ahri = champions.find((c) => c.slug === "Ahri")!;
    expect(ahri).toMatchObject({ id: "103", name: "阿璃", version: "16.21.1", locale: "zh_TW" });
    expect(ahri.abilities.map((a) => a.key)).toEqual(["P", "Q", "W", "E", "R"]);
  });

  it("normalizes items with recipe links and plain-text descriptions", async () => {
    const items = await client.items("16.21.1", "zh_TW");
    const ie = items.find((i) => i.id === "3031")!;
    expect(ie.from).toEqual(["1055"]);
    expect(ie.description).not.toMatch(/</);
    expect(ie.maps).toEqual(["11", "12"]);
  });

  it("reports missing versions as not_found", async () => {
    await expect(client.champions("9.9.9", "zh_TW")).rejects.toMatchObject({ kind: "not_found" });
  });
});

describe("DataDragonClient validation", () => {
  it("rejects responses that do not match the schema", async () => {
    const broken: JsonFetcher = async () => ({
      version: "16.21.1",
      data: { Ahri: { id: "Ahri" } },
    });
    await expect(new DataDragonClient(broken).champions("16.21.1", "zh_TW")).rejects.toBeInstanceOf(
      DataDragonError,
    );
  });

  it("rejects a response whose version differs from the request", async () => {
    const real = fixtureFetcher();
    const swapped: JsonFetcher = (p) => real(p.replace("16.21.1", "16.20.1"));
    await expect(new DataDragonClient(swapped).items("16.21.1", "zh_TW")).rejects.toThrow(
      /Version mismatch/,
    );
  });
});
