import { describe, expect, it } from "vitest";
import { roleWeight } from "./coach-score";

describe("roleWeight", () => {
  it("主教練與代理主教練 1.0，其他教練 0.5", () => {
    expect(roleWeight("Head Coach")).toBe(1);
    expect(roleWeight("Interim Head Coach")).toBe(1);
    expect(roleWeight("Coach")).toBe(0.5);
    expect(roleWeight("Assistant Coach")).toBe(0.5);
    expect(roleWeight("Strategic Coach")).toBe(0.5);
  });
});
