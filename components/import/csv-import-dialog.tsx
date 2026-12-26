"use client";

import { LoadingWord } from "@/components/common/loading-word";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

import { UploadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { queueBios } from "@/lib/bio/client-queue";
import {
  CsvParseError,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  csvFields,
  parseCsv,
  suggestCsvMapping,
  type CsvImportSummary,
  type CsvKind,
} from "@/lib/import/csv";

export interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: CsvKind;
  /** Current list, used as the import target. */
  listId: string | null;
  /** Called on a completed import, even a partial one. */
  onImported: (summary: CsvImportSummary) => void;
}

const GENERIC_ERROR = "Something went wrong. Try again.";
const AUTO_CLOSE_MS = 900;
const PREVIEW_ROWS = 5;
const RESULT_ERRORS = 5;
const SIZE_MESSAGE = "Files must be 2 MB or smaller.";
const ROW_LIMIT_MESSAGE = "Up to 1000 rows per import.";

function isSummary(value: unknown): value is CsvImportSummary {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.list_id === "string" &&
    typeof record.imported === "number" &&
    typeof record.skipped === "number" &&
    typeof record.failed === "number" &&
    Array.isArray(record.errors)
  );
}

function mappedIndex(
  mapping: Record<string, number | null>,
  key: string,
): number | null {
  const value = mapping[key];
  return value === undefined ? null : value;
}

function previewValue(
  row: readonly string[],
  index: number | null,
): string {
  if (index === null) return "—";
  const value = row[index];
  if (value === undefined) return "—";
  const trimmed = value.trim();
  return trimmed === "" ? "—" : trimmed;
}

/**
 * Column-header form of a field label: every word capitalized, while labels
 * that are proper nouns ("LinkedIn") keep their own casing. The mapping labels
 * above the selects use the raw label.
 */
function columnLabel(label: string): string {
  return label.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** Upload a CSV, map its columns, and import every row in one click. */
export function CsvImportDialog({
  open,
  onOpenChange,
  kind,
  listId,
  onImported,
}: CsvImportDialogProps) {
  const fileInputId = useId();
  const selectIdBase = useId();

  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [summary, setSummary] = useState<CsvImportSummary | null>(null);
  const [inputKey, setInputKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const autoCloseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped on close/reset/unmount and on every new file, so a slow read from
  // an earlier file cannot repopulate the dialog.
  const parseGenerationRef = useRef(0);

  function clearAutoClose() {
    if (autoCloseRef.current !== null) {
      clearTimeout(autoCloseRef.current);
      autoCloseRef.current = null;
    }
  }

  function reset() {
    parseGenerationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    clearAutoClose();
    setFile(null);
    setHeaders([]);
    setRows([]);
    setMapping({});
    setFileError(null);
    setServerError(null);
    setPending(false);
    setFinishing(false);
    setSummary(null);
    setInputKey((key) => key + 1);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  useEffect(() => {
    return () => {
      parseGenerationRef.current += 1;
      abortRef.current?.abort();
      if (autoCloseRef.current !== null) clearTimeout(autoCloseRef.current);
    };
  }, []);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    void readFile(event.target.files?.[0]);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (pending || finishing) return;
    void readFile(event.dataTransfer.files[0]);
  }

  async function readFile(selected: File | undefined) {
    const generation = (parseGenerationRef.current += 1);

    setServerError(null);
    setSummary(null);
    setFile(null);
    setHeaders([]);
    setRows([]);
    setMapping({});
    setFileError(null);

    if (selected === undefined) return;

    if (selected.size > MAX_IMPORT_BYTES) {
      setFileError(SIZE_MESSAGE);
      return;
    }
    if (selected.size === 0) {
      setFileError("That file is empty.");
      return;
    }

    let text: string;
    try {
      text = await selected.text();
    } catch {
      if (generation !== parseGenerationRef.current) return;
      setFileError("Could not read that file.");
      return;
    }

    // The dialog closed or another file was chosen while this read was in
    // flight; its result belongs to neither.
    if (generation !== parseGenerationRef.current) return;

    let parsed;
    try {
      parsed = parseCsv(text);
    } catch (error) {
      setFileError(
        error instanceof CsvParseError
          ? error.message
          : "Could not read that CSV.",
      );
      return;
    }

    if (parsed.rows.length === 0) {
      setFileError("That file has no data rows.");
      return;
    }
    if (parsed.rows.length > MAX_IMPORT_ROWS) {
      setFileError(ROW_LIMIT_MESSAGE);
      return;
    }

    setFile(selected);
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setMapping(suggestCsvMapping(parsed.headers, kind));
  }

  function handleMappingChange(key: string, value: string) {
    setMapping((current) => ({
      ...current,
      [key]: value === "" ? null : Number(value),
    }));
  }

  async function handleImport() {
    if (file === null || listId === null || finishing) return;

    setServerError(null);
    setPending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    form.append("list_id", listId);
    form.append("mapping", JSON.stringify(mapping));

    try {
      const response = await fetch("/api/import/csv", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        const message = await friendlyApiErrorResponse(response);
        if (!controller.signal.aborted) setServerError(message);
        return;
      }

      const payload: unknown = await response.json();
      if (!isSummary(payload)) {
        if (!controller.signal.aborted) setServerError(GENERIC_ERROR);
        return;
      }
      // Queued even if the dialog was closed: the records exist.
      queueBios(kind, payload.created_ids ?? []);
      if (controller.signal.aborted) return;

      onImported(payload);

      if (payload.skipped === 0 && payload.failed === 0) {
        // Lock the form while it closes so a second click cannot re-import.
        setFinishing(true);
        autoCloseRef.current = setTimeout(() => {
          autoCloseRef.current = null;
          handleOpenChange(false);
        }, AUTO_CLOSE_MS);
      } else {
        setSummary(payload);
      }
    } catch {
      if (!controller.signal.aborted) setServerError(GENERIC_ERROR);
    } finally {
      abortRef.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const fields = csvFields(kind);
  const requiredReady = fields.every(
    (field) => !field.required || mappedIndex(mapping, field.key) !== null,
  );
  const canImport =
    file !== null &&
    listId !== null &&
    requiredReady &&
    !pending &&
    !finishing;
  const previewRows = rows.slice(0, PREVIEW_ROWS);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-2xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>
            {kind === "leads"
              ? "Import contacts from CSV"
              : "Import companies from CSV"}
          </DialogTitle>
        </DialogHeader>

        {summary !== null ? (
          <div className="space-y-4">
            <div className="space-y-1 text-sm">
              <p className="font-medium">Imported {summary.imported}.</p>
              {summary.skipped > 0 ? (
                <p className="text-muted-foreground">{summary.skipped} skipped.</p>
              ) : null}
              {summary.failed > 0 ? (
                <p className="text-muted-foreground">{summary.failed} failed.</p>
              ) : null}
            </div>

            {summary.errors.length > 0 ? (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {summary.errors.slice(0, RESULT_ERRORS).map((error, index) => (
                  <li key={index}>
                    Row {error.row} — {error.message}
                  </li>
                ))}
              </ul>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={reset}>
                Import another file
              </Button>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor={fileInputId}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
                className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-white/25 px-4 py-8 text-center hover:border-white/50 has-focus-visible:border-white/70"
              >
                <UploadIcon
                  aria-hidden="true"
                  className="size-6 text-muted-foreground"
                />
                <span className="max-w-full truncate text-sm font-medium">
                  {file === null ? "Upload a CSV file" : file.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {file === null
                    ? "Drag it here or click to choose. Up to 2 MB and 1,000 rows."
                    : `${rows.length} ${rows.length === 1 ? "row" : "rows"}. Click to choose another file.`}
                </span>
                <input
                  key={inputKey}
                  id={fileInputId}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  disabled={pending || finishing}
                  className="sr-only"
                />
              </label>
              {fileError !== null ? (
                <p role="alert" className="text-xs text-destructive">
                  {fileError}
                </p>
              ) : null}
            </div>

            {file !== null ? (
              <>
                <div className="space-y-2">
                  {fields.map((field) => {
                    const selectId = `${selectIdBase}-${field.key}`;
                    return (
                      <div
                        key={field.key}
                        className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-3"
                      >
                        <Label htmlFor={selectId} className="text-sm">
                          {field.label}
                          {field.required ? (
                            <span className="ml-1 text-xs font-normal text-muted-foreground">
                              Required
                            </span>
                          ) : null}
                        </Label>
                        <select
                          id={selectId}
                          value={mapping[field.key] ?? ""}
                          onChange={(event) =>
                            handleMappingChange(field.key, event.target.value)
                          }
                          disabled={pending || finishing}
                          className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                        >
                          <option value="">—</option>
                          {headers.map((header, index) => (
                            <option key={index} value={index}>
                              {header.trim() === ""
                                ? `Column ${index + 1}`
                                : header}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>

                {previewRows.length > 0 ? (
                  <div className="overflow-x-auto rounded-md border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted text-muted-foreground">
                        <tr>
                          <th className="px-2 py-1.5 font-medium">#</th>
                          {fields.map((field) => (
                            <th
                              key={field.key}
                              className="px-2 py-1.5 font-medium whitespace-nowrap"
                            >
                              {columnLabel(field.label)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {previewRows.map((row, rowIndex) => (
                          <tr
                            key={rowIndex}
                            className="border-t border-border"
                          >
                            <td className="px-2 py-1.5 text-muted-foreground">
                              {rowIndex + 2}
                            </td>
                            {fields.map((field) => (
                              <td
                                key={field.key}
                                className="max-w-[12rem] truncate px-2 py-1.5"
                              >
                                {previewValue(row, mapping[field.key] ?? null)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            ) : null}

            {listId === null ? (
              <p className="text-xs text-destructive">Select a list first.</p>
            ) : null}

            {serverError !== null ? (
              <p role="alert" className="text-sm text-destructive">
                {serverError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="brand"
                onClick={handleImport}
                disabled={!canImport}
              >
                {pending ? <LoadingWord /> : "Import"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
