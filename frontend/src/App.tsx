import { useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Activity, Sun, Moon, LogOut, User as UserIcon, Menu, X } from 'lucide-react';
import LandingPage from './pages/LandingPage';
import Dashboard from './pages/Dashboard';
import ReportIssue from './pages/ReportIssue';
import Settings from './pages/Settings';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import AccountPage from './pages/AccountPage';
import MyComplaintsPage from './pages/MyComplaintsPage';
import AdminUsersPage from './pages/AdminUsersPage';
import TrackComplaintPage from './pages/TrackComplaintPage';
import AssignmentsPage from './pages/AssignmentsPage';
import AssignmentDetailPage from './pages/AssignmentDetailPage';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthProvider, useAuth, friendlyRoleName } from './context/AuthContext';
import { RequireAuth, RequireRole } from './components/RouteGuards';
import type { UserRole } from './lib/api';
import './index.css';

interface NavItem {
  to: string;
  label: string;
  end: boolean;
}

function getNavLinks(role: UserRole | null): NavItem[] {
  if (!role) {
    return [
      { to: '/', label: 'Overview', end: true },
      { to: '/report', label: 'Report an Issue', end: false },
    ];
  }
  if (role === 'CITIZEN') {
    return [
      { to: '/', label: 'Overview', end: true },
      { to: '/report', label: 'Report an Issue', end: false },
      { to: '/my-complaints', label: 'My Complaints', end: false },
      { to: '/account', label: 'Account', end: false },
    ];
  }
  if (role === 'FIELD_OFFICER') {
    return [
      { to: '/', label: 'Overview', end: true },
      { to: '/assignments', label: 'My Assignments', end: false },
      { to: '/account', label: 'Account', end: false },
    ];
  }
  if (role === 'OFFICER') {
    return [
      { to: '/', label: 'Overview', end: true },
      { to: '/dashboard', label: 'Operations', end: false },
      { to: '/account', label: 'Account', end: false },
    ];
  }
  // ADMIN
  return [
    { to: '/', label: 'Overview', end: true },
    { to: '/dashboard', label: 'Operations', end: false },
    { to: '/admin/users', label: 'Users', end: false },
    { to: '/settings', label: 'AI Configuration', end: false },
    { to: '/account', label: 'Account', end: false },
  ];
}

function AppHeader() {
  const { theme, toggleTheme } = useTheme();
  const { user, role, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = getNavLinks(role);

  return (
    <>
      {user?.is_demo && (
        <div style={{
          background: 'rgba(245, 158, 11, 0.14)',
          borderBottom: '1px solid rgba(245, 158, 11, 0.35)',
          color: 'var(--high)',
          padding: '6px 16px',
          fontSize: 12,
          fontWeight: 600,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}>
          <span>
            Shared demo data: other visitors&apos; actions are visible — signed in as {user.name} ({friendlyRoleName(user.role)})
          </span>
          <button
            type="button"
            onClick={async () => { await logout(); navigate('/login'); }}
            style={{ background: 'none', border: 'none', color: 'var(--high)', cursor: 'pointer', fontWeight: 700, textDecoration: 'underline', fontSize: 12 }}
          >
            Exit demo
          </button>
        </div>
      )}
      <header style={{
        height: 64,
        background: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border)',
        padding: '0 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 1100,
        gap: 12,
      }}>
        {/* Logo */}
        <NavLink to="/" onClick={() => setMobileOpen(false)} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div style={{
            width: 30,
            height: 30,
            borderRadius: 7,
            background: 'var(--brand)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Activity size={16} color="#fff" />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2 }}>
            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              OmniCivic AI
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>
              Municipal Intelligence
            </span>
          </div>
        </NavLink>

        {/* Desktop Nav links */}
        <nav className="nav-desktop" style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
          {navLinks.map(({ to, label, end }) => {
            const isActive = end
              ? location.pathname === to
              : location.pathname.startsWith(to);
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                style={{
                  padding: '0 14px',
                  height: 64,
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 13,
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                  textDecoration: 'none',
                  borderBottom: isActive ? '2px solid var(--brand)' : '2px solid transparent',
                  transition: 'color 0.15s ease, border-color 0.15s ease',
                  whiteSpace: 'nowrap',
                }}
              >
                {label}
              </NavLink>
            );
          })}
        </nav>

        {/* Right: status (desktop) + user menu + theme + mobile hamburger */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <div className="nav-status-pill" style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--success)', fontWeight: 500 }}>
            <span style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: 'var(--success)',
              display: 'inline-block',
              flexShrink: 0,
            }} />
            Engine Operational
          </div>

          <div className="nav-desktop-auth" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {user ? (
              <>
                <NavLink
                  to="/account"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    padding: '5px 10px', borderRadius: 6,
                    background: 'var(--bg-primary)', border: '1px solid var(--border)',
                    textDecoration: 'none', color: 'var(--text-primary)', fontSize: 12,
                  }}
                >
                  <UserIcon size={13} color="var(--brand)" />
                  <span style={{ fontWeight: 600 }}>{user.name}</span>
                  <span style={{
                    fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 4,
                    background: 'var(--brand-soft)', color: 'var(--brand)',
                  }}>
                    {friendlyRoleName(user.role)}
                  </span>
                </NavLink>
                <button
                  type="button"
                  onClick={async () => { await logout(); navigate('/login'); }}
                  title="Logout"
                  aria-label="Logout"
                  className="btn btn-secondary"
                  style={{ padding: '5px 10px', fontSize: 12, fontWeight: 600, gap: 5, minHeight: 32 }}
                >
                  <LogOut size={13} />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <NavLink
                to="/login"
                className="btn btn-primary"
                style={{ padding: '6px 14px', fontSize: 12, fontWeight: 600, textDecoration: 'none' }}
              >
                Sign In
              </NavLink>
            )}
          </div>

          <button
            className="theme-toggle"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            type="button"
            className="nav-mobile-toggle theme-toggle"
            onClick={() => setMobileOpen(o => !o)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            style={{ display: 'none' }}
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="nav-mobile-drawer"
          style={{
            background: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border)',
            padding: '12px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            zIndex: 1099,
          }}
        >
          {navLinks.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              style={({ isActive }) => ({
                padding: '10px 12px',
                borderRadius: 6,
                fontSize: 14,
                fontWeight: isActive ? 700 : 500,
                color: isActive ? 'var(--brand)' : 'var(--text-primary)',
                background: isActive ? 'var(--brand-soft)' : 'transparent',
                textDecoration: 'none',
              })}
            >
              {label}
            </NavLink>
          ))}
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            {user ? (
              <>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {user.name} ({friendlyRoleName(user.role)})
                </span>
                <button
                  type="button"
                  onClick={async () => { setMobileOpen(false); await logout(); navigate('/login'); }}
                  className="btn btn-secondary"
                  style={{ fontSize: 12, padding: '6px 12px', gap: 5 }}
                >
                  <LogOut size={13} />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <NavLink
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', fontSize: 13, textDecoration: 'none' }}
              >
                Sign In
              </NavLink>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function RedirectVoiceDone() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  return <Navigate to={`/track/${id || ''}${location.search}`} replace />;
}

function AppShell() {
  const location = useLocation();
  const isDashboard = location.pathname === '/dashboard';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppHeader />
      <main style={{ flex: 1, padding: isDashboard ? 0 : '20px 16px' }}>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/report" element={<ReportIssue />} />
          <Route path="/voice" element={<Navigate to="/report" replace />} />
          <Route path="/voice/done/:id" element={<RedirectVoiceDone />} />
          <Route path="/track/:id" element={<TrackComplaintPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />

          {/* Authenticated citizen / any role */}
          <Route path="/account" element={<RequireAuth><AccountPage /></RequireAuth>} />
          <Route path="/my-complaints" element={<RequireAuth><MyComplaintsPage /></RequireAuth>} />

          {/* Field Officer Assignments */}
          <Route
            path="/assignments"
            element={
              <RequireRole roles={['FIELD_OFFICER', 'OFFICER', 'ADMIN']}>
                <AssignmentsPage />
              </RequireRole>
            }
          />
          <Route
            path="/assignments/:incidentId"
            element={
              <RequireRole roles={['FIELD_OFFICER', 'OFFICER', 'ADMIN']}>
                <AssignmentDetailPage />
              </RequireRole>
            }
          />

          {/* Officer & Admin Operations */}
          <Route
            path="/dashboard"
            element={
              <RequireRole roles={['OFFICER', 'ADMIN']}>
                <Dashboard />
              </RequireRole>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireRole roles={['ADMIN']}>
                <Settings />
              </RequireRole>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequireRole roles={['ADMIN']}>
                <AdminUsersPage />
              </RequireRole>
            }
          />
        </Routes>
      </main>
      <footer style={{
        borderTop: '1px solid var(--border)',
        padding: '12px 20px',
        fontSize: 11,
        color: 'var(--text-muted)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
      }}>
        <span>OmniCivic AI — Municipal Incident Intelligence</span>
        <span>Prototype uses synthetic civic data. Root-cause output is AI-generated hypothesis.</span>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
