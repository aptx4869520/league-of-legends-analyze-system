/**
 * 虛空巢蟲從 2024 賽季（14.01 版）才有。來源在更早的比賽可能填 0，
 * 那代表「當時沒有這個物件」，不是「沒拿到」，一律存成未知（ADR-102）。
 */
const VOID_GRUBS_FIRST_SEASON = 2024;

export function knownVoidGrubs(grubs: number | null, scheduledAt: string): number | null {
  return new Date(scheduledAt).getUTCFullYear() < VOID_GRUBS_FIRST_SEASON ? null : grubs;
}
