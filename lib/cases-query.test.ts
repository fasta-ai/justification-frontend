import { describe, it, expect } from "vitest";
import {
  CASES_PAGE_SIZE,
  buildBackendCasesQuery,
  buildCasesQuery,
  casesListStateToFilters,
  casesListStateToParams,
  latestTranche,
  parseBackendCases,
  parseCasesListState,
} from "@/lib/cases-query";

describe("buildCasesQuery", () => {
  it("sends nothing for no filters (old behaviour: every case)", () => {
    expect(buildCasesQuery({})).toBe("");
  });
  it("sends paging, tranche and sort exactly as typed (T8a keeps its case)", () => {
    const qs = new URLSearchParams(
      buildCasesQuery({
        tranche: "T8a",
        page: 3,
        pageSize: 50,
        sortBy: "caseNumber",
        sortDir: "desc",
        status: "pending",
        caseNumber: "10p",
      }),
    );
    expect(qs.get("tranche")).toBe("T8a");
    expect(qs.get("page")).toBe("3");
    expect(qs.get("pageSize")).toBe("50");
    expect(qs.get("sortBy")).toBe("caseNumber");
    expect(qs.get("sortDir")).toBe("desc");
    expect(qs.get("status")).toBe("pending");
    expect(qs.get("caseNumber")).toBe("10p");
  });
  it("does not send userId (the list has always shown every user's cases)", () => {
    expect(buildCasesQuery({ userId: "u1" })).toBe("");
  });
});

describe("buildBackendCasesQuery", () => {
  it("forwards known filters and drops anything else", () => {
    const out = new URLSearchParams(
      buildBackendCasesQuery(
        new URLSearchParams(
          "tranche=T9b&page=2&pageSize=25&evil=1&sortBy=updatedAt&status=",
        ),
      ),
    );
    expect(out.get("tranche")).toBe("T9b");
    expect(out.get("page")).toBe("2");
    expect(out.get("pageSize")).toBe("25");
    expect(out.get("sortBy")).toBe("updatedAt");
    expect(out.has("evil")).toBe(false);
    expect(out.has("status")).toBe(false);
  });
});

describe("parseBackendCases", () => {
  it("reads the old plain array", () => {
    const r = parseBackendCases([{ id: "a" }, { id: "b" }]);
    expect(r.cases).toHaveLength(2);
    expect(r.pagination).toBeUndefined();
  });
  it("reads the page envelope", () => {
    const r = parseBackendCases({
      items: [{ id: "a" }],
      total: 8053,
      page: 2,
      pageSize: 50,
      totalPages: 162,
    });
    expect(r.cases).toHaveLength(1);
    expect(r.pagination).toEqual({
      total: 8053,
      page: 2,
      pageSize: 50,
      totalPages: 162,
    });
  });
  it("copes with garbage", () => {
    expect(parseBackendCases(null).cases).toEqual([]);
    expect(parseBackendCases({ message: "x" }).cases).toEqual([]);
  });
});

describe("latestTranche", () => {
  const t = (tranche: string) => ({
    tranche,
    total: 1,
    approved: 0,
    rejected: 0,
    pending: 0,
    other: 0,
  });
  it("picks the highest tranche number, not the last or alphabetical", () => {
    expect(
      latestTranche([t("T9b"), t("T13"), t("T2"), t("T10"), t("T8a")]),
    ).toBe("T13");
  });
  it("prefers the later sub-tranche within a number", () => {
    expect(latestTranche([t("T8a"), t("T8d"), t("T8b")])).toBe("T8d");
  });
  it("returns undefined for an empty list", () => {
    expect(latestTranche([])).toBeUndefined();
  });
});

describe("Cases list URL state", () => {
  it("reads defaults from an empty URL", () => {
    expect(parseCasesListState(new URLSearchParams(""))).toEqual({
      q: "",
      status: "all",
      tranche: "all",
      page: 1,
    });
  });
  it("round-trips a full state and keeps T8a as typed", () => {
    const state = parseCasesListState(
      new URLSearchParams("q=1032&status=approved&tranche=T8a&page=4"),
    );
    expect(state).toEqual({
      q: "1032",
      status: "approved",
      tranche: "T8a",
      page: 4,
    });
    expect(casesListStateToParams(state).toString()).toBe(
      "q=1032&status=approved&tranche=T8a&page=4",
    );
  });
  it("leaves defaults out of the URL", () => {
    expect(
      casesListStateToParams({
        q: " ",
        status: "all",
        tranche: "all",
        page: 1,
      }).toString(),
    ).toBe("");
  });
  it("repairs bad status and page values", () => {
    const s = parseCasesListState(
      new URLSearchParams("status=bogus&page=-2"),
    );
    expect(s.status).toBe("all");
    expect(s.page).toBe(1);
    expect(parseCasesListState(new URLSearchParams("page=abc")).page).toBe(1);
  });
  it("turns the state into backend filters with a page size", () => {
    expect(
      casesListStateToFilters({
        q: "10p",
        status: "pending",
        tranche: "T13",
        page: 2,
      }),
    ).toEqual({
      caseNumber: "10p",
      status: "pending",
      tranche: "T13",
      page: 2,
      pageSize: CASES_PAGE_SIZE,
      sortBy: "caseNumber",
      sortDir: "desc",
    });
  });
});
