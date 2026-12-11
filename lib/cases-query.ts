import type {
  Case,
  CaseFilters,
  CasePagination,
  TrancheSummary,
} from "@/app/api/cases/types";

/** Page size used by the Cases list page. The backend caps it at 500. */
export const CASES_PAGE_SIZE = 50;

/** Query-string keys the Cases API understands. Anything else is dropped. */
const FILTER_KEYS = [
  "status",
  "caseNumber",
  "recdEG",
  "categoryId",
  "userId",
  "tranche",
  "page",
  "pageSize",
  "sortBy",
  "sortDir",
] as const;

/**
 * Query string the browser sends to /api/cases for a set of filters.
 * `userId` is deliberately not sent (the list has always shown every user's
 * cases; the old hook had that line commented out).
 */
export function buildCasesQuery(filters: CaseFilters): string {
  const p = new URLSearchParams();
  if (filters.status) p.set("status", filters.status);
  if (filters.caseNumber) p.set("caseNumber", filters.caseNumber);
  if (filters.recdEG !== undefined) p.set("recdEG", String(filters.recdEG));
  if (filters.categoryId) p.set("categoryId", filters.categoryId);
  if (filters.tranche) p.set("tranche", filters.tranche);
  if (filters.page !== undefined) p.set("page", String(filters.page));
  if (filters.pageSize !== undefined)
    p.set("pageSize", String(filters.pageSize));
  if (filters.sortBy) p.set("sortBy", filters.sortBy);
  if (filters.sortDir) p.set("sortDir", filters.sortDir);
  return p.toString();
}

/** Query string the Next.js proxy forwards to the backend (whitelisted). */
export function buildBackendCasesQuery(searchParams: URLSearchParams): string {
  const out = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = searchParams.get(key);
    if (value !== null && value !== "") out.set(key, value);
  }
  return out.toString();
}

export interface ParsedCasesBody {
  cases: Case[];
  pagination?: CasePagination;
}

/** Accepts both backend shapes: a plain array (old) or a page envelope. */
export function parseBackendCases(body: unknown): ParsedCasesBody {
  if (Array.isArray(body)) return { cases: body as Case[] };
  if (body && typeof body === "object" && Array.isArray((body as any).items)) {
    const b = body as {
      items: Case[];
      total?: number;
      page?: number;
      pageSize?: number;
      totalPages?: number;
    };
    return {
      cases: b.items,
      pagination: {
        total: Number(b.total ?? b.items.length),
        page: Number(b.page ?? 1),
        pageSize: Number(b.pageSize ?? b.items.length),
        totalPages: Number(b.totalPages ?? 1),
      },
    };
  }
  return { cases: [] };
}

/**
 * Highest tranche in natural order (T2 … T8a, T8b … T10 … T13). The backend
 * already sorts, but this keeps the choice correct if the order ever changes.
 */
export function latestTranche(tranches: TrancheSummary[]): string | undefined {
  const rank = (label: string): [number, string] => {
    const m = /^T(\d+)(.*)$/i.exec(label.trim());
    return m ? [Number(m[1]), m[2].toLowerCase()] : [-1, label];
  };
  let best: TrancheSummary | undefined;
  for (const t of tranches) {
    if (!best) {
      best = t;
      continue;
    }
    const [an, ar] = rank(t.tranche);
    const [bn, br] = rank(best.tranche);
    if (an > bn || (an === bn && ar > br)) best = t;
  }
  return best?.tranche;
}

// ---------------------------------------------------------------------------
// Cases list page: filters live in the URL (?q=&status=&tranche=&page=)
// so a refresh, the back button and a pasted link all show the same page.
// ---------------------------------------------------------------------------

export interface CasesListState {
  q: string;
  status: "all" | "pending" | "approved" | "rejected" | "under_review";
  /** "all" or an exact tranche label such as "T8a". */
  tranche: string;
  page: number;
}

const STATUS_VALUES = ["pending", "approved", "rejected", "under_review"];

export function parseCasesListState(params: URLSearchParams): CasesListState {
  const status = params.get("status") ?? "all";
  const page = Math.floor(Number(params.get("page") ?? "1"));
  return {
    q: params.get("q") ?? "",
    status: (STATUS_VALUES.includes(status)
      ? status
      : "all") as CasesListState["status"],
    tranche: params.get("tranche") || "all",
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  };
}

/** Default values are left out so the URL stays short. */
export function casesListStateToParams(state: CasesListState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.q.trim()) p.set("q", state.q.trim());
  if (state.status !== "all") p.set("status", state.status);
  if (state.tranche !== "all") p.set("tranche", state.tranche);
  if (state.page > 1) p.set("page", String(state.page));
  return p;
}

export function casesListStateToFilters(state: CasesListState): CaseFilters {
  const filters: CaseFilters = {
    page: state.page,
    pageSize: CASES_PAGE_SIZE,
    sortBy: "caseNumber",
    sortDir: "desc",
  };
  if (state.q.trim()) filters.caseNumber = state.q.trim();
  if (state.status !== "all") filters.status = state.status;
  if (state.tranche !== "all") filters.tranche = state.tranche;
  return filters;
}
