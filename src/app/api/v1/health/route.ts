import { connection } from "next/server";
import { getDatabase } from "@/server/db/client";
import { checkHealth } from "@/server/health/health-service";

export async function GET() {
  // 同步資料庫查詢必須在請求時執行，不可被預先渲染。
  await connection();
  const report = checkHealth(getDatabase);
  return Response.json(
    { data: report, meta: { source: "local-app" } },
    { status: report.status === "ok" ? 200 : 503 },
  );
}
