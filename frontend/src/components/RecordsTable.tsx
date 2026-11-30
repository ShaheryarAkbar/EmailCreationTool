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

  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search phone, email, SMS URL, or error..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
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
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Providers</option>
            <option value="mail_tm">Mail.tm</option>
            <option value="mail_gw">Mail.gw</option>
            <option value="stalwart">Stalwart</option>
            <option value="mailcow">Mailcow</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("csv")}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting === "csv" ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            onClick={() => handleExport("xlsx")}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-2 text-xs font-medium text-indigo-200 transition"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting === "xlsx" ? "Exporting..." : "Export Excel"}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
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
                const fullCreds = [
                  `Number: ${rec.phone_number}`,
                  `Email: ${rec.email_address || ""}`,
                  `Password: ${rec.password || ""}`,
                  rec.sms_inbox_url ? `SMS Inbox: ${rec.sms_inbox_url}` : "",
                ]
                  .filter(Boolean)
                  .join("\n");

                return (
                  <tr key={rec.id} className="hover:bg-slate-800/30 transition">
                    {/* Number */}
                    <td className="py-3 px-4 align-top">
                      <div className="font-mono font-medium text-white">{rec.phone_number}</div>
                      {rec.sms_inbox_url && (
                        <a
                          href={rec.sms_inbox_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 mt-0.5 max-w-[220px] truncate"
                          title={rec.sms_inbox_url}
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          SMS Inbox
                        </a>
                      )}
                    </td>

                    {/* Email Address */}
                    <td className="py-3 px-4 align-top">
                      {rec.email_address ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-slate-200">{rec.email_address}</span>
                          <button
                            type="button"
                            onClick={() => copyText(`email-${rec.id}`, rec.email_address!)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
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
                        <div className="text-[11px] text-slate-500 mt-0.5">{rec.provider}</div>
                      )}
                    </td>

                    {/* Password */}
                    <td className="py-3 px-4 align-top">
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
                    <td className="py-3 px-4 align-top">
                      {rec.status === "completed" && (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            Completed
                          </span>
                          {rec.verification_note && (
                            <div className="text-[11px] text-slate-400 mt-1 max-w-[220px] truncate" title={rec.verification_note}>
                              {rec.verification_note}
                            </div>
                          )}
                        </div>
                      )}
                      {rec.status === "failed" && (
                        <div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
                            <AlertTriangle className="w-3 h-3" />
                            Failed
                          </span>
                          {rec.error_message && (
                            <div className="text-[11px] text-rose-300/90 mt-1 max-w-[240px] truncate" title={rec.error_message}>
                              {rec.error_message}
                            </div>
                          )}
                        </div>
                      )}
                      {(rec.status === "pending" || rec.status === "provisioning") && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                          <Clock className="w-3 h-3" />
                          {rec.status === "provisioning" ? "Provisioning..." : "Pending"}
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 align-top text-right">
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
      <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <span>
          Showing {records.length} of {totalFiltered} matching records
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-1 text-slate-200"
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
            className="rounded-md border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 px-2.5 py-1 text-slate-200"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
};
