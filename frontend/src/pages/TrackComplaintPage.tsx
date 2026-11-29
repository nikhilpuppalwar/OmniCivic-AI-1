import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Volume2, Trash2, CheckCircle2, Clock, AlertCircle, Loader2, Info } from 'lucide-react';
import { api } from '../lib/api';

const STAGES = [
  { key: 'SUBMITTED', label: 'Complaint Received', voice: 'Aapki complaint register ho gayi hai.' },
  { key: 'UNDER_REVIEW', label: 'Under Officer Review', voice: 'Adhikari aapki complaint ki jaanch kar rahe hain.' },
  { key: 'ACTION_IN_PROGRESS', label: 'Repair Approved & In Progress', voice: 'Repair ka kaam shuru ho gaya hai.' },
  { key: 'RESOLVED', label: 'Verified & Resolved', voice: 'Aapki samasya verify hokar solve ho gayi hai. Dhanyavaad.' },
];

export default function TrackComplaintPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const trackingToken = searchParams.get('token') || '';

  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletedVoice, setDeletedVoice] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.getReport(id, trackingToken)
      .then(setReport)
      .catch(err => setError(err?.message || 'Complaint not found or invalid tracking link.'))
      .finally(() => setLoading(false));
  }, [id, trackingToken]);

  const speak = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'hi-IN';
      window.speechSynthesis.speak(u);
    }
  };

  const handleDeleteVoice = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await api.voiceDeleteData(id, trackingToken);
      setDeletedVoice(true);
      setReport((prev: any) => (prev ? { ...prev, transcript: '[Deleted by citizen]', interpretation: null } : prev));
    } catch (err: any) {
      setError(err?.message || 'Could not delete voice data.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 640, margin: '48px auto', display: 'flex', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
        <Loader2 size={18} className="spin" />
        <span>Loading complaint status...</span>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '48px auto', padding: 28, textAlign: 'center', color: 'var(--critical)' }}>
        <AlertCircle size={28} style={{ margin: '0 auto 12px' }} />
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>Unable to load complaint</div>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{error}</div>
      </div>
    );
  }

  const currentIdx = Math.max(0, STAGES.findIndex(s => s.key === report.status));

  return (
    <div style={{ maxWidth: 680, margin: '24px auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 16, fontWeight: 800, color: 'var(--brand)' }}>
            {report.citizen_report_id || report.report_id}
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 4, background: 'var(--brand-soft)', color: 'var(--brand)' }}>
            {report.status}
          </span>
        </div>
        <p style={{ fontSize: 14, color: 'var(--text-primary)', margin: 0 }}>{report.description}</p>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
          <Info size={12} />
          <span>Voice updates below are simulated — no real phone call or SMS was sent.</span>
        </div>
      </div>

      {/* Plain-language timeline */}
      <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Resolution Timeline</h2>
        {STAGES.map((stage, idx) => {
          const done = idx <= currentIdx;
          return (
            <div key={stage.key} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
              padding: 12, borderRadius: 8,
              background: done ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-primary)',
              border: `1px solid ${done ? 'rgba(16, 185, 129, 0.3)' : 'var(--border)'}`,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {done ? <CheckCircle2 size={18} color="var(--success)" /> : <Clock size={18} color="var(--text-muted)" />}
                <span style={{ fontSize: 14, fontWeight: done ? 700 : 500, color: done ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {stage.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => speak(stage.voice)}
                aria-label={`Play voice update for ${stage.label}`}
                className="btn btn-secondary"
                style={{ minHeight: 38, fontSize: 12, gap: 6 }}
              >
                <Volume2 size={14} color="#0D9488" />
                <span>Play</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Delete my voice data */}
      <div className="card" style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          {deletedVoice ? 'Your voice transcript and personal data have been deleted.' : 'Want to remove your stored voice transcript?'}
        </div>
        {!deletedVoice && (
          <button
            type="button"
            disabled={deleting}
            onClick={handleDeleteVoice}
            className="btn btn-secondary"
            style={{ color: 'var(--critical)', borderColor: 'rgba(239, 68, 68, 0.35)', gap: 6, minHeight: 42 }}
          >
            <Trash2 size={14} />
            <span>{deleting ? 'Deleting...' : 'Delete my voice data'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
