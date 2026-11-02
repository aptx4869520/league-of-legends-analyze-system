import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/**
 * 驗證 eslint.config.mjs 的模組邊界規則確實生效（A-02）。
 * 以虛擬檔案路徑 lint 單行 import，不需要建立實際檔案。
 */
const eslint = new ESLint({ cwd: path.resolve(__dirname, "..") });

async function restrictedImportErrors(filePath: string, source: string): Promise<number> {
  const [result] = await eslint.lintText(`${source}\nexport {};\n`, { filePath });
  return result.messages.filter((m) => m.ruleId === "no-restricted-imports").length;
}

const cases: Array<[string, string, string, boolean]> = [
  // [描述, 檔案路徑, import 敘述, 是否應被禁止]
  ["UI → db", "src/app/x/page.tsx", 'import "@/server/db/client";', true],
  ["UI → providers", "src/features/x/a.tsx", 'import "@/server/providers/ddragon";', true],
  ["UI → repositories", "src/app/x/page.tsx", 'import "@/server/repositories/x";', true],
  ["UI → better-sqlite3", "src/features/x/a.ts", 'import "better-sqlite3";', true],
  [
    "UI → services",
    "src/app/x/page.tsx",
    'import "@/server/services/health/health-service";',
    false,
  ],
  ["UI → lib", "src/features/x/a.tsx", 'import "@/lib/config/features";', false],
  ["lib → server", "src/lib/x.ts", 'import "@/server/services/health/health-service";', true],
  ["lib → features", "src/lib/x.ts", 'import "@/features/x/a";', true],
  ["server → app", "src/server/services/x.ts", 'import "@/app/page";', true],
  ["services → db", "src/server/services/x.ts", 'import "@/server/db/client";', false],
  ["providers → db", "src/server/providers/x.ts", 'import "@/server/db/client";', true],
  ["providers → services", "src/server/providers/x.ts", 'import "@/server/services/x";', true],
  ["relative parent import", "src/app/x/page.tsx", 'import "../../server/db/client";', true],
  ["sibling relative import", "src/server/db/x.ts", 'import "./migrations";', false],
  ["providers → lib", "src/server/providers/x.ts", 'import "@/lib/domain/data-mode";', false],
  ["UI → secrets", "src/app/x/page.tsx", 'import "@/server/secrets/secret-store";', true],
  [
    "providers → secrets",
    "src/server/providers/x.ts",
    'import "@/server/secrets/secret-store";',
    true,
  ],
  [
    "services → secrets",
    "src/server/services/x.ts",
    'import "@/server/secrets/secret-store";',
    false,
  ],
];

describe("module boundaries", () => {
  it.each(cases)("%s", async (_name, filePath, source, forbidden) => {
    const errors = await restrictedImportErrors(filePath, source);
    expect(errors > 0).toBe(forbidden);
  });
});
