import { useEffect, useState, type FormEvent } from 'react';
import { Users, UserPlus, Loader2, AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { api, type AuthUser, type UserRole } from '../lib/api';
import { useCapabilities, friendlyRoleName } from '../context/AuthContext';

const ROLES: UserRole[] = ['CITIZEN', 'FIELD_OFFICER', 'OFFICER', 'ADMIN'];

export default function AdminUsersPage() {
  const caps = useCapabilities();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  // Create form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('OFFICER');
  const [department, setDepartment] = useState('');
  const [ward, setWard] = useState('');
  const [creating, setCreating] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await api.adminListUsers();
      setUsers(res.users || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!caps.can_manage_users) return;
    setError('');
    setMsg('');
    setCreating(true);
    try {
      await api.adminCreateUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        department: department.trim(),
        ward: ward.trim(),
      });
      setMsg(`Created ${friendlyRoleName(role)} account for ${email.trim()}`);
      setName('');
      setEmail('');
      setPassword('');
      setDepartment('');
      setWard('');
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || 'Could not create user.');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    if (!caps.can_manage_users) return;
    setError('');
    setMsg('');
    try {
      await api.adminPatchUser(userId, { role: newRole });
      setMsg('User role updated.');
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || 'Failed to update role.');
    }
  };

  const handleToggleActive = async (userId: string, currentActive: boolean) => {
    if (!caps.can_manage_users) return;
    setError('');
    setMsg('');
    try {
      await api.adminPatchUser(userId, { is_active: !currentActive });
      setMsg(`User ${!currentActive ? 'enabled' : 'disabled'}.`);
      await loadUsers();
    } catch (err: any) {
      setError(err?.message || 'Failed to update user status.');
    }
  };

  return (
    <div style={{ maxWidth: 1020, margin: '20px auto 60px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Users size={22} color="var(--brand)" />
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              User &amp; Role Management
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
              Manage municipal officers, field teams, and role permissions.
            </p>
          </div>
        </div>
        {caps.read_only && (
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 700,
            background: 'rgba(245, 158, 11, 0.14)', color: 'var(--high)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
          }}>
            <Lock size={13} />
            Read-only Demo Admin
          </span>
        )}
      </div>

      {caps.read_only && (
        <div style={{ padding: '12px 14px', borderRadius: 8, background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', color: 'var(--high)', fontSize: 13 }}>
          Demo Admin is read-only. You can inspect all users and roles, but creating or modifying accounts requires a real Admin login.
        </div>
      )}

      {msg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', fontSize: 13 }}>
          <CheckCircle2 size={15} />
          <span>{msg}</span>
        </div>
      )}
      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: 'var(--critical)', fontSize: 13 }}>
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Create Elevated User (enabled for real admins only) */}
      <form onSubmit={handleCreate} className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12, opacity: caps.can_manage_users ? 1 : 0.65 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UserPlus size={16} color="var(--brand)" />
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Create User</h2>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <input
            type="text"
            aria-label="Full name"
            required
            disabled={!caps.can_manage_users}
            placeholder="Full name"
            value={name}
            onChange={e => setName(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
          <input
            type="email"
            aria-label="Email address"
            required
            disabled={!caps.can_manage_users}
            placeholder="Email address"
            value={email}
            onChange={e => setEmail(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
          <input
            type="password"
            aria-label="Password"
            required
            disabled={!caps.can_manage_users}
            placeholder="Password (min 8 chars)"
            value={password}
            onChange={e => setPassword(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
          <select
            aria-label="User role"
            disabled={!caps.can_manage_users}
            value={role}
            onChange={e => setRole(e.target.value as UserRole)}
            style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          >
            {ROLES.map(r => (
              <option key={r} value={r}>{friendlyRoleName(r)}</option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Department"
            disabled={!caps.can_manage_users}
            placeholder="Dept (e.g. WATER, ROADS)"
            value={department}
            onChange={e => setDepartment(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
          <input
            type="text"
            aria-label="Ward"
            disabled={!caps.can_manage_users}
            placeholder="Ward (e.g. Ward 7)"
            value={ward}
            onChange={e => setWard(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 13 }}
          />
        </div>
        <button type="submit" disabled={creating || !caps.can_manage_users} className="btn btn-primary" style={{ width: 'fit-content', minHeight: 40, gap: 6 }}>
          {creating && <Loader2 size={14} className="spin" />}
          <span>{caps.can_manage_users ? 'Create Account' : 'Create Account (Read-only)'}</span>
        </button>
      </form>

      {/* Desktop Table */}
      <div className="card admin-desktop-table" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-muted)' }}>
            <Loader2 size={16} className="spin" />
            <span>Loading users...</span>
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 16px' }}>Name</th>
                <th style={{ padding: '12px 16px' }}>Email</th>
                <th style={{ padding: '12px 16px' }}>Dept / Ward</th>
                <th style={{ padding: '12px 16px' }}>Role</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const active = u.is_active !== false;
                return (
                  <tr key={u.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-primary)' }}>{u.name}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-secondary)' }}>{u.email}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: 12 }}>
                      {u.department || u.ward ? `${u.department || '—'} · ${u.ward || '—'}` : '—'}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <select
                        value={u.role}
                        disabled={!caps.can_manage_users}
                        onChange={e => handleRoleChange(u.id, e.target.value as UserRole)}
                        aria-label={`Role for ${u.email}`}
                        style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-primary)', color: 'var(--text-primary)', fontSize: 12 }}
                      >
                        {ROLES.map(r => (
                          <option key={r} value={r}>{friendlyRoleName(r)}</option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4,
                        background: active ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                        color: active ? 'var(--success)' : 'var(--critical)',
                      }}>
                        {active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <button
                        type="button"
                        disabled={!caps.can_manage_users}
                        className="btn btn-secondary"
                        onClick={() => handleToggleActive(u.id, active)}
                        style={{ fontSize: 12, padding: '4px 10px' }}
                      >
                        {active ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Mobile Stacked Cards (<= 768px) */}
      <div className="admin-mobile-cards" style={{ display: 'none', flexDirection: 'column', gap: 10 }}>
        {users.map(u => {
          const active = u.is_active !== false;
          return (
            <div key={u.id} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>{u.name}</strong>
                <span style={{
                  fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4,
                  background: active ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                  color: active ? 'var(--success)' : 'var(--critical)',
                }}>
                  {active ? 'Active' : 'Disabled'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', wordBreak: 'break-all' }}>{u.email}</div>
              {(u.department || u.ward) && (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{u.department} · {u.ward}</div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--brand)' }}>{friendlyRoleName(u.role)}</span>
                {caps.can_manage_users && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleToggleActive(u.id, active)}
                    style={{ fontSize: 12, padding: '4px 10px' }}
                  >
                    {active ? 'Disable' : 'Enable'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
