import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { localDdragonUrl } from "@/lib/catalog/images";
import { ddragonImage, isDdragonImagePath, prefetchDdragonImages } from "./ddragon-images";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const tmp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "ddragon-"));
  dirs.push(d);
  return d;
};

describe("ddragon images", () => {
  it("只允許 Data Dragon 圖示與原畫路徑", () => {
    expect(isDdragonImagePath("16.21.1/img/champion/Ahri.png")).toBe(true);
    expect(isDdragonImagePath("img/champion/splash/Ahri_0.jpg")).toBe(true);
    expect(
      isDdragonImagePath("img/perk-images/Styles/Domination/Electrocute/Electrocute.png"),
    ).toBe(true);
    expect(isDdragonImagePath("16.21.1/data/zh_TW/champion.json")).toBe(false);
    expect(isDdragonImagePath("16.21.1/img/champion/../../secret.png")).toBe(false);
  });

  it("絕對網址轉本機路徑，不符合的原樣回傳", () => {
    expect(
      localDdragonUrl("https://ddragon.leagueoflegends.com/cdn/16.18.1/img/spell/LockeQ.png"),
    ).toBe("/ddragon/cdn/16.18.1/img/spell/LockeQ.png");
    expect(localDdragonUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(
      localDdragonUrl(
        "https://am-a.akamaihd.net/image?resize=64:&f=https://ddragon.leagueoflegends.com/cdn/16.18.1/img/spell/LockeQ.png",
      ),
    ).toBe("/ddragon/cdn/16.18.1/img/spell/LockeQ.png");
    expect(localDdragonUrl(null)).toBeNull();
  });

  it("本機沒有時下載一次並存檔，第二次直接讀檔", async () => {
    const base = tmp();
    let calls = 0;
    const fetchImpl = async () => {
      calls++;
      return new Response(new Uint8Array([1, 2, 3]));
    };
    const p = "16.21.1/img/item/1001.png";
    expect([...(await ddragonImage(p, { base, fetchImpl }))!]).toEqual([1, 2, 3]);
    expect(existsSync(path.join(base, "ddragon", "16.21.1", "img", "item", "1001.png"))).toBe(true);
    await ddragonImage(p, { base, fetchImpl });
    expect(calls).toBe(1);
  });

  it("取不到時回傳 null；預先下載會略過已在本機的檔案", async () => {
    const base = tmp();
    const fail = async () => new Response("no", { status: 404 });
    expect(await ddragonImage("16.21.1/img/item/9999.png", { base, fetchImpl: fail })).toBeNull();
    const ok = async () => new Response(new Uint8Array([9]));
    const paths = ["16.21.1/img/item/1001.png", "16.21.1/img/item/1001.png", "bad/path.png"];
    expect(await prefetchDdragonImages(paths, { base, fetchImpl: ok })).toEqual({
      total: 1,
      downloaded: 1,
      cached: 0,
      failed: 0,
    });
    expect((await prefetchDdragonImages(paths, { base, fetchImpl: ok })).cached).toBe(1);
  });
});
