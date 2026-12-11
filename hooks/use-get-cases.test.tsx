import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { useGetCases } from "@/hooks/use-get-cases";

// One stable object: the real context keeps these functions stable too.
const auth = vi.hoisted(() => ({
  accessToken: "tok",
  refreshAccessToken: () => Promise.resolve("tok"),
  logout: () => {},
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => auth }));

const fetchMock = vi.fn();

function ok(body: object) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ success: true, ...body }),
  } as Response);
}

function urls() {
  return fetchMock.mock.calls.map((c) => String(c[0]));
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("useGetCases", () => {
  it("loads every case with no query string when no filters are given", async () => {
    fetchMock.mockImplementation(() => ok({ cases: [{ id: "a" }] }));
    const { result } = renderHook(() => useGetCases());
    await waitFor(() => expect(result.current.cases).toHaveLength(1));
    expect(urls()).toEqual(["/api/cases"]);
    expect(result.current.pagination).toBeNull();
  });

  it("asks for one page and exposes the total", async () => {
    fetchMock.mockImplementation(() =>
      ok({
        cases: [{ id: "a" }],
        total: 8053,
        page: 2,
        pageSize: 50,
        totalPages: 162,
      }),
    );
    const { result } = renderHook(() =>
      useGetCases({ tranche: "T8a", page: 2, pageSize: 50 }),
    );
    await waitFor(() => expect(result.current.pagination?.total).toBe(8053));
    const qs = new URLSearchParams(urls()[0].split("?")[1]);
    expect(qs.get("tranche")).toBe("T8a");
    expect(qs.get("page")).toBe("2");
    expect(result.current.pagination?.totalPages).toBe(162);
  });

  it("does not fetch while skipped, then fetches once with the right tranche", async () => {
    fetchMock.mockImplementation(() => ok({ cases: [{ id: "a" }] }));
    const { result, rerender } = renderHook(
      ({ tranche, skip }: { tranche?: string; skip: boolean }) =>
        useGetCases(tranche ? { tranche } : undefined, { skip }),
      { initialProps: { tranche: undefined, skip: true } as any },
    );
    expect(result.current.isLoading).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    // The tranche is chosen and fetching is switched on in the same render:
    // there must be no all-cases request in between.
    rerender({ tranche: "T13", skip: false });
    await waitFor(() => expect(result.current.cases).toHaveLength(1));
    expect(urls()).toEqual(["/api/cases?tranche=T13"]);
  });

  it("refetches when the passed filters change by value", async () => {
    fetchMock.mockImplementation(() => ok({ cases: [] }));
    const { rerender } = renderHook(
      ({ page }: { page: number }) => useGetCases({ page, pageSize: 50 }),
      { initialProps: { page: 1 } },
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    rerender({ page: 1 }); // new object, same values: no refetch
    rerender({ page: 2 });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(urls()[1]).toContain("page=2");
  });

  it("ignores a slow old response that arrives after a newer one", async () => {
    let releaseFirst: (v: Response) => void = () => {};
    fetchMock
      .mockImplementationOnce(
        () => new Promise<Response>((r) => (releaseFirst = r)),
      )
      .mockImplementationOnce(() => ok({ cases: [{ id: "new" }] }));
    const { result, rerender } = renderHook(
      ({ page }: { page: number }) => useGetCases({ page, pageSize: 50 }),
      { initialProps: { page: 1 } },
    );
    rerender({ page: 2 });
    await waitFor(() => expect(result.current.cases[0]?.id).toBe("new"));
    await act(async () => {
      releaseFirst({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({ success: true, cases: [{ id: "old" }] }),
      } as Response);
    });
    expect(result.current.cases[0]?.id).toBe("new");
  });
});
