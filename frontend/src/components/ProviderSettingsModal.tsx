import React, { useEffect, useState } from "react";
import { X, Server, CheckCircle2, AlertTriangle } from "lucide-react";
import { api } from "../api/client";
import type { ProviderDescriptor } from "../types";

interface ProviderSettingsModalProps {
  provider: ProviderDescriptor | null;
  onClose: () => void;
  onSaved: () => void;
}

export const ProviderSettingsModal: React.FC<ProviderSettingsModalProps> = ({
  provider,
  onClose,
  onSaved,
}) => {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!provider) return;
    const init: Record<string, unknown> = {};
    for (const f of provider.config_fields) {
      init[f.key] = provider.safe_config[f.key] ?? f.default ?? "";
    }
    setValues(init);
    setTestResult(null);
  }, [provider]);

  if (!provider) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      await api.saveProviderConfig(provider.id, values);
      setTestResult({ ok: true, message: "Configuration encrypted and saved." });
      onSaved();
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (provider.requires_config) {
        await api.saveProviderConfig(provider.id, values);
        onSaved();
      }
      const res = await api.testProvider(provider.id);
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : "Test failed" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Server className="w-5 h-5 text-indigo-400 shrink-0" />
            <h3 className="text-sm sm:text-base font-semibold text-white truncate">{provider.name}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-2 -mr-2 text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 pb-safe">
          <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs space-y-1">
            <div className="text-slate-300">{provider.description}</div>
            <div className="text-emerald-300">
              <strong>Cost:</strong> {provider.cost_summary}
            </div>
            <div className="text-amber-300">
              <strong>Notes:</strong> {provider.limitations}
            </div>
          </div>

          {provider.config_fields.map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {field.label} {field.required && <span className="text-rose-400">*</span>}
              </label>
              {field.type === "boolean" ? (
                <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(values[field.key])}
                    onChange={(e) => setValues({ ...values, [field.key]: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-950 text-indigo-600"
                  />
                  Enabled
                </label>
              ) : field.type === "select" ? (
                <select
                  value={String(values[field.key] ?? "")}
                  onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white"
                >
                  {(field.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={field.type === "password" ? "password" : field.type === "number" ? "number" : "text"}
                  required={field.required && !values[field.key]}
                  value={String(values[field.key] ?? "")}
                  onChange={(e) =>
                    setValues({
                      ...values,
                      [field.key]: field.type === "number" ? Number(e.target.value) : e.target.value,
                    })
                  }
                  placeholder={field.placeholder}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 sm:py-2 text-base sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              )}
            </div>
          ))}

          {testResult && (
            <div
              className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                testResult.ok
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-medium text-white transition"
            >
              {testing ? "Testing..." : "Test Connection"}
            </button>
            {provider.requires_config && (
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-medium text-white transition"
              >
                {saving ? "Saving..." : "Save Encrypted Settings"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
