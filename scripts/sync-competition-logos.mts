/**
 * 下載賽事 Logo（lolesports 首頁的賽事列表）到 data/cache/media/competitions/。
 *   npm run sync:logos
 * 公開網頁擷取，非官方 API；只請求首頁一次，再逐一下載對應到本機賽事的圖片。
 */
import { getDatabase } from "@/server/db/client";
import { GprError } from "@/server/providers/lolesports-gpr/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { syncCompetitionLogos } from "@/server/services/media/competition-logos";

try {
  const { matched, saved } = await syncCompetitionLogos({
    competitions: new EsportsRepository(getDatabase()).competitions(),
    log: (m) => console.log(m),
  });
  console.log(`完成：對應 ${matched} 個賽事，存下 ${saved} 個 Logo`);
} catch (e) {
  if (e instanceof GprError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}
