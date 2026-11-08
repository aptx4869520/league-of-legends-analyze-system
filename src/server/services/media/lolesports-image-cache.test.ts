import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { localImage } from "@/lib/media/lolesports-image";
import { isLolesportsImagePath, lolesportsImage } from "./lolesports-image-cache";

describe("localImage", () => {
  it("lolesports 隊伍圖改走本機路由", () => {
    expect(localImage("http://static.lolesports.com/teams/123_T1.png")).toBe(
      "/lolesports-img/teams/123_T1.png",
    );
  });
  it("其他網址原樣回傳（http 改 https）", () => {
    expect(localImage("http://example.com/a.png")).toBe("https://example.com/a.png");
    expect(localImage("/media/teams/x.webp")).toBe("/media/teams/x.webp");
    expect(localImage(null)).toBeNull();
  });
  it("白名單外的路徑不改", () => {
    expect(localImage("https://static.lolesports.com/other/x.png")).toBe(
      "https://static.lolesports.com/other/x.png",
    );
  });
});

describe("lolesportsImage", () => {
  it("拒絕路徑穿越", () => {
    expect(isLolesportsImagePath("teams/../secret.png")).toBe(false);
    expect(isLolesportsImagePath("teams/ok.png")).toBe(true);
  });
  it("第一次下載並存檔，第二次讀本機", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "lol-img-"));
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    const a = await lolesportsImage("teams/1_T1.png", { base, fetchImpl });
    const b = await lolesportsImage("teams/1_T1.png", { base, fetchImpl });
    expect([...a!]).toEqual([1, 2, 3]);
    expect([...b!]).toEqual([1, 2, 3]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("外部取不到時回傳 null", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "lol-img-"));
    const fetchImpl = vi.fn(async () => new Response("no", { status: 404 }));
    expect(await lolesportsImage("teams/2_X.png", { base, fetchImpl })).toBeNull();
  });
});

describe("shrinkImage", () => {
  it("大圖縮到最長邊 256px、維持 PNG；小圖與 SVG 原樣", async () => {
    const sharp = (await import("sharp")).default;
    const { shrinkImage } = await import("./lolesports-image-cache");
    const big = await sharp({
      create: {
        width: 1000,
        height: 500,
        channels: 4,
        background: { r: 200, g: 50, b: 50, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const out = await shrinkImage(big, "teams/x.png");
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([256, 128, "png"]);
    const small = await sharp(big).resize(100).png().toBuffer();
    expect(await shrinkImage(small, "teams/s.png")).toBe(small);
    const svg = Buffer.from("<svg/>");
    expect(await shrinkImage(svg, "teams/a.svg")).toBe(svg);
  });
});
