import type {
  AuthStatus,
  AuthTokenResponse,
  ImportSummary,
  InboxListResponse,
  InboxMessageDetail,
  PhoneEmailRecord,
  ProviderDescriptor,
  ProvisionJob,
  RecordListResponse,
} from "../types";

const TOKEN_STORAGE_KEY = "bm_vault_session_token";
const API_BASE_STORAGE_KEY = "bm_vault_api_base_url";

export function isRemoteStaticHost(): boolean {
  return typeof window !== "undefined" && window.location.hostname.endsWith("github.io");
}

export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    const saved = (localStorage.getItem(API_BASE_STORAGE_KEY) || "").trim().replace(/\/+$/, "");
    if (saved) return saved;
    if (envUrl) return envUrl;
    if (isRemoteStaticHost()) {
      return "http://127.0.0.1:8000";
    }
  }
  return envUrl;
}

export function setApiBaseUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, "");
  if (cleaned) {
    localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
  } else {
    localStorage.removeItem(API_BASE_STORAGE_KEY);
  }
}

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${getApiBaseUrl()}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse error
    }
    if (res.status === 401) {
      setStoredToken(null);
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  authStatus: () => apiFetch<AuthStatus>("/api/auth/status"),
  setupAdmin: (username: string, password: string) =>
    apiFetch<AuthTokenResponse>("/api/auth/setup", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    apiFetch<AuthTokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  changePassword: (current_password: string, new_password: string) =>
    apiFetch<{ ok: boolean; message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  listRecords: (params: {
    search?: string;
    status?: string;
    provider?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.provider && params.provider !== "all") qs.set("provider", params.provider);
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.page_size ?? 50));
    return apiFetch<RecordListResponse>(`/api/records?${qs.toString()}`);
  },

  addManualRecord: (phone_number: string, sms_inbox_url?: string) =>
    apiFetch<PhoneEmailRecord>("/api/records/manual", {
      method: "POST",
      body: JSON.stringify({ phone_number, sms_inbox_url: sms_inbox_url || null }),
    }),

  pasteNumbers: (text: string) =>
    apiFetch<ImportSummary>("/api/records/paste", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  uploadNumbersFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiFetch<ImportSummary>("/api/records/upload", {
      method: "POST",
      body: form,
    });
  },

  updateRecord: (id: number, sms_inbox_url: string | null) =>
    apiFetch<PhoneEmailRecord>(`/api/records/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ sms_inbox_url }),
    }),

  deleteRecord: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/records/${id}`, { method: "DELETE" }),

  downloadExport: async (format: "csv" | "xlsx", params: { search?: string; status?: string; provider?: string }) => {
    const token = getStoredToken();
    const qs = new URLSearchParams({ format });
    if (params.search) qs.set("search", params.search);
    if (params.status && params.status !== "all") qs.set("status", params.status);
    if (params.provider && params.provider !== "all") qs.set("provider", params.provider);

    const res = await fetch(`${getApiBaseUrl()}/api/records/export?${qs.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = format === "xlsx" ? "provisioned_accounts.xlsx" : "provisioned_accounts.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  listProviders: () => apiFetch<ProviderDescriptor[]>("/api/providers"),
  saveProviderConfig: (providerId: string, config: Record<string, unknown>) =>
    apiFetch<{ ok: boolean; message: string }>(`/api/providers/${providerId}/config`, {
      method: "PUT",
      body: JSON.stringify({ config }),
    }),
  testProvider: (providerId: string) =>
    apiFetch<{ ok: boolean; message: string; details: Record<string, unknown> }>(
      `/api/providers/${providerId}/test`,
      { method: "POST" }
    ),

  startProvisionJob: (payload: {
    provider_id: string;
    record_ids?: number[];
    include_failed: boolean;
    prefix: string;
    password_length: number;
    delay_seconds: number;
  }) =>
    apiFetch<ProvisionJob>("/api/provision/start", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  provisionOne: (recordId: number, providerId: string) =>
    apiFetch<PhoneEmailRecord>(
      `/api/provision/record/${recordId}?provider_id=${encodeURIComponent(providerId)}`,
      { method: "POST" }
    ),

  listJobs: () => apiFetch<ProvisionJob[]>("/api/provision/jobs"),
  getJob: (jobId: number) => apiFetch<ProvisionJob>(`/api/provision/jobs/${jobId}`),
  cancelJob: (jobId: number) =>
    apiFetch<ProvisionJob>(`/api/provision/jobs/${jobId}/cancel`, { method: "POST" }),

  listInbox: (recordId: number) => apiFetch<InboxListResponse>(`/api/records/${recordId}/inbox`),
  getInboxMessage: (recordId: number, messageId: string) =>
    apiFetch<InboxMessageDetail>(`/api/records/${recordId}/inbox/${encodeURIComponent(messageId)}`),
};
