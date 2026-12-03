import React, { useRef, useState } from "react";
import { Upload, Plus, FileText, CheckCircle, AlertCircle } from "lucide-react";
import { api } from "../api/client";
import type { ImportSummary } from "../types";

interface ImportPanelProps {
  onImported: () => void;
}

export const ImportPanel: React.FC<ImportPanelProps> = ({ onImported }) => {
  const [tab, setTab] = useState<"upload" | "manual" | "paste">("upload");
  const [phone, setPhone] = useState("");
  const [smsUrl, setSmsUrl] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setBusy(true);
    setMessage(null);
    setSummary(null);
    try {
      const res = await api.uploadNumbersFile(file);
      setSummary(res);
      onImported();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Upload failed" });
    } finally {
      setBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    setSummary(null);
    try {
      const rec = await api.addManualRecord(phone, smsUrl);
      setMessage({ type: "ok", text: `Added ${rec.phone_number}` });
      setPhone("");
      setSmsUrl("");
      onImported();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Failed to add number" });
    } finally {
      setBusy(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setBusy(true);
    setMessage(null);
    setSummary(null);
    try {
      const res = await api.pasteNumbers(pasteText);
      setSummary(res);
      if (res.added_count > 0) setPasteText("");
      onImported();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Import failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-white">1. USA Phone Number Input</h2>
          <p className="text-xs text-slate-400">
            Supports 100+ USA numbers, optional SMS inbox URLs, and automatic duplicate detection.
          </p>
        </div>
        <div className="grid grid-cols-3 sm:inline-flex rounded-lg bg-slate-950 border border-slate-800 p-1 w-full sm:w-auto">
          {[
            { id: "upload", label: "Upload TXT / CSV", shortLabel: "Upload", icon: Upload },
            { id: "manual", label: "Manual Entry", shortLabel: "Manual", icon: Plus },
            { id: "paste", label: "Bulk Paste", shortLabel: "Paste", icon: FileText },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id as typeof tab);
                  setMessage(null);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium transition ${
                  tab === item.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {tab === "upload" && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
            dragOver
              ? "border-indigo-400 bg-indigo-500/10"
              : "border-slate-700 hover:border-slate-600 bg-slate-950/60"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
          <Upload className="w-7 h-7 text-indigo-400 mx-auto mb-2" />
          <div className="text-sm font-medium text-slate-200">
            {busy ? "Parsing and checking duplicates..." : "Drop .TXT or .CSV file here, or click to browse"}
          </div>
          <p className="mt-1 text-xs text-slate-400 break-words [overflow-wrap:anywhere]">
            CSV columns: <code className="text-slate-300">phone,sms_inbox_url</code> (URL optional). TXT lines:{" "}
            <code className="text-slate-300">(415) 555-0101</code> or{" "}
            <code className="text-slate-300">+14155550101,https://sms.example.com/inbox/1</code>
          </p>
        </div>
      )}

      {tab === "manual" && (
        <form onSubmit={handleManualSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label className="block text-xs text-slate-400 mb-1">USA Phone Number *</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 (415) 555-0199"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="lg:col-span-6">
            <label className="block text-xs text-slate-400 mb-1">Optional SMS Inbox URL</label>
            <input
              type="url"
              value={smsUrl}
              onChange={(e) => setSmsUrl(e.target.value)}
              placeholder="https://sms-gateway.local/inbox/4155550199"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition active:scale-[0.99]"
            >
              {busy ? "Adding..." : "Add Number"}
            </button>
          </div>
        </form>
      )}

      {tab === "paste" && (
        <form onSubmit={handlePasteSubmit} className="space-y-3">
          <textarea
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={"+14155550101\n(212) 555-0142,https://sms.example.com/2125550142\n310-555-0188"}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base sm:text-sm font-mono text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !pasteText.trim()}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition"
            >
              {busy ? "Importing..." : "Import Pasted Numbers"}
            </button>
          </div>
        </form>
      )}

      {message && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            message.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {message.type === "ok" ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {message.text}
        </div>
      )}

      {summary && (
        <div className="mt-3 rounded-lg border border-slate-700 bg-slate-950/80 p-3 text-xs">
          <div className="flex flex-wrap gap-4 text-slate-200">
            <span>
              Added: <strong className="text-emerald-400">{summary.added_count}</strong>
            </span>
            <span>
              Duplicates in file: <strong className="text-amber-400">{summary.duplicate_in_file_count}</strong>
            </span>
            <span>
              Already in vault: <strong className="text-amber-400">{summary.duplicate_in_db_count}</strong>
            </span>
            <span>
              Invalid lines: <strong className="text-rose-400">{summary.invalid_count}</strong>
            </span>
          </div>
          {summary.issues.length > 0 && (
            <div className="mt-2 max-h-28 overflow-y-auto space-y-1 text-rose-300/90 border-t border-slate-800 pt-2 break-words [overflow-wrap:anywhere]">
              {summary.issues.map((issue, idx) => (
                <div key={idx}>
                  Line {issue.line}: {issue.reason} (<code className="text-slate-400">{issue.raw}</code>)
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
