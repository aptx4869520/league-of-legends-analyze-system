import { MapPinned } from "@/features/common/icons";

/**
 * 「全部賽區」的標誌，取代原本的地球圖示（地球容易被看成「國際賽」）。
 * 使用者 2026-11-28 先選 R4（三個賽區 Logo 並排），看過實際效果後改成 R1 摺疊地圖（帶地標，lucide MapPinned）。
 * 集中在這裡，之後要換只改一處。
 */
export function AllRegionsMark({ size = 16 }: { size?: number }) {
  return <MapPinned size={size} aria-hidden="true" className="shrink-0" />;
}
