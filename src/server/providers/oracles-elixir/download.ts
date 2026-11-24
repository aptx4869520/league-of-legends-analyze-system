import {
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * 下載 Oracle's Elixir 當年 CSV（ADR-105）。官方放在公開 Google Drive 資料夾，用匿名連結取得；
 * Drive 回配額不足等錯誤時直接失敗並保留舊檔，不繞過。先用範圍請求比對檔案大小，沒變就不下載整份。
 * 配額滿時範圍請求可能還會通過，但不可用分段下載來規避配額。
 */
const FOLDER_ID = "1gLSw0RLjBbtaNy0dgnGQDAZOHIgCe-HH";
const FOLDER_URL = `https://drive.google.com/embeddedfolderview?id=${FOLDER_ID}`;
const fileUrl = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;
const REQUIRED = ["gameid", "position", "golddiffat15", "csdiffat15", "xpdiffat15"];
/** 新檔比舊檔小這麼多時，多半是下載不完整或來源出錯，不取代。 */
const MIN_SIZE_RATIO = 0.9;

export const oracleFileName = (year: number) =>
  `${year}_LoL_esports_match_data_from_OraclesElixir.csv`;

export class OracleDownloadError extends Error {}

export interface OracleSyncResult {
  status: "unchanged" | "updated";
  file: string;
  size: number;
}

/** 從公開資料夾頁面找出該年檔案的 ID；頁面格式變了就回 null。 */
export function findOracleFileId(html: string, year: number): string | null {
  const name = oracleFileName(year);
  for (const block of html.split('id="entry-').slice(1)) {
    const id = /^[A-Za-z0-9_-]+/.exec(block)?.[0];
    if (id && block.includes(`>${name}<`)) return id;
  }
  return null;
}

/** 檔案開頭必須是含必要欄位的 CSV 標頭；Drive 的錯誤頁是 HTML。 */
export function isOracleCsvHeader(head: string): boolean {
  const columns = head.split(/\r?\n/, 1)[0].split(",");
  return REQUIRED.every((c) => columns.includes(c));
}

/** 確認回應真的是 CSV，不是 Drive 的配額或警告頁。 */
function assertFileResponse(res: Response) {
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || type.includes("text/html")) {
    throw new OracleDownloadError(
      `Google Drive 沒有提供檔案（HTTP ${res.status}，${type || "無類型"}），可能是下載配額已滿；已保留舊檔，稍後再試或手動下載。`,
    );
  }
}

export async function syncOracleCsv(options: {
  year: number;
  dir: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}): Promise<OracleSyncResult> {
  const { year, dir, fetchImpl = fetch, now = () => new Date() } = options;
  const folder = await fetchImpl(FOLDER_URL);
  if (!folder.ok) throw new OracleDownloadError(`讀不到資料夾（HTTP ${folder.status}）。`);
  const id = findOracleFileId(await folder.text(), year);
  if (!id) throw new OracleDownloadError(`資料夾裡找不到 ${oracleFileName(year)}。`);
  const url = fileUrl(id);

  const probe = await fetchImpl(url, { headers: { Range: "bytes=0-4095" } });
  assertFileResponse(probe);
  const head = await probe.text();
  if (!isOracleCsvHeader(head)) {
    throw new OracleDownloadError("檔案開頭不是預期的 CSV 欄位，來源格式可能變了；已保留舊檔。");
  }
  const size = Number(/\/(\d+)$/.exec(probe.headers.get("content-range") ?? "")?.[1]);
  if (!Number.isFinite(size) || size <= 0) {
    throw new OracleDownloadError("無法從回應取得檔案大小；已保留舊檔。");
  }

  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, oracleFileName(year));
  const local = existsSync(file) ? statSync(file).size : 0;
  if (local === size) return { status: "unchanged", file, size };
  if (size < local * MIN_SIZE_RATIO) {
    throw new OracleDownloadError(
      `新檔（${size} bytes）比舊檔（${local} bytes）小太多；已保留舊檔。`,
    );
  }

  const res = await fetchImpl(url);
  assertFileResponse(res);
  if (!res.body) throw new OracleDownloadError("回應沒有內容；已保留舊檔。");
  // 先寫暫存檔，完整驗證後才改名，下載中斷也不影響舊檔。
  const tmp = `${file}.tmp`;
  try {
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(tmp));
    const got = statSync(tmp).size;
    if (got !== size)
      throw new OracleDownloadError(`下載不完整（${got}／${size} bytes）；已保留舊檔。`);
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
  writeFileSync(
    path.join(dir, `${year}.meta.json`),
    `${JSON.stringify(
      {
        source: "oracles-elixir",
        sourceUrl: url,
        fetchedAt: now().toISOString(),
        size,
        basis: "personal-noncommercial",
      },
      null,
      2,
    )}\n`,
  );
  return { status: "updated", file, size };
}
