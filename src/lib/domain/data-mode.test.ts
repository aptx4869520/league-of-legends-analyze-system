import { describe, expect, it } from "vitest";
import { dataModeDescription, dataModeLabel } from "./data-mode";

describe("dataModeDescription", () => {
  it("名稱在前、說明在後，Delayed 註明不是延期", () => {
    expect(dataModeDescription("delayed", "in_progress")).toMatch(/^Delayed：.*不是比賽延期/);
    expect(dataModeDescription("historical", "completed")).toMatch(/^Post-game：/);
    expect(dataModeDescription("historical", "scheduled")).toMatch(/^Imported：/);
  });
});

describe("dataModeLabel", () => {
  it("已結束的匯入資料標 Post-game", () => {
    expect(dataModeLabel("historical", "completed")).toBe("Post-game");
  });
  it("還沒打完的匯入資料不標 Post-game", () => {
    expect(dataModeLabel("historical", "scheduled")).toBe("Imported");
    expect(dataModeLabel("historical", "in_progress")).toBe("Imported");
  });
  it("其他模式照原本標示", () => {
    expect(dataModeLabel("live", "in_progress")).toBe("Live");
    expect(dataModeLabel("manual", "scheduled")).toBe("Manual");
  });
});
