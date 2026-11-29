export const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_BASE ||
  'http://localhost:8000';

export interface Location {
  latitude: number;
  longitude: number;
  address: string;
  ward: string;
}

export interface CivicReport {
  report_id: string;
  timestamp: string;
  citizen_name: string;
  phone: string;
  location: Location;
  description: string;
  image_filename: string;
  status: string;
  linked_incident_id: string | null;
  ward: string;
  scenario_id: number | null;
}

export interface PerceptionResult {
  report_id: string;
  issue_type: string;
  severity: string;
  confidence: number;
  evidence_text: string;
  image_filename: string;
  visual_evidence?: string[];
}

export interface ImpactBreakdown {
  severity_score: number;
  infrastructure_proximity: number;
  people_affected: number;
  duration: number;
  repeat_reports: number;
  secondary_risk: number;
}

export interface ResponseStep {
  step_number: number;
  department: string;
  department_name: string;
  action: string;
  reason: string;
  estimated_hours: number;
  depends_on: string[];
  resources: string[];
  issues: string[];
}

export interface AgentLogEntry {
  timestamp: string;
  agent: string;
  message: string;
  decision: string;
  evidence_used: string[];
  confidence: number;
  recommended_action: string;
}

export interface SensitiveSite {
  id?: string;
  name: string;
  type: string;
  latitude?: number;
  longitude?: number;
  lat?: number;
  lon?: number;
  distance_m?: number;
}

export interface AgentTraceStep {
  step: number;
  type: 'model_call' | 'tool_call' | 'tool_result' | 'final' | 'deterministic' | 'single_turn' | string;
  tool?: string;
  tool_name?: string;
  args?: Record<string, unknown>;
  arguments?: Record<string, unknown>;
  result?: Record<string, unknown> | string;
  result_summary?: string;
  latency_ms?: number;
  summary?: string;
  error?: string | null;
  timestamp?: string;
}

export interface ReflectionCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface ReflectionMetadata {
  verdict: 'approved' | 'revised' | 'unresolved' | string;
  iterations: number;
  issues?: string[];
  checks: ReflectionCheck[];
  pass_count?: number;
  fail_count?: number;
  revised?: boolean;
  revisions_applied?: string[];
}

export interface InvestigationPlanStep {
  step_id: number;
  goal: string;
  reason?: string;
  tool_suggested?: string;
  status: 'pending' | 'completed' | 'skipped' | string;
  outcome?: string;
}

export interface InvestigationPlan {
  steps: InvestigationPlanStep[];
  revisions: number;
  rationale: string;
  replan_history?: Array<{ trigger: string; message: string; timestamp: string }>;
}

export interface ReviewFlag {
  category: string;
  reason: string;
  raised_by: string;
  urgency: 'HIGH' | 'MEDIUM' | 'CRITICAL' | string;
  timestamp: string;
}

export interface EpisodicMemoryItem {
  incident_id: string;
  ward?: string;
  distance_m?: number;
  chain?: string[];
  outcome?: string;
  lesson?: string;
  operator_edits?: string;
  similarity?: number;
  influence?: string;
}

export interface StageStatusRecord {
  status: 'completed' | 'skipped' | 'failed' | 'in_progress' | string;
  reason?: string;
}

export interface IncidentContext {
  incident_id: string;
  status: string;
  classification: string;
  reasoning_mode?: 'agentic_multi_turn' | 'single_turn_enriched' | 'deterministic_fallback' | string;
  tools_used?: string[];
  tool_traces?: Array<{ tool_name: string; args: Record<string, unknown>; result: Record<string, unknown>; latency_ms: number }>;
  agent_trace?: AgentTraceStep[];
  plan?: InvestigationPlan;
  review_flags?: ReviewFlag[];
  memory_used?: EpisodicMemoryItem[];
  stage_status?: Record<string, StageStatusRecord>;
  reflection?: ReflectionMetadata;
  nearby_sites?: SensitiveSite[];
  created_at: string;
  updated_at: string;
  connected_reports: string[];
  cluster: {
    radius_m: number;
    time_window_days: number;
    center_lat: number;
    center_lon: number;
    report_count: number;
  };
  perception_results: PerceptionResult[];
  root_cause: {
    hypothesis: string;
    confidence: number;
    evidence: string[];
    chain: string[];
    disclaimer: string;
    tools_used?: string[];
    reasoning_notes?: string;
    nearby_sites?: SensitiveSite[];
  };

  impact_score: {
    score: number;
    priority: string;
    breakdown: ImpactBreakdown;
    explanation: string;
  };
  response_plan: {
    steps: ResponseStep[];
    rationale: string;
    approved: boolean;
    approved_by: string;
    approved_at: string;
  };
  resolution: {
    before_photo: string;
    after_photo: string;
    verification_result: string;
    verification_details: string;
    confidence: number;
    requested_evidence?: string[];
  };
  sla: {
    deadline: string;
    reminders_sent: number;
    escalated: boolean;
    escalation_reason: string;
  };
}


export interface PipelineStage {
  status: string;
  result: Record<string, unknown>;
}

export interface PipelineResult {
  report_id: string;
  incident_id: string | null;
  stages: Record<string, PipelineStage>;
  agent_logs: AgentLogEntry[];
}

export interface DashboardStats {
  total_reports: number;
  total_incidents: number;
  active_incidents: number;
  critical_incidents: number;
  resolved_incidents: number;
  reopened_incidents: number;
  escalated_incidents: number;
}

export type ToolSupportType = 'TOOL_CALLING_SUPPORTED' | 'LIMITED_TOOL_SUPPORT' | 'NO_TOOL_SUPPORT';

export interface ProviderConfig {
  provider_id: string;
  name: string;
  tag: string;
  description: string;
  tool_support: ToolSupportType;
  tool_badge: string;
  default_model: string;
  models: string[];
  allows_custom_model: boolean;
  is_active: boolean;
  has_saved_key: boolean;
  masked_key: string;
  selected_model: string;
  temperature: number;
  base_url: string;
  last_tested: string;
  last_test_status: string;
}

export interface PublicSettingsPayload {
  active_provider: string;
  active_model: string;
  providers: ProviderConfig[];
}

export interface ProviderSavePayload {
  provider_id: string;
  api_key?: string;
  model?: string;
  base_url?: string;
  temperature?: number;
  set_active?: boolean;
}

export interface LLMSettings {
  provider: string;
  api_key?: string;
  api_key_masked?: string;
  model?: string;
  base_url?: string;
  temperature?: number;
  max_tokens?: number;
}

export interface LLMTestResult {
  status: 'success' | 'error';
  category?: string;
  message: string;
  latency_ms: number;
  provider: string;
  model: string;
  discovered_models?: string[];
}

// ── Auth & Operator Token Helpers ─────────────────────────────────────────────

export type UserRole = 'CITIZEN' | 'FIELD_OFFICER' | 'OFFICER' | 'ADMIN';

export interface Capabilities {
  can_view_all_reports: boolean;
  can_run_analysis: boolean;
  can_approve_plan: boolean;
  can_edit_chain: boolean;
  can_assign_field_officer: boolean;
  can_submit_resolution: boolean;
  can_advance_time: boolean;
  can_reset_demo: boolean;
  can_manage_users: boolean;
  can_manage_ai_settings: boolean;
  can_view_audit_log: boolean;
  read_only: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  department?: string;
  ward?: string;
  preferred_language?: string;
  is_demo?: boolean;
  is_active?: boolean;
  created_at?: string;
  last_login_at?: string | null;
  capabilities?: Capabilities;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export const AUTH_TOKEN_STORAGE_KEY = 'omnicivic_auth_token';
let _memAuthToken = '';

export function getStoredAuthToken(): string {
  if (_memAuthToken) return _memAuthToken;
  try {
    const t = sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || '';
    _memAuthToken = t;
    return t;
  } catch {
    return '';
  }
}

export function setStoredAuthToken(token: string): void {
  const clean = (token || '').trim();
  _memAuthToken = clean;
  try {
    if (clean) {
      sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, clean);
    } else {
      sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage access failures
  }
}

let _unauthorizedHandler: (() => void) | null = null;
export function registerUnauthorizedHandler(fn: () => void) {
  _unauthorizedHandler = fn;
}

export const OPERATOR_TOKEN_STORAGE_KEY = 'omnicivic_operator_token';

export function getStoredOperatorToken(): string {
  try {
    return localStorage.getItem(OPERATOR_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredOperatorToken(token: string): void {
  try {
    if (token && token.trim()) {
      localStorage.setItem(OPERATOR_TOKEN_STORAGE_KEY, token.trim());
    } else {
      localStorage.removeItem(OPERATOR_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore localStorage access failures
  }
}

// ── API Functions ─────────────────────────────────────────────────────────

async function fetchJson(url: string, options?: RequestInit) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> || {}),
  };
  const authToken = getStoredAuthToken();
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const opToken = getStoredOperatorToken();
  if (opToken) {
    headers['X-Operator-Token'] = opToken;
  }

  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    if (res.status === 401 && authToken && !url.startsWith('/auth/login') && !url.startsWith('/auth/signup')) {
      setStoredAuthToken('');
      if (_unauthorizedHandler) _unauthorizedHandler();
    }
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    const err: any = new Error(error.detail || res.statusText);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const api = {
  submitReport: (data: {
    citizen_name?: string;
    phone?: string;
    latitude?: number | null;
    longitude?: number | null;
    address?: string;
    ward?: string;
    location_precision?: 'exact' | 'approximate' | 'unknown';
    description?: string;
    transcript?: string;
    interpretation?: VoiceInterpretation | null;
    source?: 'voice' | 'text' | 'photo';
    language?: string;
    stt_engine?: string;
    duration_text?: string;
    issue_type?: string;
    field_provenance?: Record<string, string>;
    image_filename?: string;
    image_file?: File | null;
  }) => {
    const formData = new FormData();
    if (data.citizen_name) formData.append('citizen_name', data.citizen_name);
    if (data.phone) formData.append('phone', data.phone);
    if (data.latitude !== undefined && data.latitude !== null) formData.append('latitude', String(data.latitude));
    if (data.longitude !== undefined && data.longitude !== null) formData.append('longitude', String(data.longitude));
    if (data.address) formData.append('location_name', data.address);
    if (data.location_precision) formData.append('location_precision', data.location_precision);
    if (data.ward) formData.append('ward', data.ward);
    if (data.description) formData.append('description', data.description);
    if (data.transcript) formData.append('transcript', data.transcript);
    if (data.interpretation) formData.append('interpretation', JSON.stringify(data.interpretation));
    if (data.source) formData.append('source', data.source);
    if (data.language) formData.append('language', data.language);
    if (data.stt_engine) formData.append('stt_engine', data.stt_engine);
    if (data.duration_text) formData.append('duration_text', data.duration_text);
    if (data.issue_type) formData.append('issue_type', data.issue_type);
    if (data.field_provenance) formData.append('field_provenance', JSON.stringify(data.field_provenance));
    if (data.image_filename) formData.append('image_filename', data.image_filename);
    if (data.image_file) formData.append('image', data.image_file);

    const headers: Record<string, string> = {};
    const authToken = getStoredAuthToken();
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    return fetch(`${API_BASE}/reports`, {
      method: 'POST',
      headers,
      body: formData,
    }).then(async (res) => {
      if (!res.ok) {
        const error = await res.json().catch(() => ({ detail: res.statusText }));
        throw new Error(error.detail || res.statusText);
      }
      return res.json();
    });
  },

  getReports: () => fetchJson('/reports'),
  getMyReports: () => fetchJson('/reports/mine'),
  getReport: (id: string, trackingToken?: string) =>
    fetchJson(`/reports/${id}${trackingToken ? `?token=${encodeURIComponent(trackingToken)}` : ''}`),

  // Analysis
  analyzeReport: (id: string): Promise<PipelineResult> =>
    fetchJson(`/analyze/${id}`, { method: 'POST' }),

  // Incidents
  getIncidents: () => fetchJson('/incidents'),
  getIncident: (id: string): Promise<IncidentContext> => fetchJson(`/incidents/${id}`),
  getImpact: (id: string) => fetchJson(`/incidents/${id}/impact`),
  getResponsePlan: (id: string) => fetchJson(`/incidents/${id}/response-plan`),

  approvePlan: (id: string, assigned_to?: string) =>
    fetchJson(`/incidents/${id}/approve-plan`, {
      method: 'POST',
      body: assigned_to ? JSON.stringify({ assigned_to }) : undefined,
    }),
  listFieldOfficers: (): Promise<{ field_officers: Array<{ id: string; name: string; email: string; department?: string; ward?: string }> }> =>
    fetchJson('/users/field-officers'),

  // Resolution
  submitResolution: (id: string, data: {
    after_photo: string;
    after_latitude: number;
    after_longitude: number;
    notes?: string;
  }) => fetchJson(`/incidents/${id}/resolution`, { method: 'POST', body: JSON.stringify(data) }),

  verifyResolution: (id: string) =>
    fetchJson(`/incidents/${id}/verify-resolution`, { method: 'POST' }),

  // Escalation
  advanceDemoTime: (id: string, hours: number = 72) =>
    fetchJson(`/incidents/${id}/advance-demo-time`, {
      method: 'POST',
      body: JSON.stringify({ hours }),
    }),

  // Dashboard & Logs
  getStats: (): Promise<DashboardStats> => fetchJson('/dashboard/stats'),
  getAgentLogs: () => fetchJson('/agent-logs'),

  // Settings (Multi-Provider)
  getDevOperatorToken: (): Promise<{ token: string }> => fetchJson('/api/settings/dev-token'),
  getSettings: (): Promise<PublicSettingsPayload> => fetchJson('/api/settings'),
  saveProviderSettings: (data: ProviderSavePayload): Promise<{ message: string; settings: PublicSettingsPayload }> =>
    fetchJson('/api/settings', { method: 'POST', body: JSON.stringify(data) }),
  saveSettings: (settings: any) =>
    fetchJson('/api/settings', { method: 'POST', body: JSON.stringify(settings) }),
  setActiveProvider: (provider_id: string): Promise<{ message: string; settings: PublicSettingsPayload }> =>
    fetchJson('/api/settings/set-active', { method: 'POST', body: JSON.stringify({ provider_id }) }),
  deleteProvider: (provider_id: string): Promise<{ message: string; settings: PublicSettingsPayload }> =>
    fetchJson(`/api/settings/provider/${provider_id}`, { method: 'DELETE' }),
  testSettings: (settings: { provider: string; api_key?: string; model?: string; base_url?: string }): Promise<LLMTestResult> =>
    fetchJson('/api/settings/test', { method: 'POST', body: JSON.stringify(settings) }),

  // Dev
  resetDemo: () => fetchJson('/dev/reset-demo', { method: 'POST' }),
  getScenarios: () => fetchJson('/dev/scenarios'),
  getSeedImages: () => fetchJson('/dev/seed-images'),
  getPerceptionLookup: () => fetchJson('/dev/perception-lookup'),

  // Geocoding Proxy (OSM Nominatim)
  geocode: (q: string): Promise<GeocodeResponse> =>
    fetchJson(`/geocode?q=${encodeURIComponent(q)}`),

  // Auth
  authSignup: (data: { email: string; name: string; password: string; preferred_language?: string }): Promise<AuthTokenResponse> =>
    fetchJson('/auth/signup', { method: 'POST', body: JSON.stringify(data) }),
  authLogin: (data: { email: string; password: string }): Promise<AuthTokenResponse> =>
    fetchJson('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  authDemoLogin: (role: 'citizen' | 'officer' | 'field_officer' | 'admin'): Promise<AuthTokenResponse> =>
    fetchJson('/auth/demo-login', { method: 'POST', body: JSON.stringify({ role }) }),
  authMe: (): Promise<AuthUser> =>
    fetchJson('/auth/me'),
  authLogout: () =>
    fetchJson('/auth/logout', { method: 'POST' }),
  authChangePassword: (data: { current_password: string; new_password: string }) =>
    fetchJson('/auth/change-password', { method: 'POST', body: JSON.stringify(data) }),
  authDeleteAccount: () =>
    fetchJson('/auth/me', { method: 'DELETE' }),

  // Admin Users
  adminListUsers: (): Promise<{ users: AuthUser[] }> =>
    fetchJson('/admin/users'),
  adminCreateUser: (data: { email: string; name: string; password: string; role: UserRole; preferred_language?: string; department?: string; ward?: string }): Promise<AuthUser> =>
    fetchJson('/admin/users', { method: 'POST', body: JSON.stringify(data) }),
  adminPatchUser: (userId: string, data: { role?: UserRole; is_active?: boolean; name?: string; department?: string; ward?: string }) =>
    fetchJson(`/admin/users/${userId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Mohalla Awaaz Voice
  voiceEngines: (): Promise<{ order: string[]; wispr_available: boolean; engines: Array<{ id: string; available: boolean; label: string }> }> =>
    fetchJson('/voice/engines'),
  voiceTranscribe: (data: { audio_wav_base64: string; language?: string[] }): Promise<{ text: string; detected_language: string; engine: string; latency_ms: number }> =>
    fetchJson('/voice/transcribe', { method: 'POST', body: JSON.stringify(data) }),
  voiceInterpret: (data: { transcript: string; language: string }): Promise<VoiceInterpretation> =>
    fetchJson('/voice/interpret', { method: 'POST', body: JSON.stringify(data) }),
  voiceFileComplaint: (data: {
    transcript: string;
    language: string;
    follow_up_answer?: string;
    engine_used?: string;
    citizen_name?: string;
    phone?: string;
    location_text?: string;
  }): Promise<VoiceComplaintResponse> =>
    fetchJson('/voice/complaints', { method: 'POST', body: JSON.stringify(data) }),
  voiceDeleteData: (reportId: string, trackingToken?: string) =>
    fetchJson(`/voice/complaints/${reportId}/voice-data${trackingToken ? `?token=${encodeURIComponent(trackingToken)}` : ''}`, {
      method: 'DELETE',
    }),
};

export interface VoiceInterpretation {
  issue_type: string;
  issue_label: string;
  location_text: string;
  location_coords: { latitude: number; longitude: number; ward: string } | null;
  location_approximate: boolean;
  duration_text: string;
  landmarks: string[];
  confidence: 'High' | 'Medium' | 'Low' | string;
  follow_up_question: string;
  follow_up_language: string;
}

export interface VoiceComplaintResponse {
  report_id: string;
  citizen_report_id: string;
  tracking_token: string;
  status: string;
  clustered: boolean;
  cluster_count: number;
  incident_id: string | null;
  location_approximate: boolean;
  simulated_voice_update: string;
  simulated_notice: string;
}

export interface GeocodeResult {
  display_name: string;
  latitude: number;
  longitude: number;
  type: string;
  importance: number;
  ward?: string;
}

export interface GeocodeResponse {
  query: string;
  results: GeocodeResult[];
  count: number;
}

