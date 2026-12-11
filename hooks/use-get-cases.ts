import { useState, useCallback, useEffect, useRef } from "react";
import type {
  Case,
  CaseFilters,
  CasePagination,
  GetCasesResponse,
} from "@/app/api/cases/types";
import { useAuth } from "@/lib/auth-context";
import { buildCasesQuery } from "@/lib/cases-query";

function getAuthHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export interface UseGetCasesOptions {
  /** Do not fetch yet (e.g. while the tranche list is still loading). */
  skip?: boolean;
}

/**
 * Loads cases from /api/cases.
 *
 * - Without `page`/`pageSize` in the filters it loads every matching case
 *   (the old behaviour, used by Stage 3 and the EG upload picker).
 * - With them it loads one page and fills `pagination`.
 *
 * The filters passed in are the source of truth: when they change (compared by
 * value), the hook fetches again. `updateFilters` still works for callers that
 * prefer to drive it by hand.
 */
export function useGetCases(
  initialFilters?: CaseFilters,
  options: UseGetCasesOptions = {},
) {
  const { skip = false } = options;
  const { accessToken, refreshAccessToken, logout } = useAuth();
  const [cases, setCases] = useState<Case[]>([]);
  const [pagination, setPagination] = useState<CasePagination | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<CaseFilters>(initialFilters || {});

  // Only the latest request may write to state, so a slow earlier page can
  // never overwrite a newer filter's result.
  const requestId = useRef(0);

  // Follow changes to the filters the caller passes in (by value). This is
  // done while rendering (React's "derive state from props" pattern) rather
  // than in an effect, so the fetch effect below never runs once with the old
  // filters first - that would be one wasted all-cases request.
  const incomingKey = JSON.stringify(initialFilters ?? {});
  const [seenKey, setSeenKey] = useState(incomingKey);
  if (seenKey !== incomingKey) {
    setSeenKey(incomingKey);
    setFilters(JSON.parse(incomingKey) as CaseFilters);
  }

  const fetchCases = useCallback(
    async (customFilters?: CaseFilters) => {
      const thisRequest = ++requestId.current;
      const isCurrent = () => thisRequest === requestId.current;
      setIsLoading(true);
      setError(null);

      const apply = (result: GetCasesResponse) => {
        if (!isCurrent()) return;
        setCases(result.cases || []);
        setPagination(
          result.total !== undefined
            ? {
                total: result.total,
                page: result.page ?? 1,
                pageSize: result.pageSize ?? (result.cases?.length || 0),
                totalPages: result.totalPages ?? 1,
              }
            : null,
        );
      };

      try {
        const filtersToUse = customFilters || filters;
        const queryString = buildCasesQuery(filtersToUse);
        const url = `/api/cases${queryString ? `?${queryString}` : ""}`;

        const currentToken = accessToken ?? (await refreshAccessToken());
        if (!currentToken) {
          // Refresh failed - session is dead. Log out so ProtectedRoute
          // redirects to /login instead of leaving a dead error page.
          logout();
          if (isCurrent()) {
            setError("Session expired. Please log in again.");
            setCases([]);
            setPagination(null);
          }
          return [];
        }

        const response = await fetch(url, {
          method: "GET",
          headers: getAuthHeaders(currentToken),
        });

        if (response.status === 401) {
          // Access token rejected by the backend (expired mid-session).
          // Try one silent refresh; retry the fetch if it succeeds.
          const refreshedToken = await refreshAccessToken();
          if (!refreshedToken) {
            logout();
            if (isCurrent()) {
              setError("Session expired. Please log in again.");
              setCases([]);
              setPagination(null);
            }
            return [];
          }
          const retryResponse = await fetch(url, {
            method: "GET",
            headers: getAuthHeaders(refreshedToken),
          });
          const retryResult: GetCasesResponse = await retryResponse.json();
          if (!retryResponse.ok || !retryResult.success) {
            throw new Error(retryResult.error || "Failed to fetch cases");
          }
          apply(retryResult);
          return retryResult.cases || [];
        }

        const result: GetCasesResponse = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.error || "Failed to fetch cases");
        }

        apply(result);
        return result.cases || [];
      } catch (err) {
        const errorMessage =
          err instanceof Error
            ? err.message
            : "An error occurred while fetching cases";
        console.error("Error fetching cases:", err);
        if (isCurrent()) {
          setError(errorMessage);
          setCases([]);
          setPagination(null);
        }
        return [];
      } finally {
        if (isCurrent()) setIsLoading(false);
      }
    },
    [filters, accessToken, refreshAccessToken, logout],
  );

  const updateFilters = useCallback((newFilters: CaseFilters) => {
    setFilters(newFilters);
  }, []);

  const refetch = useCallback(() => {
    return fetchCases();
  }, [fetchCases]);

  // Auto-fetch on mount and when filters change (unless skipped)
  useEffect(() => {
    if (skip) return;
    fetchCases();
  }, [fetchCases, skip]);

  return {
    cases,
    setCases,
    pagination,
    // While skipped we are waiting for something else, not "empty".
    isLoading: isLoading || skip,
    error,
    filters,
    updateFilters,
    refetch,
    fetchCases,
  };
}
