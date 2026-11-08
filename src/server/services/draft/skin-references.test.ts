import { mkdtempSync, existsSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { aspectKey, skinReferences } from "./skin-references";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

/** 建一個只有兩款造型的假頭像檔。 */
function fixture(version: string) {
  const base = mkdtempSync(path.join(tmpdir(), "skins-"));
  dirs.push(base);
  mkdirSync(path.join(base, "skins"));
  const n = 48;
  const bin = new Uint8Array(2 * n * n * 3);
  for (let i = 0; i < bin.length; i++) bin[i] = (i * 37) % 251;
  writeFileSync(path.join(base, "skins", "tiles.bin"), bin);
  writeFileSync(
    path.join(base, "skins", "tiles.json"),
    JSON.stringify({
      meta: {
        source: "communitydragon",
        fetchedAt: version,
        basis: "personal-noncommercial",
        size: n,
      },
      skins: [
        { championId: "1", skinId: 1000 },
        { championId: "2", skinId: 2000 },
      ],
    }),
  );
  return base;
}

describe("skin references", () => {
  it("比例取到 0.005", () => {
    expect(aspectKey(0.5531)).toBe("0.555");
    expect(aspectKey(0.5524)).toBe("0.550");
  });

  it("第一次計算後存檔，資料長度＝頭像數 × 每張視窗數 × 維度", () => {
    const base = fixture("v1");
    const refs = skinReferences(0.555, base)!;
    expect(refs.tiles).toBe(2);
    expect(refs.data.length).toBe(2 * refs.perTile * refs.dims);
    expect(existsSync(path.join(base, "skins", "refs-0.555.bin"))).toBe(true);
    // 同一版本再讀一次：內容相同。
    expect(Array.from(skinReferences(0.555, base)!.data.slice(0, 20))).toEqual(
      Array.from(refs.data.slice(0, 20)),
    );
  });

  it("沒有同步頭像時回傳 null", () => {
    const base = mkdtempSync(path.join(tmpdir(), "skins-"));
    dirs.push(base);
    expect(skinReferences(0.555, base)).toBeNull();
  });
});
