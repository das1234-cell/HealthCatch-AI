import { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldCheck, Lock, KeyRound, Mail, RefreshCw, Search,
  RotateCcw, UserCheck, Ban, Clock, Trash2, LogOut, Sun, Moon,
  ArrowLeft, Download, Copy, Eye, EyeOff, Plus, Users
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, provider, ensureFirebaseInitialized } from '../firebase';
import { BrandMark, Card, GoogleIcon, InputField, SectionHeader, UserAvatar } from './ui';
import {
  unlockAdminConsole,
  fetchAdminAccounts,
  runAdminAccountAction,
  purgeExpiredAdminAccounts,
  fetchAdminRoster,
  addAdminEmails,
  removeAdminEmail,
} from '../utils/api';
import { downloadTextFile } from '../utils/storage';
import { toast } from '../utils/toast';

const actionBtnStyle = {
  height: 36,
  padding: '0 12px',
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--bg-raised)',
  color: 'var(--text-primary)',
  fontSize: 12,
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  transition: 'background-color 140ms var(--ease-out), border-color 140ms var(--ease-out)',
};

function formatDateShort(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toISOString().split('T')[0];
}

function formatDurationClock(totalSec) {
  const s = Math.max(0, totalSec);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function escapeCsvCell(val) {
  const raw = String(val ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function statusMeta(status) {
  if (status === 'active') return { label: 'Active', color: 'var(--positive)' };
  if (status === 'pending_deletion') return { label: 'Cooldown', color: 'var(--accent)' };
  if (status === 'suspended') return { label: 'Suspended', color: '#e5a93c' };
  return { label: 'Purged', color: 'var(--negative)' };
}

export default function AdminConsole({ isDarkMode, setIsDarkMode }) {
  const [firebaseReady, setFirebaseReady] = useState(() => Boolean(auth));
  const [firebaseUser, setFirebaseUser] = useState(() => auth?.currentUser || null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [passkey, setPasskey] = useState('');
  const [showPasskey, setShowPasskey] = useState(false);
  const [adminToken, setAdminToken] = useState('');
  const [sessionExpiresAt, setSessionExpiresAt] = useState(0);
  const [remainingSessionSec, setRemainingSessionSec] = useState(0);
  const [gateError, setGateError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const [accounts, setAccounts] = useState([]);
  const [counts, setCounts] = useState({
    total: 0,
    active: 0,
    pending_deletion: 0,
    suspended: 0,
    purged: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('updated');
  const [selectedUid, setSelectedUid] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [confirmPurgeUid, setConfirmPurgeUid] = useState('');
  const [busyUid, setBusyUid] = useState('');
  const [auditLog, setAuditLog] = useState([]);
  const [adminRoster, setAdminRoster] = useState([]);
  const [adminSchemaReady, setAdminSchemaReady] = useState(true);
  const [newAdminEmails, setNewAdminEmails] = useState('');
  const [newAdminNote, setNewAdminNote] = useState('');
  const [adminRosterError, setAdminRosterError] = useState('');
  const [isUpdatingAdmins, setIsUpdatingAdmins] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsub = () => {};
    ensureFirebaseInitialized().then(() => {
      if (cancelled) return;
      setFirebaseReady(Boolean(auth));
      if (!auth) return;
      setFirebaseUser(auth.currentUser || null);
      unsub = onAuthStateChanged(auth, (user) => {
        setFirebaseUser(user || null);
        if (!user) {
          setAdminToken('');
          setSessionExpiresAt(0);
          setAccounts([]);
          setAdminRoster([]);
        }
      });
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!adminToken || !sessionExpiresAt) return undefined;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.floor((sessionExpiresAt - Date.now()) / 1000));
      setRemainingSessionSec(left);
      if (left <= 0) {
        setAdminToken('');
        setSessionExpiresAt(0);
        setAccounts([]);
        setAdminRoster([]);
        toast('Admin session expired — re-enter passkey to continue');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [adminToken, sessionExpiresAt]);

  const loadAccounts = useCallback(async (userObj, token) => {
    if (!userObj || !token) return;
    setIsBusy(true);
    setGateError('');
    try {
      const idToken = await userObj.getIdToken();
      const [data, rosterRes] = await Promise.all([
        fetchAdminAccounts(idToken, token),
        fetchAdminRoster(idToken, token).catch(() => null),
      ]);
      const list = data.accounts || [];
      setAccounts(list);
      if (rosterRes) {
        setAdminRoster(rosterRes.admins || []);
        setAdminSchemaReady(rosterRes.schema_ready !== false);
      }
      setCounts(
        data.counts || {
          total: list.length,
          active: 0,
          pending_deletion: 0,
          suspended: 0,
          purged: 0,
        }
      );
      setSelectedUid((prev) => {
        if (prev && list.some((a) => a.uid === prev)) return prev;
        return list[0]?.uid || '';
      });
      if (data.auto_purged_now > 0) {
        toast(`Automatically purged ${data.auto_purged_now} expired account(s)`);
      }
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        setAdminToken('');
        setSessionExpiresAt(0);
        setAccounts([]);
      }
      setGateError(err.message || 'Could not load accounts.');
    } finally {
      setIsBusy(false);
    }
  }, []);

  const handleAdminEmailSignIn = async (e) => {
    e.preventDefault();
    if (!auth) {
      setGateError(
        'Firebase Auth is not configured on the server (add FIREBASE_WEB_API_KEY and Firebase Web SDK keys in backend/.env and restart FastAPI).'
      );
      return;
    }
    if (!emailInput.trim() || !passwordInput) {
      setGateError('Enter both your Firebase admin email and password.');
      return;
    }
    setGateError('');
    setIsBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, emailInput.trim(), passwordInput);
      setFirebaseUser(cred.user);
      setPasswordInput('');
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setGateError(
          'Incorrect Firebase email or password. Step 1 uses your Firebase account password (server ADMIN_PASSKEY is checked on Step 2), or sign in with Google if your admin account uses Google.'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setGateError('Email/Password sign-in is disabled in Firebase Console -> Authentication -> Sign-in method.');
      } else {
        setGateError(err.message?.replace('Firebase: ', '') || 'Sign-in failed.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleAdminGoogleSignIn = async () => {
    if (!auth || !provider) {
      setGateError('Firebase Auth is not configured on the server (add Firebase Web SDK keys in backend/.env and restart FastAPI).');
      return;
    }
    setGateError('');
    setIsBusy(true);
    try {
      const cred = await signInWithPopup(auth, provider);
      setFirebaseUser(cred.user);
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        if (err?.code === 'auth/unauthorized-domain') {
          setGateError(`Domain "${host}" is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.`);
        } else {
          setGateError(err.message?.replace('Firebase: ', '') || 'Google sign-in failed.');
        }
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    if (!firebaseUser) {
      setGateError('Sign in with an authorized admin account first.');
      return;
    }
    if (!passkey.trim()) {
      setGateError('Enter the server admin passkey.');
      return;
    }
    setGateError('');
    setIsBusy(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await unlockAdminConsole(idToken, passkey);
      const ttl = res.expires_in_seconds || 1800;
      setAdminToken(res.admin_token);
      setSessionExpiresAt(Date.now() + ttl * 1000);
      setRemainingSessionSec(ttl);
      setPasskey('');
      await loadAccounts(firebaseUser, res.admin_token);
      toast('Admin ledger unlocked');
    } catch (err) {
      setGateError(err.message || 'Access denied.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAccountAction = async (targetAccount, action) => {
    if (!firebaseUser || !adminToken || !targetAccount?.uid) return;
    setBusyUid(targetAccount.uid);
    try {
      const idToken = await firebaseUser.getIdToken();
      await runAdminAccountAction(idToken, adminToken, targetAccount.uid, action, actionReason.trim());
      setConfirmPurgeUid('');
      setActionReason('');
      setAuditLog((prev) => [
        {
          id: `${Date.now()}`,
          time: new Date().toLocaleTimeString([], { hour12: false }),
          action: action.replace('_', ' '),
          target: targetAccount.email || targetAccount.uid,
        },
        ...prev.slice(0, 14),
      ]);
      await loadAccounts(firebaseUser, adminToken);
      toast(`Updated ${targetAccount.full_name || targetAccount.email}`);
    } catch (err) {
      toast(err.message || 'Action failed', 'error');
    } finally {
      setBusyUid('');
    }
  };

  const handlePurgeExpiredNow = async () => {
    if (!firebaseUser || !adminToken) return;
    setIsBusy(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await purgeExpiredAdminAccounts(idToken, adminToken);
      setAuditLog((prev) => [
        {
          id: `${Date.now()}`,
          time: new Date().toLocaleTimeString([], { hour12: false }),
          action: `sweep (${res.purged_count || 0})`,
          target: 'Expired cooldown accounts',
        },
        ...prev.slice(0, 14),
      ]);
      await loadAccounts(firebaseUser, adminToken);
      toast(`Swept ${res.purged_count || 0} expired account(s)`);
    } catch (err) {
      setGateError(err.message || 'Sweep failed');
      toast(err.message || 'Sweep failed', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddAdminEmails = async (e) => {
    e.preventDefault();
    if (!firebaseUser || !adminToken) return;
    if (!newAdminEmails.trim()) {
      setAdminRosterError('Enter one or more comma-separated email addresses.');
      return;
    }
    setAdminRosterError('');
    setIsUpdatingAdmins(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await addAdminEmails(idToken, adminToken, newAdminEmails.trim(), newAdminNote.trim());
      setAdminRoster(res.admins || []);
      setAdminSchemaReady(res.schema_ready !== false);
      setNewAdminEmails('');
      setNewAdminNote('');
      const addedList = res.added || [];
      const alreadyList = res.already_present || [];
      if (addedList.length > 0) {
        setAuditLog((prev) => [
          {
            id: `${Date.now()}`,
            time: new Date().toLocaleTimeString([], { hour12: false }),
            action: `added admin (${addedList.length})`,
            target: addedList.join(', '),
          },
          ...prev.slice(0, 14),
        ]);
        toast(`Added ${addedList.length} admin email${addedList.length === 1 ? '' : 's'}`);
      } else if (alreadyList.length > 0) {
        toast('All entered email(s) are already authorized admins');
      }
    } catch (err) {
      setAdminRosterError(err.message || 'Could not add admin email(s).');
    } finally {
      setIsUpdatingAdmins(false);
    }
  };

  const handleRemoveAdmin = async (targetEmail) => {
    if (!firebaseUser || !adminToken || !targetEmail) return;
    setAdminRosterError('');
    setIsUpdatingAdmins(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await removeAdminEmail(idToken, adminToken, targetEmail);
      setAdminRoster(res.admins || []);
      setAuditLog((prev) => [
        {
          id: `${Date.now()}`,
          time: new Date().toLocaleTimeString([], { hour12: false }),
          action: 'removed admin',
          target: targetEmail,
        },
        ...prev.slice(0, 14),
      ]);
      toast(`Removed ${targetEmail} from admins`);
    } catch (err) {
      setAdminRosterError(err.message || 'Could not remove admin.');
    } finally {
      setIsUpdatingAdmins(false);
    }
  };

  const handleLockAndSignOut = async () => {
    setAdminToken('');
    setSessionExpiresAt(0);
    setAccounts([]);
    setPasskey('');
    if (auth) {
      try {
        await signOut(auth);
      } catch {
        // ignore sign out error
      }
    }
  };

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = accounts.filter((acc) => {
      const statusOk = statusFilter === 'all' || acc.status === statusFilter;
      if (!statusOk) return false;
      if (!q) return true;
      return (
        (acc.email || '').toLowerCase().includes(q) ||
        (acc.full_name || '').toLowerCase().includes(q) ||
        (acc.uid || '').toLowerCase().includes(q) ||
        (acc.phone || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'purge') {
      return [...list].sort((a, b) => {
        if (a.status === 'pending_deletion' && b.status !== 'pending_deletion') return -1;
        if (b.status === 'pending_deletion' && a.status !== 'pending_deletion') return 1;
        return (a.days_remaining || 999) - (b.days_remaining || 999);
      });
    }
    if (sortBy === 'alpha') {
      return [...list].sort((a, b) =>
        (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '')
      );
    }
    return list;
  }, [accounts, statusFilter, searchQuery, sortBy]);

  const selectedAccount = useMemo(
    () => filteredAccounts.find((a) => a.uid === selectedUid) || filteredAccounts[0] || null,
    [filteredAccounts, selectedUid]
  );

  const verifiedCount = useMemo(
    () => accounts.filter((a) => a.verified && a.status !== 'purged').length,
    [accounts]
  );

  const handleExportCsv = () => {
    const headers = [
      'uid', 'email', 'full_name', 'phone', 'dob', 'age', 'gender', 'blood_group',
      'auth_provider', 'verified', 'verified_method', 'status',
      'scheduled_purge_at', 'days_remaining', 'deletion_reason', 'last_seen_at',
    ];
    const rows = filteredAccounts.map((acc) =>
      headers.map((h) => escapeCsvCell(acc[h])).join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    downloadTextFile(`healthcatch-accounts-${new Date().toISOString().split('T')[0]}.csv`, csv, 'text/csv;charset=utf-8');
    toast(`Exported ${filteredAccounts.length} account(s)`);
  };

  const totalBarDenom = Math.max(1, counts.total);

  if (!adminToken) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--bg-page)',
          color: 'var(--text-primary)',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
        }}
      >
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          style={{
            width: '100%',
            maxWidth: 432,
            background: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
            borderRadius: 16,
            padding: 32,
            boxShadow: isDarkMode ? 'inset 0 1px 0 rgba(255,255,255,0.08)' : 'var(--shadow-float)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <BrandMark size={28} />
              <span style={{ fontSize: 15, fontWeight: 600 }}>HealthCatch Ops</span>
            </div>
            <button
              type="button"
              onClick={() => setIsDarkMode(!isDarkMode)}
              aria-label="Toggle theme"
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-raised)',
                color: 'var(--text-secondary)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
            >
              {isDarkMode ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              gap: 8,
              marginBottom: 16,
            }}
          >
            {[
              { step: '1', label: 'Identity check', active: !firebaseUser, done: Boolean(firebaseUser) },
              { step: '2', label: 'Server passkey', active: Boolean(firebaseUser), done: false },
            ].map((item) => (
              <div
                key={item.step}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: item.active ? 'var(--bg-raised)' : 'var(--bg-page)',
                  border: `1px solid ${item.active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span
                  className="mono"
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 6,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 11,
                    background: item.done ? 'var(--positive)' : item.active ? 'var(--accent)' : 'var(--bg-raised)',
                    color: item.done || item.active ? '#ffffff' : 'var(--text-muted)',
                  }}
                >
                  {item.step}
                </span>
                <span style={{ fontSize: 12, color: item.active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                  {item.label}
                </span>
              </div>
            ))}
          </div>

          <h1 style={{ fontSize: 22, fontWeight: 500, margin: '0 0 6px' }}>Restricted account console</h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 20px', lineHeight: 1.5 }}>
            Protected by server email allowlist verification, passkey check, and IP brute-force lockout.
          </p>

          {(!firebaseReady || !auth) && (
            <div
              style={{
                background: 'var(--warning-soft)',
                border: '1px solid var(--warning)',
                color: 'var(--text-primary)',
                padding: '12px 12px',
                borderRadius: 8,
                marginBottom: 16,
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              <strong>Backend Firebase config required:</strong> Ensure Firebase Web config keys (
              <span className="mono">FIREBASE_WEB_API_KEY</span>, <span className="mono">FIREBASE_AUTH_DOMAIN</span>,{' '}
              <span className="mono">FIREBASE_PROJECT_ID</span>, etc.) are configured in{' '}
              <span className="mono">backend/.env</span> and the backend API is running so Step 1 can verify your admin identity.
            </div>
          )}

          {gateError && (
            <div
              style={{
                background: 'var(--negative-soft)',
                border: '1px solid var(--negative)',
                color: 'var(--negative)',
                padding: '10px 12px',
                borderRadius: 8,
                marginBottom: 16,
                fontSize: 13,
              }}
            >
              {gateError}
            </div>
          )}

          {!firebaseUser ? (
            <>
              <form onSubmit={handleAdminEmailSignIn}>
                <InputField
                  icon={<Mail size={16} strokeWidth={1.5} />}
                  type="email"
                  placeholder="Admin email address"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                />
                <InputField
                  icon={<Lock size={16} strokeWidth={1.5} />}
                  type="password"
                  placeholder="Password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  disabled={isBusy}
                  style={{
                    width: '100%',
                    height: 40,
                    borderRadius: 8,
                    border: 'none',
                    background: 'var(--accent)',
                    color: 'var(--accent-fg)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {isBusy ? 'Signing in...' : 'Continue with email'}
                </button>
              </form>

              <div style={{ display: 'flex', alignItems: 'center', margin: '16px 0', gap: 12 }}>
                <div style={{ flex: 1, height: 1, background: 'var(--border-hairline)' }} />
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>or</span>
                <div style={{ flex: 1, height: 1, background: 'var(--border-hairline)' }} />
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleAdminGoogleSignIn}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-page)',
                  color: 'var(--text-primary)',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <GoogleIcon size={16} />
                <span>Sign in with Google</span>
              </button>
            </>
          ) : (
            <form onSubmit={handleUnlockSubmit}>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--bg-raised)',
                  border: '1px solid var(--border-hairline)',
                  marginBottom: 16,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>Signed in as</p>
                  <p className="mono" style={{ fontSize: 12, margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {firebaseUser.email}
                  </p>
                </div>
                <button type="button" onClick={handleLockAndSignOut} style={{ ...actionBtnStyle, height: 28, padding: '0 10px' }}>
                  Switch
                </button>
              </div>

              <div style={{ position: 'relative', marginBottom: 12 }}>
                <KeyRound
                  size={16}
                  strokeWidth={1.5}
                  style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                />
                <input
                  type={showPasskey ? 'text' : 'password'}
                  placeholder="Server admin passkey"
                  value={passkey}
                  onChange={(e) => setPasskey(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    height: 40,
                    background: 'var(--input-bg)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 8,
                    color: 'var(--text-primary)',
                    padding: '0 38px 0 38px',
                    fontSize: 13,
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPasskey(!showPasskey)}
                  aria-label={showPasskey ? 'Hide passkey' : 'Show passkey'}
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: 4,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  {showPasskey ? <EyeOff size={15} strokeWidth={1.5} /> : <Eye size={15} strokeWidth={1.5} />}
                </button>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 8,
                  border: 'none',
                  background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                  color: isDarkMode ? '#151817' : '#ffffff',
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: isBusy ? 'wait' : 'pointer',
                }}
              >
                {isBusy ? 'Verifying...' : 'Unlock account ledger'}
              </button>
            </form>
          )}

          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-hairline)', textAlign: 'center' }}>
            <a
              href="/"
              style={{
                color: 'var(--text-secondary)',
                fontSize: 12,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <ArrowLeft size={13} strokeWidth={1.5} />
              <span>Return to public site</span>
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-page)', color: 'var(--text-primary)' }}>
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          height: 64,
          borderBottom: '1px solid var(--border-hairline)',
          background: 'var(--bg-deep)',
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BrandMark size={26} />
          <span style={{ fontSize: 15, fontWeight: 600 }}>HealthCatch Ops</span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--positive)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--positive)' }} />
            Supabase live
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className="mono tabular hc-hide-mobile"
            title="Session auto-lock countdown"
            style={{
              height: 32,
              padding: '0 10px',
              borderRadius: 8,
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-card)',
              color: remainingSessionSec < 180 ? 'var(--negative)' : 'var(--text-secondary)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Clock size={13} strokeWidth={1.5} />
            {formatDurationClock(remainingSessionSec)}
          </span>
          <span className="mono hc-hide-mobile" style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '0 4px' }}>
            {firebaseUser?.email}
          </span>
          <button
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            aria-label="Toggle theme"
            style={{ ...actionBtnStyle, width: 32, height: 32, padding: 0 }}
          >
            {isDarkMode ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
          </button>
          <button type="button" onClick={() => setAdminToken('')} style={{ ...actionBtnStyle, height: 32 }}>
            <Lock size={14} strokeWidth={1.5} />
            <span>Lock</span>
          </button>
          <button type="button" onClick={handleLockAndSignOut} style={{ ...actionBtnStyle, height: 32 }}>
            <LogOut size={14} strokeWidth={1.5} />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1320, margin: '0 auto', padding: '24px 24px 64px' }}>
        <SectionHeader
          label="Account governance"
          title="Member accounts & deletion queue"
          subtitle="Audit member profiles, verification states, suspended sessions, and 14-day deletion cooldowns"
          action={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={handleExportCsv} style={actionBtnStyle}>
                <Download size={14} strokeWidth={1.5} />
                <span>Export CSV</span>
              </button>
              <button type="button" disabled={isBusy} onClick={() => loadAccounts(firebaseUser, adminToken)} style={actionBtnStyle}>
                <RefreshCw size={14} strokeWidth={1.5} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handlePurgeExpiredNow}
                style={{ ...actionBtnStyle, color: 'var(--negative)', borderColor: 'var(--negative)' }}
              >
                <Trash2 size={14} strokeWidth={1.5} />
                <span>Sweep expired (14d+)</span>
              </button>
            </div>
          }
        />

        {/* 4 Compact Stat Cards (Numbers only, equal height) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 16,
            marginBottom: 16,
          }}
        >
          {[
            { label: 'Total accounts', val: counts.total, meta: `${verifiedCount} verified`, tone: 'var(--text-primary)' },
            { label: 'Active', val: counts.active, meta: `${Math.round((counts.active / totalBarDenom) * 100)}% of ledger`, tone: 'var(--positive)' },
            { label: '14-day cooldown', val: counts.pending_deletion, meta: 'Recoverable window', tone: 'var(--accent)' },
            { label: 'Suspended & purged', val: counts.suspended + counts.purged, meta: `${counts.suspended} suspended · ${counts.purged} purged`, tone: 'var(--negative)' },
          ].map((stat) => (
            <Card key={stat.label} style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{stat.label}</span>
              <div>
                <p className="tabular" style={{ fontSize: 28, fontWeight: 500, margin: 0, lineHeight: 1, color: stat.tone }}>
                  {stat.val}
                </p>
                <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 0 0' }}>
                  {stat.meta}
                </p>
              </div>
            </Card>
          ))}
        </div>

        {/* Quiet Segmented Lifecycle Bar */}
        <Card style={{ padding: 16, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Lifecycle distribution</span>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12 }}>
              {[
                { label: 'Active', count: counts.active, color: 'var(--positive)' },
                { label: 'Cooldown', count: counts.pending_deletion, color: 'var(--accent)' },
                { label: 'Suspended', count: counts.suspended, color: '#e5a93c' },
                { label: 'Purged', count: counts.purged, color: 'var(--negative)' },
              ].map((seg) => (
                <span key={seg.label} className="mono" style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: seg.color }} />
                  {seg.label} {seg.count}
                </span>
              ))}
            </div>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: 'var(--bg-raised)', overflow: 'hidden', display: 'flex' }}>
            {[
              { count: counts.active, color: 'var(--positive)' },
              { count: counts.pending_deletion, color: 'var(--accent)' },
              { count: counts.suspended, color: '#e5a93c' },
              { count: counts.purged, color: 'var(--negative)' },
            ].map((seg, i) => (
              <div
                key={i}
                style={{
                  width: `${(seg.count / totalBarDenom) * 100}%`,
                  background: seg.color,
                  transition: 'width 240ms var(--ease-out)',
                }}
              />
            ))}
          </div>
        </Card>

        {/* Filter & Search Bar */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
            <Search size={15} strokeWidth={1.5} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Search name, email, phone, or UID"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                height: 36,
                borderRadius: 8,
                border: '1px solid var(--border-strong)',
                background: 'var(--input-bg)',
                color: 'var(--text-primary)',
                padding: '0 12px 0 36px',
                fontSize: 13,
              }}
            />
          </div>

          <select
            aria-label="Sort accounts"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{
              height: 36,
              borderRadius: 8,
              border: '1px solid var(--border-strong)',
              background: 'var(--input-bg)',
              color: 'var(--text-primary)',
              padding: '0 12px',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <option value="updated">Sort: Recently active</option>
            <option value="purge">Sort: Soonest purge</option>
            <option value="alpha">Sort: Name / Email</option>
          </select>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'pending_deletion', label: '14d cooldown' },
              { id: 'suspended', label: 'Suspended' },
              { id: 'purged', label: 'Purged' },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  style={{
                    height: 36,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                    background: active ? 'var(--accent)' : 'var(--bg-card)',
                    color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Asymmetric Master-Detail Workspace: Account Ledger + Inspector */}
        <div className="hc-two-col-asymmetric">
          {/* Left: Structured Account Ledger */}
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-hairline)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 500 }}>Account ledger</span>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {filteredAccounts.length} shown
              </span>
            </div>

            {filteredAccounts.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
                {isBusy ? 'Loading accounts from Supabase...' : 'No accounts match the active filter.'}
              </div>
            ) : (
              <div>
                {filteredAccounts.map((acc) => {
                  const selected = selectedAccount?.uid === acc.uid;
                  const meta = statusMeta(acc.status);
                  return (
                    <button
                      key={acc.uid}
                      type="button"
                      onClick={() => {
                        setSelectedUid(acc.uid);
                        setConfirmPurgeUid('');
                      }}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '12px 16px',
                        border: 'none',
                        borderBottom: '1px solid var(--border-hairline)',
                        background: selected ? 'var(--bg-raised)' : 'transparent',
                        boxShadow: selected && isDarkMode ? 'inset 0 1px 0 rgba(255,255,255,0.08)' : 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        color: 'var(--text-primary)',
                        transition: 'background-color 140ms var(--ease-out)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                        <UserAvatar name={acc.full_name || acc.email} size={34} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {acc.full_name || 'Unnamed member'}
                            </span>
                            <span className="mono" style={{ fontSize: 11, color: acc.verified ? 'var(--positive)' : 'var(--text-muted)' }}>
                              {acc.verified ? 'verified' : 'unverified'}
                            </span>
                          </div>
                          <p className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {acc.email}
                          </p>
                        </div>
                      </div>

                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <span className="mono" style={{ fontSize: 11, color: meta.color, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: meta.color }} />
                          {acc.status === 'pending_deletion' ? `${acc.days_remaining}d left` : meta.label}
                        </span>
                        <p className="mono tabular" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                          {formatDateShort(acc.last_seen_at)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Right: Selected Account Inspector + Authorized Admins + Session Audit Log */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Card style={{ padding: 20 }}>
              {selectedAccount ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                    <UserAvatar name={selectedAccount.full_name || selectedAccount.email} size={44} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3 style={{ fontSize: 16, fontWeight: 500, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {selectedAccount.full_name || 'Unnamed member'}
                      </h3>
                      <p className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {selectedAccount.email}
                      </p>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 12,
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--bg-page)',
                      border: '1px solid var(--border-hairline)',
                      marginBottom: 16,
                      fontSize: 12,
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>Phone</span>
                      <span className="mono">{selectedAccount.phone || '—'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>DOB / Age / Gender</span>
                      <span className="mono">{selectedAccount.dob || '—'} · {selectedAccount.age || '—'} · {selectedAccount.gender || '—'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>Blood group</span>
                      <span className="mono">{selectedAccount.blood_group || '—'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>Provider</span>
                      <span className="mono">{selectedAccount.auth_provider || 'password'}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>Verification</span>
                      <span className="mono" style={{ color: selectedAccount.verified ? 'var(--positive)' : 'var(--text-secondary)' }}>
                        {selectedAccount.verified ? (selectedAccount.verified_method || 'verified') : 'pending'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>Created</span>
                      <span className="mono tabular">{formatDateShort(selectedAccount.created_at)}</span>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: 11 }}>Purge date</span>
                      <span className="mono tabular" style={{ color: selectedAccount.scheduled_purge_at ? 'var(--accent)' : 'var(--text-muted)' }}>
                        {selectedAccount.scheduled_purge_at ? `${formatDateShort(selectedAccount.scheduled_purge_at)} (${selectedAccount.days_remaining}d)` : '—'}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 16 }}>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      UID: {selectedAccount.uid}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(selectedAccount.uid);
                        toast('Copied UID');
                      }}
                      style={{ ...actionBtnStyle, height: 28, padding: '0 8px', flexShrink: 0 }}
                    >
                      <Copy size={12} strokeWidth={1.5} />
                      <span>Copy</span>
                    </button>
                  </div>

                  {selectedAccount.deletion_reason && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 8,
                        background: 'var(--bg-raised)',
                        border: '1px solid var(--border-hairline)',
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        marginBottom: 16,
                      }}
                    >
                      <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>Note: </span>
                      {selectedAccount.deletion_reason}
                    </div>
                  )}

                  {selectedAccount.status !== 'purged' && (
                    <>
                      <div style={{ marginBottom: 12 }}>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                          Action audit note (optional)
                        </label>
                        <input
                          type="text"
                          placeholder="Reason for suspend, deletion, or purge"
                          value={actionReason}
                          onChange={(e) => setActionReason(e.target.value)}
                          style={{
                            width: '100%',
                            height: 36,
                            borderRadius: 8,
                            border: '1px solid var(--border-strong)',
                            background: 'var(--input-bg)',
                            color: 'var(--text-primary)',
                            padding: '0 12px',
                            fontSize: 12,
                          }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        {!selectedAccount.verified && (
                          <button
                            type="button"
                            disabled={busyUid === selectedAccount.uid}
                            onClick={() => handleAccountAction(selectedAccount, 'verify')}
                            style={actionBtnStyle}
                          >
                            <UserCheck size={14} strokeWidth={1.5} />
                            <span>Mark verified</span>
                          </button>
                        )}
                        {(selectedAccount.status === 'pending_deletion' || selectedAccount.status === 'suspended') && (
                          <button
                            type="button"
                            disabled={busyUid === selectedAccount.uid}
                            onClick={() => handleAccountAction(selectedAccount, 'restore')}
                            style={{ ...actionBtnStyle, borderColor: 'var(--positive)', color: 'var(--positive)' }}
                          >
                            <RotateCcw size={14} strokeWidth={1.5} />
                            <span>Restore</span>
                          </button>
                        )}
                        {selectedAccount.status === 'active' && (
                          <>
                            <button
                              type="button"
                              disabled={busyUid === selectedAccount.uid}
                              onClick={() => handleAccountAction(selectedAccount, 'suspend')}
                              style={actionBtnStyle}
                            >
                              <Ban size={14} strokeWidth={1.5} />
                              <span>Suspend</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyUid === selectedAccount.uid}
                              onClick={() => handleAccountAction(selectedAccount, 'schedule_delete')}
                              style={actionBtnStyle}
                            >
                              <Clock size={14} strokeWidth={1.5} />
                              <span>14d cooldown</span>
                            </button>
                          </>
                        )}
                      </div>

                      <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-hairline)', display: 'flex', gap: 8 }}>
                        {confirmPurgeUid !== selectedAccount.uid ? (
                          <button
                            type="button"
                            disabled={busyUid === selectedAccount.uid}
                            onClick={() => setConfirmPurgeUid(selectedAccount.uid)}
                            style={{ ...actionBtnStyle, flex: 1, color: 'var(--negative)', borderColor: 'var(--negative)' }}
                          >
                            <Trash2 size={14} strokeWidth={1.5} />
                            <span>Purge account data</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyUid === selectedAccount.uid}
                              onClick={() => handleAccountAction(selectedAccount, 'purge_now')}
                              style={{ ...actionBtnStyle, flex: 1, background: 'var(--negative)', borderColor: 'var(--negative)', color: '#ffffff' }}
                            >
                              <ShieldCheck size={14} strokeWidth={1.5} />
                              <span>Confirm permanent purge</span>
                            </button>
                            <button type="button" onClick={() => setConfirmPurgeUid('')} style={actionBtnStyle}>
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
                  Select an account from the ledger to inspect metadata and lifecycle controls.
                </p>
              )}
            </Card>

            <Card style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={14} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
                  Authorized admins
                </span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {adminRoster.length} active
                </span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 12px', lineHeight: 1.45 }}>
                Added admins sign in with their Firebase account plus the shared server passkey.
              </p>

              {!adminSchemaReady && (
                <div
                  style={{
                    background: 'var(--warning-soft)',
                    border: '1px solid var(--warning)',
                    color: 'var(--warning)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontSize: 11.5,
                    marginBottom: 12,
                  }}
                >
                  Run updated <span className="mono">supabase/schema.sql</span> in Supabase SQL Editor to store extra admin emails.
                </div>
              )}

              {adminRosterError && (
                <div
                  className="hc-enter"
                  style={{
                    background: 'var(--negative-soft)',
                    border: '1px solid var(--negative)',
                    color: 'var(--negative)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    fontSize: 12,
                    marginBottom: 12,
                  }}
                >
                  {adminRosterError}
                </div>
              )}

              <form onSubmit={handleAddAdminEmails} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Add admin email(s), comma-separated"
                    value={newAdminEmails}
                    onChange={(e) => {
                      setNewAdminEmails(e.target.value);
                      if (adminRosterError) setAdminRosterError('');
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 36,
                      borderRadius: 8,
                      border: '1px solid var(--border-strong)',
                      background: 'var(--input-bg)',
                      color: 'var(--text-primary)',
                      padding: '0 10px',
                      fontSize: 12,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isUpdatingAdmins || !newAdminEmails.trim()}
                    style={{
                      ...actionBtnStyle,
                      background: 'var(--accent)',
                      borderColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                      opacity: isUpdatingAdmins || !newAdminEmails.trim() ? 0.65 : 1,
                    }}
                  >
                    <Plus size={14} strokeWidth={1.6} />
                    <span>{isUpdatingAdmins ? 'Saving...' : 'Add'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Role or note (optional)"
                  value={newAdminNote}
                  onChange={(e) => setNewAdminNote(e.target.value)}
                  style={{
                    width: '100%',
                    height: 32,
                    borderRadius: 8,
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--input-bg)',
                    color: 'var(--text-primary)',
                    padding: '0 10px',
                    fontSize: 12,
                  }}
                />
              </form>

              <div className="hc-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                {adminRoster.map((item) => {
                  const isSelf = (firebaseUser?.email || '').toLowerCase() === item.email;
                  return (
                    <div
                      key={item.email}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-raised)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <p
                          className="mono"
                          style={{
                            margin: 0,
                            fontSize: 12,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.email}
                        </p>
                        <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--text-muted)' }}>
                          {item.protected ? 'Primary (.env · protected)' : item.note || (item.added_by ? `Added by ${item.added_by}` : 'Panel admin')}
                        </p>
                      </div>

                      {item.protected ? (
                        <span className="mono" style={{ fontSize: 10.5, color: 'var(--accent)', flexShrink: 0 }}>
                          Protected
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isUpdatingAdmins || isSelf}
                          onClick={() => handleRemoveAdmin(item.email)}
                          aria-label={`Remove ${item.email}`}
                          title={isSelf ? 'Active admin session cannot be removed' : `Remove ${item.email}`}
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 6,
                            border: '1px solid var(--border-strong)',
                            background: 'transparent',
                            color: isSelf ? 'var(--text-muted)' : 'var(--negative)',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: isUpdatingAdmins || isSelf ? 'not-allowed' : 'pointer',
                            opacity: isSelf ? 0.5 : 1,
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={13} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 500 }}>Session audit log</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>Current session</span>
              </div>
              {auditLog.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                  Administrative actions taken in this session appear here.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {auditLog.map((entry) => (
                    <div
                      key={entry.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12,
                        paddingBottom: 6,
                        borderBottom: '1px solid var(--border-hairline)',
                      }}
                    >
                      <span style={{ color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {entry.action} · {entry.target}
                      </span>
                      <span className="mono tabular" style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                        {entry.time}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
