import React, { useState } from "react";
import { Lock, ShieldCheck, KeyRound, Server } from "lucide-react";
import { api, getApiBaseUrl, isRemoteStaticHost, setApiBaseUrl, setStoredToken } from "../api/client";

interface AuthScreenProps {
  setupRequired: boolean;
  backendReachable: boolean;
  onRetryConnection: () => void;
  onAuthenticated: (username: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  setupRequired,
  backendReachable,
  onRetryConnection,
  onAuthenticated,
}) => {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [apiUrl, setApiUrl] = useState(getApiBaseUrl() || "http://127.0.0.1:8000");
  const [showServerConfig, setShowServerConfig] = useState(!backendReachable || isRemoteStaticHost());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSaveBackend = () => {
    setApiBaseUrl(apiUrl);
    setError(null);
    onRetryConnection();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (setupRequired && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const resp = setupRequired
        ? await api.setupAdmin(username.trim(), password)
        : await api.login(username.trim(), password);
      setStoredToken(resp.access_token);
      onAuthenticated(resp.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-950 flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-8">
        <div className="flex items-center gap-3 mb-5 sm:mb-6">
          <div className="h-11 w-11 shrink-0 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            {setupRequired ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold text-white">
              {setupRequired ? "Initialize Admin Vault" : "Unlock Credential Vault"}
            </h1>
            <p className="text-xs text-slate-400">
              {setupRequired
                ? "Create your local admin password to protect stored phone & mailbox credentials."
                : "Sign in to manage USA numbers and encrypted email credentials."}
            </p>
          </div>
        </div>

        {!backendReachable && (
          <div className="mb-4 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200 space-y-1.5 break-words [overflow-wrap:anywhere]">
            <div className="font-semibold">Backend API not connected</div>
            {isRemoteStaticHost() ? (
              <div>
                On a mobile phone or another device, <code className="text-amber-100">127.0.0.1:8000</code> refers to that device itself, not your PC. Enter your live <code className="text-amber-100">https://</code> Python backend URL below (e.g. Render), or run <code className="text-amber-100">start.bat</code> on your PC and open it there.
              </div>
            ) : (
              <div>
                Start your local Python backend (<code className="text-amber-100">start.bat</code>) or enter your Render Python backend URL below.
              </div>
            )}
          </div>
        )}

        {(showServerConfig || !backendReachable) && (
          <div className="mb-4 rounded-lg bg-slate-950 border border-slate-800 p-3 space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Server className="w-3.5 h-3.5 text-indigo-400" />
              Backend API URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://your-backend.onrender.com"
                className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleSaveBackend}
                className="rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 sm:py-1.5 text-xs font-medium text-white shrink-0"
              >
                Connect
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Admin Username</label>
            <input
              type="text"
              required
              minLength={3}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="admin"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {setupRequired ? "Master Admin Password (min 8 chars)" : "Password"}
            </label>
            <input
              type="password"
              required
              minLength={setupRequired ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="••••••••••••"
            />
          </div>

          {setupRequired && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Confirm Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="••••••••••••"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !backendReachable}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white transition"
          >
            <KeyRound className="w-4 h-4" />
            {loading ? "Please wait..." : setupRequired ? "Create Admin & Open Dashboard" : "Sign In"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Fernet-encrypted SQLite vault</span>
          {!showServerConfig && (
            <button
              type="button"
              onClick={() => setShowServerConfig(true)}
              className="text-indigo-400 hover:text-indigo-300"
            >
              Change API URL
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
