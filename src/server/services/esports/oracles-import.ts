import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS, dbKindOf } from "@/lib/config/competitions";
import type { SourceProvider } from "@/lib/domain/provenance";
import {
  championResolver,
  convertOracleCsv,
  OE_PROVIDER_ID,
  type OeConvertResult,
} from "@/server/providers/oracles-elixir/adapter";
import { parseCsv } from "@/server/providers/oracles-elixir/csv";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { applyImport, previewImport, type ImportPreview } from "./import-service";

/** ADR-007：使用者自行下載、只在本機匯入；條款確認前標為 review-required。 */
export const OE_PROVIDER: SourceProvider = {
  id: OE_PROVIDER_ID,
  name: "Oracle's Elixir（使用者本機下載）",
  kind: "third_party",
  licenseStatus: "review-required",
  termsUrl: "https://oracleselixir.com/",
  checkedAt: null,
};

export interface OraclePreview {
  convert: OeConvertResult;
  preview: ImportPreview | null;
}

export function previewOracleCsv(
  db: Database.Database,
  text: string,
  options: { teamCodes?: Record<string, string>; locale?: string } = {},
): OraclePreview {
  const { headers, rows } = parseCsv(text);
  const leagues: Record<string, string> = {};
  const competitionInfo: Parameters<typeof convertOracleCsv>[2]["competitionInfo"] = {};
  for (const c of SUPPORTED_COMPETITIONS) {
    for (const code of c.sourceCodes?.[OE_PROVIDER_ID] ?? []) leagues[code] = c.id;
    competitionInfo[c.id] = { name: c.name, code: c.code, kind: dbKindOf(c), region: c.region };
  }
  const catalog = new CatalogRepository(db);
  const locale = options.locale ?? DEFAULT_LOCALE;
  const version = catalog.activePatch(locale)?.version;
  const champions = version
    ? catalog.champions(version, locale).map((c) => ({ id: c.id, slug: c.slug }))
    : [];
  const convert = convertOracleCsv(headers, rows, {
    leagues,
    competitionInfo,
    resolveChampion: championResolver(champions),
    teamCodes: options.teamCodes,
  });
  if (!version)
    convert.warnings.unshift(
      "尚未同步英雄資料，所有出賽英雄將留空（請先執行 npm run sync:catalog）",
    );
  return {
    convert,
    preview: convert.bundle ? previewImport(db, convert.bundle, OE_PROVIDER_ID) : null,
  };
}

export function applyOraclePreview(db: Database.Database, preview: ImportPreview) {
  return applyImport(db, preview, () => new Date(), OE_PROVIDER);
}
