import { connection } from "next/server";
import { formatDateTime } from "@/lib/format";
import { getHupuNewsService } from "@/server/services/news/hupu-news-service";
import { getTeamNewsService } from "@/server/services/news/team-news-service";
import { readTransferNews } from "@/server/services/esports/transfer-news-service";
import { pttMentions } from "@/server/services/news/ptt-search-service";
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
  playerId,
  exclude,
}: {
  /**
   * 選手頁：另外併入轉會消息管線裡提到這位選手的 PTT（中）與 X（英）貼文（使用者 2026-11-24）。
   * 隊伍頁不傳：改抓提到這支隊伍的（使用者 2026-11-25：選手頁抓選手名字，隊伍頁抓隊伍）。
   */
  playerId?: string;
  team: { id: string; name: string; code?: string };
  /** 隊名、代號、別名與現役選手 ID：只列標題提到本隊的文章。 */
  keywords: string[];
  /** 來源說明裡「只列標題提到 ___ 的文章」（選手頁傳「選手 ID」）。 */
  subject?: string;
  /** 新聞先顯示幾則（預設 5）。 */
  shown?: number;
  /** 標題符合就不列（首頁賽事新聞排除轉會消息，只留比賽、規則、賽程與討論，使用者 2026-11-25）。 */
  exclude?: RegExp;
}) {
  await connection();
  const zhKeywords = [
    ...keywords,
    ...(team.code ? (ZH_TEAM_NAMES[team.code.toLowerCase()] ?? []) : []),
  ];
  // PTT 搜尋字：選手頁用選手名字、隊伍頁用隊伍代號（PTT 標題多寫代號，例如 T1、GEN、HLE）；
  // 標題比對另外接受隊名（使用者 2026-11-25：和轉會區的規則分開）。
  const pttQuery = playerId ? (keywords[0] ?? "") : (team.code ?? team.name);
  const pttKeywords = playerId ? [keywords[0] ?? ""] : [team.code ?? "", team.name];
  const [en, zh, pttHits] = await Promise.all([
    getTeamNewsService()
      .news(team, keywords)
      .catch(() => null),
    getHupuNewsService()
      .news(zhKeywords)
      .catch(() => null),
    pttMentions(pttQuery, pttKeywords).catch(() => null),
  ]);
  let english: NewsListView | null = en
    ? {
        items: en.items.map((i) => ({
          key: i.link,
          title: i.title,
          link: i.link,
          image: null,
          date: i.publishedAt ? formatDateTime(i.publishedAt).slice(0, 5) : null,
          at: i.publishedAt ?? undefined,
        })),
        stale: en.stale,
        note: `來源：${en.source}（經 Google News 搜尋，個人非商用）。${en.stale ? "目前連不上，顯示較早取得的資料；" : ""}取得時間 ${formatDateTime(en.fetchedAt)}。只列標題提到${subject}的文章；點標題在新分頁開原文。`,
      }
    : null;
  let chinese: NewsListView | null = zh
    ? {
        items: zh.items.map((i) => ({
          key: i.id,
          title: i.title,
          link: i.link,
          image: i.image,
          date: i.publishedAt ? formatDateTime(i.publishedAt).slice(0, 5) : null,
          at: i.publishedAt ?? undefined,
        })),
        stale: zh.stale,
        note: `來源：虎撲英雄聯盟新聞（個人非商用）。虎撲一次只給最新 35 則，本站持續累積${zh.since ? `（目前從 ${formatDateTime(zh.since).slice(0, 5)} 起）` : ""}，所以較早的新聞可能沒有。${zh.stale ? "目前連不上，顯示較早取得的資料；" : ""}取得時間 ${formatDateTime(zh.fetchedAt)}。只列標題提到${subject}的文章；點標題在新分頁開虎撲原帖。`,
      }
    : null;
  // PTT 與 X（轉會消息管線，`sync:transfer-news`）：各自一個分頁（使用者 2026-11-24：分成四類）。
  // 選手頁：標題提到這位選手名字的；隊伍頁：消息比對到這支隊伍、且標題提到隊名或代號的（使用者 2026-11-25）。
  let ptt: NewsListView | null = null;
  let x: NewsListView | null = null;
  {
    const name = keywords[0]?.toLowerCase() ?? "";
    const teamNames = [team.name, team.code ?? ""]
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean);
    const extra = (readTransferNews()?.items ?? []).filter((i) => {
      if (i.source !== "ptt" && i.source !== "x") return false;
      const title = i.title.toLowerCase();
      if (playerId) return i.players.includes(playerId) && (!name || title.includes(name));
      return i.teams.includes(team.id) && teamNames.some((n) => title.includes(n));
    });
    const toItem = (i: (typeof extra)[number]) => ({
      key: i.id,
      title: i.title,
      link: i.url,
      image: null,
      date: formatDateTime(i.at).slice(0, 5),
      at: i.at,
    });
    const view = (items: ReturnType<typeof toItem>[], note: string): NewsListView | null =>
      items.length > 0 ? { items, note } : null;
    // PTT：站內搜尋（ptt-search-service），保留和比賽、表現較相關的原文；搜尋還沒有結果時退回轉會消息管線。
    ptt = pttHits
      ? pttHits.items.length > 0
        ? {
            items: pttHits.items.map((i) => ({
              key: i.id,
              title: i.title,
              link: i.url,
              image: null,
              date: formatDateTime(i.at).slice(0, 5),
              at: i.at,
            })),
            stale: pttHits.stale,
            note: `來源：PTT LoL 板站內搜尋「${pttQuery}」（個人非商用，最近約 40 篇）。只列標題提到${playerId ? subject : "隊名或代號"}的原文，分類限 [賽後] [情報] [外絮] [新聞] [討論] [閒聊]，不含回文與 [問題] [Live] [心得] [影片]。${pttHits.stale ? "目前連不上，顯示較早取得的資料；" : ""}取得時間 ${formatDateTime(pttHits.fetchedAt)}；點標題在新分頁開原文。`,
          }
        : null
      : view(
          extra.filter((i) => i.source === "ptt").map(toItem),
          `來源：PTT LoL 板（轉會消息管線，npm run sync:transfer-news），只列標題提到${playerId ? subject : "隊名或代號"}的文章；點標題在新分頁開原文。`,
        );
    x = view(
      extra.filter((i) => i.source === "x").map(toItem),
      `來源：Sheep Esports 在 X 上的貼文（轉會消息管線），只列提到${playerId ? subject : "隊名或代號"}的貼文；點標題在新分頁開原文。`,
    );
  }
  if (exclude) {
    const keep = (v: NewsListView | null): NewsListView | null => {
      if (!v) return null;
      const items = v.items.filter((i) => !exclude.test(i.title));
      return items.length > 0 ? { ...v, items } : null;
    };
    [english, chinese, ptt, x] = [keep(english), keep(chinese), keep(ptt), keep(x)];
  }
  if (!english?.items.length && !chinese?.items.length && !ptt && !x) return null;
  return <NewsSwitch english={english} chinese={chinese} ptt={ptt} x={x} shown={shown} />;
}
