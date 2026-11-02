import type { DataMode } from "./data-mode";

/** 資料來源追溯型別（ADR-001、ADR-003、ARCHITECTURE §4、§6）。 */
export type LicenseStatus = "approved" | "review-required" | "blocked";
export type Confidence = "authoritative" | "reported" | "manual" | "simulated";
export type ProviderKind = "official" | "third_party" | "manual" | "fixture";

export interface SourceProvider {
  id: string;
  name: string;
  kind: ProviderKind;
  licenseStatus: LicenseStatus;
  termsUrl: string | null;
  checkedAt: string | null;
}

export type SyncStatus = "running" | "succeeded" | "failed";

export interface SyncRun {
  id: number;
  providerId: string;
  resource: string;
  status: SyncStatus;
  startedAt: string;
  finishedAt: string | null;
  itemsWritten: number | null;
  error: string | null;
}

export interface ObservationInput {
  providerId: string;
  syncRunId?: number | null;
  entityType: string;
  entityId: string;
  dataMode: DataMode;
  confidence: Confidence;
  licenseStatus: LicenseStatus;
  observedAt?: string | null;
  fetchedAt: string;
  rawHash?: string | null;
}

export interface ManualEditInput {
  entityType: string;
  entityId: string;
  field: string;
  before: unknown;
  after: unknown;
  reason: string;
}

/** 讓 UI 不必猜測新鮮度的通用回應 meta（ARCHITECTURE §7）。 */
export interface SourceMeta {
  source: string;
  dataMode?: DataMode;
  version?: string;
  fetchedAt: string | null;
  stale: boolean;
}
