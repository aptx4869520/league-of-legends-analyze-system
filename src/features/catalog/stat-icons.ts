/**
 * 英雄數值代碼（含每級成長）→ 圖示，與 Base Stats 面板（champion-stats-panel.tsx）的圖示相同。
 * 獨立成伺服器、用戶端都能用的模組：面板是用戶端元件，伺服器端的改版差異不能呼叫它匯出的函式
 * （使用者 2026-11-12：改版差異要標示圖片）。改面板圖示時這裡一起改。
 */
import {
  Droplet,
  Footprints,
  Heart,
  HeartPulse,
  type LucideIcon,
  Ruler,
  Shield,
  ShieldPlus,
  Sword,
  Zap,
} from "@/features/common/icons";

const ICONS: Record<string, LucideIcon> = {
  hp: Heart,
  mp: Droplet,
  attackdamage: Sword,
  attackspeed: Zap,
  armor: Shield,
  spellblock: ShieldPlus,
  hpregen: HeartPulse,
  mpregen: Droplet,
  movespeed: Footprints,
  attackrange: Ruler,
};

export function statIcon(key: string): LucideIcon | null {
  return ICONS[key.replace(/perlevel$/, "")] ?? null;
}
