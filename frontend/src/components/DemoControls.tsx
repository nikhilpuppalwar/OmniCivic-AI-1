import { useState } from 'react';
import { api } from '../lib/api';
import { useCapabilities } from '../context/AuthContext';
import { RotateCcw, CalendarClock } from 'lucide-react';

interface DemoControlsProps {
  currentIncidentId?: string;
  onReset: () => Promise<void>;
  onTimeAdvanced: () => Promise<void>;
}

export default function DemoControls({ currentIncidentId, onReset, onTimeAdvanced }: DemoControlsProps) {
  const caps = useCapabilities();
  const [resetting, setResetting] = useState(false);
  const [advancing, setAdvancing] = useState(false);

  if (!caps.can_reset_demo && !caps.can_advance_time) {
    return null;
  }

  const handleReset = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      await onReset();
    } catch (e) {
      console.error(e);
      alert('Failed to reset demo');
    } finally {
      setResetting(false);
    }
  };

  const handleAdvanceTime = async () => {
    if (!currentIncidentId) return;
    setAdvancing(true);
    try {
      await api.advanceDemoTime(currentIncidentId, 72); // Advance 3 days
      await onTimeAdvanced();
    } catch (e) {
      console.error(e);
      alert('Failed to advance time');
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
    }}>
      {/* Reset button (real admin only) */}
      {caps.can_reset_demo && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleReset}
          disabled={resetting}
          title="Reset mock complaints and incidents database to initial seed state"
          style={{ fontSize: 12, padding: '6px 12px' }}
        >
          {resetting ? (
            <span className="spinner" />
          ) : (
            <>
              <RotateCcw size={13} />
              <span>Reset Demo</span>
            </>
          )}
        </button>
      )}

      {/* Time advance button (officer or real admin) */}
      {caps.can_advance_time && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleAdvanceTime}
          disabled={advancing || !currentIncidentId}
          title="Advance simulation time by 72 hours to trigger SLA breach and automatic commissioner escalation"
          style={{
            fontSize: 12,
            padding: '6px 12px',
            borderColor: currentIncidentId ? 'rgba(245, 158, 11, 0.3)' : 'var(--border)',
            color: currentIncidentId ? 'var(--high)' : 'var(--text-muted)',
            background: currentIncidentId ? 'rgba(245, 158, 11, 0.08)' : 'transparent',
          }}
        >
          {advancing ? (
            <span className="spinner" />
          ) : (
            <>
              <CalendarClock size={13} />
              <span>Advance Time (+3d)</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
