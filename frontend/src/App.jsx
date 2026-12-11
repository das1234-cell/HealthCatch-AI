import { useState, useEffect, lazy, Suspense, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  onAuthStateChanged,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signOut,
} from 'firebase/auth';
import { Loader2, Clock, RotateCcw, LogOut, ShieldAlert } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';
import { auth } from './firebase';
import { BrandMark, ToastHost } from './components/ui';
import LandingPage from './components/LandingPage';
import {
  syncMemberAccount,
  fetchMemberAccountStatus,
  recoverMemberAccount,
} from './utils/api';
import {
  readStoredSignupProfile,
  readPendingSignup,
  readVerificationState,
  saveVerificationState,
  saveUserProfile,
  readPendingEmailLink,
  clearPendingEmailLink,
  readAccountGovernance,
  saveAccountGovernance,
  computeDaysRemaining,
  calculateAgeFromDob,
} from './utils/storage';
import { toast } from './utils/toast';

const DashboardApp = lazy(() => import('./components/DashboardApp'));
const AdminConsole = lazy(() => import('./components/AdminConsole'));

function resolveAdminRoutePath() {
  const raw = typeof import.meta.env.VITE_ADMIN_PATH === 'string'
    ? import.meta.env.VITE_ADMIN_PATH.trim().replace(/^["']|["']$/g, '')
    : '';
  const path = raw || '/__hc-ops-vault';
  return path.startsWith('/') ? path : `/${path}`;
}

const ADMIN_ROUTE_PATH = resolveAdminRoutePath();

function isCurrentRouteAdmin() {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  const normalizedAdmin = ADMIN_ROUTE_PATH.replace(/\/+$/, '');
  return pathname === normalizedAdmin || window.location.hash === `#${normalizedAdmin}`;
}

function isGoogleProviderUser(user) {
  return Boolean(user?.providerData?.some((item) => item.providerId === 'google.com'));
}

function buildMemberSession(user, overrides = {}) {
  const stored = readStoredSignupProfile(user?.uid);
  const pending = readPendingSignup();
  const pendingMatches =
    pending && (!pending.email || !user?.email || pending.email.toLowerCase() === user.email.toLowerCase())
      ? pending
      : null;

  const dob = overrides.dob || stored?.dob || pendingMatches?.dob || '';
  const age =
    overrides.age ??
    stored?.age ??
    pendingMatches?.age ??
    (dob ? calculateAgeFromDob(dob) : null);

  const displayName =
    overrides.displayName ||
    stored?.fullName ||
    pendingMatches?.fullName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Member';

  return {
    uid: user?.uid || overrides.uid,
    displayName,
    email: overrides.email || user?.email || stored?.email || '',
    photoURL: overrides.photoURL || user?.photoURL || stored?.photoURL || '',
    dob,
    age,
    phone: overrides.phone || stored?.phone || pendingMatches?.phone || '',
    gender: overrides.gender || stored?.gender || pendingMatches?.gender || 'unspecified',
    bloodGroup: overrides.bloodGroup || stored?.bloodGroup || pendingMatches?.bloodGroup || '',
    targetSteps: overrides.targetSteps ?? stored?.targetSteps ?? 10000,
    targetWater: overrides.targetWater ?? stored?.targetWater ?? 3.0,
    isGuest: false,
  };
}

function hasCompletePersonalInfo(session) {
  return Boolean(
    (session?.displayName || '').trim() &&
      session?.dob &&
      (session?.phone || '').trim() &&
      (session?.bloodGroup || '').trim()
  );
}

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userSession, setUserSession] = useState(null);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const stored = localStorage.getItem('hc_theme');
      if (stored === 'light') return false;
      if (stored === 'dark') return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [isAuthReady, setIsAuthReady] = useState(() => !auth);
  const [pendingVerification, setPendingVerification] = useState(null);
  const [accountLock, setAccountLock] = useState(null);
  const [isRecoveringAccount, setIsRecoveringAccount] = useState(false);
  const [isAdminView, setIsAdminView] = useState(() => isCurrentRouteAdmin());
  const [emailLinkNeedsEmail, setEmailLinkNeedsEmail] = useState(() => {
    if (!auth || typeof window === 'undefined') return false;
    return isSignInWithEmailLink(auth, window.location.href) && !readPendingEmailLink()?.email;
  });
  const [emailLinkError, setEmailLinkError] = useState('');

  useEffect(() => {
    const syncAdminRoute = () => setIsAdminView(isCurrentRouteAdmin());
    window.addEventListener('popstate', syncAdminRoute);
    window.addEventListener('hashchange', syncAdminRoute);
    return () => {
      window.removeEventListener('popstate', syncAdminRoute);
      window.removeEventListener('hashchange', syncAdminRoute);
    };
  }, []);

  const evaluateGovernanceLock = useCallback((uid, serverState, email, displayName) => {
    const localGov = readAccountGovernance(uid);
    const serverAcc = serverState?.account || null;
    if (serverAcc) {
      saveAccountGovernance(uid, serverAcc);
    }
    const effectiveStatus = serverState?.status || serverAcc?.status || localGov?.status || 'active';
    const effectiveAccount = serverAcc || localGov || null;

    if (effectiveStatus === 'pending_deletion' || effectiveStatus === 'suspended' || effectiveStatus === 'purged') {
      return {
        uid,
        email,
        displayName,
        status: effectiveStatus,
        account: effectiveAccount,
      };
    }
    return null;
  }, []);

  const completeGoogleEmailLink = useCallback(async (emailOverride = '') => {
    if (!auth || !isSignInWithEmailLink(auth, window.location.href)) return false;
    const pendingLink = readPendingEmailLink();
    const targetEmail = (emailOverride || pendingLink?.email || auth.currentUser?.email || '').trim();
    if (!targetEmail) return false;

    try {
      const cred = await signInWithEmailLink(auth, targetEmail, window.location.href);
      const priorProfile = readStoredSignupProfile(cred.user.uid) || (pendingLink?.uid ? readStoredSignupProfile(pendingLink.uid) : null);
      const mergedName = pendingLink?.fullName || priorProfile?.fullName || cred.user.displayName || '';
      const mergedDob = priorProfile?.dob || pendingLink?.dob || '';
      const mergedAge = priorProfile?.age ?? pendingLink?.age ?? (mergedDob ? calculateAgeFromDob(mergedDob) : null);
      const mergedPhone = priorProfile?.phone || pendingLink?.phone || '';
      const mergedGender = priorProfile?.gender || pendingLink?.gender || 'unspecified';
      const mergedBloodGroup = priorProfile?.bloodGroup || pendingLink?.bloodGroup || '';
      saveUserProfile(cred.user.uid, {
        ...(priorProfile || {}),
        fullName: mergedName,
        email: cred.user.email || targetEmail,
        dob: mergedDob,
        age: mergedAge,
        phone: mergedPhone,
        gender: mergedGender,
        bloodGroup: mergedBloodGroup,
        photoURL: cred.user.photoURL || pendingLink?.photoURL || priorProfile?.photoURL,
      });
      saveVerificationState(cred.user.uid, {
        verified: true,
        method: 'google_link',
        email: cred.user.email || targetEmail,
        verifiedAt: Date.now(),
      });
      clearPendingEmailLink();
      window.history.replaceState({}, document.title, window.location.pathname);

      const idToken = await cred.user.getIdToken();
      const synced = await syncMemberAccount(idToken, {
        fullName: mergedName,
        phone: mergedPhone,
        dob: mergedDob,
        age: mergedAge,
        gender: mergedGender,
        bloodGroup: mergedBloodGroup,
        authProvider: 'google',
        verified: true,
        verifiedMethod: 'google_link',
      });

      const lock = evaluateGovernanceLock(
        cred.user.uid,
        synced ? { status: synced.account?.status || 'active', account: synced.account } : null,
        cred.user.email || targetEmail,
        mergedName
      );

      setEmailLinkNeedsEmail(false);
      setEmailLinkError('');

      if (lock) {
        setPendingVerification(null);
        setAccountLock(lock);
        setUserSession(null);
        setIsLoggedIn(false);
        return true;
      }

      const finalName = synced?.account?.full_name || mergedName;
      const finalDob = synced?.account?.dob || mergedDob;
      const finalAge = synced?.account?.age ?? mergedAge ?? (finalDob ? calculateAgeFromDob(finalDob) : null);
      const finalPhone = synced?.account?.phone || mergedPhone;
      const finalGender = synced?.account?.gender || mergedGender;
      const finalBloodGroup = synced?.account?.blood_group || mergedBloodGroup;

      saveUserProfile(cred.user.uid, {
        fullName: finalName,
        dob: finalDob,
        age: finalAge,
        phone: finalPhone,
        gender: finalGender,
        bloodGroup: finalBloodGroup,
      });

      const session = buildMemberSession(cred.user, {
        displayName: finalName,
        dob: finalDob,
        age: finalAge,
        phone: finalPhone,
        gender: finalGender,
        bloodGroup: finalBloodGroup,
        photoURL: cred.user.photoURL || pendingLink?.photoURL || priorProfile?.photoURL,
      });

      if (!hasCompletePersonalInfo(session)) {
        setAccountLock(null);
        setUserSession(null);
        setIsLoggedIn(false);
        setPendingVerification({
          uid: cred.user.uid,
          email: cred.user.email || targetEmail,
          displayName: finalName,
          photoURL: cred.user.photoURL || pendingLink?.photoURL || priorProfile?.photoURL || '',
          dob: finalDob,
          age: finalAge,
          phone: finalPhone,
          gender: finalGender,
          bloodGroup: finalBloodGroup,
          mode: 'google_profile',
          alreadyVerified: true,
        });
        return true;
      }

      setPendingVerification(null);
      setAccountLock(null);
      setUserSession(session);
      setIsLoggedIn(true);
      return true;
    } catch (err) {
      const msg = err?.message?.replace('Firebase: ', '') || 'Verification link is invalid or expired. Request a new link.';
      setEmailLinkError(msg);
      setEmailLinkNeedsEmail(false);
      window.history.replaceState({}, document.title, window.location.pathname);
      return false;
    }
  }, [evaluateGovernanceLock]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDarkMode ? 'dark' : 'light');
  }, [isDarkMode]);

  const handleToggleTheme = (val) => {
    setIsDarkMode(val);
    try {
      localStorage.setItem('hc_theme', val ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!auth) return undefined;

    if (isSignInWithEmailLink(auth, window.location.href)) {
      const pendingLink = readPendingEmailLink();
      if (pendingLink?.email || auth.currentUser?.email) {
        void Promise.resolve().then(() => completeGoogleEmailLink());
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        let serverState;
        try {
          const idToken = await user.getIdToken();
          serverState = await fetchMemberAccountStatus(idToken);
        } catch {
          serverState = null;
        }

        const serverAcc = serverState?.account || null;
        if (serverAcc) {
          saveUserProfile(user.uid, {
            fullName: serverAcc.full_name,
            phone: serverAcc.phone,
            dob: serverAcc.dob,
            age: serverAcc.age,
            gender: serverAcc.gender,
            bloodGroup: serverAcc.blood_group,
            email: serverAcc.email || user.email,
          });
          if (serverAcc.verified && !readVerificationState(user.uid)?.verified) {
            saveVerificationState(user.uid, {
              verified: true,
              method: serverAcc.verified_method || 'supabase',
              email: user.email,
              verifiedAt: Date.now(),
            });
          }
        }

        const isGoogle = isGoogleProviderUser(user);
        if (!isGoogle && user.emailVerified && !readVerificationState(user.uid)?.verified) {
          saveVerificationState(user.uid, {
            verified: true,
            method: 'firebase_email',
            email: user.email,
            verifiedAt: Date.now(),
          });
        }

        const memberSummary = buildMemberSession(user);
        const lock = evaluateGovernanceLock(
          user.uid,
          serverState,
          user.email || memberSummary.email,
          memberSummary.displayName
        );
        if (lock) {
          setIsLoggedIn(false);
          setUserSession(null);
          setPendingVerification(null);
          setAccountLock(lock);
          setIsAuthReady(true);
          return;
        }

        setAccountLock(null);
        const verification = readVerificationState(user.uid);
        if (isGoogle && !hasCompletePersonalInfo(memberSummary)) {
          setIsLoggedIn(false);
          setUserSession(null);
          setPendingVerification({
            uid: user.uid,
            email: user.email || memberSummary.email,
            displayName: memberSummary.displayName,
            photoURL: memberSummary.photoURL,
            dob: memberSummary.dob,
            age: memberSummary.age,
            phone: memberSummary.phone,
            gender: memberSummary.gender,
            bloodGroup: memberSummary.bloodGroup,
            mode: 'google_profile',
            alreadyVerified: verification?.verified === true,
          });
        } else if (verification?.verified === true) {
          setPendingVerification(null);
          setUserSession((prev) => buildMemberSession(user, prev?.uid === user.uid ? prev : {}));
          setIsLoggedIn(true);
        } else {
          const mode = isGoogle ? 'google_link' : 'email_otp';
          setIsLoggedIn(false);
          setUserSession(null);
          setPendingVerification({
            uid: user.uid,
            email: user.email || memberSummary.email,
            displayName: memberSummary.displayName,
            photoURL: memberSummary.photoURL,
            dob: memberSummary.dob,
            age: memberSummary.age,
            phone: memberSummary.phone,
            gender: memberSummary.gender,
            bloodGroup: memberSummary.bloodGroup,
            mode,
            alreadyVerified: false,
          });
        }
      } else {
        setAccountLock(null);
        setPendingVerification(null);
        setUserSession((prev) => {
          if (prev?.isGuest) return prev;
          setIsLoggedIn(false);
          return null;
        });
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, [completeGoogleEmailLink, evaluateGovernanceLock]);

  const handleRecoverFromLock = async () => {
    if (!accountLock?.uid) return;
    setIsRecoveringAccount(true);
    try {
      if (auth?.currentUser) {
        const idToken = await auth.currentUser.getIdToken();
        try {
          await recoverMemberAccount(idToken);
        } catch (err) {
          if (err?.status === 410 || err?.status === 403) {
            toast(err.message, 'error');
            setIsRecoveringAccount(false);
            return;
          }
          // Offline fallback when Supabase isn't configured locally
          if (err?.status !== 503) {
            toast(err.message || 'Recovery failed', 'error');
            setIsRecoveringAccount(false);
            return;
          }
        }
      }

      saveAccountGovernance(accountLock.uid, { status: 'active' });
      setAccountLock(null);
      if (auth?.currentUser) {
        const verification = readVerificationState(auth.currentUser.uid);
        if (verification?.verified) {
          setUserSession(buildMemberSession(auth.currentUser));
          setIsLoggedIn(true);
        }
      }
      toast('Account recovered');
    } finally {
      setIsRecoveringAccount(false);
    }
  };

  const handleLockSignOut = async () => {
    setAccountLock(null);
    setPendingVerification(null);
    setIsLoggedIn(false);
    setUserSession(null);
    if (auth) {
      try {
        await signOut(auth);
      } catch {
        // ignore sign out error
      }
    }
  };

  if (isAdminView) {
    return (
      <>
        <Analytics />
        <ToastHost />
        <Suspense
          fallback={
            <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'var(--bg-page)', color: 'var(--accent)' }}>
              <Loader2 size={28} strokeWidth={1.5} className="hc-spin" />
            </div>
          }
        >
          <AdminConsole isDarkMode={isDarkMode} setIsDarkMode={handleToggleTheme} />
        </Suspense>
      </>
    );
  }

  if (accountLock) {
    const isPendingDel = accountLock.status === 'pending_deletion';
    const isSuspended = accountLock.status === 'suspended';
    const daysLeft = accountLock.account?.days_remaining || computeDaysRemaining(accountLock.account?.scheduled_purge_at) || 14;
    const purgeDate = accountLock.account?.scheduled_purge_at
      ? new Date(accountLock.account.scheduled_purge_at).toISOString().split('T')[0]
      : '';

    return (
      <>
        <Analytics />
        <ToastHost />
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
          <div
            style={{
              width: '100%',
              maxWidth: 440,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              borderRadius: 16,
              padding: 32,
              boxShadow: 'var(--shadow-float)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
              <BrandMark size={28} />
              <span style={{ fontSize: 16, fontWeight: 600 }}>HealthCatch AI</span>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 10px',
                borderRadius: 6,
                background: isPendingDel ? 'var(--bg-raised)' : 'var(--negative-soft)',
                color: isPendingDel ? 'var(--accent)' : 'var(--negative)',
                fontSize: 12,
                marginBottom: 16,
              }}
              className="mono"
            >
              {isPendingDel ? <Clock size={14} strokeWidth={1.5} /> : <ShieldAlert size={14} strokeWidth={1.5} />}
              <span>
                {isPendingDel ? '14-day deletion cooldown' : isSuspended ? 'Account suspended' : 'Account purged'}
              </span>
            </div>

            <h2 style={{ fontSize: 22, fontWeight: 500, margin: '0 0 8px' }}>
              {isPendingDel
                ? 'Account scheduled for deletion'
                : isSuspended
                ? 'Workspace access suspended'
                : 'Account permanently purged'}
            </h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 20px', lineHeight: 1.55 }}>
              {isPendingDel
                ? `Signed in as ${accountLock.email}. Dashboard access is locked during the 14-day recovery cooldown. Recover your account before ${purgeDate || 'expiry'} to restore full access.`
                : isSuspended
                ? `Access for ${accountLock.email} has been paused by an administrator.${accountLock.account?.deletion_reason ? ` Reason: ${accountLock.account.deletion_reason}` : ''}`
                : 'The 14-day recovery window for this account elapsed and profile data has been permanently erased.'}
            </p>

            {isPendingDel && (
              <div
                style={{
                  background: 'var(--bg-raised)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 12,
                  padding: 16,
                  marginBottom: 20,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Recovery window left</span>
                <span className="mono tabular" style={{ fontSize: 15, fontWeight: 500, color: 'var(--accent)' }}>
                  {daysLeft} {daysLeft === 1 ? 'day' : 'days'}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {isPendingDel && (
                <button
                  type="button"
                  disabled={isRecoveringAccount}
                  onClick={handleRecoverFromLock}
                  style={{
                    width: '100%',
                    height: 44,
                    borderRadius: 8,
                    border: 'none',
                    background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                    color: isDarkMode ? '#151817' : '#ffffff',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: isRecoveringAccount ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <RotateCcw size={15} strokeWidth={1.5} />
                  <span>{isRecoveringAccount ? 'Restoring account...' : 'Recover my account'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLockSignOut}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <LogOut size={14} strokeWidth={1.5} />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (!isAuthReady) {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-page)',
          color: 'var(--accent)',
        }}
      >
        <Loader2 size={28} strokeWidth={1.5} className="hc-spin" />
      </div>
    );
  }

  return (
    <>
      <Analytics />
      <ToastHost />
      <AnimatePresence mode="wait">
        {!isLoggedIn ? (
          <motion.div
            key="landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <LandingPage
              pendingVerification={pendingVerification}
              emailLinkNeedsEmail={emailLinkNeedsEmail}
              emailLinkError={emailLinkError}
              onConfirmEmailLinkEmail={completeGoogleEmailLink}
              onGoogleProfileCompleted={({ uid, fullName, dob, age, gender, bloodGroup, phone, alreadyVerified }) => {
                if (!uid || !dob || !phone || !bloodGroup) return;
                if (alreadyVerified && auth?.currentUser) {
                  const hydrated = buildMemberSession(auth.currentUser, {
                    displayName: fullName,
                    dob,
                    age,
                    gender,
                    bloodGroup,
                    phone,
                  });
                  setPendingVerification(null);
                  setUserSession(hydrated);
                  setIsLoggedIn(true);
                } else {
                  setPendingVerification((prev) =>
                    prev && prev.uid === uid
                      ? {
                          ...prev,
                          displayName: fullName || prev.displayName,
                          dob,
                          age,
                          gender,
                          bloodGroup,
                          phone,
                          mode: 'google_link',
                          alreadyVerified: false,
                        }
                      : prev
                  );
                }
              }}
              onCancelVerification={async () => {
                clearPendingEmailLink();
                setPendingVerification(null);
                setEmailLinkNeedsEmail(false);
                setEmailLinkError('');
                if (auth) {
                  try {
                    await signOut(auth);
                  } catch {
                    // ignore sign-out error
                  }
                }
              }}
              onLogin={(session) => {
                if (!session?.uid) return;
                const localLock = readAccountGovernance(session.uid);
                if (localLock && localLock.status !== 'active') {
                  setAccountLock({
                    uid: session.uid,
                    email: session.email,
                    displayName: session.displayName,
                    status: localLock.status,
                    account: localLock,
                  });
                  setIsLoggedIn(false);
                  return;
                }
                const verification = readVerificationState(session.uid);
                if (!verification?.verified) return;
                const hydrated = auth?.currentUser
                  ? buildMemberSession(auth.currentUser, session)
                  : session;
                if (isGoogleProviderUser(auth?.currentUser) && !hasCompletePersonalInfo(hydrated)) {
                  setIsLoggedIn(false);
                  setUserSession(null);
                  setPendingVerification({
                    uid: hydrated.uid,
                    email: hydrated.email,
                    displayName: hydrated.displayName,
                    photoURL: hydrated.photoURL,
                    dob: hydrated.dob,
                    age: hydrated.age,
                    phone: hydrated.phone,
                    gender: hydrated.gender,
                    bloodGroup: hydrated.bloodGroup,
                    mode: 'google_profile',
                    alreadyVerified: true,
                  });
                  return;
                }
                setPendingVerification(null);
                setUserSession(hydrated);
                setIsLoggedIn(true);
              }}
              onGuestLogin={() => {
                setPendingVerification(null);
                setUserSession({
                  uid: null,
                  displayName: 'Alex Morgan',
                  email: 'guest@healthcatch.ai',
                  age: 28,
                  phone: '+91 98765 43210',
                  bloodGroup: 'O Positive (O+)',
                  isGuest: true,
                });
                setIsLoggedIn(true);
              }}
              isDarkMode={isDarkMode}
              setIsDarkMode={handleToggleTheme}
            />
          </motion.div>
        ) : (
          <motion.div
            key="workspace"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <Suspense
              fallback={
                <div
                  style={{
                    position: 'fixed',
                    inset: 0,
                    display: 'grid',
                    placeItems: 'center',
                    background: 'var(--bg-page)',
                    color: 'var(--accent)',
                  }}
                >
                  <Loader2 size={28} strokeWidth={1.5} className="hc-spin" />
                </div>
              }
            >
              <DashboardApp
                key={userSession?.uid || (userSession?.isGuest ? 'guest' : 'member')}
                userSession={userSession}
                onUpdateSession={(updates) => {
                  setUserSession((prev) => (prev ? { ...prev, ...updates } : prev));
                }}
                onAccountScheduledForDeletion={(accountData) => {
                  const lockUid = userSession?.uid || auth?.currentUser?.uid;
                  if (lockUid) {
                    saveAccountGovernance(lockUid, accountData);
                  }
                  setIsLoggedIn(false);
                  setUserSession(null);
                  setAccountLock({
                    uid: lockUid,
                    email: accountData?.email || userSession?.email || '',
                    displayName: accountData?.full_name || userSession?.displayName || '',
                    status: accountData?.status || 'pending_deletion',
                    account: accountData,
                  });
                }}
                onLogout={() => {
                  setIsLoggedIn(false);
                  setUserSession(null);
                }}
                isDarkMode={isDarkMode}
                setIsDarkMode={handleToggleTheme}
              />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export default App;
