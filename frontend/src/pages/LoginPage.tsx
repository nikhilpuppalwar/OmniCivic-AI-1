import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, LogIn, UserCheck, ArrowRight, Shield, Loader2, AlertCircle } from 'lucide-react';
import { useAuth, defaultLandingForRole } from '../context/AuthContext';

export default function LoginPage() {
  const { login, demoLogin, sessionExpiredMsg, clearSessionExpiredMsg } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = searchParams.get('returnTo');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [error, setError] = useState('');

  const redirectAfterAuth = (role: any) => {
    if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
      navigate(returnTo, { replace: true });
    } else {
      navigate(defaultLandingForRole(role), { replace: true });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    clearSessionExpiredMsg();
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setLoading(true);
    try {
      const user = await login(email.trim(), password);
      redirectAfterAuth(user.role);
    } catch (err: any) {
      setError(err?.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (demoRole: 'citizen' | 'officer' | 'field_officer' | 'admin') => {
    setError('');
    clearSessionExpiredMsg();
    setDemoLoading(demoRole);
    try {
      const user = await demoLogin(demoRole);
      redirectAfterAuth(user.role);
    } catch (err: any) {
      setError(err?.message || 'Demo login is unavailable right now.');
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div style={{ maxWidth: 460, margin: '36px auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Guest Frictionless Banner */}
      <button
        type="button"
        onClick={() => navigate('/report')}
        className="btn btn-secondary"
        style={{
          width: '100%',
          padding: '14px 18px',
          justifyContent: 'space-between',
          border: '1px solid var(--brand)',
          background: 'var(--brand-soft)',
          color: 'var(--text-primary)',
          minHeight: 48,
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 14 }}>Continue as guest to report a complaint</span>
        <ArrowRight size={16} color="var(--brand)" />
      </button>

      {/* Main Login Card */}
      <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 4px 0', color: 'var(--text-primary)' }}>
            Sign in to OmniCivic AI
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            Officers, field teams, and citizens with an account can sign in below.
          </p>
        </div>

        {(sessionExpiredMsg || error) && (
          <div
            role="alert"
            aria-live="polite"
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '10px 12px', borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: 'var(--critical)', fontSize: 13,
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{error || sessionExpiredMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor="login-email" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              style={{
                padding: '10px 12px', borderRadius: 8, minHeight: 44,
                border: '1px solid var(--border)', background: 'var(--bg-primary)',
                color: 'var(--text-primary)', fontSize: 14,
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor="login-password" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              Password
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your password"
                style={{
                  width: '100%', padding: '10px 42px 10px 12px', borderRadius: 8, minHeight: 44,
                  border: '1px solid var(--border)', background: 'var(--bg-primary)',
                  color: 'var(--text-primary)', fontSize: 14,
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute', right: 8, background: 'none', border: 'none',
                  cursor: 'pointer', color: 'var(--text-muted)', padding: 6,
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', minHeight: 48, fontSize: 14, fontWeight: 600, gap: 8 }}
          >
            {loading ? <Loader2 size={16} className="spin" /> : <LogIn size={16} />}
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <div style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center' }}>
          Need a citizen account?{' '}
          <Link to="/signup" style={{ color: 'var(--brand)', fontWeight: 600, textDecoration: 'none' }}>
            Create one
          </Link>
        </div>
      </div>

      {/* Demo Accounts Panel (All 4 Roles for Hackathon) */}
      <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Shield size={15} color="var(--brand)" />
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
            Try a Demo Account (1-Click Role Login)
          </span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
          Click any role below to sign in and jump directly to that role&apos;s workspace.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
          {[
            { role: 'citizen' as const, label: 'Citizen', dest: 'My Complaints' },
            { role: 'field_officer' as const, label: 'Field Officer', dest: 'My Assignments' },
            { role: 'officer' as const, label: 'Officer', dest: 'Operations' },
            { role: 'admin' as const, label: 'Admin', dest: 'User & AI Admin' },
          ].map(item => (
            <button
              key={item.role}
              type="button"
              disabled={demoLoading !== null}
              onClick={() => handleDemo(item.role)}
              className="btn btn-secondary"
              style={{
                justifyContent: 'flex-start',
                minHeight: 50,
                padding: '8px 12px',
                fontSize: 12,
                fontWeight: 600,
                gap: 8,
                textAlign: 'left',
              }}
            >
              {demoLoading === item.role ? <Loader2 size={14} className="spin" /> : <UserCheck size={14} color="var(--brand)" />}
              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                <span>{item.label}</span>
                <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text-muted)' }}>{item.dest}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
