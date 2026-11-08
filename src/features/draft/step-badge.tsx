import { parseSlot, proOrder, proPhases, type SlotKey, type Slots } from "@/lib/draft/simulator";

/**
 * BP 步驟標示（使用者 2026-11-06：美化「Step 1 · Blue Ban」與「Blue 第 1 手禁用」，兩處統一）：
 * 陣營色隊名＋灰色小型大寫的 BAN／PICK。整行只有隊名上色：BAN 用紅色時，會和紅方隊名糊在一起。
 * step 只有自由排列時傳（格子編號）；pro 模式的手數在進度條旁邊。
 */
export function StepBadge({
  step,
  side,
  sideName,
  type,
}: {
  step?: number;
  side: "blue" | "red";
  sideName: string;
  type: "ban" | "pick";
}) {
  return (
    <span className="inline-flex items-baseline gap-2">
      <span
        className={`max-w-[10rem] truncate font-bold tracking-[0.08em] uppercase ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
      >
        {sideName}
      </span>
      <span className="bp-label">{type}</span>
      {step !== undefined && (
        <span className="text-[0.6875rem] text-muted tabular-nums">
          {String(step).padStart(2, "0")}
        </span>
      )}
    </span>
  );
}

/** 已填格子的亮度範圍（%）：下限要明顯高於空格的 10%；上限不能搶過發光的目前格。 */
const FILLED_FROM = 30;
const FILLED_TO = 60;

/**
 * 20 手進度條（使用者 2026-11-06）：依階段分組（禁 6、選 6、禁 4、選 4）。
 * 形狀比照實際的格子：禁用是正方形頭像，選用是直式原畫卡片（308:560，這裡 8×14 最接近）。
 * 已填的格子灰色、越後面越亮；目前的格子呼吸發光，和下方發光的格子呼應。
 * current 為 null 表示 BP 已完成。
 */
export function DraftProgress({
  slots,
  first,
  current,
  pulse = true,
}: {
  slots: Slots;
  first: "blue" | "red";
  current: SlotKey | null;
  /** 目前的格子要不要呼吸；開賽前關掉（步驟仍正確）。 */
  pulse?: boolean;
}) {
  const order = proOrder(first);
  const at = current ? order.indexOf(current) + 1 : order.length;
  return (
    <span
      role="img"
      aria-label={`第 ${at} 手，共 ${order.length} 手`}
      className="inline-flex items-center gap-2"
    >
      <span className="flex items-center gap-1.5">
        {proPhases(first).map((phase) => (
          <span key={phase[0]} className="flex items-center gap-0.5">
            {phase.map((key) => {
              const { type } = parseSlot(key);
              // 已填的格子用中性灰，不分藍紅（使用者 2026-11-06）：兩色亮度相同又交錯時，小尺寸下會有
              // 上下跳動的錯覺，調暗也一樣（亮度仍相等）。哪一手是誰由固定順序決定，不靠顏色也不會失去資訊。
              const isCurrent = key === current;
              const filled = !isCurrent && !!slots[key];
              const fill = isCurrent
                ? `${pulse ? "glow-slot" : ""} bg-accent/25`
                : filled
                  ? ""
                  : "bg-foreground/10";
              // 越後面越亮，填到後段整條越來越亮（使用者 2026-11-06）；每格亮度固定，填上之後不再變化。
              const lit =
                FILLED_FROM + (FILLED_TO - FILLED_FROM) * (order.indexOf(key) / (order.length - 1));
              return (
                <span
                  key={key}
                  className={`w-2 rounded-[1px] ${type === "ban" ? "h-2" : "h-3.5"} ${fill}`}
                  style={
                    filled
                      ? {
                          backgroundColor: `color-mix(in oklab, var(--foreground) ${lit}%, transparent)`,
                        }
                      : undefined
                  }
                />
              );
            })}
          </span>
        ))}
      </span>
      <span className="text-[0.6875rem] text-foreground/70 tabular-nums">
        {String(at).padStart(2, "0")}
        <span className="text-muted/70">/{order.length}</span>
      </span>
    </span>
  );
}
