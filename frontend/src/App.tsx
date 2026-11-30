import { useCallback, useEffect, useState } from "react";
import { Shield, LogOut, RefreshCw } from "lucide-react";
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

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [backendReachable, setBackendReachable] = useState(true);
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
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Loading BulkMail & Number Vault...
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white leading-tight">BulkMail & Number Vault</h1>
              <p className="text-[11px] text-slate-400">
                Encrypted Local-First USA Number & Provisioned Email Manager
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs text-slate-300"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <span className="hidden sm:inline text-xs text-slate-400">
              Signed in as <strong className="text-slate-200">{auth.username}</strong>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs text-slate-300"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock Vault
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <StatsCards
          stats={stats}
          activeStatus={statusFilter}
          onSelectStatus={(s) => {
            setStatusFilter(s);
            setPage(1);
          }}
        />

        <ImportPanel
          onImported={() => {
            setPage(1);
            loadData();
          }}
        />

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
      </main>

      <ProviderSettingsModal
        provider={configModalProvider}
        onClose={() => setConfigModalProvider(null)}
        onSaved={loadData}
      />

      <InboxModal record={inboxRecord} onClose={() => setInboxRecord(null)} />
    </div>
  );
}
