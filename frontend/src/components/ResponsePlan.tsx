import { useState, useEffect } from 'react';
import { api, type ResponseStep } from '../lib/api';
import { useCapabilities } from '../context/AuthContext';
import { Play, ShieldCheck, UserPlus } from 'lucide-react';

interface ResponsePlanProps {
  incidentId: string;
  steps: ResponseStep[];
  rationale: string;
  approved: boolean;
  onApprove: (assignedTo?: string) => Promise<void>;
}

export default function ResponsePlan({ incidentId, steps, rationale, approved, onApprove }: ResponsePlanProps) {
  const caps = useCapabilities();
  const [loading, setLoading] = useState(false);
  const [fieldOfficers, setFieldOfficers] = useState<Array<{ id: string; name: string; email: string; department?: string; ward?: string }>>([]);
  const [selectedAssignee, setSelectedAssignee] = useState('');

  useEffect(() => {
    if (!approved && caps.can_assign_field_officer) {
      api.listFieldOfficers()
        .then(res => {
          const list = res.field_officers || [];
          setFieldOfficers(list);
          if (list.length > 0 && !selectedAssignee) {
            const firstDept = steps[0]?.department;
            const match = list.find(f => f.department && firstDept && f.department === firstDept);
            setSelectedAssignee((match || list[0]).id);
          }
        })
        .catch(() => setFieldOfficers([]));
    }
  }, [approved, caps.can_assign_field_officer, incidentId]);

  const handleApprove = async () => {
    setLoading(true);
    try {
      await onApprove(selectedAssignee || undefined);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
          Multi-Department Response Plan for {incidentId}
        </h3>
        {approved ? (
          <span className="badge badge-resolved" style={{ gap: 4 }}>
            <ShieldCheck size={12} />
            Execution Approved
          </span>
        ) : (
          <span className="badge badge-high" style={{ gap: 4 }}>
            Awaiting Approval
          </span>
        )}
      </div>

      <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
        {rationale || 'Orchestrating response steps based on causal dependencies...'}
      </p>

      {/* Steps visualization */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {steps.map((step) => (
          <div key={step.step_number} style={{
            display: 'flex',
            gap: 12,
            padding: 12,
            background: 'var(--bg-primary)',
            border: '1px solid var(--border-primary)',
            borderRadius: 6,
          }}>
            <div style={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              background: approved ? 'var(--status-resolved-bg)' : 'var(--bg-tertiary)',
              border: `1px solid ${approved ? 'var(--status-resolved)' : 'var(--border-secondary)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10,
              fontWeight: 700,
              color: approved ? 'var(--status-resolved)' : 'var(--text-secondary)',
              flexShrink: 0,
            }}>
              {step.step_number}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {step.department_name}
                </span>
                <span className="font-mono" style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>
                  SLA: {step.estimated_hours}h
                </span>
              </div>

              <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                {step.action}
              </span>

              {step.depends_on && step.depends_on.length > 0 && (
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginTop: 4 }}>
                  <span style={{ fontSize: 9, color: 'var(--status-high)' }}>
                    Requires:
                  </span>
                  {step.depends_on.map((dep, i) => (
                    <span key={i} className="font-mono" style={{
                      fontSize: 8,
                      padding: '1px 4px',
                      background: 'rgba(245, 158, 11, 0.08)',
                      border: '1px solid rgba(245, 158, 11, 0.2)',
                      borderRadius: 3,
                      color: 'var(--status-high)',
                    }}>
                      {dep}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Human-in-the-loop Gate + Field Officer Assignment */}
      {!approved && caps.can_approve_plan && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {caps.can_assign_field_officer && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label htmlFor={`assignee-${incidentId}`} style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <UserPlus size={12} color="var(--brand)" />
                <span>Assign Field Officer</span>
              </label>
              {fieldOfficers.length > 0 ? (
                <select
                  id={`assignee-${incidentId}`}
                  value={selectedAssignee}
                  onChange={e => setSelectedAssignee(e.target.value)}
                  style={{
                    padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)',
                    background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 12,
                  }}
                >
                  <option value="">Unassigned</option>
                  {fieldOfficers.map(fo => (
                    <option key={fo.id} value={fo.id}>
                      {fo.name}{fo.department ? ` · ${fo.department}` : ''}{fo.ward ? ` (${fo.ward})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  No matching field officer — create one in Users or ask an admin.
                </span>
              )}
            </div>
          )}
          <button
            className="btn btn-primary"
            onClick={handleApprove}
            disabled={loading || steps.length === 0}
          style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}
        >
          {loading ? (
            <span className="spinner" />
          ) : (
            <>
              <Play size={14} />
              Approve Multi-Department Plan
            </>
          )}
          </button>
        </div>
      )}
    </div>
  );
}
