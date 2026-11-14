import { describe, expect, it } from "vitest";
import { transferPeriod, transferSyncDecision } from "./transfer-window";

const hour = 3_600_000;
const day = 24 * hour;
const ago = (now: Date, ms: number) => new Date(now.getTime() - ms).toISOString();

describe("transferPeriod", () => {
  it("11 月到隔年 1 月是休賽季轉會期", () => {
    expect(transferPeriod(new Date("2026-11-14T04:00:00Z"))).toBe("offseason");
    expect(transferPeriod(new Date("2026-12-31T10:00:00Z"))).toBe("offseason");
    expect(transferPeriod(new Date("2027-01-31T10:00:00Z"))).toBe("offseason");
    expect(transferPeriod(new Date("2027-02-01T04:00:00Z"))).toBe("season");
  });
  it("6、7 月是年中轉會期", () => {
    expect(transferPeriod(new Date("2026-05-31T10:00:00Z"))).toBe("season");
    expect(transferPeriod(new Date("2026-06-01T04:00:00Z"))).toBe("midseason");
    expect(transferPeriod(new Date("2026-07-31T10:00:00Z"))).toBe("midseason");
    expect(transferPeriod(new Date("2026-08-01T04:00:00Z"))).toBe("season");
  });
  it("以台灣時間換月：UTC 10/31 17:00 已是台灣 11/1", () => {
    expect(transferPeriod(new Date("2026-10-31T17:00:00Z"))).toBe("offseason");
    expect(transferPeriod(new Date("2026-10-31T15:00:00Z"))).toBe("season");
  });
});

describe("transferSyncDecision", () => {
  const offseason = new Date("2026-11-14T05:00:00Z");
  const midseason = new Date("2026-06-20T05:00:00Z");
  const season = new Date("2026-09-14T05:00:00Z");

  it("沒有舊資料一律同步", () => {
    expect(transferSyncDecision(null, season).due).toBe(true);
    expect(transferSyncDecision("壞掉的時間", season).due).toBe(true);
  });
  it("休賽季：前一天同時段（晚幾分鐘也算）要同步，當天稍早已同步就略過", () => {
    expect(transferSyncDecision(ago(offseason, day - 10 * 60_000), offseason).due).toBe(true);
    expect(transferSyncDecision(ago(offseason, 3 * hour), offseason)).toMatchObject({
      due: false,
      period: "offseason",
    });
  });
  it("年中：一週內略過，前一週同時段（晚幾分鐘也算）要同步", () => {
    expect(transferSyncDecision(ago(midseason, 3 * day), midseason)).toMatchObject({
      due: false,
      period: "midseason",
    });
    expect(transferSyncDecision(ago(midseason, 7 * day - 10 * 60_000), midseason).due).toBe(true);
  });
  it("非轉會期：30 天內略過，滿 30 天才同步", () => {
    const r = transferSyncDecision(ago(season, 20 * day), season);
    expect(r.due).toBe(false);
    expect(r.nextAt?.toISOString()).toBe(
      new Date(season.getTime() + 10 * day - 4 * hour).toISOString(),
    );
    expect(transferSyncDecision(ago(season, 30 * day), season).due).toBe(true);
  });
});
