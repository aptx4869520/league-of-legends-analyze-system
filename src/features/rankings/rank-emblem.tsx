/**
 * 官方立體段位徽章（客戶端 ranked-emblem，`npm run sync:rank-emblems`）；Pro SoloQ 與每日戰況共用。
 * 外框寬度固定（約高度的 1.6 倍，徽章兩側有翅膀），同一欄的文字才對齊。
 */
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
        style={{ height, maxWidth: width }}
      />
    </span>
  );
}
