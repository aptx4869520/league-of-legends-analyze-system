/**
 * 隊伍背景素材（TeamBackdrop 用）：合照（npm run sync:team-photos）、現役選手去背照（npm run sync:cutouts，
 * 沒有合照時並排當背景，最多 5 張）、Logo（取主色光暈）。
 */
import { teamLogoSrc } from "./media-service";
import { playerCutoutSrc } from "./player-cutouts";
import { teamPhotoSrcs } from "./team-photos";

/** 一支隊伍的背景素材：合照優先；沒有合照時用現役選手去背照並排；都沒有時只剩 Logo 主色光暈。 */
export interface TeamArt {
  key: string;
  photo: string | null;
  /** 同一年的其他合照（含 photo，主圖在前）；兩張以上時背景輪播（使用者 2026-11-25）。 */
  photos: string[];
  cutouts: string[];
  logo: string | null;
}

const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];

export function teamArt(teamId: string, players: Array<{ id: string; role?: string }>): TeamArt {
  const order = (r?: string) => {
    const i = ROLE_ORDER.indexOf(r ?? "");
    return i < 0 ? ROLE_ORDER.length : i;
  };
  const photos = teamPhotoSrcs(teamId);
  return {
    key: teamId,
    photo: photos[0] ?? null,
    photos,
    cutouts: [...players]
      .sort((a, b) => order(a.role) - order(b.role))
      .map((p) => playerCutoutSrc(p.id))
      .filter((src): src is string => !!src)
      .slice(0, 5),
    logo: teamLogoSrc(teamId),
  };
}
