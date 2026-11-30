import { ClipboardList, CoachHeadsetRole, UserRound } from "@/features/common/icons";
import { RoleIcon } from "@/features/common/viz";

/**
 * 轉會卡與搜尋下拉選單共用的位置圖示（ADR-496）：五個路線用遊戲內路線圖示；三種教練各自不同的圖示，
 * 維持原本教練圖示的灰色（只讓關鍵處有顏色）。主教練＝耳機麥克風（使用者 2026-11-28 由皇冠改）、BP（戰術）教練＝戰術板、其他教練＝人形。
 * 伺服器與用戶端元件都會用，不加 "use client"。
 */
export const TRANSFER_ROLE_NAMES: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
  coach: "Head Coach：主教練",
  strategic: "BP Coach：戰術（BP）教練（Leaguepedia 職稱 Strategic Coach）",
  staff: "Coach：其他教練（一般、助理、定位等）",
};

/** 英文介面（公開站英文版）的位置名稱。 */
export const TRANSFER_ROLE_NAMES_EN: Record<string, string> = {
  ...TRANSFER_ROLE_NAMES,
  coach: "Head Coach",
  strategic: "BP Coach (Strategic Coach on Leaguepedia)",
  staff: "Coach (assistant, positional and other coaches)",
};

/** 依介面語言取位置名稱。 */
/** 公開站中文版的位置名稱（使用者 2026-11-24：標籤也翻成中文）。 */
export const TRANSFER_ROLE_NAMES_ZH: Record<string, string> = {
  top: "上路",
  jungle: "打野",
  mid: "中路",
  bot: "下路",
  support: "輔助",
  coach: "主教練",
  strategic: "BP 教練（Leaguepedia 職稱 Strategic Coach）",
  staff: "其他教練（一般、助理、定位等）",
};

/** 依介面語言取位置名稱：en 英文、zh-all（公開站中文版）中文、zh（站內版）維持原本的英文＋中文說明。 */
export const transferRoleName = (role: string, lang: "zh" | "zh-all" | "en" = "zh") =>
  (lang === "en"
    ? TRANSFER_ROLE_NAMES_EN
    : lang === "zh-all"
      ? TRANSFER_ROLE_NAMES_ZH
      : TRANSFER_ROLE_NAMES)[role] ?? role;

/** 短的位置名稱（表頭、名次前），站內版與英文版是 Top／Jungle…，公開站中文版是上路／打野…。 */
export const roleShort = (role: string, lang: "zh" | "zh-all" | "en" = "zh") =>
  lang === "zh-all"
    ? (TRANSFER_ROLE_NAMES_ZH[role]?.split("（")[0] ?? role)
    : (TRANSFER_ROLE_NAMES[role]?.split("：")[0] ?? role);

export function TransferRoleIcon({ role, size = 16 }: { role: string; size?: number }) {
  const cls = "text-muted";
  if (role === "coach") return <CoachHeadsetRole size={size} aria-hidden="true" className={cls} />;
  if (role === "strategic") return <ClipboardList size={size} aria-hidden="true" className={cls} />;
  if (role === "staff") return <UserRound size={size} aria-hidden="true" className={cls} />;
  return <RoleIcon role={role} size={size} />;
}
