import { describe, expect, it } from "vitest";
import { fetchLiquipediaEvents, parseEventInfobox } from "./event-info";

describe("parseEventInfobox", () => {
  it("讀多地點、正規化國名、解析美元獎金", () => {
    const text =
      "{{Infobox league\n|country=Korea\n|city=Seoul\n|country2=USA\n|city2=Los Angeles\n|prizepoolusd=5,000,000\n}}";
    expect(parseEventInfobox("X", text)).toEqual({
      page: "X",
      locations: [
        { country: "South Korea", city: "Seoul" },
        { country: "United States", city: "Los Angeles" },
      ],
      prizeUsd: 5000000,
    });
  });

  it("沒有地點也沒有獎金回傳 null；獎金空白為 null", () => {
    expect(parseEventInfobox("X", "{{Infobox league\n|prizepool=\n}}")).toBeNull();
    expect(parseEventInfobox("X", "|country=France\n|prizepoolusd=")?.prizeUsd).toBeNull();
  });
});

describe("fetchLiquipediaEvents", () => {
  it("沿轉址對回要求的頁名，User-Agent 帶聯絡方式", async () => {
    let ua = "";
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      ua = (init?.headers as Record<string, string>)["User-Agent"];
      return new Response(
        JSON.stringify({
          query: {
            redirects: [{ from: "A/2026", to: "B/2026" }],
            pages: {
              "1": {
                title: "B/2026",
                revisions: [{ slots: { main: { "*": "|country=Brazil\n|prizepoolusd=1000000" } } }],
              },
              "-1": { title: "C/2026", missing: "" },
            },
          },
        }),
      );
    }) as typeof fetch;
    const out = await fetchLiquipediaEvents(["A/2026", "C/2026"], {
      contact: "someone@example.com",
      fetchImpl,
      sleep: async () => {},
    });
    expect(ua).toContain("someone@example.com");
    expect(out.get("A/2026")?.prizeUsd).toBe(1000000);
    expect(out.has("C/2026")).toBe(false);
  });
});
