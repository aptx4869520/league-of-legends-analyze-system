import { redirect } from "next/navigation";

/** 頂部「BP 看板」分頁已改為「即時分析」（ADR-035）；單局 BP 看板仍在系列賽的各局頁面。 */
export default function DraftIndexPage() {
  redirect("/live");
}
