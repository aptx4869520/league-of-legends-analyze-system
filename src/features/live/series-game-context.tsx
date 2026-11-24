"use client";

import { createContext, useContext, useMemo, useState } from "react";

/**
 * 系列賽頁目前看的局數（使用者 2026-11-06）：主欄的 Game 分頁與右欄的虎撲卡分屬不同區塊，由這裡共用。
 * 沒有 Provider（LIVE 頁）或沒有分頁在選局（其他分類）時為 null，虎撲卡顯示全場。
 * picked 是精簡列 G1 G2 G3 點選的局：總覽分頁用來標示，BP 分頁用來切換。
 */
const SeriesGameContext = createContext<{
  game: number | null;
  setGame: (game: number | null) => void;
  picked: number | null;
  pick: (game: number | null) => void;
} | null>(null);

export function SeriesGameProvider({ children }: { children: React.ReactNode }) {
  const [game, setGame] = useState<number | null>(null);
  const [picked, pick] = useState<number | null>(null);
  const value = useMemo(() => ({ game, setGame, picked, pick }), [game, picked]);
  return <SeriesGameContext.Provider value={value}>{children}</SeriesGameContext.Provider>;
}

export function useSeriesGame() {
  return useContext(SeriesGameContext);
}
