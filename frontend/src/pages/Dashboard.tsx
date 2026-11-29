import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { api, API_BASE } from '../lib/api';
import type { DashboardStats, IncidentContext, CivicReport } from '../lib/api';
import { useCapabilities } from '../context/AuthContext';
import AgentPipeline, { buildPipelineStages } from '../components/AgentPipeline';
import ImpactGauge from '../components/ImpactGauge';
import RootCauseCard from '../components/RootCauseCard';
import PlanCard from '../components/PlanCard';
import ToolTraceCard from '../components/ToolTraceCard';
import ResponsePlan from '../components/ResponsePlan';
import ResolutionPanel from '../components/ResolutionPanel';
import DemoControls from '../components/DemoControls';
import MapView from '../components/MapView';
import { 
  AlertCircle, 
  Play, 
  ChevronRight, 
  Clock, 
  Search, 
  MapPin, 
  RotateCcw, 
  Layers, 
  Flame, 
  ShieldCheck, 
  Map as MapIcon,
  Activity,
  FileText
} from 'lucide-react';

// Priority color helper
const PRIORITY_COLORS: Record<string, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F59E0B',
  MEDIUM: '#3B82F6',
  LOW: '#64748B',
  RESOLVED: '#10B981',
};

const PRIORITY_BG: Record<string, string> = {
  CRITICAL: 'rgba(239, 68, 68, 0.12)',
  HIGH: 'rgba(245, 158, 11, 0.12)',
  MEDIUM: 'rgba(59, 130, 246, 0.12)',
  LOW: 'rgba(100, 116, 139, 0.12)',
  RESOLVED: 'rgba(16, 185, 129, 0.12)',
};

function StatusDot({ status }: { status: string }) {
  const color = status === 'RESOLVED' ? '#10B981'
    : status === 'ESCALATED' ? '#A855F7'
    : status === 'ACTION_IN_PROGRESS' ? '#3B82F6'
    : status === 'RESOLUTION_REVIEW' ? '#F59E0B'
    : '#94A3B8';
  return (
    <span style={{
      display: 'inline-block', width: 7, height: 7,
      borderRadius: '50%', background: color, flexShrink: 0,
      boxShadow: `0 0 6px ${color}66`
    }} />
  );
}

// ── KPI Strip ────────────────────────────────────────────────────────────────
function MetricStrip({ stats }: { stats: DashboardStats }) {
  const metrics = [
    { label: 'Total Reports', sub: 'Citizen complaints', value: stats.total_reports, color: 'var(--text-primary)', badge: 'Ingested' },
    { label: 'Active Incidents', sub: 'Clustered events', value: stats.active_incidents, color: 'var(--brand)', badge: 'Active' },
    { label: 'Critical Priority', sub: 'Immediate dispatch', value: stats.critical_incidents, color: stats.critical_incidents > 0 ? 'var(--critical)' : 'var(--text-primary)', badge: stats.critical_incidents > 0 ? 'Urgent' : 'Clear' },
    { label: 'Verified & Resolved', sub: 'Closed with evidence', value: stats.resolved_incidents, color: 'var(--success)', badge: 'Complete' },
    { label: 'SLA Escalations', sub: stats.escalated_incidents > 0 ? 'Breached deadline' : 'On schedule', value: stats.escalated_incidents, color: stats.escalated_incidents > 0 ? 'var(--escalated)' : 'var(--text-muted)', badge: stats.escalated_incidents > 0 ? 'Breach' : 'OK' },
  ];

  return (
    <div className="dashboard-kpi-strip" style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(5, 1fr)',
      borderBottom: '1px solid var(--border)',
      background: 'var(--bg-secondary)',
    }}>
      {metrics.map((m, i) => (
        <div key={i} style={{
          padding: '12px 20px',
          borderRight: i < metrics.length - 1 ? '1px solid var(--border)' : 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          position: 'relative',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.02em' }}>
              {m.label}
            </span>
            <span style={{
              fontSize: 9,
              fontWeight: 700,
              padding: '1px 5px',
              borderRadius: 3,
              background: 'var(--bg-tertiary)',
              color: m.color,
              border: '1px solid var(--border-subtle)',
              textTransform: 'uppercase'
            }}>
              {m.badge}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
            <span style={{ fontSize: 24, fontWeight: 700, color: m.color, lineHeight: 1 }}>
              {m.value}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {m.sub}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Incident Queue Row ───────────────────────────────────────────────────────
function IncidentRow({
  inc,
  selected,
  onClick,
}: {
  inc: IncidentContext;
  selected: boolean;
  onClick: () => void;
}) {
  const priority = inc.impact_score?.priority || 'MEDIUM';
  const color = PRIORITY_COLORS[priority] || '#3B82F6';

  const label = inc.classification
    ? inc.classification.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : inc.root_cause?.hypothesis?.split('.')[0] || 'Incident';

  const ward = (inc.cluster as any)?.ward || 'Ward 7 - Andheri East';

  return (
    <div
      onClick={onClick}
      style={{
        padding: '12px 14px',
        borderBottom: '1px solid var(--border-subtle)',
        cursor: 'pointer',
        background: selected ? 'var(--brand-soft)' : 'transparent',
        borderLeft: selected ? '3px solid var(--brand)' : '3px solid transparent',
        transition: 'all 0.12s ease',
      }}
      onMouseEnter={e => { if (!selected) (e.currentTarget as HTMLElement).style.background = 'var(--bg-tertiary)'; }}
      onMouseLeave={e => { if (!selected) (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 10, color: selected ? 'var(--brand)' : 'var(--text-muted)', fontWeight: 600 }}>
          {inc.incident_id}
        </span>
        <span style={{
          fontSize: 9, fontWeight: 700, padding: '1px 6px',
          borderRadius: 3, color, background: PRIORITY_BG[priority],
          letterSpacing: '0.04em',
        }}>
          {priority}
        </span>
      </div>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4, lineHeight: 1.35 }}>
        {label.length > 46 ? label.slice(0, 46) + '…' : label}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <StatusDot status={inc.status} />
          <span>{inc.connected_reports.length} reports</span>
          <span style={{ color: 'var(--border)' }}>•</span>
          <span style={{ fontSize: 10, maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {ward.split(' - ')[1] || ward}
          </span>
        </div>
        {inc.impact_score?.score != null && (
          <span style={{ 
            fontWeight: 700, 
            fontSize: 10, 
            color,
            background: PRIORITY_BG[priority],
            padding: '1px 5px',
            borderRadius: 3 
          }}>
            Impact {Math.round(inc.impact_score.score)}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Right Summary Panel ──────────────────────────────────────────────────────
function IncidentSummary({
  incident,
  reports,
  onNavigateTab,
}: {
  incident: IncidentContext;
  reports: CivicReport[];
  onNavigateTab: (tab: string) => void;
}) {
  const priority = incident.impact_score?.priority || 'MEDIUM';
  const color = PRIORITY_COLORS[priority] || '#3B82F6';
  const score = Math.round(incident.impact_score?.score || 0);

  const ward = (incident.cluster as any)?.ward
    ?? reports.find(r => incident.connected_reports.includes(r.report_id))?.location?.ward
    ?? 'Ward 7 - Andheri East';

  const rootCause = incident.root_cause?.hypothesis || 'Underground water main leak creating subsurface road base cavity.';
  const connectedReportsList = reports.filter(r => incident.connected_reports.includes(r.report_id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto' }}>
      
      {/* Header */}
      <div style={{ padding: '16px', borderBottom: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 11, color: 'var(--brand)', fontWeight: 600 }}>
            {incident.incident_id}
          </span>
          <span style={{
            fontSize: 10, fontWeight: 700, padding: '2px 8px',
            borderRadius: 4, color, background: PRIORITY_BG[priority], letterSpacing: '0.04em',
          }}>
            {priority} PRIORITY
          </span>
        </div>

        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.35, marginBottom: 8 }}>
          {incident.classification
            ? incident.classification.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
            : rootCause.split('.')[0]}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-secondary)' }}>
          <MapPin size={12} color="var(--text-muted)" />
          <span>{ward}</span>
        </div>
      </div>

      {/* Impact & SLA Score Strip */}
      <div style={{
        padding: '12px 16px',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: 12,
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg-primary)'
      }}>
        <div style={{
          padding: '8px 10px',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 2
        }}>
          <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>IMPACT RATING</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span style={{ fontSize: 18, fontWeight: 700, color }}>{score}</span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>/ 100</span>
          </div>
        </div>

        <div style={{
          padding: '8px 10px',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: 6,
          display: 'flex',
          flexDirection: 'column',
          gap: 2
        }}>
          <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>SLA STATUS</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <StatusDot status={incident.status} />
            <span style={{ fontSize: 11, fontWeight: 600, color: incident.status === 'ESCALATED' ? 'var(--escalated)' : 'var(--text-primary)' }}>
              {incident.status === 'ESCALATED' ? 'Escalated' : 'Active (<24h)'}
            </span>
          </div>
        </div>
      </div>

      {/* Root Cause Hypothesis Snapshot */}
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Root Cause Hypothesis
          </span>
          {incident.root_cause?.confidence != null && (
            <span style={{ fontSize: 10, color: 'var(--brand)', fontWeight: 600 }}>
              {Math.round(incident.root_cause.confidence * 100)}% Confidence
            </span>
          )}
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>
          {rootCause}
        </p>
        <button
          type="button"
          onClick={() => onNavigateTab('Root Cause & Impact')}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'var(--brand)',
            fontSize: 11,
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            cursor: 'pointer',
            textAlign: 'left',
            marginTop: 2
          }}
        >
          <span>Examine causal graph & telemetry</span>
          <ChevronRight size={12} />
        </button>
      </div>

      {/* Dispatched Departments */}
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: '1px solid var(--border)' }}>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Coordinated Departments
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--brand)' }} />
            <strong style={{ color: 'var(--text-primary)' }}>Water Supply Board</strong>
            <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>— Lead / Pipe Repair</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--high)' }} />
            <span style={{ color: 'var(--text-secondary)' }}>Stormwater Drainage</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>— Drain Desilting</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--text-muted)' }} />
            <span style={{ color: 'var(--text-secondary)' }}>Roads & Traffic Division</span>
            <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>— Surface Restoration</span>
          </div>
        </div>
      </div>

      {/* Connected Evidence Preview */}
      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Evidence ({connectedReportsList.length} Reports)
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('Overview & Evidence')}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              color: 'var(--brand)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            View all
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {connectedReportsList.slice(0, 3).map((r, i) => (
            <div
              key={i}
              onClick={() => onNavigateTab('Overview & Evidence')}
              style={{
                borderRadius: 6,
                overflow: 'hidden',
                border: '1px solid var(--border)',
                background: 'var(--bg-secondary)',
                cursor: 'pointer',
                height: 64
              }}
            >
              <img
                src={r.image_filename?.startsWith('report_') ? `${API_BASE}/uploads/reports/${r.image_filename}` : `${API_BASE}/seed-images/${r.image_filename}`}
                alt={r.report_id}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div style={{ padding: '16px', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border)' }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onNavigateTab('Response Plan')}
          style={{ width: '100%', justifyContent: 'center', fontSize: 12, padding: '9px 14px' }}
        >
          <span>Open Response Plan & Tasks</span>
          <ChevronRight size={14} />
        </button>
      </div>

    </div>
  );
}

// ── Tab Navigation Bar for Center Workspace ─────────────────────────────────
const CENTER_TABS = [
  { id: 'Spatial Map', label: 'Spatial Map', icon: MapIcon },
  { id: 'Overview & Evidence', label: 'Pipeline & Evidence', icon: Layers },
  { id: 'Root Cause & Impact', label: 'Root Cause & Impact', icon: Flame },
  { id: 'Response Plan', label: 'Response Plan', icon: FileText },
  { id: 'Resolution Verification', label: 'Verification', icon: ShieldCheck },
  { id: 'Agent Activity', label: 'Activity Trace', icon: Activity },
];

export default function Dashboard() {
  const routerLocation = useLocation();
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [activeCenterTab, setActiveCenterTab] = useState('Spatial Map');

  const caps = useCapabilities();
  const [stats, setStats] = useState<DashboardStats>({
    total_reports: 0, total_incidents: 0, active_incidents: 0,
    critical_incidents: 0, resolved_incidents: 0,
    reopened_incidents: 0, escalated_incidents: 0,
  });

  const [incidents, setIncidents] = useState<IncidentContext[]>([]);
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<IncidentContext | null>(null);
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [pipelineStages, setPipelineStages] = useState<any[]>(buildPipelineStages());

  const loadData = async () => {
    try {
      const [statsRes, incsRes, repsRes] = await Promise.all([
        api.getStats(),
        api.getIncidents(),
        caps.can_view_all_reports ? api.getReports() : Promise.resolve({ reports: [] }),
      ]);
      setStats(statsRes);
      const loadedIncs: IncidentContext[] = incsRes.incidents || [];
      setIncidents(loadedIncs);
      setReports(repsRes.reports || []);
      
      // Auto-select first incident on initial load
      if (loadedIncs.length > 0) {
        setSelectedIncident(prev => {
          if (!prev) {
            const first = loadedIncs[0];
            setPipelineStages(buildPipelineStages({
              perception: { status: 'complete', result: (first.perception_results || [])[0] || {} },
              clustering: { status: 'complete', result: { cluster_size: first.cluster?.report_count || (first.connected_reports || []).length } },
              incident_detection: { status: 'complete', result: { classification: first.classification } },
              root_cause: { status: 'complete', result: first.root_cause },
              impact: { status: 'complete', result: first.impact_score },
              response: { status: 'complete', result: first.response_plan },
              filing: { status: 'complete', result: { status: 'complete' } },
            } as any));
            return first;
          }
          const refreshed = loadedIncs.find(i => i.incident_id === prev.incident_id);
          return refreshed || loadedIncs[0];
        });
      }
    } catch (err) { console.error('Error loading dashboard:', err); }
  };

  useEffect(() => { loadData(); }, []);

  useEffect(() => {
    const state = routerLocation.state as { autoAnalyzeId?: string } | null;
    if (state?.autoAnalyzeId) {
      handleRunAnalysis(state.autoAnalyzeId);
      window.history.replaceState({}, document.title);
    }
  }, [routerLocation.state]);

  const handleRunAnalysis = async (reportId: string) => {
    setRunningAnalysis(true);
    setActiveCenterTab('Overview & Evidence');
    setPipelineStages(buildPipelineStages(undefined, true));
    try {
      const res = await api.analyzeReport(reportId);
      const stageKeys = ['perception', 'clustering', 'incident_detection', 'root_cause', 'impact', 'response'];
      for (let i = 0; i < stageKeys.length; i++) {
        await new Promise(r => setTimeout(r, 500));
        const partial: any = {};
        stageKeys.slice(0, i + 1).forEach(k => { partial[k] = (res.stages as any)[k]; });
        setPipelineStages(buildPipelineStages(partial, true));
      }
      await new Promise(r => setTimeout(r, 400));
      setPipelineStages(buildPipelineStages(res.stages as any));
      await loadData();
      if (res.incident_id) {
        const refreshedIncs = await api.getIncidents();
        const match = (refreshedIncs.incidents || []).find((i: any) => i.incident_id === res.incident_id);
        if (match) { 
          setSelectedIncident(match); 
        }
      }
    } catch (err) {
      console.error(err);
      alert('Error during pipeline execution');
    } finally { setRunningAnalysis(false); }
  };

  const handleApprovePlan = async (assignedTo?: string) => {
    if (!selectedIncident) return;
    await api.approvePlan(selectedIncident.incident_id, assignedTo);
    await loadData();
  };

  const handleSelectIncident = (inc: IncidentContext) => {
    setSelectedIncident(inc);
    setPipelineStages(buildPipelineStages({
      perception: { status: 'complete', result: inc.perception_results[0] || {} },
      clustering: { status: 'complete', result: { cluster_size: inc.cluster?.report_count || inc.connected_reports.length } },
      incident_detection: { status: 'complete', result: { classification: inc.classification } },
      root_cause: { status: 'complete', result: inc.root_cause },
      impact: { status: 'complete', result: inc.impact_score },
      response: { status: 'complete', result: inc.response_plan },
      filing: { status: 'complete', result: { status: 'complete' } },
    } as any));
  };

  // Filter incidents
  const filteredIncidents = incidents.filter(inc => {
    const matchesPriority = priorityFilter === 'All'
      || (priorityFilter === 'Critical' && inc.impact_score?.priority === 'CRITICAL')
      || (priorityFilter === 'High' && inc.impact_score?.priority === 'HIGH')
      || (priorityFilter === 'Escalated' && inc.status === 'ESCALATED')
      || (priorityFilter === 'Resolved' && inc.status === 'RESOLVED');
    const matchesSearch = !searchQuery
      || inc.incident_id.toLowerCase().includes(searchQuery.toLowerCase())
      || (inc.classification || '').toLowerCase().includes(searchQuery.toLowerCase())
      || (inc.root_cause?.hypothesis || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesPriority && matchesSearch;
  });

  // Pending reports (not yet analyzed)
  const pendingReports = reports.filter(r => r.status === 'SUBMITTED');

  return (
    <div className="dashboard-shell" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 64px - 41px)', background: 'var(--bg-primary)' }}>
      
      {/* ── Operations Header Command Toolbar ── */}
      <div className="dashboard-toolbar" style={{
        minHeight: 52,
        padding: '8px 20px',
        borderBottom: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 10,
        background: 'var(--bg-secondary)',
        flexShrink: 0
      }}>
        {/* Left: Operations Title & Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              Operations Command
            </span>
            <span style={{ color: 'var(--border)' }}>•</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Mumbai Municipal Corporation (Ward 7 Focus)
            </span>
          </div>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '2px 8px',
            borderRadius: 4,
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            fontSize: 11,
            color: 'var(--success)',
            fontWeight: 600,
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--success)' }} />
            <span>Live Triage Active</span>
          </div>
        </div>

        {/* Right: Inline Compact Toolbar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <DemoControls
            currentIncidentId={selectedIncident?.incident_id}
            onReset={async () => {
              setSelectedIncident(null);
              setPipelineStages(buildPipelineStages());
              await loadData();
            }}
            onTimeAdvanced={loadData}
          />

          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadData}
            title="Refresh incident ledger and metrics"
            style={{ fontSize: 12, padding: '6px 10px', gap: 6 }}
          >
            <RotateCcw size={13} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* ── KPI Operational Metric Strip ── */}
      <MetricStrip stats={stats} />

      {/* ── 3-Zone Workspace ── */}
      <div className="dashboard-3col" style={{
        flex: 1,
        display: 'grid',
        gridTemplateColumns: '290px 1fr 340px',
        overflow: 'hidden',
      }}>
        
        {/* ══ ZONE 1 (LEFT): Incident Queue ══ */}
        <div style={{
          borderRight: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-secondary)',
          overflow: 'hidden',
        }}>
          {/* Queue header & Search */}
          <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Incident Queue
              </span>
              <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>
                {filteredIncidents.length} Clustered
              </span>
            </div>

            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
              <input
                type="text"
                className="input"
                placeholder="Search incidents or wards..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{ fontSize: 12, paddingLeft: 30, paddingTop: 6, paddingBottom: 6 }}
              />
            </div>

            {/* Filter pills */}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {['All', 'Critical', 'High', 'Escalated', 'Resolved'].map(f => (
                <button
                  key={f}
                  onClick={() => setPriorityFilter(f)}
                  style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    border: '1px solid',
                    cursor: 'pointer',
                    background: priorityFilter === f ? 'var(--brand)' : 'var(--bg-primary)',
                    color: priorityFilter === f ? '#fff' : 'var(--text-muted)',
                    borderColor: priorityFilter === f ? 'var(--brand)' : 'var(--border)',
                    transition: 'all 0.12s ease',
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Incident list */}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {filteredIncidents.length === 0 ? (
              <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
                No incidents match the active filter.
              </div>
            ) : (
              filteredIncidents.map(inc => (
                <IncidentRow
                  key={inc.incident_id}
                  inc={inc}
                  selected={selectedIncident?.incident_id === inc.incident_id}
                  onClick={() => handleSelectIncident(inc)}
                />
              ))
            )}

            {/* Pending reports section (Officer / Admin only) */}
            {caps.can_run_analysis && pendingReports.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border)' }}>
                <div style={{ padding: '10px 14px 6px', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Incoming Complaints</span>
                  <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 3, background: 'rgba(59, 130, 246, 0.1)', color: 'var(--brand)' }}>
                    {pendingReports.length} Unprocessed
                  </span>
                </div>
                {pendingReports.map(rep => (
                  <div
                    key={rep.report_id}
                    style={{
                      padding: '10px 14px',
                      borderBottom: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 10, color: 'var(--text-muted)' }}>
                        {rep.report_id}
                      </span>
                      <button
                        className="btn btn-primary"
                        onClick={() => handleRunAnalysis(rep.report_id)}
                        disabled={runningAnalysis}
                        style={{ padding: '2px 8px', fontSize: 10, gap: 4 }}
                      >
                        <Play size={10} />
                        Run AI Triage
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                      {rep.description?.slice(0, 64)}{rep.description?.length > 64 ? '…' : ''}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-muted)' }}>
                      <MapPin size={10} /> {rep.location?.ward}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ══ ZONE 2 (CENTER): Spatial Map & Investigation Workspace ══ */}
        <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--bg-primary)' }}>
          
          {/* Permanent Tab Navigation Bar */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-secondary)',
            padding: '0 16px',
            flexShrink: 0,
            overflowX: 'auto',
            gap: 2
          }}>
            {CENTER_TABS.map(tab => {
              const Icon = tab.icon;
              const isActive = activeCenterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveCenterTab(tab.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '10px 8px',
                    fontSize: 11.5,
                    flexShrink: 0,
                    fontWeight: isActive ? 600 : 500,
                    color: isActive ? 'var(--brand)' : 'var(--text-secondary)',
                    background: 'none',
                    border: 'none',
                    borderBottom: isActive ? '2px solid var(--brand)' : '2px solid transparent',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.12s ease',
                  }}
                >
                  <Icon size={14} color={isActive ? 'var(--brand)' : 'var(--text-muted)'} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Content Display */}
          <div style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
            
            {/* TAB 1: Spatial Map */}
            {activeCenterTab === 'Spatial Map' && (
              <div style={{ height: '100%', width: '100%', position: 'relative' }}>
                {selectedIncident && (
                  <div style={{
                    position: 'absolute',
                    top: 12,
                    left: 56,
                    zIndex: 1000,
                    background: 'rgba(15, 20, 32, 0.88)',
                    backdropFilter: 'blur(8px)',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                    padding: '8px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    boxShadow: '0 4px 16px rgba(0,0,0,0.4)'
                  }}>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 600 }}>FOCUSED INCIDENT CLUSTER</span>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                        {selectedIncident.incident_id} · {(selectedIncident.cluster as any)?.ward || 'Ward 7 - Andheri East'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setActiveCenterTab('Root Cause & Impact')}
                        style={{ fontSize: 11, padding: '3px 8px' }}
                      >
                        Root Cause
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setActiveCenterTab('Response Plan')}
                        style={{ fontSize: 11, padding: '3px 8px' }}
                      >
                        Response Plan
                      </button>
                    </div>
                  </div>
                )}

                <MapView
                  reports={reports}
                  incidents={incidents}
                  selectedReportId={selectedReportId}
                  selectedIncidentId={selectedIncident?.incident_id}
                  onSelectReport={(rId) => {
                    setSelectedReportId(rId);
                    const foundInc = incidents.find(i => i.connected_reports.includes(rId));
                    if (foundInc) handleSelectIncident(foundInc);
                  }}
                  onSelectIncident={(incId) => {
                    const foundInc = incidents.find(i => i.incident_id === incId);
                    if (foundInc) handleSelectIncident(foundInc);
                  }}
                  height="100%"
                />
              </div>
            )}

            {/* TAB 2: Overview & Evidence */}
            {activeCenterTab === 'Overview & Evidence' && (
              <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* 7-Stage Agent Pipeline Stepper */}
                <div className="card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                        Autonomous Agent Orchestration Pipeline
                      </h3>
                      <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0 0' }}>
                        Multi-agent perceptual triage, spatial clustering, cross-source causal inference & work-order dispatch
                      </p>
                    </div>
                    <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'var(--bg-tertiary)', color: 'var(--text-muted)' }}>
                      Deterministic Engine
                    </span>
                  </div>
                  <AgentPipeline stages={pipelineStages} />
                </div>

                {/* Escalation banner if applicable */}
                {selectedIncident?.status === 'ESCALATED' && (
                  <div style={{
                    padding: '12px 16px',
                    background: 'rgba(168, 85, 247, 0.08)',
                    border: '1px solid rgba(168, 85, 247, 0.25)',
                    borderRadius: 6, fontSize: 12, color: 'var(--escalated)',
                    display: 'flex', alignItems: 'center', gap: 8,
                  }}>
                    <Clock size={16} />
                    <strong>SLA BREACH ESCALATED:</strong>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {selectedIncident.sla?.escalation_reason || 'Resolution deadline exceeded. Escalated directly to Municipal Commissioner.'}
                    </span>
                  </div>
                )}

                {/* Citizen Evidence Gallery */}
                {selectedIncident && (
                  <div className="card">
                    <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 12 }}>
                      Ingested Citizen Photo Evidence ({selectedIncident.connected_reports.length} Reports)
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
                      {selectedIncident.perception_results.map((p, idx) => (
                        <div key={idx} style={{ background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
                          <img
                            src={p.image_filename?.startsWith('report_')
                              ? `${API_BASE}/uploads/reports/${p.image_filename}`
                              : `${API_BASE}/seed-images/${p.image_filename}`}
                            alt={p.report_id}
                            style={{ width: '100%', height: 110, objectFit: 'cover' }}
                            onError={e => { (e.target as HTMLElement).style.display = 'none'; }}
                          />
                          <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 10, fontWeight: 700, color: 'var(--brand)' }}>
                              {p.report_id}
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {p.issue_type?.replace(/_/g, ' ') || 'Civic Anomaly'}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                              Severity: {p.severity}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Root Cause & Impact */}
            {activeCenterTab === 'Root Cause & Impact' && selectedIncident && (
              <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* Goal-Directed Investigation Plan */}
                <PlanCard plan={selectedIncident.plan} />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 18 }}>
                  <ImpactGauge
                    score={selectedIncident.impact_score.score}
                    priority={selectedIncident.impact_score.priority}
                    breakdown={selectedIncident.impact_score.breakdown}
                    explanation={selectedIncident.impact_score.explanation}
                  />
                  <RootCauseCard
                    hypothesis={selectedIncident.root_cause.hypothesis}
                    confidence={selectedIncident.root_cause.confidence}
                    evidence={selectedIncident.root_cause.evidence}
                    chain={selectedIncident.root_cause.chain}
                    disclaimer={selectedIncident.root_cause.disclaimer}
                    toolsUsed={selectedIncident.root_cause.tools_used || selectedIncident.tools_used}
                    reasoningMode={selectedIncident.reasoning_mode}
                    reasoningNotes={selectedIncident.root_cause.reasoning_notes}
                    reflection={selectedIncident.reflection}
                    reviewFlags={selectedIncident.review_flags}
                    memoryUsed={selectedIncident.memory_used}
                  />
                </div>
              </div>
            )}

            {/* TAB 4: Response Plan */}
            {activeCenterTab === 'Response Plan' && selectedIncident && (
              <div style={{ padding: '20px', display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 18 }}>
                <ResponsePlan
                  incidentId={selectedIncident.incident_id}
                  steps={selectedIncident.response_plan.steps}
                  rationale={selectedIncident.response_plan.rationale}
                  approved={selectedIncident.response_plan.approved}
                  onApprove={handleApprovePlan}
                />
                <ResolutionPanel
                  incident={selectedIncident}
                  onRefresh={loadData}
                />
              </div>
            )}

            {/* TAB 5: Resolution Verification */}
            {activeCenterTab === 'Resolution Verification' && selectedIncident && (
              <div style={{ padding: '20px', maxWidth: 760, margin: '0 auto' }}>
                <ResolutionPanel
                  incident={selectedIncident}
                  onRefresh={loadData}
                />
              </div>
            )}

            {/* TAB 6: Agent Activity Trace */}
            {activeCenterTab === 'Agent Activity' && selectedIncident && (
              <div style={{ padding: '20px' }}>
                <ToolTraceCard
                  trace={selectedIncident.agent_trace || []}
                  reasoningMode={selectedIncident.reasoning_mode}
                />
              </div>
            )}

          </div>
        </div>

        {/* ══ ZONE 3 (RIGHT): Incident Summary & Dossier ══ */}
        <div style={{ borderLeft: '1px solid var(--border)', background: 'var(--bg-secondary)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {selectedIncident ? (
            <IncidentSummary
              incident={selectedIncident}
              reports={reports}
              onNavigateTab={(tab) => setActiveCenterTab(tab)}
            />
          ) : (
            <div style={{
              flex: 1, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              padding: 24, textAlign: 'center', color: 'var(--text-muted)',
            }}>
              <AlertCircle size={28} style={{ marginBottom: 12, opacity: 0.4 }} />
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 4 }}>
                No Incident Selected
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.5, maxWidth: 240 }}>
                Select an incident from the queue or click a cluster on the map to inspect AI dispatch details.
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
