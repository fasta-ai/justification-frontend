import { afterEach, describe, expect, it, vi } from "vitest";
import {
  downloadTextFile,
  formatHkDateTime,
  nestErrorMessage,
  skippedForReviewCsv,
  type ProblemRow,
  type SkippedForReview,
} from "@/lib/official-case-import";

describe("skippedForReviewCsv", () => {
  it("starts with a UTF-8 BOM and the expected header", () => {
    const csv = skippedForReviewCsv([], []);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(
      "Tranche,Case number,Key,EG Ref,Record Admin Ref,PA Ref,Reasons",
    );
  });

  it("quotes commas, quotes and newlines and keeps Chinese text", () => {
    const rows: SkippedForReview[] = [
      {
        key: "T8a|1",
        tranche: "T8a",
        caseNumber: "SWD/001",
        refs: { eg: 'T8a_SWD/001,"P"', recordAdmin: "RA,1", pa: "PA\n2" },
        reasons: ["Case number differs", "單位不同"],
      },
    ];
    const csv = skippedForReviewCsv(rows, []);
    const lines = csv.split("\n");
    expect(lines[1]).toContain('"T8a_SWD/001,""P"""');
    expect(lines[1]).toContain('"RA,1"');
    expect(lines[1]).toContain('"PA');
    expect(csv).toContain("單位不同");
    expect(csv).toContain("Case number differs; 單位不同");
  });

  it("appends problem rows in the column of their file", () => {
    const problems: ProblemRow[] = [
      {
        file: "recordAdmin",
        excelRowNumber: 12,
        ref: "RA/12",
        reason: 'Missing "Tranche"',
      },
      {
        file: "eg",
        excelRowNumber: 4,
        ref: "EG/4",
        reason: "Blank key",
      },
    ];
    const csv = skippedForReviewCsv([], problems);
    expect(csv).toContain(',,,,RA/12,,"Row 12: Missing ""Tranche"""');
    expect(csv).toContain(",,,EG/4,,,Row 4: Blank key");
    expect(csv).toContain('""Tranche""');
  });
});

describe("formatHkDateTime", () => {
  it("formats an ISO string in Hong Kong time with the HKT label", () => {
    expect(formatHkDateTime("2026-12-11T04:05:00.000Z")).toBe(
      "11 Dec 2026, 12:05 PM (HKT)",
    );
  });

  it("returns a dash for missing or invalid values", () => {
    expect(formatHkDateTime(null)).toBe("—");
    expect(formatHkDateTime("not-a-date")).toBe("—");
  });
});

describe("nestErrorMessage", () => {
  it("returns a string message", () => {
    expect(nestErrorMessage({ message: "Something failed" })).toBe(
      "Something failed",
    );
  });

  it("joins an array of messages", () => {
    expect(nestErrorMessage({ message: ["One", "Two"] })).toBe("One; Two");
  });

  it("falls back when the message is missing", () => {
    expect(nestErrorMessage({})).toBe("Something went wrong. Please try again.");
    expect(nestErrorMessage(null, "Custom fallback")).toBe("Custom fallback");
  });
});

describe("downloadTextFile", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a link with the blob and clicks it", () => {
    const create = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:test");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    downloadTextFile("held-back.csv", "hello", "text/csv");

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:test");
  });
});
