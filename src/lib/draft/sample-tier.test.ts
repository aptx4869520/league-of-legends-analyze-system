import { describe, expect, it } from "vitest";
import { sampleTone } from "./sample-tier";

describe("sampleTone", () => {
  it("G：門檻 10、5、3，含邊界", () => {
    expect(sampleTone(10, "player")).toBe("text-warn");
    expect(sampleTone(9, "player")).toBe("text-warn/65");
    expect(sampleTone(5, "player")).toBe("text-warn/65");
    expect(sampleTone(4, "player")).toBe("text-muted");
    expect(sampleTone(3, "player")).toBe("text-muted");
    expect(sampleTone(2, "player")).toBe("text-muted/60");
  });

  it("H2H：門檻 40、15、3，同樣局數比 G 暗", () => {
    expect(sampleTone(40, "h2h")).toBe("text-warn");
    expect(sampleTone(39, "h2h")).toBe("text-warn/65");
    expect(sampleTone(15, "h2h")).toBe("text-warn/65");
    expect(sampleTone(14, "h2h")).toBe("text-muted");
    expect(sampleTone(10, "h2h")).toBe("text-muted");
    expect(sampleTone(2, "h2h")).toBe("text-muted/60");
  });

  it("沒有資料時最暗", () => {
    expect(sampleTone(null, "player")).toBe("text-muted/60");
    expect(sampleTone(undefined, "h2h")).toBe("text-muted/60");
    expect(sampleTone(0, "player")).toBe("text-muted/60");
  });
});
