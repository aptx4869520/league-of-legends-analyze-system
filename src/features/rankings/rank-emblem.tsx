/**
 * 官方立體段位徽章（客戶端 ranked-emblem，`npm run sync:rank-emblems`）；Pro SoloQ 與每日戰況共用。
 * 外框寬度固定（約高度的 1.6 倍，徽章兩側有翅膀），同一欄的文字才對齊。
 */
/**
 * 各段位徽章的視覺大小校正（使用者 2026-11-26：菁英的徽章看起來比較小）：原圖都是 96px 高，但有內容的寬度從
 * 109（金、白金）到 158（鐵）不等，窄的看起來小。依「有內容的寬度」換算到約 140px 的倍率，夾在 0.9～1.15，
 * 用 transform 縮放（不改外框寬度，欄位仍對齊）。實測寬度見 2026-11-26 對 public/ranked-emblems 的量測。
 */
const VISUAL_SCALE: Record<string, number> = {
  iron: 0.9,
  bronze: 1,
  silver: 1.08,
  gold: 1.15,
  platinum: 1.15,
  emerald: 1.11,
  diamond: 0.9,
  master: 1.09,
  grandmaster: 1.06,
  challenger: 1.13,
};

export function RankEmblem({ tier, height = 28 }: { tier: string | null; height?: number }) {
  const width = Math.round(height * 1.6);
  if (!tier) return <span className="inline-block shrink-0" style={{ width }} />;
  return (
    <span className="flex shrink-0 justify-center" style={{ width }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 本機的段位徽章 WebP */}
      <img
        src={`/ranked-emblems/${tier.toLowerCase()}.webp`}
        alt=""
        aria-hidden="true"
        className="w-auto object-contain drop-shadow-[0_2px_6px_rgb(0_0_0/0.5)]"
        style={{
          height,
          maxWidth: width,
          transform: `scale(${VISUAL_SCALE[tier.toLowerCase()] ?? 1})`,
        }}
      />
    </span>
  );
}
