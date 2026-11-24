import { describe, expect, it } from "vitest";
import { eventInfoRefreshReasons, type EventInfoFile } from "./event-info";

const info = (prizeUsd: number | null) => ({
  countries: ["United States"],
  cities: [],
  prizeUsd,
  source: "liquipedia" as const,
  page: null,
});
const file = (fetchedAt: string, events: EventInfoFile["events"]): EventInfoFile => ({
  fetchedAt,
  events,
});
const now = new Date("2026-11-10T12:00:00Z");

describe("eventInfoRefreshReasons", () => {
  it("有新的賽事年度就要更新", () => {
    expect(eventInfoRefreshReasons(["lck|2027"], file(now.toISOString(), {}), now)).toEqual([
      "新的賽事年度：lck|2027",
    ]);
    expect(eventInfoRefreshReasons(["lck|2027"], null, now)).toHaveLength(1);
  });

  it("國際賽沒獎金：超過 3 天才重抓；聯賽沒獎金不重抓", () => {
    const events = { "msi|2027": info(null), "lck|2027": info(null) };
    const keys = ["msi|2027", "lck|2027"];
    expect(eventInfoRefreshReasons(keys, file("2026-11-09T12:00:00Z", events), now)).toEqual([]);
    expect(eventInfoRefreshReasons(keys, file("2026-11-06T12:00:00Z", events), now)).toEqual([
      "國際賽還沒有獎金：msi|2027",
    ]);
  });

  it("都有資料就不更新", () => {
    expect(
      eventInfoRefreshReasons(
        ["worlds|2026"],
        file("2026-01-01T00:00:00Z", { "worlds|2026": info(5e6) }),
        now,
      ),
    ).toEqual([]);
  });
});
