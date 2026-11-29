import { useState } from 'react';
import {
  Compass,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';
import type { InvestigationPlan } from '../lib/api';

interface PlanCardProps {
  plan?: InvestigationPlan;
}

export default function PlanCard({ plan }: PlanCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (!plan || !plan.steps || plan.steps.length === 0) {
    return null;
  }

  const completedSteps = plan.steps.filter((s) => s.status === 'completed').length;
  const totalSteps = plan.steps.length;
  const hasReplans = (plan.revisions && plan.revisions > 0) || (plan.replan_history && plan.replan_history.length > 0);

  return (
    <div
      style={{
        backgroundColor: '#1f2937',
        borderRadius: '12px',
        border: '1px solid #374151',
        overflow: 'hidden',
        marginBottom: '1.25rem',
      }}
    >
      {/* Header */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '1rem 1.25rem',
          cursor: 'pointer',
          backgroundColor: '#111827',
          borderBottom: isExpanded ? '1px solid #374151' : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              backgroundColor: 'rgba(59, 130, 246, 0.15)',
              border: '1px solid rgba(59, 130, 246, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Compass size={18} color="#3b82f6" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f3f4f6' }}>
                Goal-Directed Investigation Plan
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '9999px',
                  backgroundColor: 'rgba(59, 130, 246, 0.2)',
                  color: '#60a5fa',
                  fontWeight: 600,
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                }}
              >
                {completedSteps}/{totalSteps} steps completed
              </span>
              {hasReplans && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '9999px',
                    backgroundColor: 'rgba(245, 158, 11, 0.2)',
                    color: '#fbbf24',
                    fontWeight: 600,
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <RotateCcw size={11} /> {plan.revisions} Replan{plan.revisions > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p style={{ fontSize: '0.78rem', color: '#9ca3af', margin: '0.2rem 0 0 0' }}>
              {plan.rationale || 'Formulated dynamic plan matching civic cluster hazard characteristics.'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#9ca3af' }}>
          {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* Replanning Events Banner */}
          {hasReplans && plan.replan_history && plan.replan_history.length > 0 && (
            <div
              style={{
                backgroundColor: 'rgba(245, 158, 11, 0.08)',
                border: '1px solid rgba(245, 158, 11, 0.25)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <ShieldAlert size={15} color="#f59e0b" />
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#fbbf24' }}>
                  Dynamic Plan Adaptation Triggered
                </span>
              </div>
              {plan.replan_history.map((rh, idx) => (
                <div key={idx} style={{ fontSize: '0.78rem', color: '#d1d5db', marginLeft: '1.4rem' }}>
                  • <strong style={{ color: '#fbbf24' }}>{rh.trigger}:</strong> {rh.message}
                </div>
              ))}
            </div>
          )}

          {/* Steps Timeline */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {plan.steps.map((step, idx) => {
              const isCompleted = step.status === 'completed';
              const isSkipped = step.status === 'skipped';
              return (
                <div
                  key={step.step_id || idx}
                  style={{
                    backgroundColor: '#111827',
                    border: '1px solid #374151',
                    borderRadius: '8px',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.85rem',
                  }}
                >
                  <div style={{ marginTop: '0.15rem' }}>
                    {isCompleted ? (
                      <CheckCircle2 size={18} color="#10b981" />
                    ) : isSkipped ? (
                      <AlertTriangle size={18} color="#9ca3af" />
                    ) : (
                      <Clock size={18} color="#60a5fa" />
                    )}
                  </div>

                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#60a5fa' }}>
                          Step {step.step_id || idx + 1}:
                        </span>
                        <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#f9fafb' }}>
                          {step.goal}
                        </span>
                      </div>
                      {step.tool_suggested && step.tool_suggested !== 'none' && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontFamily: 'monospace',
                            backgroundColor: '#374151',
                            color: '#93c5fd',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                          }}
                        >
                          tool: {step.tool_suggested}
                        </span>
                      )}
                    </div>

                    {step.reason && (
                      <p style={{ fontSize: '0.78rem', color: '#9ca3af', margin: '0.25rem 0 0 0' }}>
                        {step.reason}
                      </p>
                    )}

                    {step.outcome && (
                      <div
                        style={{
                          marginTop: '0.4rem',
                          fontSize: '0.75rem',
                          color: '#34d399',
                          backgroundColor: 'rgba(16, 185, 129, 0.08)',
                          padding: '0.35rem 0.6rem',
                          borderRadius: '4px',
                          border: '1px solid rgba(16, 185, 129, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <ArrowRight size={12} />
                        <span>Outcome: {step.outcome}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
