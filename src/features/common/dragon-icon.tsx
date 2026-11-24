import { DRAGON_LABELS, DRAGON_TYPES, type DragonType } from "@/lib/match/events";
import { dragonSoulIcon, scoreboardIcon } from "./game-icons";
import { Tip } from "./tip";

/** 小龍元素圖示：遊戲記分板用的圖示（`_<type>drake.png`）；不認得的種類顯示灰點。 */

const isDragon = (t: string): t is DragonType => (DRAGON_TYPES as readonly string[]).includes(t);

export const dragonLabel = (t: string) => (isDragon(t) ? DRAGON_LABELS[t] : "小龍");

export function DragonIcon({
  type,
  size = 16,
  tip = true,
}: {
  type: string;
  size?: number;
  /** 懸停顯示種類；外層已有說明時關閉。 */
  tip?: boolean;
}) {
  const icon = isDragon(type) ? (
    // eslint-disable-next-line @next/next/no-img-element -- 遊戲小圖示，不經 next/image 最佳化
    <img
      src={scoreboardIcon(`_${type}drake.png`)}
      // 名稱由 Tip 或旁邊的文字提供，圖示本身不重複朗讀。
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0"
    />
  ) : (
    <span
      className="block shrink-0 rounded-full bg-muted"
      style={{ width: size / 2, height: size / 2 }}
    />
  );
  return tip ? (
    <Tip label={dragonLabel(type)} mode="float">
      {icon}
    </Tip>
  ) : (
    icon
  );
}

/** 龍魂元素：第 4 條元素龍的種類（第 3 條起峽谷已轉為該元素）；不足四條或不認得回傳 null。 */
export function soulElement(dragons: readonly string[]): DragonType | null {
  const fourth = dragons.filter((d) => d !== "elder")[3];
  return fourth && isDragon(fourth) && fourth !== "elder" ? fourth : null;
}

/**
 * 一方的小龍：依取得順序列出元素圖示（不含遠古龍），取得龍魂時接上遊戲內的龍魂圖示。
 * 固定列高、圖示等大，與同一表格的數字列對齊。
 */
export function DragonStrip({
  dragons,
  reverse = false,
  size = 18,
}: {
  dragons: readonly string[];
  reverse?: boolean;
  size?: number;
}) {
  const list = dragons.filter((d) => d !== "elder");
  const soul = soulElement(dragons);
  return (
    <span className={`flex h-6 items-center gap-1 ${reverse ? "flex-row-reverse" : ""}`}>
      {list.length === 0 && <span className="inline-block w-[18px] text-center text-muted">0</span>}
      {list.map((d, i) => (
        <DragonIcon key={i} type={d} size={size} />
      ))}
      {soul && (
        <Tip label={`${DRAGON_LABELS[soul]}魂`} mode="float" align={reverse ? "left" : "right"}>
          <DragonSoulIcon
            element={soul}
            size={soulInRow(size)}
            className={`${SOUL_IN_ROW} ${reverse ? "mr-1" : "ml-1"}`}
          />
        </Tip>
      )}
    </span>
  );
}

/** 遊戲內的龍魂圖示（原圖四角是不透明的深色底：裁成菱形，只留龍魂圖案）；不認得的元素回傳 null。 */
/**
 * 龍魂和其他圖示並排時的修正（使用者 2026-11-06：改一樣大仍覺得偏下、突兀）。實測六種龍魂幾乎滿版（可見高度 94%）、
 * 亮度重心偏下（52–54%）；其他圖示四周有留白（小龍可見 62.5%、重心 46.7%）。所以方框要小一號才看起來一樣大，
 * 再往上 1px 對齊亮度重心。
 */
export const soulInRow = (rowIconSize: number) => Math.round(rowIconSize * 0.83);
export const SOUL_IN_ROW = "-translate-y-px";

export function DragonSoulIcon({
  element,
  size = 20,
  className = "",
}: {
  element: string;
  size?: number;
  className?: string;
}) {
  if (!isDragon(element) || element === "elder") return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 遊戲小圖示
    <img
      src={dragonSoulIcon(element)}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 [clip-path:polygon(50%_3%,97%_50%,50%_97%,3%_50%)] ${className}`}
    />
  );
}
