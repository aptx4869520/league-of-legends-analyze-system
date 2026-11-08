import { describe, expect, it } from "vitest";
import { probabilityLegend, probabilityTier } from "./probability-tier";

describe("probabilityTier", () => {
  it("依固定門檻分級，邊界值算高的那一級", () => {
    expect(probabilityTier(0.02).label).toBe("灰");
    expect(probabilityTier(0.03).label).toBe("青");
    expect(probabilityTier(0.049).label).toBe("青");
    expect(probabilityTier(0.05).label).toBe("綠");
    expect(probabilityTier(0.1).label).toBe("黃");
    expect(probabilityTier(0.2).label).toBe("橘紅");
    expect(probabilityTier(1).label).toBe("橘紅");
    expect(probabilityTier(0).label).toBe("灰");
  });

  it("說明由低到高", () => {
    expect(probabilityLegend()).toBe("灰 0–3%、青 3–5%、綠 5–10%、黃 10–20%、橘紅 20% 以上");
  });
});
