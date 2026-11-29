import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, MapPin, PlusCircle, Loader2, AlertCircle } from 'lucide-react';
import { api, type CivicReport } from '../lib/api';

export default function MyComplaintsPage() {
  const navigate = useNavigate();
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getMyReports()
      .then(res => setReports(res.reports || []))
      .catch(err => setError(err?.message || 'Failed to load your complaints.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ maxWidth: 880, margin: '24px auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px 0', color: 'var(--text-primary)' }}>
            My Complaints
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            Track civic issues you submitted while signed in.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate('/report')}
          style={{ gap: 6, minHeight: 44 }}
        >
          <PlusCircle size={15} />
          <span>Report New Issue</span>
        </button>
      </div>

      {loading && (
        <div className="card" style={{ padding: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
          <Loader2 size={18} className="spin" />
          <span>Loading your complaints...</span>
        </div>
      )}

      {error && (
        <div className="card" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--critical)' }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && reports.length === 0 && (
        <div className="card" style={{ padding: 40, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <FileText size={28} color="var(--text-muted)" />
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>No complaints submitted yet</div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            When you submit a report while signed in, it will appear here for easy tracking.
          </p>
        </div>
      )}

      {!loading && reports.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {reports.map(r => (
            <div key={r.report_id} className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 13, fontWeight: 700, color: 'var(--brand)' }}>
                  {r.report_id}
                </span>
                <span style={{
                  fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                  background: 'var(--bg-tertiary)', color: 'var(--text-primary)', border: '1px solid var(--border)',
                }}>
                  {r.status}
                </span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-primary)', margin: 0, lineHeight: 1.5 }}>{r.description}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
                <MapPin size={12} color="var(--brand)" />
                <span>{r.location?.address || r.ward || 'Location recorded'}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
