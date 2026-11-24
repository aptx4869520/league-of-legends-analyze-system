import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPerkAssetPath, perkAsset } from "./perk-assets";

describe("perk assets", () => {
  it("只允許符文頁素材的白名單路徑", () => {
    expect(isPerkAssetPath("images/construct/8000/construct.png")).toBe(true);
    expect(isPerkAssetPath("images/construct/8400/environment.jpg")).toBe(true);
    expect(isPerkAssetPath("images/construct/8000/keystones/8005.png")).toBe(true);
    expect(isPerkAssetPath("images/construct/8000/second/8200.png")).toBe(true);
    expect(isPerkAssetPath("video/precision/background_loop.webm")).toBe(true);
    expect(isPerkAssetPath("images/sorcery/glow-s.png")).toBe(true);
    expect(isPerkAssetPath("images/style-picker-column/ring.png")).toBe(true);
    expect(isPerkAssetPath("images/primary-perk-selector/keystone-border.svg")).toBe(true);
    expect(isPerkAssetPath("images/sorcery/inventory_card.jpg")).toBe(false);
    expect(isPerkAssetPath("images/construct/9999/construct.png")).toBe(false);
    expect(isPerkAssetPath("../../etc/passwd")).toBe(false);
    expect(isPerkAssetPath("video/precision/../x.webm")).toBe(false);
  });

  it("第一次向外部取並存檔，之後讀本機", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "perk-assets-"));
    let calls = 0;
    const fetchImpl = async () => {
      calls++;
      return new Response(new Uint8Array([1, 2, 3]));
    };
    const p = "images/construct/8000/construct.png";
    expect([...(await perkAsset(p, { base, fetchImpl }))!]).toEqual([1, 2, 3]);
    expect([...(await perkAsset(p, { base, fetchImpl }))!]).toEqual([1, 2, 3]);
    expect(calls).toBe(1);
    expect(await perkAsset("../x.png", { base, fetchImpl })).toBeNull();
  });
});
