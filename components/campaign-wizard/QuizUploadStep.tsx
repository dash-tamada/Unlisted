"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, Download, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

export function QuizUploadStep({
  campaignId,
  existingCount,
  onUploaded,
}: {
  campaignId: string;
  existingCount: number;
  onUploaded: (count: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [count, setCount] = useState(existingCount);
  const [fileName, setFileName] = useState<string | null>(null);

  async function handleFile(file: File) {
    setErrors(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".csv") && !lower.endsWith(".xls")) {
      setErrors(["File must be .xlsx or .csv"]);
      return;
    }

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/questions`, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.details || [data.error || "Upload failed."]);
        return;
      }
      setCount(data.count);
      setFileName(file.name);
      onUploaded(data.count);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-display text-base font-semibold text-ink-900">Quiz Questionnaire</h3>
          <p className="mt-1 text-sm text-ink-500">
            Upload questions as an Excel or CSV file. Supports an unlimited number of questions, stored only for this
            campaign.
          </p>
        </div>
        <a
          href="/api/templates/quiz-sample"
          className="flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-mist-200 bg-white px-3.5 py-2 text-xs font-medium text-ink-700 hover:border-brand-300 hover:text-brand-700 transition-colors"
        >
          <Download className="h-3.5 w-3.5" /> Sample Template
        </a>
      </div>

      <div className="mt-3 rounded-xl bg-mist-50 px-4 py-3 font-mono text-[11px] text-ink-500 overflow-x-auto whitespace-nowrap">
        Question | Option A | Option B | Option C | Option D | Correct Option
      </div>

      <div
        onClick={() => inputRef.current?.click()}
        className="mt-4 flex min-h-[180px] cursor-pointer flex-col items-center justify-center rounded-xl2 border-2 border-dashed border-mist-300 bg-mist-50/60 p-6 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.csv,.xls"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
        {uploading ? (
          <div className="flex flex-col items-center gap-2 text-ink-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Validating & importing…</span>
          </div>
        ) : count > 0 && !errors ? (
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
              <CheckCircle2 className="h-5.5 w-5.5" />
            </div>
            <p className="text-sm font-medium text-ink-900">{count} question{count === 1 ? "" : "s"} loaded</p>
            {fileName && <p className="text-xs text-ink-500">{fileName}</p>}
            <p className="text-xs text-ink-500">Click to replace with a different file</p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-soft">
              <FileSpreadsheet className="h-5.5 w-5.5 text-ink-500" />
            </div>
            <p className="text-sm font-medium text-ink-700">Click to upload .xlsx or .csv</p>
          </>
        )}
      </div>

      {errors && (
        <div className="mt-3 rounded-xl border border-danger/20 bg-danger/5 p-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-danger">
            <AlertTriangle className="h-3.5 w-3.5" /> Upload validation failed
          </p>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-danger/90">
            {errors.map((e, i) => (
              <li key={i}>• {e}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
