import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, KeyRound, Trash2, CheckCircle2, AlertCircle, Loader2, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export default function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwMsg, setPwMsg] = useState('');
  const [pwError, setPwError] = useState('');

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [delLoading, setDelLoading] = useState(false);

  if (!user) return null;

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwMsg('');
    if (newPassword.length < 8) {
      setPwError('New password must be at least 8 characters.');
      return;
    }
    setPwLoading(true);
    try {
      await api.authChangePassword({ current_password: currentPassword, new_password: newPassword });
      setPwMsg('Password updated. Please sign in again with your new password.');
      setCurrentPassword('');
      setNewPassword('');
      setTimeout(async () => {
        await logout();
        navigate('/login');
      }, 1500);
    } catch (err: any) {
      setPwError(err?.message || 'Failed to change password.');
    } finally {
      setPwLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDelLoading(true);
    try {
      await api.authDeleteAccount();
      await logout();
      navigate('/', { replace: true });
    } catch (err: any) {
      setPwError(err?.message || 'Could not delete account.');
    } finally {
      setDelLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 680, margin: '24px auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="card" style={{ padding: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44, height: 44, borderRadius: '50%',
            background: 'var(--brand-soft)', color: 'var(--brand)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <User size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>{user.name}</h1>
              <span style={{
                fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                background: 'var(--brand-soft)', color: 'var(--brand)',
                border: '1px solid rgba(37, 99, 235, 0.25)',
              }}>
                {user.role}
              </span>
              {user.is_demo && (
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 4,
                  background: 'rgba(245, 158, 11, 0.14)', color: 'var(--high)',
                }}>
                  DEMO ACCOUNT
                </span>
              )}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{user.email}</div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={async () => { await logout(); navigate('/login'); }}
          style={{ gap: 6, minHeight: 40 }}
        >
          <LogOut size={14} />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Change Password */}
      {!user.is_demo && (
        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={16} color="var(--brand)" />
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Change Password</h2>
          </div>

          {pwMsg && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 8, background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success)', fontSize: 13 }}>
              <CheckCircle2 size={15} />
              <span>{pwMsg}</span>
            </div>
          )}
          {pwError && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: 'var(--critical)', fontSize: 13 }}>
              <AlertCircle size={15} />
              <span>{pwError}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              type="password"
              autoComplete="current-password"
              required
              placeholder="Current password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              style={{
                padding: '10px 12px', borderRadius: 8, minHeight: 44,
                border: '1px solid var(--border)', background: 'var(--bg-primary)',
                color: 'var(--text-primary)', fontSize: 14,
              }}
            />
            <input
              type="password"
              autoComplete="new-password"
              required
              placeholder="New password (min 8 characters)"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              style={{
                padding: '10px 12px', borderRadius: 8, minHeight: 44,
                border: '1px solid var(--border)', background: 'var(--bg-primary)',
                color: 'var(--text-primary)', fontSize: 14,
              }}
            />
            <button type="submit" disabled={pwLoading} className="btn btn-primary" style={{ width: 'fit-content', minHeight: 42, gap: 6 }}>
              {pwLoading && <Loader2 size={14} className="spin" />}
              <span>Update Password</span>
            </button>
          </form>
        </div>
      )}

      {/* Danger Zone: Delete Account */}
      {!user.is_demo && (
        <div className="card" style={{ padding: 24, border: '1px solid rgba(239, 68, 68, 0.25)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: 'var(--critical)' }}>Delete My Account</h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            Deleting your account permanently removes your profile and anonymizes personal details (name and phone) on your submitted complaints while preserving municipal incident records.
          </p>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="btn btn-secondary"
              style={{ width: 'fit-content', color: 'var(--critical)', borderColor: 'rgba(239, 68, 68, 0.35)', gap: 6, minHeight: 42 }}
            >
              <Trash2 size={14} />
              <span>Delete my account</span>
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={delLoading}
                onClick={handleDeleteAccount}
                className="btn btn-primary"
                style={{ background: 'var(--critical)', borderColor: 'var(--critical)', minHeight: 42, gap: 6 }}
              >
                {delLoading ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                <span>Confirm permanent deletion</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn btn-secondary"
                style={{ minHeight: 42 }}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
