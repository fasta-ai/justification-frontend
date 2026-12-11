"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FilePlus2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Header } from "@/components/header";
import { Sidebar } from "@/components/sidebar";
import { ProtectedRoute } from "@/components/protected-route";
import {
  downloadTextFile,
  formatHkDateTime,
  nestErrorMessage,
  skippedForReviewCsv,
  type Batch,
  type FileError,
  type FileKey,
  type Preview,
} from "@/lib/official-case-import";

const CHECK_FAILED_MESSAGE =
  "The files could not be checked. This does not mean the files are wrong. Please try again.";

const APPLY_FAILED_MESSAGE =
  "The import did not apply and nothing was created.";

const FILE_LABELS: Record<FileKey, string> = {
  eg: "EG",
  recordAdmin: "Record Admin",
  pa: "PA",
};

const STATUS_LABELS: Record<Batch["status"], string> = {
  applied: "Applied",
  rolled_back: "Rolled back",
  partially_rolled_back: "Partly rolled back",
};

type ApplySuccess = { batchId: string; createdCount: number };
type ApplyFailure = { message: string; fileErrors?: FileError[] };
type RollbackConflict = {
  batch: Batch;
  message: string;
  edited: { caseId: string; caseNumber: string; tranche: string }[];
};

function FilePicker({
  id,
  label,
  file,
  disabled,
  onPick,
}: {
  id: string;
  label: string;
  file: File | null;
  disabled: boolean;
  onPick: (file: File | null) => void;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        aria-label={label}
        disabled={disabled}
        className="block w-full cursor-pointer text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium"
        onChange={(event) => {
          onPick(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
      <p className="text-xs text-muted-foreground">
        {file ? `Selected: ${file.name}` : "No file selected yet"}
      </p>
    </div>
  );
}

function OfficialCaseImportPage() {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [egFile, setEgFile] = useState<File | null>(null);
  const [recordAdminFile, setRecordAdminFile] = useState<File | null>(null);
  const [paFile, setPaFile] = useState<File | null>(null);

  const [isChecking, setIsChecking] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [fileErrors, setFileErrors] = useState<FileError[] | null>(null);
  const [checkFailed, setCheckFailed] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [success, setSuccess] = useState<ApplySuccess | null>(null);
  const [applyFailure, setApplyFailure] = useState<ApplyFailure | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchesError, setBatchesError] = useState<string | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<Batch | null>(null);
  const [forceTarget, setForceTarget] = useState<Batch | null>(null);
  const [rollbackConflict, setRollbackConflict] =
    useState<RollbackConflict | null>(null);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [rollbackMessage, setRollbackMessage] = useState<string | null>(null);
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const loadBatches = useCallback(async () => {
    try {
      const res = await fetch("/api/official-case-import/batches");
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBatchesError("Could not load previous import batches.");
        return;
      }
      setBatches(Array.isArray(body.batches) ? body.batches : []);
      setBatchesError(null);
    } catch {
      setBatchesError("Could not load previous import batches.");
    }
  }, []);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  function resetResults() {
    setFileErrors(null);
    setCheckFailed(null);
    setPreview(null);
    setSuccess(null);
    setApplyFailure(null);
    setRollbackMessage(null);
    setRollbackError(null);
    setRollbackConflict(null);
    setConfirmOpen(false);
  }

  function onPick(
    setter: (file: File | null) => void,
    file: File | null,
  ) {
    setter(file);
    resetResults();
  }

  function buildFormData(): FormData {
    const form = new FormData();
    if (egFile) form.append("egFile", egFile, egFile.name);
    if (recordAdminFile) {
      form.append("recordAdminFile", recordAdminFile, recordAdminFile.name);
    }
    if (paFile) form.append("paFile", paFile, paFile.name);
    return form;
  }

  async function checkFiles() {
    if (!egFile) return;
    resetResults();
    setIsChecking(true);
    try {
      const res = await fetch("/api/official-case-import/preview", {
        method: "POST",
        body: buildFormData(),
      });
      const body = await res.json().catch(() => null);
      if (body && body.ok === true) {
        setPreview(body as Preview);
        return;
      }
      if (body && body.ok === false) {
        if (Array.isArray(body.fileErrors) && body.fileErrors.length > 0) {
          setFileErrors(body.fileErrors as FileError[]);
        } else {
          setCheckFailed(
            typeof body.message === "string" && body.message
              ? body.message
              : CHECK_FAILED_MESSAGE,
          );
        }
        return;
      }
      setCheckFailed(CHECK_FAILED_MESSAGE);
    } catch {
      setCheckFailed(CHECK_FAILED_MESSAGE);
    } finally {
      setIsChecking(false);
    }
  }

  async function applyImport() {
    if (!egFile || !preview) return;
    setIsApplying(true);
    setApplyFailure(null);
    try {
      const res = await fetch("/api/official-case-import/apply", {
        method: "POST",
        body: buildFormData(),
      });
      const body = await res.json().catch(() => null);
      if (body && body.ok === true) {
        setSuccess({
          batchId: body.batchId,
          createdCount: body.createdCount,
        });
        setPreview(null);
        setConfirmOpen(false);
        await loadBatches();
        return;
      }
      if (body && body.ok === false) {
        setApplyFailure({
          message:
            typeof body.message === "string" && body.message
              ? body.message
              : APPLY_FAILED_MESSAGE,
          fileErrors: Array.isArray(body.fileErrors)
            ? (body.fileErrors as FileError[])
            : undefined,
        });
        return;
      }
      setApplyFailure({ message: APPLY_FAILED_MESSAGE });
    } catch {
      setApplyFailure({ message: APPLY_FAILED_MESSAGE });
    } finally {
      setIsApplying(false);
    }
  }

  async function rollbackBatch(batch: Batch, force: boolean) {
    setIsRollingBack(true);
    setRollbackError(null);
    setRollbackMessage(null);
    setRollbackConflict(null);
    try {
      const res = await fetch(
        `/api/official-case-import/batches/${encodeURIComponent(batch.id)}/rollback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force }),
        },
      );
      const body = await res.json().catch(() => null);
      if (body && body.ok === true) {
        setRollbackMessage(body.message);
        setRollbackTarget(null);
        setForceTarget(null);
        await loadBatches();
        return;
      }
      if (body && body.ok === false) {
        if (Array.isArray(body.edited) && body.edited.length > 0) {
          setRollbackConflict({
            batch,
            message:
              typeof body.message === "string" && body.message
                ? body.message
                : "Some cases were edited after the import, so they were not deleted.",
            edited: body.edited,
          });
          setRollbackTarget(null);
          setForceTarget(null);
          return;
        }
        setRollbackError(
          nestErrorMessage(
            body,
            "The rollback could not be completed. Existing data was left as it is.",
          ),
        );
        setRollbackTarget(null);
        setForceTarget(null);
        return;
      }
      // Nest errors (e.g. "Only a successfully applied batch can be rolled
      // back") arrive as { statusCode, message } without `ok`.
      setRollbackError(
        nestErrorMessage(
          body,
          "The rollback could not be completed. Existing data was left as it is.",
        ),
      );
      setRollbackTarget(null);
      setForceTarget(null);
    } catch {
      setRollbackError(
        "The rollback could not be completed. Existing data was left as it is.",
      );
      setRollbackTarget(null);
      setForceTarget(null);
    } finally {
      setIsRollingBack(false);
    }
  }

  function downloadHeldBackList() {
    if (!preview) return;
    const date = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `held-back-cases-${date}.csv`,
      skippedForReviewCsv(preview.skippedForReview, preview.problemRows),
    );
  }

  const toCreate = preview?.totals.toCreate ?? 0;
  const canDownloadHeldBack =
    !!preview &&
    (preview.skippedForReview.length > 0 || preview.problemRows.length > 0);
  const outOfScopeEntries = preview
    ? Object.entries(preview.outOfScope ?? {})
    : [];

  return (
    <div className="min-h-screen bg-background flex">
      <Sidebar
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
      />

      <div className="flex-1 flex flex-col">
        <Header
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
          products={[]}
          resetStore={() => {}}
        />

        <main className="flex-1 px-4 py-8 max-w-5xl mx-auto w-full">
          <div className="mb-8">
            <Button
              variant="ghost"
              size="sm"
              className="mb-4 gap-2"
              onClick={() => router.back()}
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
            <h1 className="text-2xl font-semibold tracking-tight">
              Create official cases from Access Excel
            </h1>
            <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
              For past tranches T2–T12. Upload the A_EG_Form, A_Record_Admin and
              A_PA_Form exports from Access. Check shows what would be created
              and writes nothing. Confirm creates the cases as one batch that can
              be rolled back. Existing cases and T13 are never changed. Catalogue
              and quotation documents are not needed. The similar-case library is
              not changed.
            </p>
          </div>

          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <FilePlus2 className="w-5 h-5" />
                Upload the Access exports
              </CardTitle>
              <CardDescription>
                Choose an .xlsx or .xls file for each export you have. The files
                are checked first. Nothing is written until you confirm the
                preview.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FilePicker
                id="official-case-eg-file"
                label="A_EG_Form (required)"
                file={egFile}
                disabled={isChecking || isApplying}
                onPick={(file) => onPick(setEgFile, file)}
              />
              <FilePicker
                id="official-case-record-admin-file"
                label="A_Record_Admin (recommended)"
                file={recordAdminFile}
                disabled={isChecking || isApplying}
                onPick={(file) => onPick(setRecordAdminFile, file)}
              />
              <FilePicker
                id="official-case-pa-file"
                label="A_PA_Form (recommended)"
                file={paFile}
                disabled={isChecking || isApplying}
                onPick={(file) => onPick(setPaFile, file)}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => void checkFiles()}
                  disabled={!egFile || isChecking || isApplying}
                >
                  {isChecking ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Checking files
                    </>
                  ) : (
                    "Check files"
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {checkFailed && (
            <Alert variant="destructive" className="mb-6" role="alert">
              <AlertTriangle className="w-4 h-4" />
              <AlertTitle>The files could not be checked</AlertTitle>
              <AlertDescription>{checkFailed}</AlertDescription>
            </Alert>
          )}

          {fileErrors && fileErrors.length > 0 && (
            <Alert variant="destructive" className="mb-6" role="alert">
              <AlertTriangle className="w-4 h-4" />
              <AlertTitle>Please choose the missing files</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-5 space-y-1">
                  {fileErrors.map((error, index) => (
                    <li key={`${error.file}-${index}`}>
                      {FILE_LABELS[error.file] ?? error.file}: {error.message}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {applyFailure && (
            <Alert variant="destructive" className="mb-6" role="alert">
              <AlertTriangle className="w-4 h-4" />
              <AlertTitle>The import did not apply</AlertTitle>
              <AlertDescription>
                <p>{applyFailure.message}</p>
                {applyFailure.fileErrors && applyFailure.fileErrors.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 mt-2">
                    {applyFailure.fileErrors.map((error, index) => (
                      <li key={`${error.file}-${index}`}>
                        {FILE_LABELS[error.file] ?? error.file}: {error.message}
                      </li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}

          {success && (
            <Alert className="mb-6" role="status">
              <CheckCircle2 className="w-4 h-4" />
              <AlertTitle>Official cases created</AlertTitle>
              <AlertDescription>
                Created {success.createdCount} official cases. Batch{" "}
                {success.batchId}.
              </AlertDescription>
            </Alert>
          )}

          {rollbackMessage && (
            <Alert className="mb-6" role="status">
              <CheckCircle2 className="w-4 h-4" />
              <AlertTitle>Rollback</AlertTitle>
              <AlertDescription>{rollbackMessage}</AlertDescription>
            </Alert>
          )}

          {rollbackError && (
            <Alert variant="destructive" className="mb-6" role="alert">
              <AlertTriangle className="w-4 h-4" />
              <AlertTitle>Rollback</AlertTitle>
              <AlertDescription>{rollbackError}</AlertDescription>
            </Alert>
          )}

          {rollbackConflict && (
            <Alert variant="destructive" className="mb-6" role="alert">
              <AlertTriangle className="w-4 h-4" />
              <AlertTitle>Some cases were edited after the import</AlertTitle>
              <AlertDescription>
                <p>{rollbackConflict.message}</p>
                <ul className="list-disc pl-5 space-y-1 mt-2">
                  {rollbackConflict.edited.slice(0, 20).map((row) => (
                    <li key={row.caseId}>
                      {row.tranche} {row.caseNumber}
                    </li>
                  ))}
                </ul>
                <Button
                  variant="destructive"
                  className="mt-3"
                  onClick={() => setForceTarget(rollbackConflict.batch)}
                >
                  Delete anyway (including edited cases)
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {preview && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="text-lg">Preview</CardTitle>
                <CardDescription>
                  This is only a check. No official cases have been created yet.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <section className="space-y-2">
                  <p className="text-base font-medium">
                    Would create {preview.totals.toCreate} official cases
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                    <p>All three forms: {preview.totals.all3}</p>
                    <p>
                      Partial (missing Record Admin or PA):{" "}
                      {preview.totals.partial}
                    </p>
                    <p>Approved: {preview.statusCounts.approved}</p>
                    <p>Rejected: {preview.statusCounts.rejected}</p>
                    <p>Pending: {preview.statusCounts.pending}</p>
                    <p>
                      Skipped — already in the platform:{" "}
                      {preview.totals.skippedExisting}
                    </p>
                    <p>Held back for review: {preview.totals.skippedForReview}</p>
                    <p>Problem rows: {preview.totals.problemRows}</p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Rows ignored (T13 or other tranches):{" "}
                    {outOfScopeEntries.length === 0
                      ? "None"
                      : outOfScopeEntries
                          .map(([tranche, count]) => `${tranche}: ${count}`)
                          .join(", ")}
                  </p>
                </section>

                <section>
                  <h2 className="font-medium mb-2">By tranche</h2>
                  {preview.perTranche.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No cases would be created from these files.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Tranche</TableHead>
                          <TableHead>Would create</TableHead>
                          <TableHead>All 3 forms</TableHead>
                          <TableHead>Partial</TableHead>
                          <TableHead>Approved</TableHead>
                          <TableHead>Rejected</TableHead>
                          <TableHead>Pending</TableHead>
                          <TableHead>Already exists</TableHead>
                          <TableHead>Held for review</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.perTranche.map((row) => (
                          <TableRow key={row.tranche}>
                            <TableCell>{row.tranche}</TableCell>
                            <TableCell>{row.toCreate}</TableCell>
                            <TableCell>{row.all3}</TableCell>
                            <TableCell>{row.partial}</TableCell>
                            <TableCell>{row.approved}</TableCell>
                            <TableCell>{row.rejected}</TableCell>
                            <TableCell>{row.pending}</TableCell>
                            <TableCell>{row.skippedExisting}</TableCell>
                            <TableCell>{row.skippedForReview}</TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="font-medium">
                          <TableCell>Total</TableCell>
                          <TableCell>{preview.totals.toCreate}</TableCell>
                          <TableCell>{preview.totals.all3}</TableCell>
                          <TableCell>{preview.totals.partial}</TableCell>
                          <TableCell>{preview.statusCounts.approved}</TableCell>
                          <TableCell>{preview.statusCounts.rejected}</TableCell>
                          <TableCell>{preview.statusCounts.pending}</TableCell>
                          <TableCell>{preview.totals.skippedExisting}</TableCell>
                          <TableCell>{preview.totals.skippedForReview}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  )}
                </section>

                <section>
                  <h2 className="font-medium mb-2">Held back for review</h2>
                  <p className="text-sm text-muted-foreground mb-2">
                    These cases are not created in this run. Usually the case
                    number, unit or Ref differs between the files, or the case is
                    not in the EG file. Please ask HKCSS to fix them in Access.
                  </p>
                  {preview.skippedForReview.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      None held back for review.
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Tranche</TableHead>
                          <TableHead>Case number</TableHead>
                          <TableHead>EG Ref</TableHead>
                          <TableHead>Record Admin Ref</TableHead>
                          <TableHead>PA Ref</TableHead>
                          <TableHead>Reasons</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.skippedForReview.slice(0, 100).map((row) => (
                          <TableRow key={row.key}>
                            <TableCell>{row.tranche}</TableCell>
                            <TableCell>{row.caseNumber}</TableCell>
                            <TableCell>{row.refs.eg ?? "—"}</TableCell>
                            <TableCell>{row.refs.recordAdmin ?? "—"}</TableCell>
                            <TableCell>{row.refs.pa ?? "—"}</TableCell>
                            <TableCell>{row.reasons.join("; ")}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {preview.skippedForReview.length > 100 && (
                    <p className="text-sm text-muted-foreground mt-2">
                      Showing the first 100 of {preview.skippedForReview.length}.
                      The CSV download includes all of them.
                    </p>
                  )}
                  {canDownloadHeldBack && (
                    <Button
                      variant="outline"
                      className="mt-3 gap-2"
                      onClick={downloadHeldBackList}
                    >
                      <Download className="w-4 h-4" />
                      Download held-back list (CSV)
                    </Button>
                  )}
                </section>

                {preview.problemRows.length > 0 && (
                  <section>
                    <h2 className="font-medium mb-2">Problem rows</h2>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>File</TableHead>
                          <TableHead>Excel row</TableHead>
                          <TableHead>Ref</TableHead>
                          <TableHead>Reason</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.problemRows.map((row, index) => (
                          <TableRow key={`${row.file}-${row.excelRowNumber}-${index}`}>
                            <TableCell>{FILE_LABELS[row.file] ?? row.file}</TableCell>
                            <TableCell>{row.excelRowNumber}</TableCell>
                            <TableCell>{row.ref}</TableCell>
                            <TableCell>{row.reason}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </section>
                )}

                {preview.skippedExisting.length > 0 && (
                  <details className="rounded-lg border p-3">
                    <summary className="cursor-pointer text-sm font-medium">
                      Already in the platform ({preview.skippedExisting.length})
                    </summary>
                    <div className="mt-3 space-y-2">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Tranche</TableHead>
                            <TableHead>Case number</TableHead>
                            <TableHead>Ref</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {preview.skippedExisting.slice(0, 20).map((row) => (
                            <TableRow key={row.key}>
                              <TableCell>{row.tranche}</TableCell>
                              <TableCell>{row.caseNumber}</TableCell>
                              <TableCell>{row.ref}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                      {preview.skippedExistingInfo.omitted > 0 && (
                        <p className="text-sm text-muted-foreground">
                          and {preview.skippedExistingInfo.omitted} more not
                          shown here.
                        </p>
                      )}
                    </div>
                  </details>
                )}

                {preview.sample.length > 0 && (
                  <section>
                    <h2 className="font-medium mb-2">
                      First {preview.sample.length} cases that would be created
                    </h2>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Tranche</TableHead>
                          <TableHead>Case number</TableHead>
                          <TableHead>Ref</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Forms</TableHead>
                          <TableHead>Justification</TableHead>
                          <TableHead>Entry date</TableHead>
                          <TableHead>Warnings</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.sample.map((row) => (
                          <TableRow key={row.caseNumber}>
                            <TableCell>{row.tranche}</TableCell>
                            <TableCell>{row.caseNumber}</TableCell>
                            <TableCell>{row.ref}</TableCell>
                            <TableCell>{row.status}</TableCell>
                            <TableCell>
                              {row.sources
                                .map((source) => FILE_LABELS[source] ?? source)
                                .join(", ")}
                            </TableCell>
                            <TableCell>{row.hasJustification ? "Yes" : "No"}</TableCell>
                            <TableCell>{formatHkDateTime(row.createdAt)}</TableCell>
                            <TableCell>
                              {row.warnings.length > 0
                                ? row.warnings.join("; ")
                                : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    {preview.sampleInfo.omitted > 0 && (
                      <p className="text-sm text-muted-foreground mt-2">
                        and {preview.sampleInfo.omitted} more in this batch.
                      </p>
                    )}
                  </section>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      setApplyFailure(null);
                      setConfirmOpen(true);
                    }}
                    disabled={toCreate === 0 || isApplying}
                  >
                    Confirm and create {toCreate} cases
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Import batches</CardTitle>
              <CardDescription>
                Every confirmed import is stored as one batch. An authorised user
                can roll a batch back as long as nobody has edited the cases.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {batchesError && (
                <p className="text-sm text-muted-foreground">{batchesError}</p>
              )}
              {!batchesError && batches.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No import batches have been stored yet.
                </p>
              )}
              {batches.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>By</TableHead>
                      <TableHead>Files</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batches.map((batch) => (
                      <TableRow key={batch.id}>
                        <TableCell>{formatHkDateTime(batch.createdAt)}</TableCell>
                        <TableCell>
                          {batch.user?.name || batch.user?.email || "—"}
                        </TableCell>
                        <TableCell>{batch.sourceFiles?.eg || "—"}</TableCell>
                        <TableCell>{batch.createdCount}</TableCell>
                        <TableCell>{STATUS_LABELS[batch.status]}</TableCell>
                        <TableCell>
                          {batch.status === "applied" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setRollbackTarget(batch)}
                            >
                              Roll back
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </main>
      </div>

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !isApplying) setConfirmOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create {toCreate} official cases?</DialogTitle>
            <DialogDescription>
              This writes to the official case records. It can be rolled back from
              the batch list below as long as nobody has edited the cases.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={isApplying}
            >
              Cancel
            </Button>
            <Button onClick={() => void applyImport()} disabled={isApplying}>
              {isApplying ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Creating
                </>
              ) : (
                "Create cases"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!rollbackTarget}
        onOpenChange={(open) => {
          if (!open && !isRollingBack) setRollbackTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete the {rollbackTarget?.createdCount ?? 0} cases created by this
              batch?
            </DialogTitle>
            <DialogDescription>
              The cases that are still unchanged since the import will be
              deleted. Cases that have been edited since then are kept and
              listed for you. The rollback itself will be recorded.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRollbackTarget(null)}
              disabled={isRollingBack}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                rollbackTarget && void rollbackBatch(rollbackTarget, false)
              }
              disabled={isRollingBack}
            >
              {isRollingBack ? "Rolling back" : "Delete cases"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!forceTarget}
        onOpenChange={(open) => {
          if (!open && !isRollingBack) setForceTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete anyway, including edited cases?</DialogTitle>
            <DialogDescription>
              This will delete the edited cases as well. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setForceTarget(null)}
              disabled={isRollingBack}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => forceTarget && void rollbackBatch(forceTarget, true)}
              disabled={isRollingBack}
            >
              {isRollingBack ? "Rolling back" : "Delete anyway"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function Page() {
  return (
    <ProtectedRoute>
      <OfficialCaseImportPage />
    </ProtectedRoute>
  );
}
