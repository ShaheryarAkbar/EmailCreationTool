import React, { useState } from "react";
import {
  Copy,
  Check,
  Eye,
  EyeOff,
  Search,
  Download,
  RefreshCw,
  Trash2,
  Mail,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ClipboardList,
} from "lucide-react";
import { api } from "../api/client";
import type { PhoneEmailRecord } from "../types";

interface RecordsTableProps {
  records: PhoneEmailRecord[];
  totalFiltered: number;
  page: number;
  pageSize: number;
  search: string;
  statusFilter: string;
  providerFilter: string;
  selectedProviderId: string;
  onSearchChange: (v: string) => void;
  onStatusFilterChange: (v: string) => void;
  onProviderFilterChange: (v: string) => void;
  onPageChange: (p: number) => void;
  onRefresh: () => void;
  onOpenInbox: (record: PhoneEmailRecord) => void;
}

const STATUS_PILLS = [
  { id: "all", label: "All" },
  { id: "completed", label: "Completed" },
  { id: "failed", label: "Failed" },
  { id: "pending", label: "Pending" },
];

export const RecordsTable: React.FC<RecordsTableProps> = ({
  records,
  totalFiltered,
  page,
  pageSize,
  search,
  statusFilter,
  providerFilter,
  selectedProviderId,
  onSearchChange,
  onStatusFilterChange,
  onProviderFilterChange,
  onPageChange,
  onRefresh,
  onOpenInbox,
}) => {
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const toggleReveal = (id: number) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleProvisionOne = async (id: number) => {
    setBusyId(id);
    try {
      await api.provisionOne(id, selectedProviderId);
      onRefresh();
    } catch {
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setBusyId(id);
    try {
      await api.deleteRecord(id);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = async (format: "csv" | "xlsx") => {
    setExporting(format);
    try {
      await api.downloadExport(format, {
        search,
        status: statusFilter,
        provider: providerFilter,
      });
    } finally {
      setExporting(null);
    }
  };

  const renderStatusBadge = (rec: PhoneEmailRecord) => {
    if (rec.status === "completed") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          Completed
        </span>
      );
    }
    if (rec.status === "failed") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
          <AlertTriangle className="w-3 h-3" />
          Failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
        <Clock className="w-3 h-3" />
        {rec.status === "provisioning" ? "Provisioning..." : "Pending"}
      </span>
    );
  };

  const buildFullCreds = (rec: PhoneEmailRecord) =>
    [
      `Number: ${rec.phone_number}`,
      `Email: ${rec.email_address || ""}`,
      `Password: ${rec.password || ""}`,
      rec.sms_inbox_url ? `SMS Inbox: ${rec.sms_inbox_url}` : "",
    ]
      .filter(Boolean)
      .join("\n");

  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      {/* Toolbar */}
      <div className="p-3.5 sm:p-4 border-b border-slate-800 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 lg:max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search phone, email, SMS URL..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 pl-9 pr-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => onStatusFilterChange(e.target.value)}
                className="hidden sm:block rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
                <option value="provisioning">Provisioning</option>
              </select>

              <select
                value={providerFilter}
                onChange={(e) => onProviderFilterChange(e.target.value)}
                className="col-span-2 sm:col-span-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-base sm:text-xs text-slate-200"
              >
                <option value="all">All Providers</option>
                <option value="mail_tm">Mail.tm</option>
                <option value="mail_gw">Mail.gw</option>
                <option value="stalwart">Stalwart</option>
                <option value="mailcow">Mailcow</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleExport("csv")}
              disabled={exporting !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2.5 sm:py-2 text-xs font-medium text-slate-200 transition"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting === "csv" ? "Exporting..." : "Export CSV"}
            </button>
            <button
              type="button"
              onClick={() => handleExport("xlsx")}
              disabled={exporting !== null}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-2.5 sm:py-2 text-xs font-medium text-indigo-200 transition"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting === "xlsx" ? "Exporting..." : "Export Excel"}
            </button>
          </div>
        </div>

        {/* Mobile scrollable filter pills */}
        <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {STATUS_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => onStatusFilterChange(pill.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium border transition ${
                statusFilter === pill.id
                  ? "bg-indigo-600 border-indigo-500 text-white"
                  : "bg-slate-950 border-slate-800 text-slate-400"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile & Tablet Card View (< lg: 0px to 1023px) */}
      <div className="lg:hidden p-3 sm:p-4">
        {records.length === 0 ? (
          <div className="py-12 px-4 text-center text-sm text-slate-400">
            No records match your filters. Use <strong>Add Numbers</strong> to upload a TXT/CSV or enter a USA number.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {records.map((rec) => {
              const revealed = Boolean(revealedIds[rec.id]);
              const fullCreds = buildFullCreds(rec);

              return (
                <div
                  key={rec.id}
                  className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5 sm:p-4 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-3 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-sm font-semibold text-white break-words [overflow-wrap:anywhere]">
                          {rec.phone_number}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          {rec.provider && (
                            <span className="text-[11px] text-slate-500 break-words">{rec.provider}</span>
                          )}
                          {rec.sms_inbox_url && (
                            <a
                              href={rec.sms_inbox_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 break-all"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              SMS Inbox
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0">{renderStatusBadge(rec)}</div>
                    </div>

                    {rec.email_address ? (
                      <div className="space-y-2 rounded-xl bg-slate-900/90 border border-slate-800 p-3 min-w-0">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] uppercase tracking-wider text-slate-500">Email Address</div>
                            <div className="font-mono text-xs text-slate-100 break-words [overflow-wrap:anywhere] mt-0.5">
                              {rec.email_address}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyText(`email-${rec.id}`, rec.email_address!)}
                            className="shrink-0 h-9 w-9 rounded-lg bg-slate-950 border border-slate-700 flex items-center justify-center text-slate-300 active:scale-95"
                            title="Copy email"
                          >
                            {copiedKey === `email-${rec.id}` ? (
                              <Check className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        {rec.password && (
                          <div className="flex items-start justify-between gap-2 pt-2 border-t border-slate-800/80 min-w-0">
                            <div className="min-w-0 flex-1">
                              <div className="text-[10px] uppercase tracking-wider text-slate-500">Password</div>
                              <div className="font-mono text-xs text-slate-100 break-words [overflow-wrap:anywhere] mt-0.5">
                                {revealed ? rec.password : "••••••••••••••"}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleReveal(rec.id)}
                                className="h-9 w-9 rounded-lg bg-slate-950 border border-slate-700 flex items-center justify-center text-slate-300 active:scale-95"
                                title={revealed ? "Hide password" : "Reveal password"}
                              >
                                {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(`pw-${rec.id}`, rec.password!)}
                                className="h-9 w-9 rounded-lg bg-slate-950 border border-slate-700 flex items-center justify-center text-slate-300 active:scale-95"
                                title="Copy password"
                              >
                                {copiedKey === `pw-${rec.id}` ? (
                                  <Check className="w-4 h-4 text-emerald-400" />
                                ) : (
                                  <Copy className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-lg bg-slate-900/60 border border-slate-800/70 px-3 py-2 text-xs text-slate-500 italic">
                        Mailbox not provisioned yet
                      </div>
                    )}

                    {rec.error_message && (
                      <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-[11px] text-rose-300 break-words [overflow-wrap:anywhere]">
                        {rec.error_message}
                      </div>
                    )}

                    {rec.verification_note && rec.status === "completed" && (
                      <div className="text-[11px] text-slate-400 break-words [overflow-wrap:anywhere]">
                        {rec.verification_note}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {rec.email_address && rec.password && (
                      <>
                        <button
                          type="button"
                          onClick={() => copyText(`all-${rec.id}`, fullCreds)}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 text-xs font-medium text-slate-100 active:scale-[0.98]"
                        >
                          {copiedKey === `all-${rec.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <ClipboardList className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === `all-${rec.id}` ? "Copied!" : "Copy All"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInbox(rec)}
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3.5 text-xs font-medium text-indigo-300 active:scale-[0.98]"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Inbox
                        </button>
                      </>
                    )}
                    {rec.status !== "completed" && (
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={() => handleProvisionOne(rec.id)}
                        className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 text-xs font-medium text-white active:scale-[0.98]"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busyId === rec.id ? "animate-spin" : ""}`} />
                        {rec.status === "failed" ? "Retry" : "Provision"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === rec.id}
                      onClick={() => handleDelete(rec.id)}
                      className="min-h-[40px] w-10 inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-400 hover:text-rose-400 active:scale-95"
                      title="Delete record"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Laptop & Desktop Table View (lg+: 1024px+) */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-3 px-4 font-semibold">Number</th>
              <th className="py-3 px-4 font-semibold">Email Address</th>
              <th className="py-3 px-4 font-semibold">Password</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 text-xs">
            {records.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-slate-400">
                  No records match your filters. Upload a TXT/CSV or add a USA number above.
                </td>
              </tr>
            ) : (
              records.map((rec) => {
                const revealed = Boolean(revealedIds[rec.id]);
                const fullCreds = buildFullCreds(rec);

                return (
                  <tr key={rec.id} className="hover:bg-slate-800/30 transition">
                    {/* Number */}
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-mono font-medium text-white">{rec.phone_number}</div>
                      {rec.sms_inbox_url && (
                        <a
                          href={rec.sms_inbox_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 mt-0.5 max-w-[180px] break-words [overflow-wrap:anywhere]"
                          title={rec.sms_inbox_url}
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          SMS Inbox
                        </a>
                      )}
                    </td>

                    {/* Email Address */}
                    <td className="py-3 px-4 align-top max-w-[300px]">
                      {rec.email_address ? (
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span className="font-mono text-slate-200 break-words [overflow-wrap:anywhere]">
                            {rec.email_address}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(`email-${rec.id}`, rec.email_address!)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white shrink-0"
                            title="Copy email address"
                          >
                            {copiedKey === `email-${rec.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-500 italic">Not provisioned</span>
                      )}
                      {rec.provider && (
                        <div className="text-[11px] text-slate-500 mt-0.5 break-words">{rec.provider}</div>
                      )}
                    </td>

                    {/* Password */}
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      {rec.password ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-slate-200">
                            {revealed ? rec.password : "••••••••••••••"}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleReveal(rec.id)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                            title={revealed ? "Hide password" : "Reveal password"}
                          >
                            {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyText(`pw-${rec.id}`, rec.password!)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                            title="Copy password"
                          >
                            {copiedKey === `pw-${rec.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4 align-top max-w-[240px]">
                      {renderStatusBadge(rec)}
                      {rec.status === "completed" && rec.verification_note && (
                        <div
                          className="text-[11px] text-slate-400 mt-1 break-words [overflow-wrap:anywhere]"
                          title={rec.verification_note}
                        >
                          {rec.verification_note}
                        </div>
                      )}
                      {rec.status === "failed" && rec.error_message && (
                        <div
                          className="text-[11px] text-rose-300/90 mt-1 break-words [overflow-wrap:anywhere]"
                          title={rec.error_message}
                        >
                          {rec.error_message}
                        </div>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {rec.email_address && rec.password && (
                          <>
                            <button
                              type="button"
                              onClick={() => copyText(`all-${rec.id}`, fullCreds)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] text-slate-200"
                              title="Copy complete credentials"
                            >
                              {copiedKey === `all-${rec.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <ClipboardList className="w-3 h-3" />
                              )}
                              Copy All
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInbox(rec)}
                              className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 p-1.5 text-indigo-300"
                              title="Open Mailbox Inbox"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {rec.status !== "completed" && (
                          <button
                            type="button"
                            disabled={busyId === rec.id}
                            onClick={() => handleProvisionOne(rec.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1 text-[11px] font-medium text-white"
                            title="Provision or retry this number"
                          >
                            <RefreshCw className={`w-3 h-3 ${busyId === rec.id ? "animate-spin" : ""}`} />
                            {rec.status === "failed" ? "Retry" : "Provision"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === rec.id}
                          onClick={() => handleDelete(rec.id)}
                          className="rounded-md p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                          title="Delete record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="px-4 py-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          Showing {records.length} of {totalFiltered} matching records
        </span>
        <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-3 py-1.5 sm:py-1 text-slate-200"
          >
            Previous
          </button>
          <span className="tabular-nums">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-3 py-1.5 sm:py-1 text-slate-200"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};
