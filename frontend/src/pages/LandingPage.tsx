import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, API_BASE, type DashboardStats } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { 
  ChevronRight, 
  Play, 
  ArrowRight, 
  Activity, 
  ShieldCheck, 
  Layers, 
  MapPin, 
  Flame, 
  CheckCircle2, 
  AlertTriangle, 
  Sparkles, 
  Lock, 
  Compass
} from 'lucide-react';

const SCENARIOS = [
  {
    id: 'RPT-2026-001',
    incidentId: 'INC-2026-001',
    title: 'Water Main Burst & Road Base Erosion',
    location: 'Ward 7 · Andheri East',
    priority: 'CRITICAL',
    impact: 88,
    reports: 7,
    rootCause: 'Underground 400mm water pipe rupture causing subsurface cavity formation and pavement collapse.',
    departments: ['Water Supply', 'Stormwater Drainage', 'Roads & Traffic'],
    image: 'leak_01.jpg'
  },
  {
    id: 'RPT-2026-002',
    incidentId: 'INC-2026-002',
    title: 'Drainage Blockage & Market Flooding',
    location: 'Ward 6 · Kurla',
    priority: 'HIGH',
    impact: 76,
    reports: 4,
    rootCause: 'Solid waste accumulation blocking culvert intake, resulting in stormwater backflow.',
    departments: ['Solid Waste Mgmt', 'Stormwater Drainage'],
    image: 'garbage_01.jpg'
  },
  {
    id: 'RPT-2026-005',
    incidentId: 'INC-2026-003',
    title: 'Exposed High-Voltage Cable Hazard',
    location: 'Ward 3 · Marine Lines',
    priority: 'CRITICAL',
    impact: 91,
    reports: 3,
    rootCause: 'Storm damage detached power feeder conduit adjacent to school pedestrian walkway.',
    departments: ['Power & Electrical', 'Public Safety'],
    image: 'exposed_wire_01.jpg'
  },
];

const PRIORITY_COLOR: Record<string, string> = {
  CRITICAL: '#EF4444',
  HIGH: '#F59E0B',
  MEDIUM: '#3B82F6',
};

const ARCHITECTURE_STEPS = [
  {
    step: '01',
    title: 'Perception & Vision Triage',
    icon: Layers,
    desc: 'Multimodal vision agents extract issue category, severity score, and physical hazard dimensions from citizen photo evidence in real-time.',
    detail: 'Automated defect classification · Severity scoring · Tamper detection'
  },
  {
    step: '02',
    title: 'Spatial Clustering',
    icon: Compass,
    desc: 'Haversine distance algorithms correlate separate reports across adjacent streets within configurable temporal and spatial radius thresholds.',
    detail: 'Dynamic radius grouping · Cross-ward linking · Deduplication'
  },
  {
    step: '03',
    title: 'Causal Root Cause Inference',
    icon: Flame,
    desc: 'Diagnostic agents traverse municipal infrastructure graphs to differentiate underlying causes from downstream surface symptoms.',
    detail: 'Infrastructure dependency graph · Telemetry validation · Confidence index'
  },
  {
    step: '04',
    title: 'Response & Verified Resolution',
    icon: ShieldCheck,
    desc: 'Generates sequential departmental work orders with SLA enforcement, verified against dual GPS proximity and post-repair visual diff checks.',
    detail: 'Dependency work orders · Geo-fenced verification · Visual evidence audit'
  },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    total_reports: 50, total_incidents: 2, active_incidents: 2,
    critical_incidents: 1, resolved_incidents: 0,
    reopened_incidents: 0, escalated_incidents: 0,
  });

  useEffect(() => {
    api.getStats().then(setStats).catch(console.error);
  }, []);

  const handleRunScenario = (reportId: string) => {
    navigate('/dashboard', { state: { autoAnalyzeId: reportId } });
  };

  return (
    <div style={{ maxWidth: 1240, margin: '0 auto', padding: '0 24px 80px', display: 'flex', flexDirection: 'column', gap: 64 }}>

      {/* ── 1. Hero Section: Split Value Proposition & Live Dossier ────────────────── */}
      <section className="landing-hero-grid" style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 0.9fr)',
        gap: 40,
        alignItems: 'center',
        paddingTop: 36,
        paddingBottom: 24,
      }}>
        {/* Left Column: Product Explanation */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width: 'fit-content' }}>
            <span style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--brand)',
              background: 'var(--brand-soft)',
              padding: '4px 10px',
              borderRadius: 20,
              border: '1px solid rgba(37, 99, 235, 0.25)',
              display: 'flex',
              alignItems: 'center',
              gap: 6
            }}>
              <Sparkles size={13} />
              Autonomous Municipal Incident Intelligence
            </span>
          </div>

          <h1 style={{
            fontSize: 42,
            fontWeight: 800,
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            color: 'var(--text-primary)',
            margin: 0
          }}>
            Different complaints.<br />
            <span style={{
              background: 'linear-gradient(135deg, #3B82F6 0%, #60A5FA 50%, #93C5FD 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              One hidden root cause.
            </span>
          </h1>

          <p style={{
            fontSize: 16,
            color: 'var(--text-secondary)',
            lineHeight: 1.6,
            margin: 0,
            maxWidth: 540,
          }}>
            OmniCivic AI unifies scattered citizen reports, correlates cross-department spatial cascades, pinpoints underground root causes, and coordinates verified municipal remediation before public hazards escalate.
          </p>

          {/* Role-Aware Action CTAs */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 8 }}>
            {(!role || role === 'CITIZEN') && (
              <>
                <button
                  className="btn btn-primary"
                  onClick={() => navigate('/report')}
                  style={{ padding: '12px 22px', fontSize: 14, fontWeight: 700, gap: 8, background: '#0D9488', borderColor: '#0D9488', boxShadow: '0 4px 14px rgba(13, 148, 136, 0.3)' }}
                >
                  <span>Report an Issue (Voice or Text)</span>
                  <ChevronRight size={16} />
                </button>
                {!role && (
                  <button
                    className="btn btn-secondary"
                    onClick={() => navigate('/login')}
                    style={{ padding: '12px 20px', fontSize: 14, fontWeight: 600 }}
                  >
                    Try a demo account
                  </button>
                )}
              </>
            )}
            {role === 'FIELD_OFFICER' && (
              <button
                className="btn btn-primary"
                onClick={() => navigate('/assignments')}
                style={{ padding: '12px 22px', fontSize: 14, fontWeight: 600, gap: 8 }}
              >
                <span>My Assignments</span>
                <ChevronRight size={16} />
              </button>
            )}
            {role === 'OFFICER' && (
              <button
                className="btn btn-primary"
                onClick={() => navigate('/dashboard')}
                style={{ padding: '12px 22px', fontSize: 14, fontWeight: 600, gap: 8 }}
              >
                <span>Open Operations</span>
                <ChevronRight size={16} />
              </button>
            )}
            {role === 'ADMIN' && (
              <>
                <button
                  className="btn btn-primary"
                  onClick={() => navigate('/admin/users')}
                  style={{ padding: '12px 22px', fontSize: 14, fontWeight: 600, gap: 8 }}
                >
                  <span>Users</span>
                  <ChevronRight size={16} />
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => navigate('/settings')}
                  style={{ padding: '12px 20px', fontSize: 14, fontWeight: 600 }}
                >
                  AI Configuration
                </button>
              </>
            )}
          </div>

          {/* Feature Guarantee Badges */}
          <div style={{
            display: 'flex',
            gap: 18,
            alignItems: 'center',
            fontSize: 12,
            color: 'var(--text-muted)',
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
            flexWrap: 'wrap'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} color="var(--brand)" />
              <span>7-Agent Pipeline</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} color="var(--brand)" />
              <span>Spatial Clustering</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} color="var(--brand)" />
              <span>Dual-Attempt Verification</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} color="var(--brand)" />
              <span>Zero-Key Deterministic Mode</span>
            </div>
          </div>
        </div>

        {/* Right Column: Live Incident Dossier Card */}
        <div style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 16px 40px rgba(0,0,0,0.3)',
          display: 'flex',
          flexDirection: 'column'
        }}>
          {/* Mock App Header */}
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-tertiary)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B' }} />
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }} />
              <span style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)', marginLeft: 6 }}>
                INC-2026-001 · DISPATCH LEDGER
              </span>
            </div>
            <span style={{
              fontSize: 10,
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: 4,
              background: 'rgba(239, 68, 68, 0.12)',
              color: 'var(--critical)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              letterSpacing: '0.04em'
            }}>
              CRITICAL · IMPACT 88
            </span>
          </div>

          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Incident Title & Location */}
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                Water Main Rupture & Pavement Erosion
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                <MapPin size={12} color="var(--brand)" />
                <span>Ward 7 · Andheri East · Chakala Junction (7 Correlated Reports)</span>
              </div>
            </div>

            {/* Inferred Causal Chain */}
            <div style={{
              background: 'var(--bg-primary)',
              border: '1px solid var(--border)',
              borderRadius: 8,
              padding: '12px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8
            }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Inferred Multi-Stage Causal Chain
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <span style={{ color: 'var(--brand)', fontWeight: 600 }}>Pipe Rupture</span>
                <span style={{ color: 'var(--text-muted)' }}>→</span>
                <span style={{ color: 'var(--high)', fontWeight: 600 }}>Base Erosion</span>
                <span style={{ color: 'var(--text-muted)' }}>→</span>
                <span style={{ color: 'var(--critical)', fontWeight: 600 }}>Road Cavity</span>
                <span style={{ color: 'var(--text-muted)' }}>→</span>
                <span style={{ color: 'var(--text-secondary)' }}>Waterlogging</span>
              </div>
            </div>

            {/* Coordinated Sequence */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Sequential Departmental Work Orders
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div style={{ padding: '8px 10px', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: 'var(--brand)', fontWeight: 700 }}>STAGE 01</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>Water Supply</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Sleeve pipe leak</div>
                </div>
                <div style={{ padding: '8px 10px', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: 'var(--high)', fontWeight: 700 }}>STAGE 02</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>Drainage Div.</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Desilt culvert</div>
                </div>
                <div style={{ padding: '8px 10px', background: 'var(--bg-primary)', border: '1px solid var(--border)', borderRadius: 6 }}>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700 }}>STAGE 03</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>Roads Dept.</div>
                  <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Resurface asphalt</div>
                </div>
              </div>
            </div>

            {/* Bottom Bar: Action */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--success)' }}>
                <CheckCircle2 size={13} />
                <span>Deterministic Verification Verified</span>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/dashboard')}
                style={{ fontSize: 11, padding: '5px 12px', gap: 6 }}
              >
                <span>Inspect Incident</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. Live Municipal Operational Snapshot ─────────────────────────────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div>
            <h2 style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', margin: 0 }}>
              Live System Telemetry
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
              Real-time operational metrics across active wards in Mumbai Municipal Corporation
            </p>
          </div>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Auto-synced with ledger</span>
        </div>

        <div className="landing-kpi-grid" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: 12,
        }}>
          {[
            { label: 'Grievances Ingested', value: stats.total_reports || 50, sub: 'Citizen photo evidence', color: 'var(--text-primary)' },
            { label: 'Clustered Incidents', value: stats.active_incidents || 2, sub: 'Multi-report groups', color: 'var(--brand)' },
            { label: 'Critical Priorities', value: stats.critical_incidents || 1, sub: 'Immediate dispatch', color: 'var(--critical)' },
            { label: 'Verified Resolutions', value: stats.resolved_incidents || 0, sub: 'Closed with proof', color: 'var(--success)' },
            { label: 'SLA Escalations', value: stats.escalated_incidents || 0, sub: 'Breach alerts (<24h)', color: stats.escalated_incidents > 0 ? 'var(--escalated)' : 'var(--text-muted)' },
          ].map((m, i) => (
            <div key={i} className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>{m.label}</span>
              <div style={{ fontSize: 28, fontWeight: 800, color: m.color, lineHeight: 1 }}>{m.value}</div>
              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{m.sub}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── 3. Paradigm Shift: Traditional Silos vs. OmniCivic Intelligence ────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Paradigm Comparison
          </span>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4, margin: 0 }}>
            Why Traditional Civic Portals Fail Under Load
          </h2>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4, margin: 0 }}>
            Legacy 311 systems log complaints as isolated tickets, missing the cascading infrastructure failure underneath.
          </p>
        </div>

        <div className="landing-2col-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          
          {/* Traditional Failure Mode */}
          <div className="card" style={{
            padding: '24px',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            background: 'rgba(239, 68, 68, 0.03)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(239, 68, 68, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--critical)' }}>
                <AlertTriangle size={18} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Traditional Siloed Approach
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Isolated department dispatch</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { title: 'Isolated Ticket Intake', text: 'Complaints treated as independent tickets; duplicate reports clog dispatch queues.' },
                { title: 'Blind Departmental Silos', text: 'Roads, Drainage, and Water departments work in isolation without shared telemetry.' },
                { title: 'Symptom-Level Band-aids', text: 'Roads crew repaves a pothole while an underground water main rupture continues eroding the base.' },
                { title: 'Self-Reported Closure', text: 'Tickets marked closed without tamper-proof geo-location or visual verification.' }
              ].map((item, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                  <span style={{ color: 'var(--critical)', fontWeight: 700, fontSize: 14 }}>✕</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{item.title}</strong>
                    <span style={{ color: 'var(--text-secondary)', lineHeight: 1.45 }}>{item.text}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* OmniCivic Solution */}
          <div className="card" style={{
            padding: '24px',
            border: '1px solid rgba(37, 99, 235, 0.3)',
            background: 'var(--brand-soft)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(37, 99, 235, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--brand)' }}>
                <ShieldCheck size={18} />
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  OmniCivic Autonomous Intelligence
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Causal-aware unified dispatch</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { title: 'Multimodal Spatial Clustering', text: 'Dozens of citizen photos and descriptions clustered into single unified incident events.' },
                { title: 'Infrastructure Causal Inference', text: 'AI diagnoses root triggers: identifies pipe rupture before surface crater formation.' },
                { title: 'Dependency-Ordered Sequencing', text: 'Enforces sequential work orders: Water Board seals pipe BEFORE Roads crew repaves.' },
                { title: 'Dual-Attempt Evidence Verification', text: 'Field closure verified with GPS coordinate lock (<50m) and computer vision post-repair diff.' }
              ].map((item, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                  <span style={{ color: 'var(--success)', fontWeight: 700, fontSize: 14 }}>✓</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{item.title}</strong>
                    <span style={{ color: 'var(--text-secondary)', lineHeight: 1.45 }}>{item.text}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </section>

      {/* ── 4. The 4-Stage Operational Pipeline ────────────────────────────────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            System Architecture
          </span>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4, margin: 0 }}>
            How the Autonomous Pipeline Operates
          </h2>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4, margin: 0 }}>
            From raw mobile upload to coordinated departmental remediation.
          </p>
        </div>

        <div className="landing-4col-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          {ARCHITECTURE_STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div key={idx} className="card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{
                    width: 34, height: 34, borderRadius: 8,
                    background: 'var(--bg-tertiary)', border: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--brand)'
                  }}>
                    <Icon size={17} />
                  </div>
                  <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 11, fontWeight: 700, color: 'var(--brand)' }}>
                    PHASE {step.step}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {step.title}
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                    {step.desc}
                  </p>
                </div>

                <div style={{
                  marginTop: 'auto',
                  paddingTop: 10,
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: 10,
                  color: 'var(--text-muted)',
                  fontWeight: 500
                }}>
                  {step.detail}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── 5. Live Simulation & Demonstration Scenarios ────────────────────────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
              Interactive Evaluation Scenarios
            </span>
            <h2 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4, margin: 0 }}>
              Live Civic Casework Scenarios
            </h2>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4, margin: 0 }}>
              Trigger autonomous perception, causal inference, and remediation plans with 1-click.
            </p>
          </div>
          <button
            onClick={() => navigate('/dashboard')}
            style={{
              fontSize: 12,
              color: 'var(--brand)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontWeight: 600
            }}
          >
            Open console <ArrowRight size={13} />
          </button>
        </div>

        <div className="landing-3col-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          {SCENARIOS.map((s, idx) => (
            <div key={idx} className="card" style={{
              padding: '18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              border: '1px solid var(--border)',
              transition: 'transform 0.15s ease, border-color 0.15s ease',
            }}>
              {/* Image & Priority Row */}
              <div style={{ position: 'relative', width: '100%', height: 130, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
                <img
                  src={`${API_BASE}/seed-images/${s.image}`}
                  alt={s.title}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
                <div style={{
                  position: 'absolute',
                  top: 8,
                  right: 8,
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 4,
                  color: PRIORITY_COLOR[s.priority],
                  background: 'rgba(0,0,0,0.75)',
                  backdropFilter: 'blur(4px)',
                  border: `1px solid ${PRIORITY_COLOR[s.priority]}44`,
                  letterSpacing: '0.04em'
                }}>
                  {s.priority} · {s.impact}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {s.title}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
                  <MapPin size={12} color="var(--brand)" />
                  <span>{s.location} ({s.reports} reports)</span>
                </div>
              </div>

              <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>
                {s.rootCause}
              </p>

              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {s.departments.map((dep, dIdx) => (
                  <span key={dIdx} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'var(--bg-tertiary)', color: 'var(--text-muted)', border: '1px solid var(--border-subtle)' }}>
                    {dep}
                  </span>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleRunScenario(s.id)}
                style={{ width: '100%', justifyContent: 'center', fontSize: 12, padding: '8px 12px', marginTop: 'auto', gap: 6 }}
              >
                <Play size={12} />
                <span>Simulate AI Investigation</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* ── 6. Multi-Provider Security & Governance ─────────────────────────────────── */}
      <section className="card landing-2col-grid" style={{
        padding: '32px',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 0.8fr)',
        gap: 36,
        alignItems: 'center',
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border)'
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: 'fit-content' }}>
            <Lock size={14} color="var(--brand)" />
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--brand)' }}>
              Enterprise Governance & Security
            </span>
          </div>

          <h3 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Pluggable AI Models with Guaranteed Offline Fallback
          </h3>

          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
            OmniCivic AI operates with any supported cloud reasoning provider (Groq LPU, OpenAI GPT-4o, Anthropic Claude, Google Gemini) or executes 100% offline via local Ollama and zero-key deterministic simulation engines.
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 6 }}>
            {['Groq LPU', 'OpenAI GPT-4o', 'Claude 3.5', 'Gemini Flash', 'Local Ollama', 'Deterministic Fallback'].map((prov, pIdx) => (
              <span key={pIdx} style={{
                fontSize: 11,
                padding: '4px 10px',
                borderRadius: 4,
                background: 'var(--bg-primary)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                fontWeight: 500
              }}>
                {prov}
              </span>
            ))}
          </div>
        </div>

        <div style={{
          background: 'var(--bg-primary)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          padding: '18px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12
        }}>
          {[
            { label: 'Fernet-256 Symmetric Encryption at Rest', sub: 'API keys never stored in plaintext' },
            { label: 'Role-Based Operator Authorization Token', sub: 'Protects configuration from unauthorized access' },
            { label: 'Zero-Downtime Deterministic Fallback', sub: 'Guarantees incident triage even if external APIs fail' },
            { label: 'Transparent Audit Logging', sub: 'Every model ping and config change timestamped' },
          ].map((f, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12 }}>
              <CheckCircle2 size={16} color="var(--success)" style={{ marginTop: 2, flexShrink: 0 }} />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{f.label}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{f.sub}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── 7. Final High-Impact CTA ──────────────────────────────────────────────── */}
      <section style={{
        padding: '48px 32px',
        textAlign: 'center',
        background: 'linear-gradient(180deg, var(--bg-secondary) 0%, rgba(37, 99, 235, 0.08) 100%)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 16
      }}>
        <div style={{
          width: 48,
          height: 48,
          borderRadius: '50%',
          background: 'var(--brand)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FFFFFF',
          boxShadow: '0 4px 16px rgba(37, 99, 235, 0.4)'
        }}>
          <Activity size={24} />
        </div>

        <div style={{ maxWidth: 560 }}>
          <h2 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0', letterSpacing: '-0.02em' }}>
            Transform Municipal Grievance Operations
          </h2>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            Empower municipal engineers, ward officers, and dispatch teams with cross-department causal intelligence.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 8 }}>
          <button
            className="btn btn-primary"
            onClick={() => navigate('/dashboard')}
            style={{ fontSize: 14, padding: '12px 24px', gap: 8, boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)' }}
          >
            <span>Open Operations Console</span>
            <ChevronRight size={16} />
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => navigate('/report')}
            style={{ fontSize: 14, padding: '12px 20px' }}
          >
            Submit Incident Report
          </button>
        </div>
      </section>

    </div>
  );
}
