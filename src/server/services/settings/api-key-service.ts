import { ANTHROPIC_KEY_PATTERN, RIOT_KEY_PATTERN, type RiotPlatform } from "@/lib/config/riot";
import { checkRiotKey, type FetchLike } from "@/server/providers/riot/client";
import {
  SECRET_NAMES,
  SecretStore,
  type SecretName,
  type SecretStatus,
} from "@/server/secrets/secret-store";

export { SECRET_NAMES, type SecretName, type SecretStatus };

export const SECRET_INFO: Record<
  SecretName,
  { label: string; hint: string; pattern: RegExp; example: string }
> = {
  RIOT_API_KEY: {
    label: "Riot API key",
    hint: "到 Riot 開發者網站登入後取得。開發用金鑰每 24 小時失效；個人金鑰（Personal）申請通過後長期有效。",
    pattern: RIOT_KEY_PATTERN,
    example: "RGAPI-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  },
  ANTHROPIC_API_KEY: {
    label: "Anthropic API key（AI 分析師用）",
    hint: "到 Anthropic Console 建立。AI 分析師（H-08）完成後才會使用，呼叫會產生費用。",
    pattern: ANTHROPIC_KEY_PATTERN,
    example: "sk-ant-…",
  },
  LEAGUEPEDIA_BOT_USER: {
    label: "Leaguepedia Bot Password 名稱",
    hint: "在 lol.fandom.com 登入後到 Special:BotPasswords 建立（只需勾選基本讀取權限）。匿名查詢常被限流，登入後額度較高（F-03、ADR-020）。",
    pattern: /^[^@\s]{1,85}@[A-Za-z0-9_ .-]{1,40}$/,
    example: "你的帳號@lolas",
  },
  LEAGUEPEDIA_BOT_PASSWORD: {
    label: "Leaguepedia Bot Password 密碼",
    hint: "建立 Bot Password 時頁面顯示一次的 32 碼密碼；遺失需重新產生。",
    pattern: /^[a-z0-9]{32}$/,
    example: "32 碼小寫英數字",
  },
};

export type SaveResult = { ok: true } | { ok: false; error: string };

/** 本機設定頁只允許從本機存取（ADR-018）。 */
export function isLocalHost(host: string | null | undefined): boolean {
  if (!host) return false;
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return ["localhost", "127.0.0.1", "[::1]"].includes(name.toLowerCase());
}

export class ApiKeyService {
  constructor(private readonly store: SecretStore = new SecretStore()) {}

  statuses(): SecretStatus[] {
    return SECRET_NAMES.map((n) => this.store.status(n));
  }

  save(name: SecretName, raw: string): SaveResult {
    const value = raw.trim();
    if (!value) return { ok: false, error: "請輸入金鑰" };
    if (this.store.status(name).source === "env") {
      return { ok: false, error: "此金鑰已由 .env 設定，請改 .env 或先移除該設定" };
    }
    if (!SECRET_INFO[name].pattern.test(value)) {
      return { ok: false, error: `格式不符，應類似 ${SECRET_INFO[name].example}` };
    }
    this.store.set(name, value);
    return { ok: true };
  }

  remove(name: SecretName): SaveResult {
    if (this.store.status(name).source === "env") {
      return { ok: false, error: "此金鑰由 .env 設定，頁面無法移除" };
    }
    this.store.remove(name);
    return { ok: true };
  }

  async testRiot(platform: RiotPlatform, fetchImpl?: FetchLike): Promise<SaveResult> {
    const key = this.store.get("RIOT_API_KEY");
    if (!key) return { ok: false, error: "尚未設定 Riot API key" };
    const result = await checkRiotKey(key, platform, fetchImpl);
    this.store.recordCheck(
      "RIOT_API_KEY",
      result.ok,
      `${platform.toUpperCase()}：${result.message}`,
    );
    return result.ok ? { ok: true } : { ok: false, error: result.message };
  }
}

export function getApiKeyService(): ApiKeyService {
  return new ApiKeyService();
}
