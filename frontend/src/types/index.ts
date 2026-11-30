export interface AuthStatus {
  setup_required: boolean;
  authenticated: boolean;
  username?: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  username: string;
  expires_in_minutes: number;
}

export interface PhoneEmailRecord {
  id: number;
  phone_number: string;
  sms_inbox_url: string | null;
  email_address: string | null;
  password: string | null;
  provider: string | null;
  status: "pending" | "provisioning" | "completed" | "failed" | string;
  verified: boolean;
  verification_note: string | null;
  error_message: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecordStats {
  total: number;
  completed: number;
  failed: number;
  pending: number;
  provisioning: number;
}

export interface RecordListResponse {
  items: PhoneEmailRecord[];
  total_filtered: number;
  page: number;
  page_size: number;
  stats: RecordStats;
}

export interface ImportIssue {
  line: number;
  raw: string;
  reason: string;
}

export interface ImportSummary {
  total_parsed: number;
  added_count: number;
  duplicate_in_file_count: number;
  duplicate_in_db_count: number;
  invalid_count: number;
  issues: ImportIssue[];
}

export interface ProviderConfigField {
  key: string;
  label: string;
  type: "text" | "url" | "password" | "number" | "boolean" | "select";
  required?: boolean;
  placeholder?: string;
  default?: unknown;
  options?: string[];
}

export interface ProviderDescriptor {
  id: string;
  name: string;
  category: string;
  description: string;
  cost_summary: string;
  limitations: string;
  requires_config: boolean;
  supports_inbox_read: boolean;
  config_fields: ProviderConfigField[];
  configured: boolean;
  safe_config: Record<string, unknown>;
}

export interface ProvisionJob {
  id: number;
  provider_id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | string;
  total_count: number;
  processed_count: number;
  succeeded_count: number;
  failed_count: number;
  cancel_requested: boolean;
  error_summary: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface InboxMessageSummary {
  id: string;
  from_address: string;
  subject: string;
  intro: string;
  received_at: string | null;
  seen: boolean;
}

export interface InboxMessageDetail extends InboxMessageSummary {
  text: string;
  html: string;
}

export interface InboxListResponse {
  email_address: string;
  provider: string;
  messages: InboxMessageSummary[];
}
