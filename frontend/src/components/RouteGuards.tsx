import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, Loader2 } from 'lucide-react';
import { useAuth, defaultLandingForRole } from '../context/AuthContext';
import type { UserRole } from '../lib/api';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '50vh', gap: 10, color: 'var(--text-muted)' }}>
        <Loader2 size={18} className="spin" />
        <span>Verifying session...</span>
      </div>
    );
  }

  if (!user) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />;
  }

  return <>{children}</>;
}

export function RequireRole({
  roles,
  children,
}: {
  roles: UserRole[];
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '50vh', gap: 10, color: 'var(--text-muted)' }}>
        <Loader2 size={18} className="spin" />
        <span>Verifying permissions...</span>
      </div>
    );
  }

  if (!user) {
    const returnTo = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?returnTo=${returnTo}`} replace />;
  }

  if (!roles.includes(user.role)) {
    return (
      <div style={{ maxWidth: 480, margin: '80px auto', padding: '32px', textAlign: 'center' }} className="card">
        <div style={{
          width: 48, height: 48, borderRadius: '50%',
          background: 'rgba(239, 68, 68, 0.12)', color: 'var(--critical)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 16px',
        }}>
          <ShieldAlert size={24} />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 8px 0' }}>
          You don&apos;t have access to this page
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 20px 0', lineHeight: 1.5 }}>
          Your current role (<strong>{user.role}</strong>) does not have permission to view this section.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate(defaultLandingForRole(user.role))}
          style={{ gap: 6, margin: '0 auto' }}
        >
          <ArrowLeft size={14} />
          <span>Go to my workspace</span>
        </button>
      </div>
    );
  }

  return <>{children}</>;
}
