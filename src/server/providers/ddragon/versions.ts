/** 比較 "16.21.1" 形式的版本號。 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * 依目標選擇 Data Dragon 版本（RESEARCH_SOURCES §3.1）：
 * - 未指定：最新版本。
 * - "16.21"：該 patch 的最新 build（同 patch 可能有修正版）。
 * - "16.21.1"：必須完全相符。
 * 找不到時回傳 null，不可默默換成其他版本。
 */
export function selectVersion(versions: readonly string[], target?: string): string | null {
  const sorted = [...versions].sort((a, b) => compareVersions(b, a));
  if (!target) return sorted[0] ?? null;
  const parts = target.split(".");
  if (parts.length >= 3) return sorted.includes(target) ? target : null;
  const prefix = `${parts[0]}.${parts[1]}.`;
  return sorted.find((v) => v.startsWith(prefix)) ?? null;
}
