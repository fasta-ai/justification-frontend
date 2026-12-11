export type FileKey = "eg" | "recordAdmin" | "pa";

export type FileError = { file: FileKey; missing: string[]; message: string };

export type PerTranche = {
  tranche: string;
  toCreate: number;
  all3: number;
  partial: number;
  approved: number;
  rejected: number;
  pending: number;
  skippedExisting: number;
  skippedForReview: number;
};

export type Totals = {
  rowsRead: { eg: number; recordAdmin: number; pa: number };
  inScopeKeys: number;
  toCreate: number;
  all3: number;
  partial: number;
  skippedExisting: number;
  skippedForReview: number;
  problemRows: number;
  outOfScopeRows: number;
};

export type SkippedForReview = {
  key: string;
  tranche: string;
  caseNumber: string;
  refs: Partial<Record<FileKey, string>>;
  reasons: string[];
};

export type SkippedExisting = {
  key: string;
  ref: string;
  tranche: string;
  caseNumber: string;
};

export type ProblemRow = {
  file: FileKey;
  excelRowNumber: number;
  ref: string;
  reason: string;
};

export type SampleRow = {
  caseNumber: string;
  tranche: string;
  status: "approved" | "rejected" | "pending";
  ref: string;
  sources: FileKey[];
  hasJustification: boolean;
  createdAt: string | null;
  warnings: string[];
};

export type Preview = {
  totals: Totals;
  perTranche: PerTranche[];
  statusCounts: { approved: number; rejected: number; pending: number };
  outOfScope: Record<string, number>;
  skippedExisting: SkippedExisting[];
  skippedExistingInfo: { limit: number; shown: number; omitted: number };
  skippedForReview: SkippedForReview[];
  problemRows: ProblemRow[];
  sample: SampleRow[];
  sampleInfo: { limit: number; shown: number; omitted: number };
};

export type PreviewResponse =
  | ({ ok: true } & Preview)
  | { ok: false; fileErrors: FileError[]; message?: string };

export type ApplyResponse =
  | { ok: true; batchId: string; createdCount: number; preview: Preview }
  | {
      ok: false;
      message?: string;
      fileErrors?: FileError[];
      preview?: Preview;
      createdCount?: number;
    };

export type Batch = {
  id: string;
  createdAt: string;
  user: { id: string | null; email: string | null; name: string | null };
  sourceFiles: { eg: string | null; recordAdmin: string | null; pa: string | null };
  status: "applied" | "rolled_back" | "partially_rolled_back";
  createdCount: number;
  summary: {
    totals: Totals;
    perTranche: PerTranche[];
    statusCounts: { approved: number; rejected: number; pending: number };
  };
  rolledBackAt: string | null;
  rolledBackByName: string | null;
  rolledBackByEmail: string | null;
  rollbackDetails: {
    deleted: number;
    alreadyGone: number;
    keptEdited: number;
  } | null;
};

export type RollbackResponse =
  | {
      ok: true;
      batchId: string;
      deleted: number;
      alreadyGone: number;
      keptEdited: number;
      status: string;
      message: string;
    }
  | {
      ok: false;
      message: string;
      edited?: { caseId: string; caseNumber: string; tranche: string }[];
    };

function csvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function csvLine(fields: string[]): string {
  return fields.map(csvField).join(",");
}

/**
 * Build the downloadable "held back for review" CSV. Review rows come first,
 * followed by problem rows. The file starts with a UTF-8 BOM so Excel opens
 * Chinese text correctly.
 */
export function skippedForReviewCsv(
  rows: SkippedForReview[],
  problemRows: ProblemRow[],
): string {
  const lines: string[] = [
    csvLine([
      "Tranche",
      "Case number",
      "Key",
      "EG Ref",
      "Record Admin Ref",
      "PA Ref",
      "Reasons",
    ]),
  ];

  for (const row of rows) {
    lines.push(
      csvLine([
        row.tranche,
        row.caseNumber,
        row.key,
        row.refs.eg ?? "",
        row.refs.recordAdmin ?? "",
        row.refs.pa ?? "",
        row.reasons.join("; "),
      ]),
    );
  }

  for (const row of problemRows) {
    const egRef = row.file === "eg" ? row.ref : "";
    const recordAdminRef = row.file === "recordAdmin" ? row.ref : "";
    const paRef = row.file === "pa" ? row.ref : "";
    lines.push(
      csvLine([
        "",
        "",
        "",
        egRef,
        recordAdminRef,
        paRef,
        `Row ${row.excelRowNumber}: ${row.reason}`,
      ]),
    );
  }

  return `\uFEFF${lines.join("\n")}`;
}

/**
 * Click a temporary link to download the given text. Guarded for SSR because
 * this is only ever called from a browser event.
 */
export function downloadTextFile(
  filename: string,
  text: string,
  mime = "text/csv;charset=utf-8",
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Format an ISO timestamp in Hong Kong time, e.g.
 * "11 Dec 2026, 12:05 PM (HKT)".
 */
export function formatHkDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Hong_Kong",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";
  const dayPeriod = get("dayPeriod").toUpperCase();
  return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get(
    "minute",
  )} ${dayPeriod} (HKT)`;
}

/**
 * Pull a human-readable message out of a Nest error body. `message` may be a
 * single string or an array of validation messages.
 */
export function nestErrorMessage(
  body: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (body && typeof body === "object" && "message" in body) {
    const message = (body as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
    if (Array.isArray(message)) {
      const parts = message.filter(
        (part): part is string =>
          typeof part === "string" && part.trim().length > 0,
      );
      if (parts.length > 0) return parts.join("; ");
    }
  }
  return fallback;
}
