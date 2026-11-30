import React, { useState } from "react";
import { Lock, ShieldCheck, KeyRound } from "lucide-react";
import { api, setStoredToken } from "../api/client";

interface AuthScreenProps {
  setupRequired: boolean;
  onAuthenticated: (username: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ setupRequired, onAuthenticated }) => {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            {setupRequired ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white">
              {setupRequired ? "Initialize Admin Vault" : "Unlock Credential Vault"}
            </h1>
            <p className="text-xs text-slate-400">
              {setupRequired
                ? "Create your local admin password to protect stored phone & mailbox credentials."
                : "Sign in to manage USA numbers and encrypted email credentials."}
            </p>
          </div>
        </div>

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
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="••••••••••••"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white transition"
          >
            <KeyRound className="w-4 h-4" />
            {loading ? "Please wait..." : setupRequired ? "Create Admin & Open Dashboard" : "Sign In"}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-800 text-xs text-slate-500 leading-relaxed">
          All mailbox passwords are encrypted at rest with Fernet (AES-128-CBC + HMAC) in local SQLite (`data/vault.db`) and never printed to server logs.
        </div>
      </div>
    </div>
  );
};
