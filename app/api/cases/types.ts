export type StatusType = "pending" | "approved" | "rejected" | "under_review";

export interface CreateCaseDto {
  caseNumber: string;
  userId: string;
  status?: StatusType;
  justification?: string;
  recdEG?: boolean;
  catalogueData?: Record<string, any>;
  egData?: Record<string, any>;
  applicationData?: Record<string, any>;
  categoryId?: string;
  tranche?: string;
}

export interface CreateCaseResponse {
  success: boolean;
  caseId?: string;
  message?: string;
  error?: string;
}

export interface Case {
  id: string;
  caseNumber: string;
  userId: string;
  status: StatusType;
  justification?: string;
  recdEG?: boolean;
  catalogueData?: Record<string, unknown>;
  egData?: Record<string, unknown>;
  applicationData?: Record<string, unknown>;
  categoryId?: string;
  tranche?: string;
  season?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CaseFilters {
  status?: StatusType;
  caseNumber?: string;
  recdEG?: boolean;
  categoryId?: string;
  userId?: string;
  /** Exact tranche label, e.g. "T8a". */
  tranche?: string;
  /** Paging. Leave both out to get every matching case (old behaviour). */
  page?: number;
  pageSize?: number;
  sortBy?: "caseNumber" | "status" | "tranche" | "createdAt" | "updatedAt";
  sortDir?: "asc" | "desc";
}

export interface CasePagination {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface GetCasesResponse extends Partial<CasePagination> {
  success: boolean;
  cases?: Case[];
  error?: string;
}

export interface TrancheSummary {
  tranche: string;
  total: number;
  approved: number;
  rejected: number;
  pending: number;
  other: number;
}

export interface GetTranchesResponse {
  success: boolean;
  tranches?: TrancheSummary[];
  error?: string;
}

export interface UpdateCaseStatusAndJustificationDto {
  status?: "approved" | "rejected";
  justification?: string;
}

export interface UpdateCaseResponse {
  success: boolean;
  case?: Case;
  error?: string;
}

export type ReplacementSection = "eg" | "application" | "catalogue";

export interface FieldReplacement {
  section: ReplacementSection;
  fieldName: string;
  value: any;
}

export interface ReplaceFromSimilarDto {
  /** Omitted for manual entry (no similar case). */
  sourceDatasetId?: string;
  replacements: FieldReplacement[];
  actor?: {
    userId?: string;
    email?: string;
    name?: string;
  };
}

export interface ReplaceFromSimilarResponse {
  success: boolean;
  case?: Case;
  error?: string;
}

export interface CaseAuditLogEntry {
  id: string;
  targetCaseId: string;
  sourceDatasetId?: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  changedFields: Array<{
    section: "eg" | "application" | "catalogue" | "case";
    fieldName: string;
    oldValue: any;
    newValue: any;
  }>;
  createdAt: string;
}

export interface GetAuditLogsResponse {
  success: boolean;
  logs?: CaseAuditLogEntry[];
  error?: string;
}

export interface SaveCaseDataDto {
  egData?: Record<string, any>;
  catalogueData?: Record<string, any>;
  applicationData?: Record<string, any>;
  categoryId?: string;
  recdEG?: boolean;
}

export interface SaveCaseDataResponse {
  success: boolean;
  case?: Case;
  message?: string;
  error?: string;
}
