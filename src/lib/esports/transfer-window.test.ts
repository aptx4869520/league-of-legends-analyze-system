import { describe, expect, it } from "vitest";
import { isTransferWindow, transferSyncDecision } from "./transfer-window";

const day = 24 * 3_600_000;

describe("isTransferWindow", () => {
  it("11 月到隔年 1 月是轉會期（台灣時間）", () => {
    expect(isTransferWindow(new Date("2026-11-14T04:00:00Z"))).toBe(true);
    expect(isTransferWindow(new Date("2026-12-31T10:00:00Z"))).toBe(true);
    expect(isTransferWindow(new Date("2027-01-31T10:00:00Z"))).toBe(true);
    expect(isTransferWindow(new Date("2027-02-01T04:00:00Z"))).toBe(false);
    expect(isTransferWindow(new Date("2026-07-15T04:00:00Z"))).toBe(false);
  });
  it("以台灣時間換月：UTC 10/31 17:00 已是台灣 11/1", () => {
    expect(isTransferWindow(new Date("2026-10-31T17:00:00Z"))).toBe(true);
    expect(isTransferWindow(new Date("2026-10-31T15:00:00Z"))).toBe(false);
  });
});

describe("transferSyncDecision", () => {
  const inWindow = new Date("2026-11-14T05:00:00Z");
  const offWindow = new Date("2026-06-14T05:00:00Z");

  it("沒有舊資料一律同步", () => {
    expect(transferSyncDecision(null, offWindow).due).toBe(true);
    expect(transferSyncDecision("壞掉的時間", offWindow).due).toBe(true);
  });
  it("轉會期內：前一天同時段（晚幾分鐘也算）要同步，當天稍早已同步就略過", () => {
    const yesterday = new Date(inWindow.getTime() - day + 10 * 60_000).toISOString();
    expect(transferSyncDecision(yesterday, inWindow).due).toBe(true);
    const earlier = new Date(inWindow.getTime() - 3 * 3_600_000).toISOString();
    expect(transferSyncDecision(earlier, inWindow)).toMatchObject({ due: false, inWindow: true });
  });
  it("轉會期外：30 天內略過，滿 30 天才同步", () => {
    const d20 = new Date(offWindow.getTime() - 20 * day).toISOString();
    const r = transferSyncDecision(d20, offWindow);
    expect(r.due).toBe(false);
    expect(r.nextAt?.toISOString()).toBe(new Date(offWindow.getTime() + 10 * day).toISOString());
    const d30 = new Date(offWindow.getTime() - 30 * day).toISOString();
    expect(transferSyncDecision(d30, offWindow).due).toBe(true);
  });
});
