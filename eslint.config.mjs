import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * 模組邊界（ARCHITECTURE.md、A-02）。
 *
 *   src/lib            共用純邏輯（domain 型別、設定）；不得依賴 server、features、app
 *   src/app            路由與頁面組裝
 *   src/features       功能 UI
 *   src/server/services  UI 唯一可呼叫的伺服器入口
 *   src/server/db、repositories  儲存層；只有 services 可用
 *   src/server/providers 外部資料 adapter；不得碰資料庫、services 或 UI
 */
const NO_PARENT_RELATIVE = {
  group: ["../*", "../**"],
  message: "跨資料夾請使用 @/ 別名，讓邊界規則可以檢查。",
};

const UI_FORBIDDEN = [
  NO_PARENT_RELATIVE,
  {
    group: ["@/server/db", "@/server/db/*", "@/server/repositories", "@/server/repositories/*"],
    message: "UI 不可直接存取儲存層，請透過 @/server/services。",
  },
  {
    group: ["@/server/providers", "@/server/providers/*"],
    message: "UI 不可直接呼叫資料來源 adapter，請透過 @/server/services。",
  },
  {
    group: ["@/server/secrets", "@/server/secrets/*"],
    message: "UI 不可直接讀取金鑰，請透過 @/server/services（只會回傳遮罩後的狀態）。",
  },
];

const UI_FORBIDDEN_PATHS = [{ name: "better-sqlite3", message: "UI 不可直接使用資料庫 driver。" }];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    ".next-*/**",
    ".claude/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "data/**",
  ]),
  {
    files: ["src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            NO_PARENT_RELATIVE,
            {
              group: ["@/server", "@/server/*", "@/features", "@/features/*", "@/app", "@/app/*"],
              message: "src/lib 是共用純邏輯，不可依賴 server、features 或 app。",
            },
          ],
          paths: UI_FORBIDDEN_PATHS,
        },
      ],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}", "src/features/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: UI_FORBIDDEN, paths: UI_FORBIDDEN_PATHS }],
    },
  },
  {
    files: ["src/server/**/*.{ts,tsx}"],
    ignores: ["src/server/providers/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            NO_PARENT_RELATIVE,
            {
              group: ["@/features", "@/features/*", "@/app", "@/app/*"],
              message: "伺服器程式不可依賴 UI。",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/providers/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            NO_PARENT_RELATIVE,
            {
              group: [
                "@/server/db",
                "@/server/db/*",
                "@/server/repositories",
                "@/server/repositories/*",
                "@/server/services",
                "@/server/services/*",
                "@/server/secrets",
                "@/server/secrets/*",
                "@/features",
                "@/features/*",
                "@/app",
                "@/app/*",
              ],
              message:
                "Provider adapter 只負責取得與轉換資料，不可存取資料庫、金鑰、services 或 UI（金鑰由呼叫端傳入）。",
            },
          ],
          paths: UI_FORBIDDEN_PATHS,
        },
      ],
    },
  },
]);

export default eslintConfig;
