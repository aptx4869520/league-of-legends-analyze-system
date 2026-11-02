import { getDatabase } from "@/server/db/client";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";

/** 頂部列「資料時間」：任一來源最近一次成功同步的完成時間；沒有時為 null。 */
export function getLastDataTime(): string | null {
  return new ProvenanceRepository(getDatabase()).lastSuccessfulSync()?.finishedAt ?? null;
}
