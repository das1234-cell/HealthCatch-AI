import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sun, Moon, Menu, X, Mail, Lock, User, Calendar, Phone,
  KeyRound, LogOut, RefreshCw, CheckCircle, ArrowRight,
  Activity, ShieldCheck, MessageSquare, Stethoscope, HeartPulse, Pill, FileText
} from 'lucide-react';
import {
  signInWithPopup,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendSignInLinkToEmail,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { auth, provider } from '../firebase';
import heroDarkUrl from '../assets/hero-dark.webp';
import heroLightUrl from '../assets/hero-light.webp';
import AiAssistantPanel from './AiAssistantPanel';
import { createInitialModeThreads, BLOOD_GROUP_OPTIONS } from '../data/mockData';
import { BrandMark, Card, GoogleIcon, InputField, SectionHeader } from './ui';
import {
  apiUrl,
  checkEmailAuthenticity,
  fetchApiHealth,
  syncMemberAccount,
  fetchMemberAccountStatus,
} from '../utils/api';
import {
  usePersistentState,
  writePendingSignup,
  clearPendingSignup,
  saveUserProfile,
  readStoredSignupProfile,
  readVerificationState,
  saveVerificationState,
  saveAccountGovernance,
  writePendingEmailLink,
  calculateAgeFromDob,
  getLocalDateKey,
} from '../utils/storage';
import { toast } from '../utils/toast';

function formatAuthError(error, fallback = 'Authentication failed.') {
  const code = error?.code || '';
  const msg = error?.message || '';
  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Auth (auth/unauthorized-domain). Add "${host}" under Firebase Console -> Authentication -> Settings -> Authorized domains, or open your main production Vercel domain instead of a preview URL.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'Browser blocked the sign-in popup. Allow popups or open the guest demo.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'This sign-in or email-link method is disabled in Firebase Console -> Authentication -> Sign-in method.';
  }
  return msg ? msg.replace('Firebase: ', '') : fallback;
}

function readCachedOtpToken(uid) {
  if (!uid) return '';
  try {
    const cached = sessionStorage.getItem(`hc_otp_challenge_${uid}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed?.token && parsed.expiresAt > Date.now()) {
        return parsed.token;
      }
    }
  } catch {
    // ignore sessionStorage error
  }
  return '';
}

function PersonalInfoFields({
  fullName,
  setFullName,
  dob,
  setDob,
  gender,
  setGender,
  bloodGroup,
  setBloodGroup,
  phone,
  setPhone,
}) {
  const dobAge = calculateAgeFromDob(dob);
  const selectStyle = {
    width: '100%',
    height: 40,
    background: 'var(--input-bg)',
    border: '1px solid var(--border-strong)',
    borderRadius: 8,
    color: 'var(--text-primary)',
    padding: '0 12px',
    fontSize: 13,
    cursor: 'pointer',
  };

  return (
    <>
      <InputField
        label="Full name"
        icon={<User size={16} strokeWidth={1.5} />}
        type="text"
        placeholder="Full name"
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        required
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <InputField
          label={dobAge !== null ? `Date of birth (${dobAge} yrs)` : 'Date of birth'}
          icon={<Calendar size={16} strokeWidth={1.5} />}
          type="date"
          title="Date of birth"
          aria-label="Date of birth"
          max={getLocalDateKey()}
          value={dob}
          onChange={(e) => setDob(e.target.value)}
          required
        />
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>
            Gender
          </label>
          <select
            aria-label="Gender"
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            style={selectStyle}
          >
            <option value="unspecified">Prefer not to say</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>
            Blood group
          </label>
          <select
            aria-label="Blood group"
            value={bloodGroup}
            onChange={(e) => setBloodGroup(e.target.value)}
            required
            style={selectStyle}
          >
            <option value="">Select blood group</option>
            {BLOOD_GROUP_OPTIONS.map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </select>
        </div>
        <InputField
          label="Phone number"
          icon={<Phone size={16} strokeWidth={1.5} />}
          type="tel"
          placeholder="e.g. +91 98765 43210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />
      </div>
    </>
  );
}

export default function LandingPage({
  onLogin,
  onGuestLogin,
  isDarkMode,
  setIsDarkMode,
  pendingVerification,
  initialAuthFocus,
  emailLinkNeedsEmail,
  emailLinkError,
  onConfirmEmailLinkEmail,
  onGoogleProfileCompleted,
  onCancelVerification,
}) {
  const [authView, setAuthView] = useState(() => initialAuthFocus?.view || 'login'); // 'login' | 'signup' | 'reset' | 'verify-otp' | 'verify-firebase-email' | 'verify-google-profile' | 'verify-google-link' | 'confirm-email-link'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [heroChatThreads, setHeroChatThreads] = usePersistentState(
    'hc_landing_chat_by_mode',
    createInitialModeThreads
  );
  const [heroChatMode, setHeroChatMode] = useState('general');
  const [apiHealth, setApiHealth] = useState({ checked: false, online: false, apiKeyConfigured: false });

  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('unspecified');
  const [bloodGroup, setBloodGroup] = useState('');

  const [googleFullName, setGoogleFullName] = useState(null);
  const [googleDob, setGoogleDob] = useState(null);
  const [googlePhone, setGooglePhone] = useState(null);
  const [googleGender, setGoogleGender] = useState(null);
  const [googleBloodGroup, setGoogleBloodGroup] = useState(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpChallengeToken, setOtpChallengeToken] = useState('');
  const [otpTarget, setOtpTarget] = useState(null);
  const [firebaseVerifyFallback, setFirebaseVerifyFallback] = useState(false);
  const [googleVerifyTarget, setGoogleVerifyTarget] = useState(null);
  const [googleLinkSent, setGoogleLinkSent] = useState(false);
  const [emailLinkConfirmInput, setEmailLinkConfirmInput] = useState('');
  const [suggestedEmailFix, setSuggestedEmailFix] = useState('');
  const [isCheckingEmail, setIsCheckingEmail] = useState(false);
  const [authError, setAuthError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchApiHealth().then((data) => {
      if (cancelled) return;
      if (data && data.status === 'healthy') {
        setApiHealth({
          checked: true,
          online: true,
          apiKeyConfigured: Boolean(data.api_key_configured),
        });
      } else {
        setApiHealth({ checked: true, online: false, apiKeyConfigured: false });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeAuthView = emailLinkNeedsEmail
    ? 'confirm-email-link'
    : firebaseVerifyFallback
    ? 'verify-firebase-email'
    : pendingVerification
    ? pendingVerification.mode === 'google_profile'
      ? 'verify-google-profile'
      : pendingVerification.mode === 'google_link'
      ? 'verify-google-link'
      : 'verify-otp'
    : authView;

  const activeOtpChallengeToken = otpChallengeToken || readCachedOtpToken(pendingVerification?.uid);
  const visibleAuthError = authError || emailLinkError;
  const heroApiStatusLabel = !apiHealth.checked
    ? 'Checking API'
    : !apiHealth.online
    ? 'Clinical fallback'
    : apiHealth.apiKeyConfigured
    ? 'Gemini API ready'
    : 'Clinical fallback';

  const pendingGoogleProfile =
    pendingVerification?.mode === 'google_profile' ? pendingVerification : null;
  const effectiveGoogleFullName =
    googleFullName ?? (googleVerifyTarget?.displayName || pendingGoogleProfile?.displayName || '');
  const effectiveGoogleDob =
    googleDob ?? (googleVerifyTarget?.dob || pendingGoogleProfile?.dob || '');
  const effectiveGooglePhone =
    googlePhone ?? (googleVerifyTarget?.phone || pendingGoogleProfile?.phone || '');
  const effectiveGoogleGender =
    googleGender ??
    ((googleVerifyTarget?.gender && googleVerifyTarget.gender !== 'unspecified'
      ? googleVerifyTarget.gender
      : pendingGoogleProfile?.gender) ||
      'unspecified');
  const effectiveGoogleBloodGroup =
    googleBloodGroup ?? (googleVerifyTarget?.bloodGroup || pendingGoogleProfile?.bloodGroup || '');

  useEffect(() => {
    if (emailLinkNeedsEmail || pendingVerification || initialAuthFocus?.ts) {
      const timer = setTimeout(() => {
        document.getElementById('auth-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [emailLinkNeedsEmail, pendingVerification, initialAuthFocus]);

  const scrollTo = (id) => {
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const assertAuthenticEmail = async (targetEmail, targetName = '', context = 'signup') => {
    setIsCheckingEmail(true);
    try {
      const emailCheck = await checkEmailAuthenticity(targetEmail, targetName, context);
      if (emailCheck && emailCheck.allowed === false) {
        setSuggestedEmailFix(emailCheck.suggested_email || '');
        throw new Error(
          emailCheck.reason || 'Temporary, disposable, or invalid email addresses are not permitted.'
        );
      }
      setSuggestedEmailFix('');
    } finally {
      setIsCheckingEmail(false);
    }
  };

  const sendFirebaseEmailVerificationFallback = async (target, reasonNote = '') => {
    if (!auth?.currentUser) {
      throw new Error(reasonNote || 'Could not send verification email.');
    }
    await assertAuthenticEmail(target.email, target.displayName || '', 'otp');
    setOtpTarget(target);
    setFirebaseVerifyFallback(true);
    setAuthView('verify-firebase-email');
    await sendEmailVerification(auth.currentUser);
    setSuccessMsg(
      reasonNote
        ? `${reasonNote} Sent a Firebase verification link to ${target.email} instead. Click the link in your inbox, then press "I verified my email".`
        : `Sent a Firebase verification link to ${target.email}. Click the link in your inbox, then press "I verified my email".`
    );
  };

  const requestOtpForMember = async (target) => {
    setOtpTarget(target);
    setFirebaseVerifyFallback(false);
    setAuthView('verify-otp');
    setOtpCode('');

    const form = new FormData();
    form.append('email', target.email);
    form.append('uid', target.uid);
    form.append('full_name', target.displayName || '');

    const response = await fetch(apiUrl('/api/auth/send-otp'), {
      method: 'POST',
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data.detail || 'Could not send 6-digit verification code.';
      if ((response.status === 503 || response.status === 502) && auth?.currentUser) {
        await sendFirebaseEmailVerificationFallback(target, 'Server OTP mailer unavailable on this host.');
        return;
      }
      throw new Error(detail);
    }

    setOtpChallengeToken(data.challenge_token);
    try {
      sessionStorage.setItem(
        `hc_otp_challenge_${target.uid}`,
        JSON.stringify({
          token: data.challenge_token,
          expiresAt: Date.now() + (data.expires_in_seconds || 600) * 1000,
        })
      );
    } catch {
      // ignore sessionStorage errors
    }
    setSuccessMsg(`Sent a 6-digit verification code to ${target.email}.`);
  };

  const handleCheckFirebaseEmailVerified = async () => {
    const target = otpTarget || pendingVerification;
    if (!auth?.currentUser || !target?.uid) return;
    setAuthError('');
    setSuccessMsg('');
    setIsAuthLoading(true);
    try {
      await auth.currentUser.reload();
      if (!auth.currentUser.emailVerified) {
        setAuthError('Email is not verified yet. Open the verification link in your inbox, then try again.');
        return;
      }

      saveVerificationState(target.uid, {
        verified: true,
        method: 'firebase_email',
        email: target.email,
        verifiedAt: Date.now(),
      });

      const stored = readStoredSignupProfile(target.uid);
      try {
        const idToken = await auth.currentUser.getIdToken();
        await syncMemberAccount(idToken, {
          fullName: stored?.fullName || target.displayName || '',
          phone: stored?.phone || target.phone || '',
          dob: stored?.dob || target.dob || '',
          age: stored?.age ?? target.age ?? calculateAgeFromDob(stored?.dob || target.dob),
          gender: stored?.gender || target.gender || 'unspecified',
          bloodGroup: stored?.bloodGroup || target.bloodGroup || '',
          authProvider: 'password',
          verified: true,
          verifiedMethod: 'firebase_email',
        });
      } catch {
        // ignore optional Supabase sync errors
      }

      setFirebaseVerifyFallback(false);
      toast('Email verified');
      onLogin({
        uid: target.uid,
        displayName: stored?.fullName || target.displayName,
        email: target.email,
        dob: stored?.dob || target.dob || '',
        age: stored?.age ?? target.age ?? calculateAgeFromDob(stored?.dob || target.dob),
        phone: stored?.phone || target.phone || '',
        gender: stored?.gender || target.gender || 'unspecified',
        bloodGroup: stored?.bloodGroup || target.bloodGroup || '',
      });
    } catch (err) {
      setAuthError(formatAuthError(err, 'Could not confirm email verification status.'));
    } finally {
      setIsAuthLoading(false);
    }
  };

  const sendGoogleVerificationLink = async (target) => {
    if (!auth) return;
    writePendingEmailLink({
      email: target.email,
      uid: target.uid,
      fullName: target.displayName,
      photoURL: target.photoURL,
      dob: target.dob || '',
      age: target.age ?? null,
      phone: target.phone || '',
      gender: target.gender || 'unspecified',
      bloodGroup: target.bloodGroup || '',
    });

    const actionCodeSettings = {
      url: `${window.location.origin}/?verifyEmailLink=1&uid=${encodeURIComponent(target.uid)}`,
      handleCodeInApp: true,
    };

    try {
      await sendSignInLinkToEmail(auth, target.email, actionCodeSettings);
      setGoogleLinkSent(true);
      setSuccessMsg(`Verification link sent to ${target.email}. Click it in your inbox to unlock the dashboard.`);
    } catch (err) {
      if (err?.code === 'auth/operation-not-allowed') {
        throw new Error(
          'Firebase Email Link sign-in is disabled. Enable "Email link (passwordless sign-in)" under Authentication -> Sign-in method -> Email/Password in Firebase Console.',
          { cause: err }
        );
      }
      throw new Error(formatAuthError(err, 'Could not send Google verification link.'), { cause: err });
    }
  };

  const handleGoogleLogin = async () => {
    try {
      setAuthError('');
      setSuccessMsg('');
      if (!auth || !provider) {
        toast('Firebase auth not configured; opening guest workspace');
        onGuestLogin();
        return;
      }
      setIsAuthLoading(true);
      const cred = await signInWithPopup(auth, provider);
      const existingProfile = readStoredSignupProfile(cred.user.uid);
      saveUserProfile(cred.user.uid, {
        fullName: existingProfile?.fullName || cred.user.displayName || '',
        email: cred.user.email || '',
        photoURL: cred.user.photoURL || '',
      });

      const idToken = await cred.user.getIdToken();
      const serverState = await fetchMemberAccountStatus(idToken);
      const serverAcc = serverState?.account || null;
      if (serverAcc) {
        saveAccountGovernance(cred.user.uid, serverAcc);
        saveUserProfile(cred.user.uid, {
          fullName: serverAcc.full_name || existingProfile?.fullName || cred.user.displayName || '',
          phone: serverAcc.phone || existingProfile?.phone || '',
          dob: serverAcc.dob || existingProfile?.dob || '',
          age: serverAcc.age ?? existingProfile?.age ?? null,
          gender: serverAcc.gender || existingProfile?.gender || '',
          bloodGroup: serverAcc.blood_group || existingProfile?.bloodGroup || '',
          email: serverAcc.email || cred.user.email || '',
        });
        if (serverAcc.verified && !readVerificationState(cred.user.uid)?.verified) {
          saveVerificationState(cred.user.uid, {
            verified: true,
            method: serverAcc.verified_method || 'google_link',
            email: cred.user.email,
            verifiedAt: Date.now(),
          });
        }
        if (serverState.status && serverState.status !== 'active') {
          await syncMemberAccount(idToken, {
            fullName: existingProfile?.fullName || cred.user.displayName || '',
            authProvider: 'google',
          });
          return;
        }
      }

      const resolvedName = serverAcc?.full_name || existingProfile?.fullName || cred.user.displayName || '';
      const resolvedDob = serverAcc?.dob || existingProfile?.dob || '';
      const resolvedAge =
        serverAcc?.age ??
        existingProfile?.age ??
        (resolvedDob ? calculateAgeFromDob(resolvedDob) : null);
      const resolvedPhone = serverAcc?.phone || existingProfile?.phone || '';
      const resolvedGender = serverAcc?.gender || existingProfile?.gender || 'unspecified';
      const resolvedBloodGroup = serverAcc?.blood_group || existingProfile?.bloodGroup || '';

      const verifiedState = readVerificationState(cred.user.uid);
      const isAlreadyVerified = verifiedState?.verified === true;
      const target = {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: resolvedName,
        photoURL: cred.user.photoURL || '',
        dob: resolvedDob,
        age: resolvedAge,
        phone: resolvedPhone,
        gender: resolvedGender,
        bloodGroup: resolvedBloodGroup,
        alreadyVerified: isAlreadyVerified,
      };

      const isProfileComplete = Boolean(resolvedName && resolvedDob && resolvedPhone && resolvedBloodGroup);
      if (!isProfileComplete) {
        await syncMemberAccount(idToken, {
          fullName: target.displayName,
          phone: resolvedPhone,
          dob: resolvedDob,
          age: resolvedAge,
          gender: resolvedGender,
          bloodGroup: resolvedBloodGroup,
          authProvider: 'google',
          verified: isAlreadyVerified,
          verifiedMethod: isAlreadyVerified ? verifiedState?.method || 'google_link' : '',
        });
        setGoogleVerifyTarget(target);
        setGoogleFullName(null);
        setGoogleDob(null);
        setGooglePhone(null);
        setGoogleGender(null);
        setGoogleBloodGroup(null);
        setGoogleLinkSent(false);
        setAuthView('verify-google-profile');
        return;
      }

      if (isAlreadyVerified) {
        await syncMemberAccount(idToken, {
          fullName: target.displayName,
          phone: resolvedPhone,
          dob: resolvedDob,
          age: resolvedAge,
          gender: resolvedGender,
          bloodGroup: resolvedBloodGroup,
          authProvider: 'google',
          verified: true,
          verifiedMethod: verifiedState.method || 'google_link',
        });
        onLogin({
          uid: cred.user.uid,
          displayName: target.displayName,
          email: cred.user.email,
          photoURL: cred.user.photoURL,
          dob: resolvedDob,
          age: resolvedAge,
          phone: resolvedPhone,
          gender: resolvedGender,
          bloodGroup: resolvedBloodGroup,
        });
        return;
      }

      await syncMemberAccount(idToken, {
        fullName: target.displayName,
        phone: resolvedPhone,
        dob: resolvedDob,
        age: resolvedAge,
        gender: resolvedGender,
        bloodGroup: resolvedBloodGroup,
        authProvider: 'google',
        verified: false,
      });

      setGoogleVerifyTarget(target);
      setGoogleLinkSent(false);
      setAuthView('verify-google-link');
      await sendGoogleVerificationLink(target);
    } catch (error) {
      if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return;
      setAuthError(formatAuthError(error, 'Google verification failed. Please retry.'));
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleGoogleProfileSubmit = async (e) => {
    e.preventDefault();
    const target = googleVerifyTarget || pendingVerification;
    if (!target?.uid) return;
    const trimmedName = effectiveGoogleFullName.trim();
    const trimmedPhone = effectiveGooglePhone.trim();
    const computedAge = calculateAgeFromDob(effectiveGoogleDob);

    if (!trimmedName || !effectiveGoogleDob || !effectiveGoogleBloodGroup || !trimmedPhone) {
      setAuthError('Complete your full name, date of birth, blood group, and phone number.');
      return;
    }
    if (computedAge === null) {
      setAuthError('Enter a valid date of birth.');
      return;
    }
    if (trimmedPhone.replace(/\D/g, '').length < 7) {
      setAuthError('Enter a valid phone number.');
      return;
    }

    setAuthError('');
    setSuccessMsg('');
    setIsAuthLoading(true);
    try {
      saveUserProfile(target.uid, {
        fullName: trimmedName,
        email: target.email || '',
        photoURL: target.photoURL || '',
        dob: effectiveGoogleDob,
        age: computedAge,
        gender: effectiveGoogleGender || 'unspecified',
        bloodGroup: effectiveGoogleBloodGroup,
        phone: trimmedPhone,
      });

      const isAlreadyVerified = Boolean(
        target.alreadyVerified || readVerificationState(target.uid)?.verified
      );

      if (auth?.currentUser) {
        if (auth.currentUser.displayName !== trimmedName) {
          await updateProfile(auth.currentUser, { displayName: trimmedName }).catch(() => {});
        }
        const idToken = await auth.currentUser.getIdToken();
        await syncMemberAccount(idToken, {
          fullName: trimmedName,
          phone: trimmedPhone,
          dob: effectiveGoogleDob,
          age: computedAge,
          gender: effectiveGoogleGender || 'unspecified',
          bloodGroup: effectiveGoogleBloodGroup,
          authProvider: 'google',
          verified: isAlreadyVerified,
          verifiedMethod: isAlreadyVerified ? readVerificationState(target.uid)?.method || 'google_link' : '',
        });
      }

      if (isAlreadyVerified) {
        toast('Personal profile saved');
        if (onGoogleProfileCompleted) {
          onGoogleProfileCompleted({
            uid: target.uid,
            fullName: trimmedName,
            dob: effectiveGoogleDob,
            age: computedAge,
            gender: effectiveGoogleGender || 'unspecified',
            bloodGroup: effectiveGoogleBloodGroup,
            phone: trimmedPhone,
            alreadyVerified: true,
          });
        } else {
          onLogin({
            uid: target.uid,
            displayName: trimmedName,
            email: target.email,
            photoURL: target.photoURL,
            dob: effectiveGoogleDob,
            age: computedAge,
            phone: trimmedPhone,
            gender: effectiveGoogleGender || 'unspecified',
            bloodGroup: effectiveGoogleBloodGroup,
          });
        }
        return;
      }

      const nextTarget = {
        ...target,
        displayName: trimmedName,
        dob: effectiveGoogleDob,
        age: computedAge,
        phone: trimmedPhone,
        gender: effectiveGoogleGender || 'unspecified',
        bloodGroup: effectiveGoogleBloodGroup,
      };
      setGoogleVerifyTarget(nextTarget);
      setAuthView('verify-google-link');
      await sendGoogleVerificationLink(nextTarget);
      onGoogleProfileCompleted?.({
        uid: target.uid,
        fullName: trimmedName,
        dob: effectiveGoogleDob,
        age: computedAge,
        gender: effectiveGoogleGender || 'unspecified',
        bloodGroup: effectiveGoogleBloodGroup,
        phone: trimmedPhone,
        alreadyVerified: false,
      });
    } catch (error) {
      setAuthError(formatAuthError(error, 'Could not save profile information.'));
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e) => {
    e.preventDefault();
    const target = otpTarget || pendingVerification;
    if (!target?.uid || !target?.email) return;
    if (!activeOtpChallengeToken) {
      setAuthError('No active verification challenge. Click "Resend OTP" or "Send 6-digit OTP" first.');
      return;
    }
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setAuthError('Enter the 6-digit numeric code sent to your email.');
      return;
    }

    setAuthError('');
    setSuccessMsg('');
    setIsAuthLoading(true);
    try {
      const form = new FormData();
      form.append('email', target.email);
      form.append('uid', target.uid);
      form.append('otp', otpCode.trim());
      form.append('challenge_token', activeOtpChallengeToken);

      const response = await fetch(apiUrl('/api/auth/verify-otp'), {
        method: 'POST',
        body: form,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.verified) {
        throw new Error(data.detail || 'OTP verification failed.');
      }

      saveVerificationState(target.uid, {
        verified: true,
        method: 'email_otp',
        email: target.email,
        verifiedAt: Date.now(),
      });
      try {
        sessionStorage.removeItem(`hc_otp_challenge_${target.uid}`);
      } catch {
        // ignore sessionStorage error
      }

      const stored = readStoredSignupProfile(target.uid);
      if (auth?.currentUser) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          await syncMemberAccount(idToken, {
            fullName: stored?.fullName || target.displayName || '',
            phone: stored?.phone || target.phone || '',
            dob: stored?.dob || target.dob || '',
            age: stored?.age ?? target.age ?? calculateAgeFromDob(stored?.dob || target.dob),
            gender: stored?.gender || target.gender || 'unspecified',
            bloodGroup: stored?.bloodGroup || target.bloodGroup || '',
            authProvider: 'password',
            verified: true,
            verifiedMethod: 'email_otp',
          });
        } catch {
          // ignore network errors during optional Supabase sync
        }
      }

      toast('Email verified');
      onLogin({
        uid: target.uid,
        displayName: stored?.fullName || target.displayName,
        email: target.email,
        dob: stored?.dob || target.dob || '',
        age: stored?.age ?? target.age ?? calculateAgeFromDob(stored?.dob || target.dob),
        phone: stored?.phone || target.phone || '',
        gender: stored?.gender || target.gender || 'unspecified',
        bloodGroup: stored?.bloodGroup || target.bloodGroup || '',
      });
    } catch (err) {
      setAuthError(err.message || 'Verification failed.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleResendOtp = async () => {
    const target = otpTarget || pendingVerification;
    if (!target?.uid || !target?.email) return;
    setAuthError('');
    setSuccessMsg('');
    setIsAuthLoading(true);
    try {
      await requestOtpForMember(target);
    } catch (err) {
      setAuthError(err.message || 'Failed to resend OTP.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleResendGoogleLink = async () => {
    const target = googleVerifyTarget || pendingVerification;
    if (!target?.uid || !target?.email) return;
    setAuthError('');
    setSuccessMsg('');
    setIsAuthLoading(true);
    try {
      await sendGoogleVerificationLink(target);
    } catch (err) {
      setAuthError(err.message || 'Failed to send verification link.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleResetVerificationAccount = async () => {
    setAuthError('');
    setSuccessMsg('');
    setOtpCode('');
    setGoogleFullName(null);
    setGoogleDob(null);
    setGooglePhone(null);
    setGoogleGender(null);
    setGoogleBloodGroup(null);
    setFirebaseVerifyFallback(false);
    setSuggestedEmailFix('');
    setOtpChallengeToken('');
    setOtpTarget(null);
    setGoogleVerifyTarget(null);
    setGoogleLinkSent(false);
    setAuthView('login');
    if (onCancelVerification) {
      await onCancelVerification();
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setSuccessMsg('');
    setSuggestedEmailFix('');
    setIsAuthLoading(true);

    try {
      if (!auth) {
        toast('Firebase auth not configured; opening guest workspace');
        onGuestLogin();
        return;
      }

      if (authView === 'reset') {
        if (!email.trim()) throw new Error('Enter your email address to reset your password.');
        await assertAuthenticEmail(email.trim(), '', 'reset');
        await sendPasswordResetEmail(auth, email.trim());
        setSuccessMsg('Password reset instructions sent. Check your inbox.');
        return;
      }

      if (authView === 'login') {
        if (!email || !password) throw new Error('Enter both email and password.');
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const stored = readStoredSignupProfile(cred.user.uid);
        const idToken = await cred.user.getIdToken();
        const serverState = await fetchMemberAccountStatus(idToken);
        if (serverState?.account) {
          saveAccountGovernance(cred.user.uid, serverState.account);
          if (serverState.account.verified && !readVerificationState(cred.user.uid)?.verified) {
            saveVerificationState(cred.user.uid, {
              verified: true,
              method: serverState.account.verified_method || 'email_otp',
              email: cred.user.email,
              verifiedAt: Date.now(),
            });
          }
          if (serverState.status && serverState.status !== 'active') {
            return;
          }
        }

        const verifiedState = readVerificationState(cred.user.uid);
        if (verifiedState?.verified === true) {
          await syncMemberAccount(idToken, {
            fullName: stored?.fullName || cred.user.displayName || '',
            phone: stored?.phone || '',
            dob: stored?.dob || '',
            age: stored?.age ?? calculateAgeFromDob(stored?.dob),
            gender: stored?.gender || 'unspecified',
            bloodGroup: stored?.bloodGroup || '',
            authProvider: 'password',
            verified: true,
            verifiedMethod: verifiedState.method || 'email_otp',
          });
          onLogin({
            uid: cred.user.uid,
            displayName: stored?.fullName || cred.user.displayName,
            email: cred.user.email,
            photoURL: cred.user.photoURL,
            dob: stored?.dob || '',
            age: stored?.age ?? calculateAgeFromDob(stored?.dob),
            phone: stored?.phone || '',
            gender: stored?.gender || 'unspecified',
            bloodGroup: stored?.bloodGroup || '',
          });
          return;
        }

        await requestOtpForMember({
          uid: cred.user.uid,
          email: cred.user.email || email.trim(),
          displayName: stored?.fullName || cred.user.displayName || '',
          dob: stored?.dob || '',
          age: stored?.age ?? calculateAgeFromDob(stored?.dob),
          phone: stored?.phone || '',
          gender: stored?.gender || 'unspecified',
          bloodGroup: stored?.bloodGroup || '',
        });
      } else {
        const trimmedName = fullName.trim();
        const trimmedPhone = phone.trim();
        const trimmedEmail = email.trim();
        const computedAge = calculateAgeFromDob(dob);

        if (!trimmedName || !dob || !bloodGroup || !trimmedPhone || !trimmedEmail || !password || !confirmPassword) {
          throw new Error('Complete all required fields including date of birth, blood group, and phone number.');
        }
        if (computedAge === null) {
          throw new Error('Enter a valid date of birth.');
        }
        if (trimmedPhone.replace(/\D/g, '').length < 7) {
          throw new Error('Enter a valid phone number.');
        }
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');

        await assertAuthenticEmail(trimmedEmail, trimmedName, 'signup');

        writePendingSignup({
          fullName: trimmedName,
          dob,
          age: computedAge,
          phone: trimmedPhone,
          gender,
          bloodGroup,
          email: trimmedEmail,
        });

        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: trimmedName });
        saveUserProfile(cred.user.uid, {
          fullName: trimmedName,
          dob,
          age: computedAge,
          phone: trimmedPhone,
          gender,
          bloodGroup,
          email: trimmedEmail,
        });
        clearPendingSignup();

        try {
          const idToken = await cred.user.getIdToken();
          await syncMemberAccount(idToken, {
            fullName: trimmedName,
            phone: trimmedPhone,
            dob,
            age: computedAge,
            gender,
            bloodGroup,
            authProvider: 'password',
            verified: false,
          });
        } catch {
          // ignore network sync errors
        }

        await requestOtpForMember({
          uid: cred.user.uid,
          email: cred.user.email || trimmedEmail,
          displayName: trimmedName,
          dob,
          age: computedAge,
          phone: trimmedPhone,
          gender,
          bloodGroup,
        });
      }
    } catch (error) {
      clearPendingSignup();
      setAuthError(formatAuthError(error, 'Authentication failed.'));
    } finally {
      setIsAuthLoading(false);
    }
  };

  const heroImageUrl = isDarkMode ? heroDarkUrl : heroLightUrl;
  const pageBg = isDarkMode ? '#151817' : '#f0f1eb';

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-page)', color: 'var(--text-primary)' }}>
      {/* ── Quiet Header ── */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          height: 64,
          borderBottom: '1px solid var(--border-hairline)',
          background: isDarkMode ? 'rgba(21, 24, 23, 0.97)' : 'rgba(240, 241, 235, 0.97)',
        }}
      >
        <div
          style={{
            maxWidth: 1160,
            height: '100%',
            margin: '0 auto',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <BrandMark size={28} />
            <span style={{ fontSize: 16, fontWeight: 600 }}>HealthCatch AI</span>
          </div>

          <nav className="hc-hide-mobile" style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            {[
              { label: 'AI assistant', id: 'hero-ai-bot' },
              { label: 'Overview', id: 'hero-preview' },
              { label: 'Capabilities', id: 'capabilities-section' },
              { label: 'Triage & safety', id: 'clinical-section' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-secondary)',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                  padding: '4px 0',
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={() => setIsDarkMode(!isDarkMode)}
              aria-label={isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-card)',
                color: 'var(--text-secondary)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
            >
              {isDarkMode ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
            </button>

            <button
              type="button"
              onClick={() => scrollTo('auth-section')}
              className="hc-hide-mobile"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-primary)',
                fontSize: 14,
                fontWeight: 500,
                cursor: 'pointer',
                padding: '0 8px',
                height: 36,
              }}
            >
              Sign in
            </button>

            <button
              type="button"
              onClick={onGuestLogin}
              className="hc-hide-mobile"
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 8,
                border: 'none',
                background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                color: isDarkMode ? '#151817' : '#ffffff',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Open demo
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              style={{
                display: 'none',
                width: 36,
                height: 36,
                borderRadius: 8,
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                placeItems: 'center',
                cursor: 'pointer',
              }}
              className="hc-mobile-menu-btn"
            >
              {mobileMenuOpen ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {/* Inline responsive CSS for mobile header menu */}
        <style>{`
          @media (max-width: 768px) {
            .hc-mobile-menu-btn { display: grid !important; }
          }
        `}</style>

        <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            style={{
              background: 'var(--bg-card)',
              borderBottom: '1px solid var(--border-hairline)',
              padding: '16px 24px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <button type="button" onClick={() => scrollTo('hero-ai-bot')} style={{ textAlign: 'left', background: 'none', border: 'none', color: 'var(--text-primary)', fontSize: 14, padding: '8px 0', cursor: 'pointer' }}>
              AI assistant
            </button>
            <button type="button" onClick={() => scrollTo('hero-preview')} style={{ textAlign: 'left', background: 'none', border: 'none', color: 'var(--text-primary)', fontSize: 14, padding: '8px 0', cursor: 'pointer' }}>
              Overview
            </button>
            <button type="button" onClick={() => scrollTo('capabilities-section')} style={{ textAlign: 'left', background: 'none', border: 'none', color: 'var(--text-primary)', fontSize: 14, padding: '8px 0', cursor: 'pointer' }}>
              Capabilities
            </button>
            <button type="button" onClick={() => scrollTo('clinical-section')} style={{ textAlign: 'left', background: 'none', border: 'none', color: 'var(--text-primary)', fontSize: 14, padding: '8px 0', cursor: 'pointer' }}>
              Triage & safety
            </button>
            <div style={{ display: 'flex', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-hairline)' }}>
              <button
                type="button"
                onClick={() => scrollTo('auth-section')}
                style={{ flex: 1, height: 40, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-raised)', color: 'var(--text-primary)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={onGuestLogin}
                style={{ flex: 1, height: 40, borderRadius: 8, border: 'none', background: 'var(--accent)', color: 'var(--accent-fg)', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
              >
                Open demo
              </button>
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </header>

      {(pendingVerification || emailLinkNeedsEmail) && (
        <div
          style={{
            background: 'var(--accent-soft)',
            borderBottom: '1px solid var(--border-strong)',
            padding: '12px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            flexWrap: 'wrap',
            fontSize: 13,
            color: 'var(--text-primary)',
          }}
        >
          <span>
            {pendingVerification?.mode === 'google_profile'
              ? `Complete your personal info for ${pendingVerification.email || 'your Google account'} to finish sign-in`
              : pendingVerification?.mode === 'google_link'
              ? `Google link verification required for ${pendingVerification.email} before dashboard access`
              : firebaseVerifyFallback
              ? `Confirm the Firebase verification link sent to ${pendingVerification?.email || otpTarget?.email || 'your email'}`
              : pendingVerification
              ? `Email verification required for ${pendingVerification.email} before dashboard access`
              : 'Confirm your Google email to complete link verification'}
          </span>
          <button
            type="button"
            onClick={() => document.getElementById('auth-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
            style={{
              height: 28,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid var(--border-strong)',
              background: 'var(--accent)',
              color: 'var(--accent-fg)',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {pendingVerification?.mode === 'google_profile' ? 'Complete profile' : 'Go to verification'}
          </button>
        </div>
      )}

      {/* ── SECTION 1: HERO SCENE + RISING WORKSPACE PREVIEW ── */}
      <section
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderBottom: '1px solid var(--border-hairline)',
        }}
      >
        {/* Background generated hero photograph blended seamlessly into page ground */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 0,
          }}
        >
          <img
            src={heroImageUrl}
            alt="Brushed steel clinical stethoscope resting on a quiet mineral desk surface"
            width={1376}
            height={768}
            fetchPriority="high"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'right center',
              display: 'block',
            }}
          />
          {/* Left & bottom edge blend so typography sits on calm ground and image melts seamlessly */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: isDarkMode
                ? `linear-gradient(90deg, ${pageBg} 0%, rgba(21,24,23,0.92) 38%, rgba(21,24,23,0.35) 68%, rgba(21,24,23,0.2) 100%), linear-gradient(180deg, rgba(21,24,23,0.3) 0%, rgba(21,24,23,0) 45%, ${pageBg} 96%)`
                : `linear-gradient(90deg, ${pageBg} 0%, rgba(240,241,235,0.92) 38%, rgba(240,241,235,0.35) 68%, rgba(240,241,235,0.12) 100%), linear-gradient(180deg, rgba(240,241,235,0.35) 0%, rgba(240,241,235,0) 45%, ${pageBg} 96%)`,
            }}
          />
        </div>

        {/* Hero Foreground Container */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            maxWidth: 1160,
            margin: '0 auto',
            padding: 'clamp(24px, 5vw, 56px) clamp(16px, 4vw, 24px) 0',
          }}
        >
          <div className="hc-hero-split">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
              style={{ minWidth: 0 }}
            >
              <h1
                style={{
                  fontSize: 'clamp(36px, 4.5vw, 52px)',
                  fontWeight: 500,
                  lineHeight: 1.06,
                  letterSpacing: '-0.025em',
                  margin: 0,
                  color: 'var(--text-primary)',
                }}
              >
                Daily vitals and clinical triage in one calm record
              </h1>
              <p
                style={{
                  fontSize: 'clamp(15px, 1.6vw, 18px)',
                  lineHeight: 1.55,
                  color: 'var(--text-secondary)',
                  marginTop: 16,
                  maxWidth: '34rem',
                }}
              >
                Ask the Gemini health assistant first, track hydration, steps, sleep, and medications, and review lab panels or symptoms in one place
              </p>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 24 }}>
                <button
                  type="button"
                  onClick={onGuestLogin}
                  style={{
                    height: 44,
                    padding: '0 20px',
                    borderRadius: 8,
                    border: 'none',
                    background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                    color: isDarkMode ? '#151817' : '#ffffff',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>Open interactive demo</span>
                  <ArrowRight size={16} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollTo('auth-section')}
                  style={{
                    height: 44,
                    padding: '0 20px',
                    borderRadius: 8,
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Sign in or register
                </button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
              style={{ minWidth: 0 }}
            >
              <AiAssistantPanel
                id="hero-ai-bot"
                messagesByMode={heroChatThreads}
                setMessagesByMode={setHeroChatThreads}
                mode={heroChatMode}
                setMode={setHeroChatMode}
                statusLabel={heroApiStatusLabel}
                apiKeyConfigured={apiHealth.apiKeyConfigured}
                variant="hero"
                isDemo
                onRequireAuth={() => scrollTo('auth-section')}
              />
            </motion.div>
          </div>

          {/* Product Workspace Preview rising from the bottom edge */}
          <motion.div
            id="hero-preview"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            style={{
              marginTop: 'clamp(36px, 5vw, 56px)',
              borderRadius: '16px 16px 0 0',
              border: '1px solid var(--border-strong)',
              borderBottom: 'none',
              background: 'var(--bg-deep)',
              boxShadow: 'var(--shadow-float)',
              overflow: 'hidden',
            }}
          >
            {/* Window Top Strip */}
            <div
              style={{
                height: 40,
                padding: '0 16px',
                borderBottom: '1px solid var(--border-hairline)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--bg-deep)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--border-strong)' }} />
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--border-strong)' }} />
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--border-strong)' }} />
              </div>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                HealthCatch Workspace · Overview
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--positive)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="hc-pulse-dot" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--positive)' }} />
                Triage active
              </span>
            </div>

            {/* Preview Inner Split */}
            <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr)', background: 'var(--bg-page)' }}>
              {/* Preview Sidebar */}
              <div
                className="hc-hide-mobile"
                style={{
                  borderRight: '1px solid var(--border-hairline)',
                  background: 'var(--bg-deep)',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 8px 8px' }}>Core wellness</p>
                {[
                  { label: 'AI health chat', icon: <MessageSquare size={16} strokeWidth={1.5} />, active: false },
                  { label: 'Overview', icon: <Activity size={16} strokeWidth={1.5} />, active: true },
                  { label: 'Health passport', icon: <ShieldCheck size={16} strokeWidth={1.5} />, active: false },
                  { label: 'Specialists', icon: <Stethoscope size={16} strokeWidth={1.5} />, active: false },
                  { label: 'Clinical tools', icon: <HeartPulse size={16} strokeWidth={1.5} />, active: false },
                ].map((row) => (
                  <div
                    key={row.label}
                    style={{
                      height: 32,
                      padding: '0 12px',
                      borderRadius: 8,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      background: row.active ? 'var(--bg-raised)' : 'transparent',
                      color: row.active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontSize: 13,
                      fontWeight: row.active ? 500 : 400,
                    }}
                  >
                    <span style={{ color: row.active ? 'var(--accent)' : 'var(--text-muted)', display: 'inline-flex' }}>
                      {row.icon}
                    </span>
                    <span>{row.label}</span>
                  </div>
                ))}
              </div>

              {/* Preview Main Canvas */}
              <div style={{ padding: 24, gridColumn: 'span 1' }} className="hc-preview-main">
                <style>{`
                  @media (max-width: 768px) {
                    .hc-preview-main { grid-column: 1 / -1 !important; }
                  }
                `}</style>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3 style={{ fontSize: 20, fontWeight: 500, margin: 0 }}>Daily wellness overview</h3>
                    <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 0' }}>
                      Baseline target · 10,000 steps / 3.0 L water
                    </p>
                  </div>
                  <span className="mono" style={{ fontSize: 12, color: 'var(--accent)' }}>Score 78 / 100</span>
                </div>

                {/* 3 Compact Numeric Readouts */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
                  {[
                    { label: 'Hydration today', val: '2.0 L', meta: '67% of 3.0 L goal' },
                    { label: 'Steps logged', val: '7,420', meta: '+14% vs prior week' },
                    { label: 'Restorative sleep', val: '7.5 hrs', meta: 'Resting HR 62 bpm' },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: 12,
                        padding: 16,
                      }}
                    >
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>{stat.label}</p>
                      <p className="tabular" style={{ fontSize: 24, fontWeight: 500, margin: '8px 0 4px', lineHeight: 1 }}>
                        {stat.val}
                      </p>
                      <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>
                        {stat.meta}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Quiet Chart & Medication Row */}
                <div className="hc-two-col-asymmetric">
                  <div
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 12,
                      padding: 16,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                      <span style={{ fontSize: 13, fontWeight: 500 }}>7-day activity cadence</span>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--positive)' }}>+14% vs prior week</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 80 }}>
                      {[68, 82, 74, 92, 60, 96, 74].map((h, idx) => (
                        <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                          <div
                            className="hc-chart-bar"
                            style={{
                              width: '100%',
                              height: `${Math.round((h / 100) * 56)}px`,
                              borderRadius: 4,
                              background: idx === 6 ? 'var(--accent)' : 'var(--bg-raised)',
                              border: idx === 6 ? 'none' : '1px solid var(--border-hairline)',
                              animationDelay: `${160 + idx * 45}ms`,
                            }}
                          />
                          <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][idx]}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 12,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 500 }}>Today&apos;s doses</span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>2 / 3 taken</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {[
                        { name: 'Vitamin D3 (1000 IU)', done: true },
                        { name: 'Omega-3 Fish Oil', done: true },
                        { name: 'Magnesium Glycinate', done: false },
                      ].map((dose) => (
                        <div
                          key={dose.name}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: 12,
                            color: dose.done ? 'var(--text-muted)' : 'var(--text-primary)',
                            textDecoration: dose.done ? 'line-through' : 'none',
                          }}
                        >
                          <span>{dose.name}</span>
                          <span className="mono" style={{ fontSize: 11, color: dose.done ? 'var(--positive)' : 'var(--text-muted)' }}>
                            {dose.done ? 'Logged' : '22:00'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── SECTION 2: CORE CAPABILITIES (Asymmetric layout) ── */}
      <section
        id="capabilities-section"
        style={{ maxWidth: 1160, margin: '0 auto', padding: '80px 24px' }}
      >
        <SectionHeader
          label="Capabilities"
          title="Organized around daily care, not noise"
          subtitle="Track habits, carry a readable emergency health passport, and check symptoms or prescriptions without switching tools"
        />

        <motion.div
          className="hc-two-col-asymmetric"
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 24 }}>
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', marginBottom: 12 }}>
                <Activity size={18} strokeWidth={1.5} />
                <span style={{ fontSize: 13, fontWeight: 500 }}>Continuous vitals & habit log</span>
              </div>
              <h3 style={{ fontSize: 22, fontWeight: 500, margin: '0 0 8px', letterSpacing: '-0.01em' }}>
                Hydration, steps, sleep, and daily medications in one rhythm
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: 0, maxWidth: '34rem' }}>
                Log water glasses, daily step targets, sleep recovery hours, mood check-ins, and supplement checklists. Your weekly summary and wellness score recalculate as you log.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 12,
                paddingTop: 16,
                borderTop: '1px solid var(--border-hairline)',
              }}
            >
              <div>
                <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>Water target</p>
                <p className="tabular" style={{ fontSize: 20, fontWeight: 500, margin: '4px 0 0' }}>3.0 L</p>
              </div>
              <div>
                <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>Step cadence</p>
                <p className="tabular" style={{ fontSize: 20, fontWeight: 500, margin: '4px 0 0' }}>10,000</p>
              </div>
              <div>
                <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>Breath pacer</p>
                <p className="tabular" style={{ fontSize: 20, fontWeight: 500, margin: '4px 0 0' }}>4-7-8s</p>
              </div>
            </div>
          </Card>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', marginBottom: 8 }}>
                <ShieldCheck size={18} strokeWidth={1.5} />
                <span style={{ fontSize: 13, fontWeight: 500 }}>Digital Health Passport</span>
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 500, margin: '0 0 6px' }}>Portable emergency summary card</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: 0 }}>
                Store blood group, known allergies, and emergency contact details in a printable card with a responder QR matrix.
              </p>
            </Card>

            <Card>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', marginBottom: 8 }}>
                <FileText size={18} strokeWidth={1.5} />
                <span style={{ fontSize: 13, fontWeight: 500 }}>Multimodal review & triage</span>
              </div>
              <h3 style={{ fontSize: 18, fontWeight: 500, margin: '0 0 6px' }}>Explain lab panels and screen urgent signs</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: 0 }}>
                Attach a prescription photo or blood panel PDF for plain-language explanations, or run symptom severity and BMR/TDEE calculators.
              </p>
            </Card>
          </div>
        </motion.div>
      </section>

      {/* ── SECTION 3: CLINICAL TRIAGE & PRINCIPLES ── */}
      <section
        id="clinical-section"
        style={{
          borderTop: '1px solid var(--border-hairline)',
          borderBottom: '1px solid var(--border-hairline)',
          background: 'var(--bg-deep)',
        }}
      >
        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '80px 24px' }}>
          <SectionHeader
            label="Triage & clinical utilities"
            title="Structured guidance backed by deterministic safety checks"
            subtitle="Emergency keywords are screened locally before any model request, with immediate crisis numbers when needed"
          />

          <motion.div
            className="hc-two-col-equal"
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            {[
              {
                icon: <MessageSquare size={18} strokeWidth={1.5} />,
                title: 'Gemini chat with offline clinical fallback',
                desc: 'Switches across General, Symptoms, Counselor, and Nutrition modes. If the server key is absent or busy, deterministic guidance keeps answering.',
              },
              {
                icon: <HeartPulse size={18} strokeWidth={1.5} />,
                title: 'Red-flag screening and regional helplines',
                desc: 'Detects urgent terms such as chest pain, breathing distress, or self-harm and surfaces 112, 911, 999, and 988 hotlines right away.',
              },
              {
                icon: <Pill size={18} strokeWidth={1.5} />,
                title: 'Metabolic and cardio zone calculators',
                desc: 'Computes BMI, Mifflin-St Jeor BMR, activity-adjusted TDEE, target daily water volume, and aerobic heart-rate zones.',
              },
              {
                icon: <Stethoscope size={18} strokeWidth={1.5} />,
                title: 'Specialist directory and live telehealth',
                desc: 'Filter clinicians by specialty, manage appointment slots, and join live browser video consults with notes saved directly to your vault.',
              },
            ].map((item) => (
              <Card key={item.title}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent)', marginBottom: 8 }}>
                  {item.icon}
                  <h3 style={{ fontSize: 16, fontWeight: 500, color: 'var(--text-primary)', margin: 0 }}>{item.title}</h3>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>{item.desc}</p>
              </Card>
            ))}
          </motion.div>
        </div>
      </section>

      {/* ── SECTION 4: AUTHENTICATION & DEMO ENTRY ── */}
      <section id="auth-section" style={{ padding: '80px 24px 96px', display: 'flex', justifyContent: 'center' }}>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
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

          <h2 style={{ fontSize: 22, fontWeight: 500, margin: '0 0 8px' }}>
            {activeAuthView === 'login'
              ? 'Sign in to your record'
              : activeAuthView === 'signup'
              ? 'Create an account'
              : activeAuthView === 'reset'
              ? 'Reset password'
              : activeAuthView === 'verify-otp'
              ? 'Verify your email'
              : activeAuthView === 'verify-firebase-email'
              ? 'Verify your email link'
              : activeAuthView === 'verify-google-profile'
              ? 'Complete your personal info'
              : activeAuthView === 'verify-google-link'
              ? 'Verify Google sign-in link'
              : 'Confirm your Gmail address'}
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 20px', lineHeight: 1.5 }}>
            {activeAuthView === 'login'
              ? 'Access your personal health passport, medications, and AI triage chat'
              : activeAuthView === 'signup'
              ? 'Set up your profile details or explore directly in guest demo mode'
              : activeAuthView === 'reset'
              ? 'Enter your account email to receive password reset instructions'
              : activeAuthView === 'verify-otp'
              ? `Enter the 6-digit verification code sent to ${(otpTarget || pendingVerification)?.email || 'your email'}`
              : activeAuthView === 'verify-firebase-email'
              ? `Open the verification link sent to ${(otpTarget || pendingVerification)?.email || 'your email'}, then confirm below`
              : activeAuthView === 'verify-google-profile'
              ? `Signed in with Google as ${(googleVerifyTarget || pendingVerification)?.email || 'your account'}. Enter your personal and clinical profile details to continue.`
              : activeAuthView === 'verify-google-link'
              ? `Click the verification link sent to ${(googleVerifyTarget || pendingVerification)?.email || 'your Gmail address'} to unlock the dashboard`
              : 'Enter the email address used for Google sign-in to complete link verification'}
          </p>

          {visibleAuthError && (
            <div
              className="hc-enter"
              style={{
                background: 'var(--negative-soft)',
                border: '1px solid var(--negative)',
                color: 'var(--negative)',
                padding: '12px 12px',
                borderRadius: 8,
                marginBottom: 16,
                fontSize: 13,
              }}
            >
              <div>{visibleAuthError}</div>
              {suggestedEmailFix && (
                <button
                  type="button"
                  onClick={() => {
                    setEmail(suggestedEmailFix);
                    setSuggestedEmailFix('');
                    setAuthError('');
                  }}
                  style={{
                    marginTop: 8,
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Use {suggestedEmailFix}
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div
              className="hc-enter"
              style={{
                background: 'var(--positive-soft)',
                border: '1px solid var(--positive)',
                color: 'var(--positive)',
                padding: '12px 12px',
                borderRadius: 8,
                marginBottom: 16,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle size={15} strokeWidth={1.5} />
              <span>{successMsg}</span>
            </div>
          )}

          <AnimatePresence mode="wait">
          <motion.div
            key={activeAuthView}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
          {activeAuthView === 'verify-otp' ? (
            <form onSubmit={handleVerifyOtpSubmit}>
              <InputField
                icon={<KeyRound size={16} strokeWidth={1.5} />}
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit OTP code"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
              <button
                type="submit"
                disabled={isAuthLoading || otpCode.length !== 6}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 8,
                  border: 'none',
                  background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                  color: isDarkMode ? '#151817' : '#ffffff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: isAuthLoading || otpCode.length !== 6 ? 'not-allowed' : 'pointer',
                  opacity: isAuthLoading || otpCode.length !== 6 ? 0.65 : 1,
                }}
              >
                {isAuthLoading ? 'Verifying...' : 'Verify and open dashboard'}
              </button>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  disabled={isAuthLoading}
                  onClick={handleResendOtp}
                  style={{
                    flex: 1,
                    height: 36,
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
                  }}
                >
                  <RefreshCw size={14} strokeWidth={1.5} />
                  <span>{activeOtpChallengeToken ? 'Resend OTP' : 'Send 6-digit OTP'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetVerificationAccount}
                  style={{
                    flex: 1,
                    height: 36,
                    borderRadius: 8,
                    border: '1px solid var(--border-strong)',
                    background: 'transparent',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <LogOut size={14} strokeWidth={1.5} />
                  <span>Switch account</span>
                </button>
              </div>
              {auth?.currentUser && (
                <button
                  type="button"
                  disabled={isAuthLoading}
                  onClick={async () => {
                    const target = otpTarget || pendingVerification;
                    if (!target) return;
                    setAuthError('');
                    setSuccessMsg('');
                    setIsAuthLoading(true);
                    try {
                      await sendFirebaseEmailVerificationFallback(target);
                    } catch (err) {
                      setAuthError(formatAuthError(err, 'Could not send Firebase verification email.'));
                    } finally {
                      setIsAuthLoading(false);
                    }
                  }}
                  style={{
                    width: '100%',
                    marginTop: 12,
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    padding: '4px 0',
                  }}
                >
                  Verify via Firebase email link instead
                </button>
              )}
            </form>
          ) : activeAuthView === 'verify-firebase-email' ? (
            <div>
              <div
                style={{
                  background: 'var(--bg-raised)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 8,
                  padding: 16,
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                  marginBottom: 16,
                }}
              >
                Click the verification link sent to{' '}
                <strong style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                  {(otpTarget || pendingVerification)?.email}
                </strong>{' '}
                (check spam if needed), then press below to open your dashboard.
              </div>
              <button
                type="button"
                disabled={isAuthLoading}
                onClick={handleCheckFirebaseEmailVerified}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 8,
                  border: 'none',
                  background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                  color: isDarkMode ? '#151817' : '#ffffff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: isAuthLoading ? 'wait' : 'pointer',
                }}
              >
                {isAuthLoading ? 'Checking status...' : 'I verified my email'}
              </button>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  disabled={isAuthLoading}
                  onClick={async () => {
                    const target = otpTarget || pendingVerification;
                    if (!target) return;
                    setAuthError('');
                    setSuccessMsg('');
                    setIsAuthLoading(true);
                    try {
                      await sendFirebaseEmailVerificationFallback(target);
                    } catch (err) {
                      setAuthError(formatAuthError(err, 'Could not resend verification email.'));
                    } finally {
                      setIsAuthLoading(false);
                    }
                  }}
                  style={{
                    flex: 1,
                    height: 36,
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
                  }}
                >
                  <RefreshCw size={14} strokeWidth={1.5} />
                  <span>Resend email</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetVerificationAccount}
                  style={{
                    flex: 1,
                    height: 36,
                    borderRadius: 8,
                    border: '1px solid var(--border-strong)',
                    background: 'transparent',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <LogOut size={14} strokeWidth={1.5} />
                  <span>Switch account</span>
                </button>
              </div>
            </div>
          ) : activeAuthView === 'verify-google-profile' ? (
            <form onSubmit={handleGoogleProfileSubmit}>
              <PersonalInfoFields
                fullName={effectiveGoogleFullName}
                setFullName={setGoogleFullName}
                dob={effectiveGoogleDob}
                setDob={setGoogleDob}
                gender={effectiveGoogleGender}
                setGender={setGoogleGender}
                bloodGroup={effectiveGoogleBloodGroup}
                setBloodGroup={setGoogleBloodGroup}
                phone={effectiveGooglePhone}
                setPhone={setGooglePhone}
              />
              <button
                type="submit"
                disabled={isAuthLoading}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 8,
                  border: 'none',
                  background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                  color: isDarkMode ? '#151817' : '#ffffff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: isAuthLoading ? 'wait' : 'pointer',
                }}
              >
                {isAuthLoading ? 'Saving profile...' : 'Save profile and continue'}
              </button>
              <button
                type="button"
                onClick={handleResetVerificationAccount}
                style={{
                  width: '100%',
                  height: 36,
                  marginTop: 12,
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <LogOut size={14} strokeWidth={1.5} />
                <span>Sign out and use another account</span>
              </button>
            </form>
          ) : activeAuthView === 'verify-google-link' ? (
            <div>
              <div
                style={{
                  background: 'var(--bg-raised)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 8,
                  padding: 16,
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                  marginBottom: 16,
                }}
              >
                {googleLinkSent
                  ? 'Open the verification link from your inbox on this browser to finish signing in. Access to the dashboard stays locked until the link is confirmed.'
                  : 'Google sign-in requires confirming ownership via a verification link sent to your email address.'}
              </div>
              <button
                type="button"
                disabled={isAuthLoading}
                onClick={handleResendGoogleLink}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 8,
                  border: 'none',
                  background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                  color: isDarkMode ? '#151817' : '#ffffff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: isAuthLoading ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <RefreshCw size={15} strokeWidth={1.5} />
                <span>{isAuthLoading ? 'Sending link...' : googleLinkSent ? 'Resend verification link' : 'Send verification link'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetVerificationAccount}
                style={{
                  width: '100%',
                  height: 36,
                  marginTop: 12,
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <LogOut size={14} strokeWidth={1.5} />
                <span>Sign out and use another account</span>
              </button>
            </div>
          ) : activeAuthView === 'confirm-email-link' ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!emailLinkConfirmInput.trim() || !onConfirmEmailLinkEmail) return;
                setIsAuthLoading(true);
                await onConfirmEmailLinkEmail(emailLinkConfirmInput.trim());
                setIsAuthLoading(false);
              }}
            >
              <InputField
                icon={<Mail size={16} strokeWidth={1.5} />}
                type="email"
                placeholder="Enter your Google account email"
                value={emailLinkConfirmInput}
                onChange={(e) => setEmailLinkConfirmInput(e.target.value)}
                required
              />
              <button
                type="submit"
                disabled={isAuthLoading}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 8,
                  border: 'none',
                  background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                  color: isDarkMode ? '#151817' : '#ffffff',
                  fontSize: 14,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                {isAuthLoading ? 'Completing verification...' : 'Complete link verification'}
              </button>
              <button
                type="button"
                onClick={handleResetVerificationAccount}
                style={{
                  width: '100%',
                  height: 36,
                  marginTop: 12,
                  borderRadius: 8,
                  border: '1px solid var(--border-strong)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <>
          <form onSubmit={handleAuthSubmit}>
            {authView === 'signup' && (
              <PersonalInfoFields
                fullName={fullName}
                setFullName={setFullName}
                dob={dob}
                setDob={setDob}
                gender={gender}
                setGender={setGender}
                bloodGroup={bloodGroup}
                setBloodGroup={setBloodGroup}
                phone={phone}
                setPhone={setPhone}
              />
            )}

            <InputField
              icon={<Mail size={16} strokeWidth={1.5} />}
              type="email"
              placeholder="Email address"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (suggestedEmailFix) setSuggestedEmailFix('');
              }}
              required
            />
            {authView === 'signup' && (
              <p
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11.5,
                  color: 'var(--text-muted)',
                  margin: '-4px 0 12px',
                  lineHeight: 1.4,
                }}
              >
                <ShieldCheck size={13} strokeWidth={1.6} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                <span>Protected by AI fake-email guard — permanent personal, work, or school email required.</span>
              </p>
            )}

            {authView !== 'reset' && (
              <InputField
                icon={<Lock size={16} strokeWidth={1.5} />}
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}

            {authView === 'signup' && (
              <InputField
                icon={<Lock size={16} strokeWidth={1.5} />}
                type="password"
                placeholder="Confirm password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            )}

            {authView === 'login' && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
                <button
                  type="button"
                  onClick={() => {
                    setAuthView('reset');
                    setAuthError('');
                    setSuccessMsg('');
                    setSuggestedEmailFix('');
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isAuthLoading}
              style={{
                width: '100%',
                height: 44,
                borderRadius: 8,
                border: 'none',
                background: isDarkMode ? '#eef1ef' : 'var(--accent)',
                color: isDarkMode ? '#151817' : '#ffffff',
                fontSize: 14,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              {isAuthLoading
                ? isCheckingEmail
                  ? 'Verifying email with AI...'
                  : 'Please wait...'
                : authView === 'login'
                ? 'Sign in'
                : authView === 'signup'
                ? 'Create account'
                : 'Send reset email'}
            </button>
          </form>

          <button
            type="button"
            onClick={onGuestLogin}
            style={{
              width: '100%',
              height: 40,
              marginTop: 12,
              borderRadius: 8,
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-raised)',
              color: 'var(--text-primary)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Continue in guest demo mode
          </button>

          <div style={{ display: 'flex', alignItems: 'center', margin: '16px 0', gap: 12 }}>
            <div style={{ flex: 1, height: 1, background: 'var(--border-hairline)' }} />
            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>or</span>
            <div style={{ flex: 1, height: 1, background: 'var(--border-hairline)' }} />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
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
            <span>Continue with Google</span>
          </button>

          <p style={{ textAlign: 'center', marginTop: 16, fontSize: 13, color: 'var(--text-secondary)', marginBottom: 0 }}>
            {authView === 'login' ? 'New to HealthCatch AI? ' : 'Already have an account? '}
            <button
              type="button"
              onClick={() => {
                setAuthView(authView === 'login' ? 'signup' : 'login');
                setAuthError('');
                setSuccessMsg('');
                setSuggestedEmailFix('');
              }}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--accent)',
                fontWeight: 500,
                cursor: 'pointer',
                padding: 0,
              }}
            >
              {authView === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
            </>
          )}
          </motion.div>
          </AnimatePresence>
        </motion.div>
      </section>

      {/* ── FOOTER ── */}
      <footer
        style={{
          padding: '24px',
          borderTop: '1px solid var(--border-hairline)',
          textAlign: 'center',
          color: 'var(--text-muted)',
          fontSize: 12,
          lineHeight: 1.6,
        }}
      >
        <p style={{ margin: 0 }}>© 2026 HealthCatch AI</p>
        <p style={{ margin: '4px 0 0' }}>
          Educational wellness tracking and symptom triage support only. For medical emergencies, call 112, 911, or 999 immediately.
        </p>
      </footer>
    </div>
  );
}
