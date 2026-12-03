import React, { useEffect, useState } from "react";
import { X, Mail, RefreshCw, ArrowLeft } from "lucide-react";
import { api } from "../api/client";
import type { InboxMessageDetail, InboxMessageSummary, PhoneEmailRecord } from "../types";

interface InboxModalProps {
  record: PhoneEmailRecord | null;
  onClose: () => void;
}

export const InboxModal: React.FC<InboxModalProps> = ({ record, onClose }) => {
  const [messages, setMessages] = useState<InboxMessageSummary[]>([]);
  const [selected, setSelected] = useState<InboxMessageDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInbox = async () => {
    if (!record) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.listInbox(record.id);
      setMessages(data.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inbox");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelected(null);
    setMessages([]);
    if (record) {
      loadInbox();
    }
  }, [record?.id]);

  if (!record) return null;

  const openMessage = async (msgId: string) => {
    setLoading(true);
    setError(null);
    try {
      const detail = await api.getInboxMessage(record.id, msgId);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load message");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Mail className="w-5 h-5 text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white truncate">{record.email_address}</h3>
              <p className="text-xs text-slate-400 truncate">
                Linked to {record.phone_number} ({record.provider})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={loadInbox}
              disabled={loading}
              className="rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 p-2 text-slate-300"
              title="Refresh Inbox"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-white p-2">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 pb-safe">
          {error && (
            <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {selected ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to messages
              </button>
              <div className="border-b border-slate-800 pb-3 min-w-0">
                <h4 className="text-base font-semibold text-white break-words [overflow-wrap:anywhere]">{selected.subject}</h4>
                <div className="text-xs text-slate-400 mt-1 break-words [overflow-wrap:anywhere]">
                  From: {selected.from_address} {selected.received_at ? `• ${selected.received_at}` : ""}
                </div>
              </div>
              <pre className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs text-slate-200 bg-slate-950 border border-slate-800 rounded-lg p-4 max-h-96 overflow-y-auto font-sans">
                {selected.text || "(No plain-text body)"}
              </pre>
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-400">
              {loading ? "Checking mailbox..." : "Inbox is currently empty. Send an email to this address and click Refresh."}
            </div>
          ) : (
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden">
              {messages.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openMessage(m.id)}
                  className="w-full text-left px-4 py-3 bg-slate-950/60 hover:bg-slate-800/70 transition"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
                    <span className="text-sm font-medium text-white break-words [overflow-wrap:anywhere]">{m.subject}</span>
                    <span className="text-[11px] text-slate-500 shrink-0">{m.received_at || ""}</span>
                  </div>
                  <div className="text-xs text-indigo-300 mt-0.5 break-words [overflow-wrap:anywhere]">{m.from_address}</div>
                  {m.intro && <div className="text-xs text-slate-400 break-words [overflow-wrap:anywhere] mt-1">{m.intro}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
