"use client";

import { useEffect, useReducer, useRef, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { downloadCsvTemplate } from "@/lib/exportReports";
import { cn } from "@/lib/core/format";

export interface BulkImportTemplate {
  headers: string[];
  sampleRows: (string | number)[][];
  filename: string;
  label?: string;
}

export interface BulkImportRowResult {
  row?: number;
  success: boolean;
  message?: string;
  error?: string;
}

export interface BulkImportSummaryResponse {
  summary?: { processed: number; imported: number; failed: number };
  results?: BulkImportRowResult[];
  imported?: number;
  failed?: number;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

export interface BulkImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  uploadUrl: string;
  fileFieldName?: string;
  accept?: string;
  template?: BulkImportTemplate;
  extraFormFields?: Record<string, string>;
  onSuccess?: (result: BulkImportSummaryResponse) => void;
  renderResult?: (result: BulkImportSummaryResponse) => ReactNode;
}

type ImportPhase =
  | { status: "idle"; file: File | null; dragging: boolean }
  | { status: "uploading"; file: File }
  | { status: "done"; file: File; result: BulkImportSummaryResponse }
  | { status: "failed"; file: File; error: string };

type ImportEvent =
  | { type: "set_dragging"; dragging: boolean }
  | { type: "pick_file"; file: File }
  | { type: "upload_start" }
  | { type: "upload_success"; result: BulkImportSummaryResponse }
  | { type: "upload_error"; error: string }
  | { type: "reset" };

const INITIAL_IMPORT_PHASE: ImportPhase = { status: "idle", file: null, dragging: false };

function importReducer(state: ImportPhase, event: ImportEvent): ImportPhase {
  switch (event.type) {
    case "set_dragging":
      if (state.status === "uploading") return state;
      if (state.status === "idle") return { ...state, dragging: event.dragging };
      return { status: "idle", file: state.file, dragging: event.dragging };
    case "pick_file":
      return { status: "idle", file: event.file, dragging: false };
    case "upload_start":
      if (!state.file) return state;
      return { status: "uploading", file: state.file };
    case "upload_success":
      if (!state.file) return state;
      return { status: "done", file: state.file, result: event.result };
    case "upload_error":
      if (!state.file) return state;
      return { status: "failed", file: state.file, error: event.error };
    case "reset":
      return INITIAL_IMPORT_PHASE;
  }
}

/**
 * Reusable CSV/Excel bulk import dialog with drag-and-drop file picker,
 * downloadable CSV template, upload progress, and row-level result summary.
 */
export function BulkImportDialog({
  open,
  onOpenChange,
  title,
  description = "Upload an Excel (.xlsx, .xls) or CSV file using the provided template.",
  uploadUrl,
  fileFieldName = "file",
  accept = ".xlsx,.xls,.csv",
  template,
  extraFormFields,
  onSuccess,
  renderResult,
}: BulkImportDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);
  const [phase, dispatch] = useReducer(importReducer, INITIAL_IMPORT_PHASE);

  const file = phase.file;
  const dragging = phase.status === "idle" && phase.dragging;
  const uploading = phase.status === "uploading";
  const result = phase.status === "done" ? phase.result : null;

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  const resetState = () => {
    abortRef.current?.abort();
    reqSeqRef.current += 1;
    dispatch({ type: "reset" });
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && !uploading) {
      resetState();
    }
    onOpenChange(next);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    if (picked) {
      abortRef.current?.abort();
      reqSeqRef.current += 1;
      dispatch({ type: "pick_file", file: picked });
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0] ?? null;
    if (dropped) {
      abortRef.current?.abort();
      reqSeqRef.current += 1;
      dispatch({ type: "pick_file", file: dropped });
    } else {
      dispatch({ type: "set_dragging", dragging: false });
    }
  };

  const handleDownloadTemplate = () => {
    if (!template) return;
    downloadCsvTemplate(template.headers, template.sampleRows, template.filename);
    toast.success(`${template.label || "Import"} template downloaded`);
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error("Please choose a file first");
      return;
    }
    if (uploading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++reqSeqRef.current;

    dispatch({ type: "upload_start" });
    try {
      const formData = new FormData();
      formData.append(fileFieldName, file);
      if (extraFormFields) {
        for (const [k, v] of Object.entries(extraFormFields)) {
          formData.append(k, v);
        }
      }

      const res = await fetch(uploadUrl, { method: "POST", body: formData, signal: controller.signal });
      const data: BulkImportSummaryResponse = await res.json().catch(() => ({}));
      if (seq !== reqSeqRef.current) return;

      if (!res.ok) {
        const msg = data.error || data.message || "Import failed";
        toast.error(msg);
        dispatch({ type: "upload_error", error: msg });
        return;
      }

      dispatch({ type: "upload_success", result: data });
      const imported = data.summary?.imported ?? data.imported;
      const failed = data.summary?.failed ?? data.failed ?? 0;

      if (typeof imported === "number") {
        if (failed > 0) {
          toast.warning(`Imported ${imported}, ${failed} failed.`);
        } else {
          toast.success(`Successfully imported ${imported} records`);
        }
      } else {
        toast.success(data.message || "Import completed successfully");
      }

      onSuccess?.(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== reqSeqRef.current) return;
      const msg = err instanceof Error ? err.message : "Import failed";
      toast.error(msg);
      dispatch({ type: "upload_error", error: msg });
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <div className="space-y-4">
          {template && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/60 px-3.5 py-2.5">
              <div className="text-xs text-muted-foreground">
                Need the exact column format? Download the sample CSV template.
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadTemplate}
                className="gap-1.5 shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Template</span>
              </Button>
            </div>
          )}

          <div
            onDragOver={(e) => {
              e.preventDefault();
              dispatch({ type: "set_dragging", dragging: true });
            }}
            onDragLeave={() => dispatch({ type: "set_dragging", dragging: false })}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors",
              dragging
                ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20"
                : "border-slate-300 dark:border-zinc-700 hover:border-indigo-400"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={accept}
              onChange={handleFileChange}
              className="hidden"
            />
            {file ? (
              <>
                <FileSpreadsheet className="h-8 w-8 text-emerald-600" />
                <p className="text-sm font-medium text-foreground">
                  {file.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {(file.size / 1024).toFixed(1)} KB — click to replace
                </p>
              </>
            ) : (
              <>
                <Upload className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">
                  Drop file here or click to browse
                </p>
                <p className="text-xs text-muted-foreground">
                  Supports {accept}
                </p>
              </>
            )}
          </div>

          {result &&
            (renderResult ? (
              renderResult(result)
            ) : (
              <div className="rounded-lg border border-slate-200 dark:border-zinc-800 p-3 space-y-2 text-xs">
                {result.summary && (
                  <div className="flex flex-wrap gap-3 font-medium">
                    <span>Processed: {result.summary.processed}</span>
                    <span className="text-emerald-600">
                      Imported: {result.summary.imported}
                    </span>
                    {result.summary.failed > 0 && (
                      <span className="text-rose-600">
                        Failed: {result.summary.failed}
                      </span>
                    )}
                  </div>
                )}
                {Array.isArray(result.results) && result.results.length > 0 && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800">
                    {result.results.map((r, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 py-1.5"
                      >
                        {r.success ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <span className="text-muted-foreground">
                          {r.row !== undefined ? `Row ${r.row}: ` : ""}
                          {r.message || r.error || (r.success ? "OK" : "Error")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>

        <DialogFooter className="gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={uploading}
          >
            Close
          </Button>
          <Button
            type="button"
            onClick={() => void handleUpload()}
            disabled={!file || uploading}
          >
            {uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {uploading ? "Importing..." : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
