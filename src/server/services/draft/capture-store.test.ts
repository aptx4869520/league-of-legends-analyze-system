import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { captureSession, CaptureStore, MAX_FRAMES_PER_SESSION } from "./capture-store";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

describe("CaptureStore", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "captures-"));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("PNG 與 JSON 同名，learn:bp-refs 才配得起來", () => {
    const r = new CaptureStore(root).saveFrame("g1", PNG, "{}", new Date("2026-11-07T00:00:00Z"));
    expect(r).toEqual({ ok: true, frames: 1 });
    expect(readdirSync(path.join(root, "g1")).sort()).toEqual([
      "bp-frame-2026-11-07T00-00-00-000Z.json",
      "bp-frame-2026-11-07T00-00-00-000Z.png",
    ]);
  });

  it("場次名稱不能跳出資料夾", () => {
    expect(captureSession("../../etc")).toBe("etc");
    expect(captureSession("KC vs T1/g1")).toBe("KC-vs-T1-g1");
    expect(captureSession("../..")).toBeNull();
    new CaptureStore(root).saveFrame("../../evil", PNG, "{}");
    expect(existsSync(path.join(root, "evil"))).toBe(true);
    expect(existsSync(path.join(root, "..", "..", "evil"))).toBe(false);
  });

  it("拒絕不是 PNG 或 JSON 壞掉的內容", () => {
    const s = new CaptureStore(root);
    expect(s.saveFrame("g1", Buffer.from("nope"), "{}").ok).toBe(false);
    expect(s.saveFrame("g1", PNG, "not json").ok).toBe(false);
    expect(existsSync(path.join(root, "g1"))).toBe(false);
  });

  it("超過上限就不再存", () => {
    const s = new CaptureStore(root);
    for (let i = 0; i < MAX_FRAMES_PER_SESSION; i++)
      s.saveFrame("g1", PNG, "{}", new Date(Date.UTC(2026, 10, 7, 0, 0, i)));
    expect(s.saveFrame("g1", PNG, "{}", new Date(Date.UTC(2026, 10, 8))).ok).toBe(false);
  });

  it("結果摘要會覆寫，不算一張畫面", () => {
    const s = new CaptureStore(root);
    s.saveSummary("g1", '{"a":1}');
    expect(s.saveSummary("g1", '{"a":2}')).toEqual({ ok: true, frames: 0 });
  });
});
