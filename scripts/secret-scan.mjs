/**
 * 秘密掃描（A-03）。只掃描 git 追蹤或已暫存的檔案，找出疑似 API key。
 * 規則刻意保守：寧可誤報再人工確認，也不讓真 key 進入 repository。
 */
export const SECRET_PATTERNS = [
  {
    name: "Riot API key",
    regex: /RGAPI-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  },
  { name: "Anthropic API key", regex: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "OpenAI API key", regex: /sk-(?:proj-)?[A-Za-z0-9]{32,}/ },
  { name: "GitHub token", regex: /gh[pousr]_[A-Za-z0-9]{36,}/ },
  { name: "Private key block", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  {
    name: "Assigned key in env file",
    regex: /^(?:RIOT_API_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY)[ \t]*=[ \t]*\S+/m,
  },
];

/** 不應被提交的檔名（.env.example 例外）。 */
export function isForbiddenFile(filePath) {
  const base = filePath.split("/").pop() ?? "";
  if (base === ".env.example") return false;
  return base === ".env" || base.startsWith(".env.") || /\.(pem|sqlite3?|db)$/.test(base);
}

/** 回傳檔案內容中命中的規則名稱與行號。 */
export function findSecrets(content) {
  const findings = [];
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const { name, regex } of SECRET_PATTERNS) {
      if (regex.test(line)) findings.push({ name, line: index + 1 });
    }
  });
  return findings;
}
