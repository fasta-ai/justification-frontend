import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CasesList } from "./cases-list";

let mockParams = "";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/cases",
  useSearchParams: () => new URLSearchParams(mockParams),
}));

const useGetCases = vi.fn();
vi.mock("@/hooks/use-get-cases", () => ({
  useGetCases: (...args: unknown[]) => useGetCases(...args),
}));
vi.mock("@/hooks/use-case-tranches", () => ({
  useCaseTranches: () => ({
    tranches: [
      { tranche: "T8a", total: 582, approved: 0, rejected: 0, pending: 0, other: 0 },
      { tranche: "T13", total: 628, approved: 0, rejected: 0, pending: 0, other: 0 },
    ],
    isLoading: false,
    error: null,
  }),
}));
vi.mock("@/components/case-audit-log-dialog", () => ({
  CaseAuditLogButton: () => null,
}));

function setup(opts: { page?: number; total?: number } = {}) {
  const { page = 1, total = 8053 } = opts;
  useGetCases.mockReturnValue({
    cases: [
      {
        id: "1",
        caseNumber: "2103P",
        status: "pending",
        tranche: "T13",
        recdEG: false,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
    pagination: {
      total,
      page,
      pageSize: 50,
      totalPages: Math.ceil(total / 50),
    },
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  });
}

beforeEach(() => {
  mockParams = "";
  replace.mockClear();
  useGetCases.mockReset();
});

describe("CasesList", () => {
  it("asks the server for page 1 and shows the total and page count", () => {
    setup();
    render(<CasesList />);
    expect(useGetCases.mock.calls[0][0]).toMatchObject({
      page: 1,
      pageSize: 50,
    });
    expect(screen.getByText(/of 8,053 cases/)).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 162")).toBeInTheDocument();
    expect(screen.getByText("2103P")).toBeInTheDocument();
  });

  it("reads filters from the URL and passes them to the server", () => {
    mockParams = "tranche=T8a&status=approved&q=10&page=3";
    setup({ page: 3 });
    render(<CasesList />);
    expect(useGetCases.mock.calls[0][0]).toMatchObject({
      tranche: "T8a",
      status: "approved",
      caseNumber: "10",
      page: 3,
    });
    expect(screen.getByText("Page 3 of 162")).toBeInTheDocument();
  });

  it("Next goes to the following page by updating the URL", async () => {
    mockParams = "tranche=T13&page=2";
    setup({ page: 2 });
    render(<CasesList />);
    await userEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(replace).toHaveBeenCalledWith("/cases?tranche=T13&page=3", {
      scroll: false,
    });
  });

  it("Previous is disabled on page 1 and Next on the last page", () => {
    setup({ page: 1 });
    const { unmount } = render(<CasesList />);
    expect(screen.getByRole("button", { name: /previous/i })).toBeDisabled();
    unmount();

    mockParams = "page=162";
    setup({ page: 162 });
    render(<CasesList />);
    expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();
  });

  it("falls back to the last page when the URL page is past the end", () => {
    mockParams = "page=999";
    setup({ page: 999 });
    render(<CasesList />);
    expect(replace).toHaveBeenCalledWith("/cases?page=162", { scroll: false });
  });
});
