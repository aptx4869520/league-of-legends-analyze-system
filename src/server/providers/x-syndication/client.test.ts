import { describe, expect, it } from "vitest";
import { parseTimeline } from "./client";

describe("X 嵌入時間軸解析", () => {
  it("取出推文 ID、時間、內文與網址；格式不符回空陣列", () => {
    const data = {
      props: {
        pageProps: {
          timeline: {
            entries: [
              {
                content: {
                  tweet: {
                    id_str: "2123119301636825115",
                    created_at: "Wed Nov 18 18:21:01 +0000 2026",
                    full_text: "[SOURCES] Zeus is set to reach a 3-year agreement with T1",
                    user: { screen_name: "Sheep_Esports" },
                  },
                },
              },
              { content: {} },
            ],
          },
        },
      },
    };
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
    expect(parseTimeline(html, "Sheep_Esports")).toEqual([
      {
        id: "2123119301636825115",
        at: "2026-11-18T18:21:01.000Z",
        text: "[SOURCES] Zeus is set to reach a 3-year agreement with T1",
        url: "https://x.com/Sheep_Esports/status/2123119301636825115",
        screenName: "Sheep_Esports",
      },
    ]);
    expect(parseTimeline("<html></html>", "x")).toEqual([]);
  });
});
