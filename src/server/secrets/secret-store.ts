import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * 本機金鑰儲存（ADR-018，修訂 ADR-015 的存放位置）。
 *
 * - 優先順序：環境變數（.env）> 本機檔案 `data/local-secrets.json`。
 * - 檔案在 gitignore 的 `data/` 下，權限 0600，原子寫入（先寫暫存檔再改名）。
 * - 本模組不記錄 log、不丟出含金鑰的錯誤訊息；對外只提供遮罩後的狀態。
 * - 只有 server services 可以使用（eslint 邊界規則禁止 UI 與 provider 匯入）。
 */
export const SECRET_NAMES = [
  "RIOT_API_KEY",
  "ANTHROPIC_API_KEY",
  "LEAGUEPEDIA_BOT_USER",
  "LEAGUEPEDIA_BOT_PASSWORD",
] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

const fileSchema = z.object({
  version: z.literal(1),
  secrets: z.partialRecord(z.enum(SECRET_NAMES), z.string().min(1).max(500)).default({}),
  /** 最近一次驗證結果（不含金鑰本身）。 */
  checks: z
    .partialRecord(
      z.enum(SECRET_NAMES),
      z.object({ ok: z.boolean(), message: z.string().max(200), at: z.string() }),
    )
    .default({}),
});
type SecretFile = z.infer<typeof fileSchema>;

export interface SecretStatus {
  name: SecretName;
  source: "env" | "file" | "none";
  /** 只顯示末 4 碼，例如「••••1a2b」。未設定時為 null。 */
  masked: string | null;
  lastCheck: { ok: boolean; message: string; at: string } | null;
}

export function defaultSecretsPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const configured = env.SECRETS_PATH?.trim();
  return configured
    ? path.resolve(configured)
    : path.join(process.cwd(), "data", "local-secrets.json");
}

export function maskSecret(value: string): string {
  const tail = value.length > 8 ? value.slice(-4) : "";
  return `••••${tail}`;
}

export class SecretStore {
  constructor(
    private readonly filePath: string = defaultSecretsPath(),
    private readonly env: Readonly<Record<string, string | undefined>> = process.env,
  ) {}

  private read(): SecretFile {
    if (!existsSync(this.filePath)) return { version: 1, secrets: {}, checks: {} };
    try {
      return fileSchema.parse(JSON.parse(readFileSync(this.filePath, "utf8")));
    } catch {
      // 檔案損毀時視為未設定；不把檔案內容放進錯誤訊息。
      return { version: 1, secrets: {}, checks: {} };
    }
  }

  private write(data: SecretFile) {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    renameSync(tmp, this.filePath);
    try {
      chmodSync(this.filePath, 0o600);
    } catch {
      // Windows 等不支援 chmod 的環境略過。
    }
  }

  /** 取得金鑰本身：只給 server 端呼叫外部 API 時使用，切勿回傳給 UI。 */
  get(name: SecretName): string | null {
    const fromEnv = this.env[name]?.trim();
    if (fromEnv) return fromEnv;
    return this.read().secrets[name] ?? null;
  }

  status(name: SecretName): SecretStatus {
    const fromEnv = this.env[name]?.trim();
    const file = this.read();
    const value = fromEnv || file.secrets[name] || null;
    return {
      name,
      source: fromEnv ? "env" : value ? "file" : "none",
      masked: value ? maskSecret(value) : null,
      lastCheck: file.checks[name] ?? null,
    };
  }

  set(name: SecretName, value: string) {
    const data = this.read();
    data.secrets[name] = value;
    delete data.checks[name];
    this.write(data);
  }

  remove(name: SecretName) {
    const data = this.read();
    delete data.secrets[name];
    delete data.checks[name];
    this.write(data);
  }

  recordCheck(name: SecretName, ok: boolean, message: string, at: Date = new Date()) {
    const data = this.read();
    data.checks[name] = { ok, message: message.slice(0, 200), at: at.toISOString() };
    this.write(data);
  }
}
