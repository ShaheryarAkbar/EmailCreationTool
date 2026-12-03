import React, { useState } from "react";
import { Play, Settings, Square, Info } from "lucide-react";
import { api } from "../api/client";
import type { ProviderDescriptor, ProvisionJob, RecordStats } from "../types";

interface ProvisionPanelProps {
  providers: ProviderDescriptor[];
  selectedProviderId: string;
  onSelectProvider: (id: string) => void;
  onConfigureProvider: (provider: ProviderDescriptor) => void;
  stats: RecordStats;
  activeJob: ProvisionJob | null;
  onJobStarted: (job: ProvisionJob) => void;
  onJobCancelled: (job: ProvisionJob) => void;
}

export const ProvisionPanel: React.FC<ProvisionPanelProps> = ({
  providers,
  selectedProviderId,
  onSelectProvider,
  onConfigureProvider,
  stats,
  activeJob,
  onJobStarted,
  onJobCancelled,
}) => {
  const [prefix, setPrefix] = useState("us");
  const [passwordLength, setPasswordLength] = useState(18);
  const [delaySeconds, setDelaySeconds] = useState(0.4);
  const [includeFailed, setIncludeFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedProvider = providers.find((p) => p.id === selectedProviderId) || providers[0];
  const isJobRunning = activeJob && (activeJob.status === "running" || activeJob.status === "queued");
  const eligibleCount = stats.pending + (includeFailed ? stats.failed : 0);

  const handleStart = async () => {
    if (!selectedProvider) return;
    setError(null);
    setStarting(true);
    try {
      const job = await api.startProvisionJob({
        provider_id: selectedProvider.id,
        include_failed: includeFailed,
        prefix,
        password_length: passwordLength,
        delay_seconds: delaySeconds,
      });
      onJobStarted(job);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start provisioning");
    } finally {
      setStarting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeJob) return;
    try {
      const updated = await api.cancelJob(activeJob.id);
      onJobCancelled(updated);
    } catch {
      // ignore
    }
  };

  const progressPct =
    activeJob && activeJob.total_count > 0
      ? Math.round((activeJob.processed_count / activeJob.total_count) * 100)
      : 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">2. Automated Mailbox Provisioning</h2>
          <p className="text-xs text-slate-400">
            Creates unique, verified mailboxes via legitimate APIs or your self-hosted mail server.
          </p>
        </div>

        {selectedProvider && (
          <button
            type="button"
            onClick={() => onConfigureProvider(selectedProvider)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-200 transition w-full sm:w-auto"
          >
            <Settings className="w-3.5 h-3.5" />
            {selectedProvider.requires_config ? "Configure & Test Server" : "Provider Info & Test"}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-12 gap-3">
        <div className="sm:col-span-3 lg:col-span-4">
          <label className="block text-xs text-slate-400 mb-1">Email Provider</label>
          <select
            value={selectedProviderId}
            onChange={(e) => onSelectProvider(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {!p.configured ? "(Setup Required)" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-3 sm:contents gap-2">
          <div className="lg:col-span-2">
            <label className="block text-xs text-slate-400 mb-1 truncate">Prefix</label>
            <input
              type="text"
              maxLength={10}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs text-slate-400 mb-1 truncate">PW Length</label>
            <input
              type="number"
              min={12}
              max={64}
              value={passwordLength}
              onChange={(e) => setPasswordLength(Number(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs text-slate-400 mb-1 truncate">Delay (s)</label>
            <input
              type="number"
              step="0.1"
              min={0}
              max={10}
              value={delaySeconds}
              onChange={(e) => setDelaySeconds(Number(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white"
            />
          </div>
        </div>

        <div className="sm:col-span-3 lg:col-span-2 flex items-end">
          {isJobRunning ? (
            <button
              type="button"
              onClick={handleCancel}
              className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2 text-sm font-medium text-white transition"
            >
              <Square className="w-4 h-4" />
              Stop Job
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              disabled={starting || eligibleCount === 0 || (selectedProvider && !selectedProvider.configured)}
              className="w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition active:scale-[0.99]"
            >
              <Play className="w-4 h-4" />
              {starting ? "Starting..." : `Provision (${eligibleCount})`}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={includeFailed}
            onChange={(e) => setIncludeFailed(e.target.checked)}
            className="rounded border-slate-700 bg-slate-950 text-indigo-600"
          />
          Include previously failed records ({stats.failed})
        </label>

        {selectedProvider && (
          <div className="flex items-start gap-1.5 text-slate-400 min-w-0 break-words [overflow-wrap:anywhere]">
            <Info className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
            <span>
              <strong className="text-slate-300">Cost:</strong> {selectedProvider.cost_summary}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {activeJob && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">
              Job #{activeJob.id} ({activeJob.provider_id}) —{" "}
              <span className="uppercase text-indigo-400">{activeJob.status}</span>
            </span>
            <span className="text-slate-400 tabular-nums">
              {activeJob.processed_count}/{activeJob.total_count} processed ({activeJob.succeeded_count} verified,{" "}
              {activeJob.failed_count} failed)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
