import { describe, expect, it } from "vitest";
import { knownVoidGrubs } from "./void-grubs";

describe("knownVoidGrubs", () => {
  it("2024 年前的 0 是未知", () => {
    expect(knownVoidGrubs(0, "2023-11-19T08:00:00+00:00")).toBeNull();
  });

  it("2024 年起的 0 是真的沒拿到", () => {
    expect(knownVoidGrubs(0, "2024-01-13T16:10:20+00:00")).toBe(0);
    expect(knownVoidGrubs(3, "2026-05-01T08:00:00+00:00")).toBe(3);
  });

  it("來源沒有資料時維持未知", () => {
    expect(knownVoidGrubs(null, "2026-05-01T08:00:00+00:00")).toBeNull();
  });
});
