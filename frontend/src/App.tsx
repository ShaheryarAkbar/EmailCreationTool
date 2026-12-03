import { useCallback, useEffect, useState } from "react";
import { Shield, LogOut, RefreshCw, Database, PlusCircle, Zap } from "lucide-react";
import { api, setStoredToken } from "./api/client";
import { AuthScreen } from "./components/AuthScreen";
import { StatsCards } from "./components/StatsCards";
import { ImportPanel } from "./components/ImportPanel";
import { ProvisionPanel } from "./components/ProvisionModal";
import { RecordsTable } from "./components/RecordsTable";
import { ProviderSettingsModal } from "./components/ProviderSettingsModal";
import { InboxModal } from "./components/InboxModal";
import type {
  AuthStatus,
  PhoneEmailRecord,
  ProviderDescriptor,
  ProvisionJob,
  RecordStats,
} from "./types";

const EMPTY_STATS: RecordStats = {
  total: 0,
  completed: 0,
  failed: 0,
  pending: 0,
  provisioning: 0,
};

type MobileTab = "vault" | "add" | "provision";

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [backendReachable, setBackendReachable] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>("vault");
  const [records, setRecords] = useState<PhoneEmailRecord[]>([]);
  const [stats, setStats] = useState<RecordStats>(EMPTY_STATS);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");

  const [providers, setProviders] = useState<ProviderDescriptor[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState("mail_tm");
  const [configModalProvider, setConfigModalProvider] = useState<ProviderDescriptor | null>(null);
  const [inboxRecord, setInboxRecord] = useState<PhoneEmailRecord | null>(null);
  const [activeJob, setActiveJob] = useState<ProvisionJob | null>(null);

  const checkAuth = useCallback(async () => {
    try {
      const status = await api.authStatus();
      setBackendReachable(true);
      setAuth(status);
    } catch {
      setBackendReachable(false);
      setAuth({ setup_required: false, authenticated: false });
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!auth?.authenticated) return;
    try {
      const [recRes, provRes, jobsRes] = await Promise.all([
        api.listRecords({
          search,
          status: statusFilter,
          provider: providerFilter,
          page,
          page_size: 50,
        }),
        api.listProviders(),
        api.listJobs(),
      ]);
      setRecords(recRes.items);
      setStats(recRes.stats);
      setTotalFiltered(recRes.total_filtered);
      setProviders(provRes);
      if (jobsRes.length > 0) {
        setActiveJob(jobsRes[0]);
      }
    } catch {
      checkAuth();
    }
  }, [auth?.authenticated, search, statusFilter, providerFilter, page, checkAuth]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Poll active provisioning job while running
  useEffect(() => {
    if (!activeJob || (activeJob.status !== "running" && activeJob.status !== "queued")) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const updated = await api.getJob(activeJob.id);
        setActiveJob(updated);
        loadData();
      } catch {
        // ignore transient polling error
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeJob, loadData]);

  const handleLogout = () => {
    setStoredToken(null);
    setAuth({ setup_required: false, authenticated: false });
  };

  if (!auth) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Loading BulkMail &amp; Number Vault...
      </div>
    );
  }

  if (!auth.authenticated) {
    return (
      <AuthScreen
        setupRequired={auth.setup_required}
        backendReachable={backendReachable}
        onRetryConnection={checkAuth}
        onAuthenticated={(username) =>
          setAuth({ setup_required: false, authenticated: true, username })
        }
      />
    );
  }

  const isJobRunning = Boolean(activeJob && (activeJob.status === "running" || activeJob.status === "queued"));

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-slate-100 pb-24 md:pb-8">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-white leading-tight truncate">
                BulkMail &amp; Number Vault
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-400 truncate">
                Encrypted Local-First USA Number &amp; Provisioned Email Manager
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 p-2 sm:px-3 sm:py-1.5 text-xs text-slate-300"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <span className="hidden lg:inline text-xs text-slate-400">
              Signed in as <strong className="text-slate-200">{auth.username}</strong>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 p-2 sm:px-3 sm:py-1.5 text-xs text-slate-300"
              title="Lock Vault"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Lock Vault</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6">
        {/* Stats: Always visible on desktop/tablet, and on mobile when viewing Vault tab */}
        <div className={mobileTab === "vault" ? "block" : "hidden md:block"}>
          <StatsCards
            stats={stats}
            activeStatus={statusFilter}
            onSelectStatus={(s) => {
              setStatusFilter(s);
              setPage(1);
            }}
          />
        </div>

        {/* Input System */}
        <div className={mobileTab === "add" ? "block" : "hidden md:block"}>
          <ImportPanel
            onImported={() => {
              setPage(1);
              loadData();
            }}
          />
        </div>

        {/* Provisioning Runner */}
        <div className={mobileTab === "provision" ? "block" : "hidden md:block"}>
          <ProvisionPanel
            providers={providers}
            selectedProviderId={selectedProviderId}
            onSelectProvider={setSelectedProviderId}
            onConfigureProvider={(p) => setConfigModalProvider(p)}
            stats={stats}
            activeJob={activeJob}
            onJobStarted={(job) => {
              setActiveJob(job);
              loadData();
            }}
            onJobCancelled={(job) => {
              setActiveJob(job);
              loadData();
            }}
          />
        </div>

        {/* Records Dashboard */}
        <div className={mobileTab === "vault" ? "block" : "hidden md:block"}>
          <RecordsTable
            records={records}
            totalFiltered={totalFiltered}
            page={page}
            pageSize={50}
            search={search}
            statusFilter={statusFilter}
            providerFilter={providerFilter}
            selectedProviderId={selectedProviderId}
            onSearchChange={(v) => {
              setSearch(v);
              setPage(1);
            }}
            onStatusFilterChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            onProviderFilterChange={(v) => {
              setProviderFilter(v);
              setPage(1);
            }}
            onPageChange={setPage}
            onRefresh={loadData}
            onOpenInbox={(rec) => setInboxRecord(rec)}
          />
        </div>
      </main>

      {/* Mobile App Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-slate-950/95 backdrop-blur-xl pb-safe"
      >
        <div className="grid grid-cols-3 h-16 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setMobileTab("vault")}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
              mobileTab === "vault" ? "text-indigo-400" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="relative">
              <Database className="w-5 h-5" />
              {stats.total > 0 && (
                <span className="absolute -top-1.5 -right-2.5 rounded-full bg-indigo-600 px-1.5 py-0.2 text-[9px] font-bold text-white leading-tight">
                  {stats.total}
                </span>
              )}
            </div>
            <span>Vault</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab("add")}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
              mobileTab === "add" ? "text-indigo-400" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <PlusCircle className="w-5 h-5" />
            <span>Add Numbers</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileTab("provision")}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
              mobileTab === "provision" ? "text-emerald-400" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="relative">
              <Zap className={`w-5 h-5 ${isJobRunning ? "animate-pulse text-emerald-400" : ""}`} />
              {stats.pending > 0 && (
                <span className="absolute -top-1.5 -right-2.5 rounded-full bg-amber-500 px-1.5 py-0.2 text-[9px] font-bold text-slate-950 leading-tight">
                  {stats.pending}
                </span>
              )}
            </div>
            <span>Provision</span>
          </button>
        </div>
      </nav>

      <ProviderSettingsModal
        provider={configModalProvider}
        onClose={() => setConfigModalProvider(null)}
        onSaved={loadData}
      />

      <InboxModal record={inboxRecord} onClose={() => setInboxRecord(null)} />
    </div>
  );
}
