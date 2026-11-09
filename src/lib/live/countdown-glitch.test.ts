import { describe, expect, it } from "vitest";
import {
  GLITCH_DURATION_MS,
  GLITCH_GLYPH_H,
  glitchFrameAt,
  type GlitchFrame,
  countdownPhase,
  GLITCH_LEAD_MS,
  QUIET_LEAD_MS,
  TV_OFF_MS,
  COLLAPSE_MS,
  HERO_LIT_LEAD_MS,
  heroLit,
} from "./countdown-glitch";

const frame = (t: number): GlitchFrame => {
  const result = glitchFrameAt(t);
  if (!result) throw new Error(`no frame at ${t}`);
  return result;
};
const digits = (f: GlitchFrame) => [...new Set(f.bands.map((b) => b.text))];

describe("glitchFrameAt", () => {
  it("範圍外沒有畫面，交回一般倒數", () => {
    expect(glitchFrameAt(-1)).toBeNull();
    expect(glitchFrameAt(GLITCH_DURATION_MS)).toBeNull();
  });

  it("每秒穩定時顯示 10 到 1 的完整數字", () => {
    for (let i = 0; i < 10; i++) {
      const f = frame(i * 1000 + 290);
      expect(digits(f)).toEqual([10 - i]);
      expect(f.shards).toEqual([]);
    }
  });

  it("換數字時新舊數字混在一起，切片仍涵蓋整個數字", () => {
    const seen = new Set<number | null>();
    for (let t = 2800; t < 3260; t += 40) for (const v of digits(frame(t))) seen.add(v);
    expect(seen.has(8)).toBe(true);
    expect(seen.has(7)).toBe(true);
    const bands = frame(3000).bands;
    expect(bands.reduce((sum, b) => sum + b.h, 0)).toBe(GLITCH_GLYPH_H);
  });

  it("從空白切入 10，最後從 1 切到空白", () => {
    expect(digits(frame(0))).toContain(10);
    expect(digits(frame(GLITCH_DURATION_MS - 1))).not.toContain(10);
    for (const v of digits(frame(GLITCH_DURATION_MS - 1))) expect([1, null]).toContain(v);
  });

  it("切割前完整的數字會抖動，抖動時不切開", () => {
    const shaking: GlitchFrame[] = [];
    for (let t = 300; t < 800; t += 10) {
      const f = frame(t);
      if (f.shakeX !== 0) shaking.push(f);
    }
    expect(shaking.length).toBeGreaterThan(0);
    for (const f of shaking) expect(f.bands).toHaveLength(1);
  });

  it("紅青線全程不間斷變動，不會停在 0", () => {
    let previous = "";
    for (let t = 0; t < GLITCH_DURATION_MS; t += 33) {
      const { rx, ry } = frame(t).fringe;
      expect(Math.hypot(rx, ry)).toBeGreaterThan(0.4);
      const key = `${rx},${ry}`;
      expect(key).not.toBe(previous);
      previous = key;
    }
  });

  it("同一個時間點永遠得到同一格", () => {
    expect(frame(5123)).toEqual(frame(5123));
  });
});

describe("countdownPhase", () => {
  const target = 1_000_000_000;
  const at = (ms: number) => countdownPhase(target + ms, target);
  const offAt = -GLITCH_LEAD_MS + GLITCH_DURATION_MS;

  it("依序經過一般、只留數字、特效、關機、消失", () => {
    expect(at(-QUIET_LEAD_MS - 1).phase).toBe("count");
    expect(at(-QUIET_LEAD_MS).phase).toBe("quiet");
    expect(at(-GLITCH_LEAD_MS).phase).toBe("glitch");
    expect(at(offAt).phase).toBe("off");
    expect(at(offAt + TV_OFF_MS + COLLAPSE_MS).phase).toBe("gone");
  });

  it("回傳下一個切換時間", () => {
    expect(at(-QUIET_LEAD_MS - 10).next).toBe(target - QUIET_LEAD_MS);
    expect(at(-QUIET_LEAD_MS).next).toBe(target - GLITCH_LEAD_MS);
    expect(at(offAt + TV_OFF_MS + COLLAPSE_MS).next).toBeNull();
  });

  it("開賽後才打開頁面就直接消失", () => {
    expect(at(60_000).phase).toBe("gone");
  });
});

describe("heroLit（使用者 2026-11-09：倒數時標頭光暈自動亮起，結束後恢復）", () => {
  const T = 1_000_000_000;
  it("開賽前 1 分鐘前不亮，下一次在 1 分鐘前判斷", () => {
    expect(heroLit(T - HERO_LIT_LEAD_MS - 1, T)).toEqual({
      lit: false,
      next: T - HERO_LIT_LEAD_MS,
    });
  });
  it("1 分鐘前起亮著，直到倒數整塊收起（與 countdownPhase 的 gone 同時）", () => {
    expect(heroLit(T - HERO_LIT_LEAD_MS, T).lit).toBe(true);
    const { next } = heroLit(T, T);
    expect(countdownPhase(next! - 1, T).phase).not.toBe("gone");
    expect(countdownPhase(next!, T).phase).toBe("gone");
    expect(heroLit(next!, T)).toEqual({ lit: false, next: null });
  });
});
