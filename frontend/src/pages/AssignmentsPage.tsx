import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, MapPin, ChevronRight, AlertTriangle, Loader2, ClipboardList } from 'lucide-react';
import { api, type IncidentContext } from '../lib/api';
import { useAuth } from '../context/AuthContext';

function stepStatusChip(inc: IncidentContext): { label: string; color: string; bg: string } {
  if (inc.status === 'RESOLVED') return { label: 'Verified', color: 'var(--success)', bg: 'rgba(16,185,129,0.12)' };
  if (inc.status === 'REOPENED') return { label: 'Reopened', color: 'var(--critical)', bg: 'rgba(239,68,68,0.12)' };
  if (inc.status === 'RESOLUTION_REVIEW') return { label: 'Evidence Submitted', color: 'var(--high)', bg: 'rgba(245,158,11,0.12)' };
  if (inc.status === 'AWAITING_RESOLUTION_EVIDENCE') return { label: 'Location Mismatch — Resubmit', color: 'var(--critical)', bg: 'rgba(239,68,68,0.12)' };
  if (!inc.response_plan?.approved) return { label: 'Waiting on Approval', color: 'var(--text-muted)', bg: 'var(--bg-tertiary)' };
  return { label: 'Ready', color: 'var(--brand)', bg: 'var(--brand-soft)' };
}

function timeLeftLabel(deadline?: string): { text: string; overdue: boolean; dueToday: boolean } {
  if (!deadline) return { text: 'No SLA set', overdue: false, dueToday: false };
  const diffMs = new Date(deadline).getTime() - Date.now();
  const hours = Math.round(diffMs / 3600000);
  if (hours < 0) return { text: `${Math.abs(hours)}h overdue`, overdue: true, dueToday: true };
  if (hours <= 24) return { text: `${hours}h left`, overdue: false, dueToday: true };
  return { text: `${Math.round(hours / 24)}d left`, overdue: false, dueToday: false };
}

export default function AssignmentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [incidents, setIncidents] = useState<IncidentContext[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getIncidents()
      .then(res => {
        const list: IncidentContext[] = res.incidents || [];
        list.sort((a, b) => {
          const da = a.sla?.deadline ? new Date(a.sla.deadline).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.sla?.deadline ? new Date(b.sla.deadline).getTime() : Number.MAX_SAFE_INTEGER;
          return da - db;
        });
        setIncidents(list);
      })
      .catch(err => setError(err?.message || 'Could not load assignments.'))
      .finally(() => setLoading(false));
  }, []);

  const openCount = incidents.filter(i => i.status !== 'RESOLVED').length;
  const dueTodayCount = incidents.filter(i => i.status !== 'RESOLVED' && timeLeftLabel(i.sla?.deadline).dueToday).length;
  const overdueCount = incidents.filter(i => i.status !== 'RESOLVED' && timeLeftLabel(i.sla?.deadline).overdue).length;

  return (
    <div style={{ maxWidth: 880, margin: '20px auto 60px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
          My Assignments
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '4px 0 0 0' }}>
          {user?.department ? `${user.department} · ` : ''}{user?.ward || 'Assigned field repair work orders'}
        </p>
      </div>

      {/* Role-scoped KPI strip (my assignments only) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>My Open</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--brand)' }}>{openCount}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Due Today</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--high)' }}>{dueTodayCount}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Overdue</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: overdueCount > 0 ? 'var(--critical)' : 'var(--text-muted)' }}>{overdueCount}</div>
        </div>
      </div>

      {loading && (
        <div className="card" style={{ padding: 32, display: 'flex', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
          <Loader2 size={18} className="spin" />
          <span>Loading your assignments...</span>
        </div>
      )}

      {error && (
        <div className="card" style={{ padding: 18, color: 'var(--critical)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && incidents.length === 0 && (
        <div className="card" style={{ padding: 40, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <ClipboardList size={28} color="var(--text-muted)" />
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>No assignments yet</div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            When an officer approves a response plan and assigns it to you, it will appear here.
          </p>
        </div>
      )}

      {!loading && incidents.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {incidents.map(inc => {
            const chip = stepStatusChip(inc);
            const sla = timeLeftLabel(inc.sla?.deadline);
            const deptStep = inc.response_plan?.steps?.find(s => !user?.department || s.department === user.department) || inc.response_plan?.steps?.[0];

            return (
              <button
                key={inc.incident_id}
                type="button"
                onClick={() => navigate(`/assignments/${inc.incident_id}`)}
                className="card"
                style={{
                  padding: 18,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  border: '1px solid var(--border)',
                  width: '100%',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 13, fontWeight: 700, color: 'var(--brand)' }}>
                      {inc.incident_id}
                    </span>
                    <span style={{
                      fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                      background: inc.impact_score?.priority === 'CRITICAL' ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)',
                      color: inc.impact_score?.priority === 'CRITICAL' ? 'var(--critical)' : 'var(--high)',
                    }}>
                      {inc.impact_score?.priority || 'HIGH'}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 4, color: chip.color, background: chip.bg }}>
                    {chip.label}
                  </span>
                </div>

                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {deptStep?.action || 'Inspect and repair assigned civic incident'}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <MapPin size={12} color="var(--brand)" />
                      {inc.cluster?.center_lat?.toFixed(4)}, {inc.cluster?.center_lon?.toFixed(4)}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: sla.overdue ? 'var(--critical)' : undefined }}>
                      <Clock size={12} />
                      {sla.text}
                    </span>
                  </div>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--brand)', fontWeight: 600 }}>
                    Open <ChevronRight size={14} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
