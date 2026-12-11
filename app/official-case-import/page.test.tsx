import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Page from "./page";
import type { Batch, Preview } from "@/lib/official-case-import";

const mockPush = vi.fn();
const mockBack = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  usePathname: () => "/official-case-import",
}));

vi.mock("@/components/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock("@/components/header", () => ({
  Header: () => <header data-testid="header">Header</header>,
}));

vi.mock("@/components/sidebar", () => ({
  Sidebar: () => <aside data-testid="sidebar">Sidebar</aside>,
}));

const preview: Preview = {
  totals: {
    rowsRead: { eg: 10, recordAdmin: 8, pa: 6 },
    inScopeKeys: 6,
    toCreate: 3,
    all3: 2,
    partial: 1,
    skippedExisting: 2,
    skippedForReview: 1,
    problemRows: 1,
    outOfScopeRows: 1688,
  },
  perTranche: [
    {
      tranche: "T8a",
      toCreate: 3,
      all3: 2,
      partial: 1,
      approved: 1,
      rejected: 1,
      pending: 1,
      skippedExisting: 2,
      skippedForReview: 1,
    },
  ],
  statusCounts: { approved: 1, rejected: 1, pending: 1 },
  outOfScope: { T13: 1688 },
  skippedExisting: [
    { key: "existing-1", ref: "T8a_EX/1", tranche: "T8a", caseNumber: "SWD/T8a/EX1" },
  ],
  skippedExistingInfo: { limit: 20, shown: 1, omitted: 1 },
  skippedForReview: [
    {
      key: "review-1",
      tranche: "T8a",
      caseNumber: "SWD/T8a/9",
      refs: { eg: "T8a_EG/9", recordAdmin: "RA/9" },
      reasons: ["Case number differs", "單位不同"],
    },
  ],
  problemRows: [
    {
      file: "pa",
      excelRowNumber: 34,
      ref: "PA/34",
      reason: 'Missing "Tranche"',
    },
  ],
  sample: [
    {
      caseNumber: "SWD/T8a/1",
      tranche: "T8a",
      status: "approved",
      ref: "T8a_SWD/1",
      sources: ["eg", "recordAdmin", "pa"],
      hasJustification: true,
      createdAt: "2026-12-11T04:05:00.000Z",
      warnings: [],
    },
  ],
  sampleInfo: { limit: 20, shown: 1, omitted: 2 },
};

const batch: Batch = {
  id: "batch-1",
  createdAt: "2026-12-11T04:05:00.000Z",
  user: { id: "u1", email: "argus@example.com", name: "Argus Chan" },
  sourceFiles: {
    eg: "A_EG_Form.xlsx",
    recordAdmin: "A_Record_Admin.xlsx",
    pa: "A_PA_Form.xlsx",
  },
  status: "applied",
  createdCount: 3,
  summary: {
    totals: preview.totals,
    perTranche: preview.perTranche,
    statusCounts: preview.statusCounts,
  },
  rolledBackAt: null,
  rolledBackByName: null,
  rolledBackByEmail: null,
  rollbackDetails: null,
};

const previewOk = { ok: true, ...preview };

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

function makeFile(name: string) {
  return new File(["dummy"], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

async function chooseFile(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  name: string,
) {
  const input = screen.getByLabelText(label);
  await user.upload(input, makeFile(name));
  expect(await screen.findByText(`Selected: ${name}`)).toBeInTheDocument();
}

async function blobText(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe("Create official cases from Access Excel page", () => {
  let fetchMock: Mock;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/official-case-import/batches")) {
        return jsonResponse({ batches: [] });
      }
      return jsonResponse({ error: "unexpected" }, 500);
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps Check files disabled until an EG file is chosen", async () => {
    const user = userEvent.setup();
    render(<Page />);

    const check = screen.getByRole("button", { name: "Check files" });
    expect(check).toBeDisabled();

    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");

    expect(screen.getByRole("button", { name: "Check files" })).toBeEnabled();
  });

  it("posts the chosen files to preview and renders the totals and review rows", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/preview")) {
        return jsonResponse(previewOk);
      }
      return jsonResponse({ batches: [] });
    });

    const user = userEvent.setup();
    render(<Page />);
    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");
    await chooseFile(user, "A_Record_Admin (recommended)", "A_Record_Admin.xlsx");
    await chooseFile(user, "A_PA_Form (recommended)", "A_PA_Form.xlsx");

    await user.click(screen.getByRole("button", { name: "Check files" }));

    expect(await screen.findByText("Would create 3 official cases")).toBeInTheDocument();

    const previewCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/api/official-case-import/preview"),
    );
    expect(previewCall).toBeTruthy();
    const form = previewCall?.[1]?.body as FormData;
    expect((form.get("egFile") as File).name).toBe("A_EG_Form.xlsx");
    expect((form.get("recordAdminFile") as File).name).toBe("A_Record_Admin.xlsx");
    expect((form.get("paFile") as File).name).toBe("A_PA_Form.xlsx");

    const perTrancheTable = screen
      .getByRole("columnheader", { name: "Would create" })
      .closest("table")!;
    const t8aRow = within(perTrancheTable).getByText("T8a").closest("tr")!;
    expect(t8aRow).toHaveTextContent("3");
    expect(t8aRow).toHaveTextContent("2");
    expect(within(perTrancheTable).getByText("Total")).toBeInTheDocument();

    expect(screen.getByText("Approved: 1")).toBeInTheDocument();
    expect(screen.getByText("Rejected: 1")).toBeInTheDocument();
    expect(screen.getByText("Pending: 1")).toBeInTheDocument();
    expect(screen.getByText(/Rows ignored \(T13 or other tranches\): T13: 1688/)).toBeInTheDocument();
    expect(screen.getByText("SWD/T8a/9")).toBeInTheDocument();
    expect(screen.getByText("Case number differs; 單位不同")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download held-back list (CSV)" }),
    ).toBeInTheDocument();
  });

  it("downloads the held-back list with the CSV header and reasons", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/preview")) {
        return jsonResponse(previewOk);
      }
      return jsonResponse({ batches: [] });
    });
    const create = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:held-back");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const user = userEvent.setup();
    render(<Page />);
    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");
    await user.click(screen.getByRole("button", { name: "Check files" }));
    await screen.findByText("Would create 3 official cases");

    await user.click(
      screen.getByRole("button", { name: "Download held-back list (CSV)" }),
    );

    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    const blob = create.mock.calls[0][0] as Blob;
    const text = await blobText(blob);
    expect(text).toContain(
      "Tranche,Case number,Key,EG Ref,Record Admin Ref,PA Ref,Reasons",
    );
    expect(text).toContain("Case number differs");
    expect(text).toContain("單位不同");
    expect(text).toContain("Row 34:");
  });

  it("shows file errors returned by the check", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/preview")) {
        return jsonResponse(
          {
            ok: false,
            fileErrors: [
              {
                file: "eg",
                missing: [],
                message: "The EG file is required.",
              },
              {
                file: "recordAdmin",
                missing: ["Tranche"],
                message: "The Record Admin file is missing the Tranche column.",
              },
            ],
          },
          400,
        );
      }
      return jsonResponse({ batches: [] });
    });

    const user = userEvent.setup();
    render(<Page />);
    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");
    await user.click(screen.getByRole("button", { name: "Check files" }));

    expect(
      await screen.findByText("EG: The EG file is required."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Record Admin: The Record Admin file is missing the Tranche column.",
      ),
    ).toBeInTheDocument();
  });

  it("says the files could not be checked when the response is not JSON", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/preview")) {
        return Promise.resolve(
          new Response("<html>Gateway Timeout</html>", {
            status: 502,
            headers: { "Content-Type": "text/html" },
          }),
        );
      }
      return jsonResponse({ batches: [] });
    });

    const user = userEvent.setup();
    render(<Page />);
    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");
    await user.click(screen.getByRole("button", { name: "Check files" }));

    expect(
      await screen.findByText("The files could not be checked"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not mean the files are wrong/i),
    ).toBeInTheDocument();
  });

  it("creates the cases on confirm and reloads the batch list", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/preview")) {
        return jsonResponse(previewOk);
      }
      if (url.endsWith("/api/official-case-import/apply")) {
        return jsonResponse({
          ok: true,
          batchId: "batch-1",
          createdCount: 3,
          preview,
        });
      }
      if (url.includes("/api/official-case-import/batches")) {
        return jsonResponse({ batches: [batch] });
      }
      return jsonResponse({ error: "unexpected" }, 500);
    });

    const user = userEvent.setup();
    render(<Page />);
    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");
    await user.click(screen.getByRole("button", { name: "Check files" }));
    await screen.findByText("Would create 3 official cases");

    await user.click(
      screen.getByRole("button", { name: "Confirm and create 3 cases" }),
    );
    expect(
      await screen.findByText("Create 3 official cases?"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create cases" }));

    expect(
      await screen.findByText(/Created 3 official cases/),
    ).toBeInTheDocument();
    const applyCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith("/api/official-case-import/apply"),
    );
    expect(applyCall?.[1]?.method).toBe("POST");
    const form = applyCall?.[1]?.body as FormData;
    expect((form.get("egFile") as File).name).toBe("A_EG_Form.xlsx");

    await waitFor(() => {
      const batchCalls = fetchMock.mock.calls.filter((call) =>
        String(call[0]).includes("/api/official-case-import/batches"),
      );
      expect(batchCalls.length).toBeGreaterThanOrEqual(2);
    });
    expect(await screen.findByText("Argus Chan")).toBeInTheDocument();
  });

  it("disables confirm when there is nothing to create", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/preview")) {
        return jsonResponse({
          ok: true,
          ...preview,
          totals: { ...preview.totals, toCreate: 0 },
        });
      }
      return jsonResponse({ batches: [] });
    });

    const user = userEvent.setup();
    render(<Page />);
    await chooseFile(user, "A_EG_Form (required)", "A_EG_Form.xlsx");
    await user.click(screen.getByRole("button", { name: "Check files" }));
    await screen.findByText("Would create 0 official cases");

    expect(
      screen.getByRole("button", { name: "Confirm and create 0 cases" }),
    ).toBeDisabled();
  });

  it("rolls back a batch and can force deleting edited cases", async () => {
    let rollbackCalls = 0;
    fetchMock.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/official-case-import/batches/batch-1/rollback")) {
        rollbackCalls += 1;
        expect(init?.method).toBe("POST");
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (body.force === true) {
          return jsonResponse({
            ok: true,
            batchId: "batch-1",
            deleted: 3,
            alreadyGone: 0,
            keptEdited: 0,
            status: "rolled_back",
            message: "Batch rolled back. 3 cases were deleted.",
          });
        }
        expect(body.force).toBe(false);
        return jsonResponse(
          {
            ok: false,
            message: "Some cases were edited after the import.",
            edited: [
              {
                caseId: "case-1",
                caseNumber: "SWD/T8a/1",
                tranche: "T8a",
              },
            ],
          },
          409,
        );
      }
      if (url.includes("/api/official-case-import/batches")) {
        return jsonResponse({ batches: [batch] });
      }
      return jsonResponse({ error: "unexpected" }, 500);
    });

    const user = userEvent.setup();
    render(<Page />);

    expect(await screen.findByText("Argus Chan")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Roll back" }));

    expect(
      await screen.findByText("Delete the 3 cases created by this batch?"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete cases" }));

    expect(
      await screen.findByText("Some cases were edited after the import."),
    ).toBeInTheDocument();
    expect(screen.getByText("T8a SWD/T8a/1")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Delete anyway (including edited cases)",
      }),
    );
    expect(
      await screen.findByText("Delete anyway, including edited cases?"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete anyway" }));

    expect(
      await screen.findByText("Batch rolled back. 3 cases were deleted."),
    ).toBeInTheDocument();
    expect(rollbackCalls).toBe(2);
  });
  it("shows the backend's reason when a rollback is refused", async () => {
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/rollback")) {
        return jsonResponse(
          {
            statusCode: 400,
            message: "Only a successfully applied batch can be rolled back",
            error: "Bad Request",
          },
          400,
        );
      }
      if (url.includes("/api/official-case-import/batches")) {
        return jsonResponse({ batches: [batch] });
      }
      return jsonResponse({ error: "unexpected" }, 500);
    });

    const user = userEvent.setup();
    render(<Page />);
    expect(await screen.findByText("Argus Chan")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Roll back" }));
    await user.click(
      await screen.findByRole("button", { name: "Delete cases" }),
    );
    expect(
      await screen.findByText(
        "Only a successfully applied batch can be rolled back",
      ),
    ).toBeInTheDocument();
  });
});
