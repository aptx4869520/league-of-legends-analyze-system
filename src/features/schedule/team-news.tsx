import { connection } from "next/server";
import { formatDateTime } from "@/lib/format";
import { getHupuNewsService } from "@/server/services/news/hupu-news-service";
import { getTeamNewsService } from "@/server/services/news/team-news-service";
import { NewsSwitch, type NewsListView } from "./news-switch";

/**
 * 虎撲標題常用的中文隊名（ADR-074）：以隊伍代碼（小寫）對應；代碼與英文名本來就會比對，這裡只補中文。
 * 只收虎撲標題實際會用、不會誤配的名稱。
 */
const ZH_TEAM_NAMES: Record<string, string[]> = {
  jdg: ["京东"],
  wbg: ["微博"],
  tes: ["滔搏"],
};

/**
 * 隊伍／選手新聞（ADR-054、074）：英文（Sheep Esports，經 Google News）與中文（虎撲）兩個清單，
 * 標題旁切換，預設英文（使用者 2026-11-05：原本的保持在英文頁面）。兩邊都取不到時整塊隱藏（ADR-043）。
 */
export async function TeamNews({
  team,
  keywords,
  subject = "隊名或現役選手",
  shown,
}: {
  team: { id: string; name: string; code?: string };
  /** 隊名、代號、別名與現役選手 ID：只列標題提到本隊的文章。 */
  keywords: string[];
  /** 來源說明裡「只列標題提到 ___ 的文章」（選手頁傳「選手 ID」）。 */
  subject?: string;
  /** 新聞先顯示幾則（預設 5）。 */
  shown?: number;
}) {
  await connection();
  const zhKeywords = [
    ...keywords,
    ...(team.code ? (ZH_TEAM_NAMES[team.code.toLowerCase()] ?? []) : []),
  ];
  const [en, zh] = await Promise.all([
    getTeamNewsService()
      .news(team, keywords)
      .catch(() => null),
    getHupuNewsService()
      .news(zhKeywords)
      .catch(() => null),
  ]);
  const english: NewsListView | null = en
    ? {
        items: en.items.map((i) => ({
          key: i.link,
          title: i.title,
          link: i.link,
          image: null,
          date: i.publishedAt ? formatDateTime(i.publishedAt).slice(0, 5) : null,
        })),
        stale: en.stale,
        note: `來源：${en.source}（經 Google News 搜尋，個人非商用）。${en.stale ? "目前連不上，顯示較早取得的資料；" : ""}取得時間 ${formatDateTime(en.fetchedAt)}。只列標題提到${subject}的文章；點標題在新分頁開原文。`,
      }
    : null;
  const chinese: NewsListView | null = zh
    ? {
        items: zh.items.map((i) => ({
          key: i.id,
          title: i.title,
          link: i.link,
          image: i.image,
          date: i.publishedAt ? formatDateTime(i.publishedAt).slice(0, 5) : null,
        })),
        stale: zh.stale,
        note: `來源：虎撲英雄聯盟新聞（個人非商用）。虎撲一次只給最新 35 則，本站持續累積${zh.since ? `（目前從 ${formatDateTime(zh.since).slice(0, 5)} 起）` : ""}，所以較早的新聞可能沒有。${zh.stale ? "目前連不上，顯示較早取得的資料；" : ""}取得時間 ${formatDateTime(zh.fetchedAt)}。只列標題提到${subject}的文章；點標題在新分頁開虎撲原帖。`,
      }
    : null;
  if (!english?.items.length && !chinese?.items.length) return null;
  return <NewsSwitch english={english} chinese={chinese} shown={shown} />;
}
