import { useState, useCallback, useEffect } from "react";
import type {
  GetTranchesResponse,
  TrancheSummary,
} from "@/app/api/cases/types";
import { useAuth } from "@/lib/auth-context";

/** Distinct tranches (with counts) for the tranche dropdowns. */
export function useCaseTranches() {
  const { accessToken, refreshAccessToken } = useAuth();
  const [tranches, setTranches] = useState<TrancheSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTranches = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const call = (token: string) =>
        fetch("/api/cases/tranches", {
          headers: { Authorization: `Bearer ${token}` },
        });
      let token = accessToken ?? (await refreshAccessToken());
      if (!token) throw new Error("Session expired. Please log in again.");
      let response = await call(token);
      if (response.status === 401) {
        token = await refreshAccessToken();
        if (!token) throw new Error("Session expired. Please log in again.");
        response = await call(token);
      }
      const result: GetTranchesResponse = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Failed to load tranches");
      }
      setTranches(result.tranches ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tranches");
      setTranches([]);
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, refreshAccessToken]);

  useEffect(() => {
    fetchTranches();
  }, [fetchTranches]);

  return { tranches, isLoading, error, refetch: fetchTranches };
}
