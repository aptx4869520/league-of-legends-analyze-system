import { permanentRedirect } from "next/navigation";

/** 使用者頁搬到設定底下（使用者 2026-11-09，ADR-272）；舊網址轉過去。 */
export default function OldAccessPage() {
  permanentRedirect("/settings/access");
}
