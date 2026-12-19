import { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { signOut, updateProfile } from 'firebase/auth';
import {
  LayoutDashboard, MessageSquare, Send, User, LogOut, Search,
  Sun, Moon, Menu, X, Stethoscope, Video, ThumbsUp,
  MessageCircle, Share2, Home, FolderHeart, AlertTriangle, Pill,
  HeartHandshake, Calculator, Trophy, Footprints, Droplets, Heart,
  Check, Play, Pause, RotateCcw, Download, FileText, ShoppingCart,
  Plus, CircleGauge, MapPin, UsersRound, BriefcaseBusiness, Eye, Trash2,
  MessageSquareText, BedDouble, Volume2, ShieldCheck, Printer, Clock, Activity, QrCode, Lock,
  TestTube2, Syringe, Watch, Users, Link2, WifiOff
} from 'lucide-react';
import { auth } from '../firebase';
import AiAssistantPanel from './AiAssistantPanel';
import {
  LabTrendsView,
  VaccinationsView,
  FamilyProfilesView,
  WearablesSyncView,
  MedicationAdherenceCard,
  ShareDocumentModal,
  AppointmentCalendarActions,
} from './CareHubViews';
import {
  INITIAL_LAB_READINGS,
  INITIAL_VACCINATIONS,
  INITIAL_FAMILY_PROFILES,
  INITIAL_WEARABLE_STATE,
  buildInitialAdherenceState,
} from '../utils/mvp';
import {
  apiUrl,
  fetchApiHealth,
  computeMetricsFallback,
  computeTriageFallback,
  submitSymptomTriage,
  syncMemberAccount,
  requestMemberAccountDeletion,
} from '../utils/api';
import {
  usePersistentState,
  getUserStoragePrefix,
  getLocalDateKey,
  saveUserProfile,
  readStoredSignupProfile,
  readPendingSignup,
  calculateAgeFromDob,
  downloadTextFile,
  downloadDataUrl,
  DEMO_TRIAGE_LIMIT,
  readDemoUsage,
  incrementDemoUsage,
} from '../utils/storage';
import { soundEngine, generateQrPngDataUrl, buildPassportShareUrl } from '../utils/qr';
import {
  createInitialModeThreads,
  BLOOD_GROUP_OPTIONS,
  MOCK_DOCTORS_LIST,
  INITIAL_MARKET_ITEMS,
  INITIAL_MEDICATIONS,
  INITIAL_CHALLENGES,
  INITIAL_VAULT_DOCUMENTS,
  INITIAL_FEED_POSTS,
  HEALTH_GROUPS,
  HEALTHCARE_JOBS,
  BLOOD_DONORS,
  INITIAL_DM_CONTACTS,
  INITIAL_CONVERSATIONS,
  SOUNDSCAPE_TRACKS,
} from '../data/mockData';
import {
  BrandMark,
  Card,
  QrMatrixSvg,
  SectionHeader,
  UserAvatar,
  WeeklyActivityChart,
} from './ui';
import { toast } from '../utils/toast';
import {
  AddDocumentModal,
  AddMedicationModal,
  AppointmentBookingModal,
  CommentsDrawer,
  DocumentPreviewModal,
  ShoppingCartDrawer,
  SOSModal,
  TelehealthVideoRoomModal,
} from './Modals';

function useViewportWidth() {
  const [width, setWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280));
  useEffect(() => {
    let raf;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setWidth(window.innerWidth));
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
    };
  }, []);
  return width;
}

const btnPrimary = {
  height: 36,
  padding: '0 16px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--accent)',
  color: 'var(--accent-fg)',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
};

const btnSecondary = {
  height: 36,
  padding: '0 16px',
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--bg-raised)',
  color: 'var(--text-primary)',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
};

const inputBase = {
  width: '100%',
  height: 40,
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--input-bg)',
  color: 'var(--text-primary)',
  padding: '0 12px',
  fontSize: 13,
};

const INITIAL_POST_COMMENTS = {
  p1: [
    { id: 'cm-1', user: 'Dr. Sneha Roy', text: 'Consistent pacing after 10 km sets a great baseline. Remember recovery fluids.', time: '14m ago' },
  ],
  p2: [
    { id: 'cm-2', user: 'Ankita Halder', text: 'Pairing fiber with morning hydration kept my energy steady all week.', time: '8m ago' },
  ],
  p3: [
    { id: 'cm-3', user: 'Priya Sengupta', text: 'Helpful reminder on maintaining recovery HR zones.', time: '5m ago' },
  ],
};

export default function DashboardApp({
  userSession,
  onUpdateSession,
  onAccountScheduledForDeletion,
  onLogout,
  isDarkMode,
  setIsDarkMode,
}) {
  const viewportWidth = useViewportWidth();
  const isMobile = viewportWidth < 768;
  const isTablet = viewportWidth >= 768 && viewportWidth < 1024;

  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Live API status checked from /api/health
  const [apiHealth, setApiHealth] = useState({ checked: false, online: false, apiKeyConfigured: false, primaryModel: '' });

  useEffect(() => {
    let cancelled = false;
    fetchApiHealth().then((data) => {
      if (cancelled) return;
      if (data && data.status === 'healthy') {
        setApiHealth({
          checked: true,
          online: true,
          apiKeyConfigured: Boolean(data.api_key_configured),
          primaryModel: data.primary_model || '',
        });
      } else {
        setApiHealth({ checked: true, online: false, apiKeyConfigured: false, primaryModel: '' });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate signup profile metadata cleanly per authenticated UID
  const isGuest = Boolean(userSession?.isGuest);
  const activeUid = userSession?.uid || auth?.currentUser?.uid || null;
  const storagePrefix = getUserStoragePrefix(userSession || (activeUid ? { uid: activeUid } : null));
  const todayKey = useMemo(() => getLocalDateKey(), []);

  const [demoTriageUsed, setDemoTriageUsed] = useState(() => readDemoUsage().triageChecks);

  useEffect(() => {
    const syncDemo = (e) => {
      setDemoTriageUsed(e?.detail?.triageChecks ?? readDemoUsage().triageChecks);
    };
    window.addEventListener('hc-demo-usage', syncDemo);
    return () => window.removeEventListener('hc-demo-usage', syncDemo);
  }, []);

  const demoTriageRemaining = Math.max(0, DEMO_TRIAGE_LIMIT - demoTriageUsed);
  const demoTriageBlocked = isGuest && demoTriageRemaining <= 0;

  const handleRequireSignIn = (featureLabel = 'full clinical access', view = 'signup') => {
    toast(`Sign in or create a free account to unlock ${featureLabel}`);
    onLogout?.({ openAuth: true, view });
  };

  const storedSignup = useMemo(
    () => readStoredSignupProfile(activeUid),
    [activeUid]
  );
  const pendingSignup = useMemo(() => {
    const p = readPendingSignup();
    if (!p) return null;
    if (p.email && userSession?.email && p.email.toLowerCase() !== userSession.email.toLowerCase()) return null;
    return p;
  }, [userSession?.email]);

  const initialName =
    userSession?.displayName ||
    storedSignup?.fullName ||
    pendingSignup?.fullName ||
    auth?.currentUser?.displayName ||
    (userSession?.isGuest ? 'Alex Morgan' : userSession?.email?.split('@')[0] || 'Member');

  const initialAge =
    userSession?.age ??
    storedSignup?.age ??
    pendingSignup?.age ??
    calculateAgeFromDob(userSession?.dob || storedSignup?.dob || pendingSignup?.dob) ??
    (userSession?.isGuest ? 28 : 25);

  const initialPhone =
    userSession?.phone ||
    storedSignup?.phone ||
    pendingSignup?.phone ||
    (userSession?.isGuest ? '+91 98765 43210' : '');

  const [userName, setUserName] = useState(initialName);
  const [userEmail] = useState(
    () => userSession?.email || auth?.currentUser?.email || storedSignup?.email || (userSession?.isGuest ? 'guest@healthcatch.ai' : '')
  );
  const [userPhoto] = useState(
    () => userSession?.photoURL || auth?.currentUser?.photoURL || storedSignup?.photoURL || ''
  );
  const [userAge, setUserAge] = useState(initialAge);
  const [userDob, setUserDob] = useState(
    () => userSession?.dob || storedSignup?.dob || pendingSignup?.dob || ''
  );
  const [userBloodGroup, setUserBloodGroup] = useState(
    () => userSession?.bloodGroup || storedSignup?.bloodGroup || 'O Positive (O+)'
  );
  const [userEmergencyContact, setUserEmergencyContact] = useState(initialPhone);
  const [userTargetSteps, setUserTargetSteps] = useState(
    () => Number(userSession?.targetSteps ?? storedSignup?.targetSteps ?? 10000)
  );
  const [userTargetWater, setUserTargetWater] = useState(
    () => Number(userSession?.targetWater ?? storedSignup?.targetWater ?? 3.0)
  );

  // Sync if async Firebase profile / session updates after initial render
  useEffect(() => {
    if (userSession?.displayName && userSession.displayName !== userName) {
      setUserName(userSession.displayName);
    }
    if (userSession?.dob && userSession.dob !== userDob) {
      setUserDob(userSession.dob);
    }
    if (userSession?.age && userSession.age !== userAge) {
      setUserAge(userSession.age);
    }
    if (userSession?.bloodGroup && userSession.bloodGroup !== userBloodGroup) {
      setUserBloodGroup(userSession.bloodGroup);
    }
    if (userSession?.phone && !userEmergencyContact) {
      setUserEmergencyContact(userSession.phone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userSession?.displayName, userSession?.dob, userSession?.age, userSession?.bloodGroup, userSession?.phone]);

  // Persisted daily vitals state
  const [waterGlasses, setWaterGlasses] = usePersistentState(`${storagePrefix}_water_${todayKey}`, 8);
  const [dailySteps, setDailySteps] = usePersistentState(`${storagePrefix}_steps_${todayKey}`, 7420);
  const [todayMood, setTodayMood] = usePersistentState(`${storagePrefix}_mood_${todayKey}`, 'Steady');
  const [sleepHours, setSleepHours] = usePersistentState(`${storagePrefix}_sleep_${todayKey}`, 7.5);
  const [restingHeartRate, setRestingHeartRate] = usePersistentState(`${storagePrefix}_hr_${todayKey}`, 64);
  const [activeCalories, setActiveCalories] = usePersistentState(`${storagePrefix}_cals_${todayKey}`, 540);

  // Rolling 7-day history built from persisted calendar keys + Today's live values
  const weeklyHistory = useMemo(() => {
    const baselineSteps = [6820, 8240, 7410, 9180, 6150, 9640];
    const baselineWater = [2.25, 2.75, 2.5, 3.0, 2.0, 2.75];
    const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dt = new Date();
      dt.setDate(dt.getDate() - offset);
      const dateKey = getLocalDateKey(dt);
      const dayLabel = offset === 0 ? 'Today' : weekdayNames[dt.getDay()];
      if (offset === 0) {
        days.push({ dateKey, day: dayLabel, steps: dailySteps, waterLiters: waterGlasses * 0.25 });
      } else {
        const idx = 6 - offset;
        let savedSteps = baselineSteps[idx];
        let savedWater = baselineWater[idx];
        try {
          const rawS = localStorage.getItem(`${storagePrefix}_steps_${dateKey}`);
          if (rawS !== null) savedSteps = Number(JSON.parse(rawS));
          const rawW = localStorage.getItem(`${storagePrefix}_water_${dateKey}`);
          if (rawW !== null) savedWater = Number(JSON.parse(rawW)) * 0.25;
        } catch {
          // ignore localStorage read errors
        }
        days.push({ dateKey, day: dayLabel, steps: savedSteps, waterLiters: savedWater });
      }
    }
    return days;
  }, [storagePrefix, dailySteps, waterGlasses]);

  const [medications, setMedications] = usePersistentState(`${storagePrefix}_meds`, INITIAL_MEDICATIONS);
  const [allergies, setAllergies] = usePersistentState(`${storagePrefix}_allergies`, ['Penicillin', 'Peanuts', 'Dust Mites']);
  const [newAllergyInput, setNewAllergyInput] = useState('');

  const passportQrPayload = useMemo(
    () =>
      buildPassportShareUrl({
        id: 'HC-9482',
        name: userName || 'Patient',
        age: userAge,
        dob: userDob,
        bloodGroup: userBloodGroup || 'Not set',
        allergies,
        emergencyContact: userEmergencyContact || '',
      }),
    [userName, userAge, userDob, userBloodGroup, allergies, userEmergencyContact]
  );

  // Dynamic Health Score (derived directly from logged vitals)
  const healthScore = useMemo(() => {
    const waterPct = Math.min(1, (waterGlasses * 0.25) / Math.max(1, userTargetWater));
    const stepsPct = Math.min(1, dailySteps / Math.max(1000, userTargetSteps));
    const sleepPct = Math.min(1, sleepHours / 8);
    const moodWeight = { Great: 1, Steady: 0.9, Neutral: 0.75, Low: 0.55, Tense: 0.5 }[todayMood] ?? 0.8;
    return Math.round((waterPct * 25) + (stepsPct * 35) + (sleepPct * 25) + (moodWeight * 15));
  }, [waterGlasses, userTargetWater, dailySteps, userTargetSteps, sleepHours, todayMood]);

  // Challenges synced to live daily metrics
  const [challenges, setChallenges] = usePersistentState(`${storagePrefix}_challenges`, INITIAL_CHALLENGES);
  const [userXP, setUserXP] = usePersistentState(`${storagePrefix}_xp`, 850);
  const [claimedChallenges, setClaimedChallenges] = usePersistentState(`${storagePrefix}_claimed`, { c4: true });
  const [completedHabits, setCompletedHabits] = usePersistentState(`${storagePrefix}_habits_${todayKey}`, {});

  const syncedChallenges = useMemo(
    () =>
      challenges.map((ch) => {
        if (ch.id === 'c1') return { ...ch, goal: userTargetSteps, current: dailySteps };
        if (ch.id === 'c2') return { ...ch, goal: Math.round(userTargetWater * 1000), current: waterGlasses * 250 };
        if (ch.id === 'c5') return { ...ch, current: sleepHours };
        return ch;
      }),
    [challenges, dailySteps, userTargetSteps, waterGlasses, userTargetWater, sleepHours]
  );

  const currentLevel = 4 + Math.floor(userXP / 250);
  const nextLevelThreshold = (currentLevel - 3) * 250;

  // Cart & Market state
  const [cart, setCart] = usePersistentState(`${storagePrefix}_cart`, []);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [marketFilter, setMarketFilter] = useState('all');
  const [marketSearch, setMarketSearch] = useState('');

  // Doctors & Telehealth
  const [selectedDoctorForBooking, setSelectedDoctorForBooking] = useState(null);
  const [reschedulingAppointment, setReschedulingAppointment] = useState(null);
  const [activeVideoCallDoctor, setActiveVideoCallDoctor] = useState(null);
  const [doctorSearch, setDoctorSearch] = useState('');
  const [doctorSpecFilter, setDoctorSpecFilter] = useState('All');
  const [bookedAppointments, setBookedAppointments] = usePersistentState(`${storagePrefix}_appointments`, [
    { id: 'apt-default-1', doctorId: 1, doctorName: 'Dr. Amit Patel', date: new Date(Date.now() + 86400000).toISOString().split('T')[0], slot: '11:00 AM', type: 'video', reason: 'Routine cardiovascular check' },
  ]);

  // Medical Vault
  const [vaultDocuments, setVaultDocuments] = usePersistentState(`${storagePrefix}_vault`, INITIAL_VAULT_DOCUMENTS);
  const [vaultCategory, setVaultCategory] = useState('All');
  const [vaultSearch, setVaultSearch] = useState('');
  const [isAddDocOpen, setIsAddDocOpen] = useState(false);
  const [previewDocument, setPreviewDocument] = useState(null);
  const [shareModalDoc, setShareModalDoc] = useState(null);

  // MVP Care Hub state (per-UID offline-first persistence)
  const [labReadings, setLabReadings] = usePersistentState(`${storagePrefix}_labs`, INITIAL_LAB_READINGS);
  const [vaccinations, setVaccinations] = usePersistentState(`${storagePrefix}_vaccines`, INITIAL_VACCINATIONS);
  const [familyProfiles, setFamilyProfiles] = usePersistentState(`${storagePrefix}_family`, INITIAL_FAMILY_PROFILES);
  const [activeFamilyId, setActiveFamilyId] = useState('primary');
  const [wearableState, setWearableState] = usePersistentState(`${storagePrefix}_wearables`, INITIAL_WEARABLE_STATE);
  const [adherenceState, setAdherenceState] = usePersistentState(`${storagePrefix}_adherence`, buildInitialAdherenceState);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      toast('Back online — cached records ready');
    };
    const onOffline = () => setIsOnline(false);
    const onInstallPrompt = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onInstallPrompt);
    };
  }, []);

  const activeFamilyProfile = useMemo(
    () => familyProfiles.find((p) => p.id === activeFamilyId) || familyProfiles[0] || { id: 'primary', name: userName, age: userAge, relation: 'Self' },
    [familyProfiles, activeFamilyId, userName, userAge]
  );

  // Social Feed & Persisted Comments
  const [feedPosts, setFeedPosts] = usePersistentState(`${storagePrefix}_feed`, INITIAL_FEED_POSTS);
  const [postComments, setPostComments] = usePersistentState(`${storagePrefix}_post_comments`, INITIAL_POST_COMMENTS);
  const [newPostText, setNewPostText] = useState('');
  const [newPostCategory, setNewPostCategory] = useState('Fitness');
  const [feedFilterTab, setFeedFilterTab] = useState('For you');
  const [activeCommentsPost, setActiveCommentsPost] = useState(null);

  const visibleFeedPosts = useMemo(() => {
    if (feedFilterTab === 'Following') return feedPosts.filter((p) => p.following);
    if (feedFilterTab === 'Trending') return [...feedPosts].sort((a, b) => b.likes - a.likes);
    if (feedFilterTab === 'Clinical tips') {
      return feedPosts.filter((p) => ['Mental Health', 'Nutrition', 'Recovery'].includes(p.category));
    }
    return feedPosts;
  }, [feedPosts, feedFilterTab]);

  // AI Chatbot (per-personality isolated sessions saved across tabs)
  const [chatThreads, setChatThreads] = usePersistentState(`${storagePrefix}_chat_by_mode`, () => {
    const defaults = createInitialModeThreads();
    try {
      const legacyRaw = localStorage.getItem(`${storagePrefix}_chat`);
      const legacy = legacyRaw ? JSON.parse(legacyRaw) : null;
      if (Array.isArray(legacy) && legacy.length > 0) {
        defaults.general = legacy;
      }
    } catch {
      // ignore legacy chat migration errors
    }
    return defaults;
  });
  const [chatMode, setChatMode] = useState('general');

  // Breathing Guide
  const [isBreathingActive, setIsBreathingActive] = useState(false);
  const [breathPhase, setBreathPhase] = useState('Inhale');
  const [breathCountdown, setBreathCountdown] = useState(4);
  const [breathCyclesCompleted, setBreathCyclesCompleted] = useState(0);

  // Web Audio Soundscape Player
  const [activeSoundscape, setActiveSoundscape] = useState('Rain');
  const [isPlayingSoundscape, setIsPlayingSoundscape] = useState(false);

  useEffect(() => {
    return () => {
      soundEngine.stop();
    };
  }, []);

  const toggleSoundscape = (trackId = activeSoundscape) => {
    if (isPlayingSoundscape && trackId === activeSoundscape) {
      soundEngine.stop();
      setIsPlayingSoundscape(false);
      toast('Audio paused');
      return;
    }
    setActiveSoundscape(trackId);
    const ok = soundEngine.start(trackId);
    setIsPlayingSoundscape(ok);
    if (ok) {
      const label = SOUNDSCAPE_TRACKS.find((t) => t.id === trackId)?.label || trackId;
      toast(`Playing ${label}`);
    } else {
      toast('Browser audio context unavailable', 'error');
    }
  };

  // Symptom Triage
  const [symptomInput, setSymptomInput] = useState('');
  const [symptomDays, setSymptomDays] = useState(2);
  const [symptomSeverity, setSymptomSeverity] = useState(5);
  const [hasFever, setHasFever] = useState(false);
  const [hasChestPain, setHasChestPain] = useState(false);
  const [hasShortnessOfBreath, setHasShortnessOfBreath] = useState(false);
  const [triageResult, setTriageResult] = useState(null);
  const [isTriaging, setIsTriaging] = useState(false);

  // Health Metrics Calculator
  const [metricsWeight, setMetricsWeight] = useState(70);
  const [metricsHeight, setMetricsHeight] = useState(175);
  const [metricsAge, setMetricsAge] = useState(() => userAge);
  const [metricsGender, setMetricsGender] = useState(
    () => userSession?.gender || storedSignup?.gender || 'male'
  );
  const [metricsActivity, setMetricsActivity] = useState('moderate');
  const [metricsResult, setMetricsResult] = useState(null);
  const [isCalculatingMetrics, setIsCalculatingMetrics] = useState(false);

  // Groups, Jobs, Donors
  const [joinedGroups, setJoinedGroups] = usePersistentState(`${storagePrefix}_groups`, { g2: true, g3: true });
  const [appliedJobs, setAppliedJobs] = usePersistentState(`${storagePrefix}_jobs`, {});
  const [requestedDonors, setRequestedDonors] = usePersistentState(`${storagePrefix}_donors`, {});
  const [donorFilterBlood, setDonorFilterBlood] = useState('All');
  const [donorSearchCity, setDonorSearchCity] = useState('');

  // Direct Messaging
  const [dmContacts, setDmContacts] = usePersistentState(`${storagePrefix}_dm_contacts`, INITIAL_DM_CONTACTS);
  const [activeChatContact, setActiveChatContact] = useState('Dr. Amit Patel');
  const [dmSearch, setDmSearch] = useState('');
  const [dmInput, setDmInput] = useState('');
  const [unreadMap, setUnreadMap] = usePersistentState(`${storagePrefix}_dm_unread`, {
    'Dr. Amit Patel': 0,
    'Dr. Sneha Roy': 0,
    'Ankita Halder': 1,
    'Care Coordinator': 0,
  });
  const [conversations, setConversations] = usePersistentState(`${storagePrefix}_dm_threads`, INITIAL_CONVERSATIONS);
  const [mobileDmThreadOpen, setMobileDmThreadOpen] = useState(false);
  const dmReplyTimersRef = useRef([]);

  useEffect(() => {
    const timers = dmReplyTimersRef.current;
    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, []);

  const openChatWithSpecialist = (doctor) => {
    if (isGuest) {
      handleRequireSignIn('specialist messaging');
      return;
    }
    setDmContacts((prev) => {
      if (prev.some((c) => c.name === doctor.name)) return prev;
      return [...prev, { name: doctor.name, role: doctor.spec, online: true, unread: 0 }];
    });
    setConversations((prev) => {
      if (prev[doctor.name]) return prev;
      return {
        ...prev,
        [doctor.name]: [
          { sender: 'them', text: `Hello ${userName}, how can our ${doctor.spec} desk assist you today?`, time: 'Online' },
        ],
      };
    });
    setActiveChatContact(doctor.name);
    setUnreadMap((prev) => ({ ...prev, [doctor.name]: 0 }));
    if (isMobile) setMobileDmThreadOpen(true);
    handleNav('messaging');
  };

  const isPractitionerContact = (contactName = '') =>
    contactName.startsWith('Dr.') || MOCK_DOCTORS_LIST.some((d) => d.name === contactName);

  const handleSendDm = (textOverride) => {
    const clean = (textOverride ?? dmInput).trim();
    if (!clean) return;
    const targetContact = activeChatContact;
    if (isGuest && isPractitionerContact(targetContact)) {
      handleRequireSignIn(`messaging ${targetContact}`);
      return;
    }
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setConversations((prev) => ({
      ...prev,
      [targetContact]: [...(prev[targetContact] || []), { sender: 'me', text: clean, time: nowTime }],
    }));
    setDmInput('');
    toast('Message sent');

    const timerId = setTimeout(() => {
      setConversations((prev) => ({
        ...prev,
        [targetContact]: [
          ...(prev[targetContact] || []),
          {
            sender: 'them',
            text: `Received your note regarding "${clean.slice(0, 48)}${clean.length > 48 ? '...' : ''}". We have logged it for review.`,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ],
      }));
    }, 850);
    dmReplyTimersRef.current.push(timerId);
  };

  const handleDownloadDocument = (doc) => {
    if (isGuest) {
      handleRequireSignIn('downloading Medical Vault documents');
      return;
    }
    if (doc.fileDataUrl) {
      downloadDataUrl(doc.name, doc.fileDataUrl);
      toast(`Downloaded ${doc.name}`);
      return;
    }
    const content = doc.content || `Document: ${doc.name}\nCategory: ${doc.category}\nDate: ${doc.date}\nSummary: ${doc.summary || 'N/A'}\n`;
    downloadTextFile(`${doc.name.replace(/\.[^.]+$/, '')}.txt`, content);
    toast(`Exported ${doc.name}`);
  };

  const handleSavePreferences = async () => {
    const cleanName = userName.trim() || 'Member';
    const dobAge = userDob ? calculateAgeFromDob(userDob) : null;
    const cleanAge = dobAge ?? Math.max(1, Math.min(115, Number(userAge) || 25));
    const cleanSteps = Math.max(1000, Number(userTargetSteps) || 10000);
    const cleanWater = Math.max(1, Number(userTargetWater) || 3.0);

    setUserName(cleanName);
    setUserAge(cleanAge);
    setUserTargetSteps(cleanSteps);
    setUserTargetWater(cleanWater);
    setMetricsAge(cleanAge);

    const payload = {
      fullName: cleanName,
      dob: userDob,
      age: cleanAge,
      bloodGroup: userBloodGroup,
      phone: userEmergencyContact.trim(),
      targetSteps: cleanSteps,
      targetWater: cleanWater,
      gender: metricsGender,
    };

    if (activeUid) {
      saveUserProfile(activeUid, payload);
      if (auth?.currentUser) {
        try {
          await updateProfile(auth.currentUser, { displayName: cleanName });
          const idToken = await auth.currentUser.getIdToken();
          await syncMemberAccount(idToken, {
            fullName: cleanName,
            phone: userEmergencyContact.trim(),
            dob: userDob,
            age: cleanAge,
            gender: metricsGender,
            bloodGroup: userBloodGroup,
            verified: true,
          });
        } catch {
          // ignore network errors when offline
        }
      }
    }

    if (onUpdateSession) {
      onUpdateSession({
        displayName: cleanName,
        dob: userDob,
        age: cleanAge,
        bloodGroup: userBloodGroup,
        phone: userEmergencyContact.trim(),
        targetSteps: cleanSteps,
        targetWater: cleanWater,
        gender: metricsGender,
      });
    }

    toast('Preferences saved');
  };

  // Account deletion (14-day recovery cooldown)
  const [deletePanelOpen, setDeletePanelOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [isSchedulingDelete, setIsSchedulingDelete] = useState(false);

  const handleScheduleAccountDeletion = async () => {
    if (userSession?.isGuest || !auth?.currentUser) {
      toast('Sign in with a verified member account to delete an account', 'error');
      return;
    }
    if (deleteConfirmInput.trim().toUpperCase() !== 'DELETE') {
      toast('Type DELETE to confirm scheduling account removal', 'error');
      return;
    }

    setIsSchedulingDelete(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      let accountRecord = null;
      try {
        const res = await requestMemberAccountDeletion(idToken, deleteReason.trim());
        accountRecord = res?.account || null;
      } catch (err) {
        if (err?.status === 503) {
          const now = new Date();
          const purgeAt = new Date(now.getTime() + 14 * 86400000);
          accountRecord = {
            uid: activeUid,
            email: userEmail,
            full_name: userName,
            status: 'pending_deletion',
            deletion_requested_at: now.toISOString(),
            scheduled_purge_at: purgeAt.toISOString(),
            days_remaining: 14,
            deletion_reason: deleteReason.trim(),
          };
        } else {
          throw err;
        }
      }

      toast('Account scheduled for deletion (14-day recovery window started)');
      if (onAccountScheduledForDeletion) {
        onAccountScheduledForDeletion(
          accountRecord || {
            uid: activeUid,
            email: userEmail,
            full_name: userName,
            status: 'pending_deletion',
            scheduled_purge_at: new Date(Date.now() + 14 * 86400000).toISOString(),
            days_remaining: 14,
          }
        );
      }
    } catch (err) {
      toast(err.message || 'Could not schedule deletion', 'error');
    } finally {
      setIsSchedulingDelete(false);
    }
  };

  // Modals
  const [isSOSOpen, setIsSOSOpen] = useState(false);
  const [isAddMedOpen, setIsAddMedOpen] = useState(false);
  const [cardFlipped, setCardFlipped] = useState(false);

  const handleNav = (tab) => {
    setActiveTab(tab);
    if (isMobile || isTablet) setSidebarOpen(false);
  };

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  // Breathing timer
  useEffect(() => {
    if (!isBreathingActive) return undefined;
    const interval = setInterval(() => {
      setBreathCountdown((prev) => {
        if (prev > 1) return prev - 1;
        if (breathPhase === 'Inhale') {
          setBreathPhase('Hold');
          return 7;
        }
        if (breathPhase === 'Hold') {
          setBreathPhase('Exhale');
          return 8;
        }
        setBreathCyclesCompleted((c) => c + 1);
        setBreathPhase('Inhale');
        return 4;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isBreathingActive, breathPhase]);

  // Cart handlers
  const addToCart = (product) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === product.id);
      if (existing) {
        return prev.map((i) => (i.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { ...product, qty: 1 }];
    });
    toast(`Added ${product.title} to cart`);
  };

  const updateCartQty = (id, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const nextQty = item.qty + delta;
          return nextQty > 0 ? { ...item, qty: nextQty } : null;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (id) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
    toast('Removed item from cart');
  };

  // Symptom Triage
  const runSymptomTriage = async () => {
    if (!symptomInput.trim()) {
      toast('Enter a symptom description first', 'error');
      return;
    }
    if (demoTriageBlocked) {
      handleRequireSignIn('unlimited clinical triage');
      return;
    }
    setIsTriaging(true);
    try {
      const result = await submitSymptomTriage({
        description: symptomInput,
        days: symptomDays,
        severity: symptomSeverity,
        hasFever,
        hasChestPain,
        hasShortnessOfBreath,
        isDemo: isGuest,
      });
      setTriageResult(result);
      if (isGuest) {
        const nextVal =
          typeof result?.demo_remaining === 'number'
            ? Math.max(demoTriageUsed + 1, DEMO_TRIAGE_LIMIT - result.demo_remaining)
            : undefined;
        const next = incrementDemoUsage('triageChecks', nextVal);
        setDemoTriageUsed(next.triageChecks);
      }
    } catch (err) {
      if (err?.status === 429) {
        const next = incrementDemoUsage('triageChecks', DEMO_TRIAGE_LIMIT);
        setDemoTriageUsed(next.triageChecks);
        toast(err.message || 'Demo symptom triage limit reached. Sign in to continue.', 'error');
        return;
      }
      setTriageResult(
        computeTriageFallback({
          description: symptomInput,
          days: symptomDays,
          severity: symptomSeverity,
          hasFever,
          hasChestPain,
          hasShortnessOfBreath,
        })
      );
      if (isGuest) {
        const next = incrementDemoUsage('triageChecks');
        setDemoTriageUsed(next.triageChecks);
      }
    } finally {
      setIsTriaging(false);
    }
  };

  // Health Metrics Calculator
  const runCalculateMetrics = async () => {
    const w = Number(metricsWeight);
    const h = Number(metricsHeight);
    const a = Number(metricsAge);
    if (!(w >= 10 && w <= 400) || !(h >= 40 && h <= 260) || !(a >= 1 && a <= 115)) {
      toast('Enter valid ranges: weight 10–400 kg, height 40–260 cm, age 1–115', 'error');
      return;
    }
    setIsCalculatingMetrics(true);
    try {
      const formData = new FormData();
      formData.append('weight_kg', String(w));
      formData.append('height_cm', String(h));
      formData.append('age', String(a));
      formData.append('gender', metricsGender);
      formData.append('activity_level', metricsActivity);

      const res = await fetch(apiUrl('/api/health-metrics'), { method: 'POST', body: formData });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setMetricsResult(await res.json());
    } catch {
      setMetricsResult(
        computeMetricsFallback({
          weight: w,
          height: h,
          age: a,
          gender: metricsGender,
          activity: metricsActivity,
        })
      );
    } finally {
      setIsCalculatingMetrics(false);
    }
  };

  const navGroups = [
    {
      label: 'Core wellness',
      items: [
        { id: 'chat', label: 'AI health chat', icon: <MessageSquare size={16} strokeWidth={1.5} /> },
        { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard size={16} strokeWidth={1.5} /> },
        { id: 'identity', label: 'Health passport', icon: <CircleGauge size={16} strokeWidth={1.5} /> },
        { id: 'coach', label: 'Habit coach', icon: <Activity size={16} strokeWidth={1.5} /> },
        { id: 'challenges', label: 'Challenges', icon: <Trophy size={16} strokeWidth={1.5} /> },
      ],
    },
    {
      label: 'Clinical care',
      items: [
        { id: 'doctors', label: 'Specialists', icon: <Stethoscope size={16} strokeWidth={1.5} /> },
        { id: 'labs', label: 'Lab trends', icon: <TestTube2 size={16} strokeWidth={1.5} /> },
        { id: 'vaccines', label: 'Vaccinations', icon: <Syringe size={16} strokeWidth={1.5} /> },
        { id: 'vault', label: 'Medical vault', icon: <FolderHeart size={16} strokeWidth={1.5} /> },
        { id: 'tools', label: 'Clinical tools', icon: <Calculator size={16} strokeWidth={1.5} /> },
        { id: 'donors', label: 'Blood donors', icon: <HeartHandshake size={16} strokeWidth={1.5} /> },
        { id: 'family', label: 'Family', icon: <Users size={16} strokeWidth={1.5} /> },
        { id: 'wearables', label: 'Wearables', icon: <Watch size={16} strokeWidth={1.5} /> },
      ],
    },
    {
      label: 'Community',
      items: [
        { id: 'home', label: 'Health circle', icon: <Home size={16} strokeWidth={1.5} /> },
        { id: 'groups', label: 'Groups', icon: <UsersRound size={16} strokeWidth={1.5} /> },
        { id: 'market', label: 'Marketplace', icon: <Pill size={16} strokeWidth={1.5} /> },
        { id: 'jobs', label: 'Careers', icon: <BriefcaseBusiness size={16} strokeWidth={1.5} /> },
        { id: 'messaging', label: 'Messages', icon: <MessageSquareText size={16} strokeWidth={1.5} /> },
        { id: 'profile', label: 'Settings', icon: <User size={16} strokeWidth={1.5} /> },
      ],
    },
  ];

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const apiStatusLabel = !apiHealth.checked
    ? 'Checking API'
    : !apiHealth.online
    ? 'Offline fallback'
    : apiHealth.apiKeyConfigured
    ? 'Gemini API ready'
    : 'Clinical fallback';

  return (
    <div style={{ width: '100%', height: '100dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'var(--bg-page)', color: 'var(--text-primary)' }}>
      {/* ── TOPBAR (64px) ── */}
      <header
        style={{
          height: 64,
          padding: '0 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-deep)',
          borderBottom: '1px solid var(--border-hairline)',
          zIndex: 50,
          flexShrink: 0,
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {(isMobile || isTablet) && (
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label="Toggle navigation sidebar"
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
              }}
            >
              {sidebarOpen ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: 'none',
              border: 'none',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <BrandMark size={28} />
            <span style={{ fontSize: 16, fontWeight: 600 }}>HealthCatch AI</span>
          </button>
        </div>

        {/* Center Tabs on Desktop */}
        {!isMobile && !isTablet && (
          <nav style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {[
              { id: 'chat', label: 'AI chat' },
              { id: 'dashboard', label: 'Overview' },
              { id: 'coach', label: 'Habit coach' },
              { id: 'doctors', label: 'Specialists' },
              { id: 'tools', label: 'Tools' },
              { id: 'market', label: 'Marketplace' },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleNav(tab.id)}
                  style={{
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                    background: active ? 'var(--bg-raised)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontSize: 13,
                    fontWeight: active ? 500 : 400,
                    cursor: 'pointer',
                    transition: 'background-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        )}

        {/* Right Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!isOnline && (
            <span
              className="mono"
              style={{
                fontSize: 11,
                padding: '4px 8px',
                borderRadius: 6,
                background: 'var(--warning-soft)',
                color: 'var(--warning)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <WifiOff size={12} strokeWidth={1.6} />
              Offline
            </span>
          )}
          {installPromptEvent && (
            <button
              type="button"
              onClick={async () => {
                installPromptEvent.prompt();
                await installPromptEvent.userChoice.catch(() => {});
                setInstallPromptEvent(null);
              }}
              className="hc-hide-mobile"
              style={{ ...btnSecondary, height: 32, padding: '0 10px', fontSize: 12 }}
            >
              <Download size={13} strokeWidth={1.6} />
              <span>Install app</span>
            </button>
          )}
          {isGuest && (
            <button
              type="button"
              onClick={() => onLogout?.({ openAuth: true, view: 'login' })}
              style={{
                height: 32,
                padding: isMobile ? '0 10px' : '0 12px',
                borderRadius: 8,
                border: 'none',
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Lock size={13} strokeWidth={1.6} />
              <span>{isMobile ? 'Sign in' : 'Demo · Sign in'}</span>
            </button>
          )}
          <span
            className="hc-hide-mobile mono"
            style={{
              fontSize: 11,
              color: apiHealth.apiKeyConfigured ? 'var(--positive)' : 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 8px',
            }}
            title="Live backend connectivity check"
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: apiHealth.apiKeyConfigured ? 'var(--positive)' : 'var(--text-muted)',
              }}
            />
            {apiStatusLabel}
          </span>

          <button
            type="button"
            onClick={() => setIsSOSOpen(true)}
            style={{
              height: 32,
              padding: '0 12px',
              borderRadius: 8,
              border: '1px solid var(--negative)',
              background: 'var(--negative-soft)',
              color: 'var(--negative)',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <AlertTriangle size={14} strokeWidth={1.5} />
            <span>SOS</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            aria-label="Open marketplace cart"
            style={{
              position: 'relative',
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
            <ShoppingCart size={16} strokeWidth={1.5} />
            {cart.length > 0 && (
              <span
                className="mono"
                style={{
                  position: 'absolute',
                  top: -4,
                  right: -4,
                  minWidth: 16,
                  height: 16,
                  padding: '0 4px',
                  borderRadius: 999,
                  background: 'var(--accent)',
                  color: 'var(--accent-fg)',
                  fontSize: 10,
                  fontWeight: 500,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {cart.reduce((a, b) => a + b.qty, 0)}
              </span>
            )}
          </button>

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
            onClick={() => handleNav('profile')}
            aria-label="Open profile settings"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 36,
              padding: isMobile ? '0 4px' : '0 10px 0 4px',
              borderRadius: 8,
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
            }}
          >
            <UserAvatar src={userPhoto} name={userName} size={28} />
            {!isMobile && (
              <span style={{ fontSize: 13, fontWeight: 500, maxWidth: 96, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {userName.split(' ')[0]}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* ── MAIN WORKSPACE SHELL ── */}
      <div style={{ flex: 1, display: 'flex', position: 'relative', overflow: 'hidden' }}>
        {/* Backdrop on mobile/tablet drawer */}
        {(isMobile || isTablet) && sidebarOpen && (
          <div
            className="hc-fade"
            onClick={() => setSidebarOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              top: 64,
              background: 'rgba(12, 15, 14, 0.48)',
              zIndex: 55,
            }}
          />
        )}

        {/* Sidebar (256px) */}
        <aside
          style={{
            width: 256,
            borderRight: '1px solid var(--border-hairline)',
            background: 'var(--bg-deep)',
            display: 'flex',
            flexDirection: 'column',
            position: isMobile || isTablet ? 'fixed' : 'relative',
            top: isMobile || isTablet ? 64 : 0,
            bottom: 0,
            left: 0,
            zIndex: isMobile || isTablet ? 60 : 10,
            transform: isMobile || isTablet ? (sidebarOpen ? 'translateX(0)' : 'translateX(-100%)') : 'none',
            transition: 'transform 220ms var(--ease-out)',
            flexShrink: 0,
          }}
        >
          <div className="hc-scroll" style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 16px' }}>
            {navGroups.map((group, gIdx) => (
              <div key={group.label} style={{ marginTop: gIdx === 0 ? 8 : 20 }}>
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--text-muted)',
                    margin: '0 0 8px',
                    padding: '0 10px',
                  }}
                >
                  {group.label}
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {group.items.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNav(item.id)}
                        style={{
                          height: 36,
                          padding: '0 10px',
                          borderRadius: 8,
                          border: active ? '1px solid var(--border-hairline)' : '1px solid transparent',
                          background: active ? 'var(--bg-raised)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                          fontWeight: active ? 500 : 400,
                          fontSize: 13,
                          cursor: 'pointer',
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          transition: 'background-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                        }}
                      >
                        <span
                          style={{
                            width: 20,
                            display: 'inline-flex',
                            justifyContent: 'center',
                            color: active ? 'var(--accent)' : 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div style={{ padding: 12, borderTop: '1px solid var(--border-hairline)' }}>
            <button
              type="button"
              onClick={() => {
                if (isGuest) {
                  onLogout?.({ openAuth: true, view: 'signup' });
                  return;
                }
                if (auth) signOut(auth).catch(() => {});
                onLogout?.();
              }}
              style={{
                width: '100%',
                height: 36,
                borderRadius: 8,
                border: `1px solid ${isGuest ? 'var(--accent)' : 'var(--border-hairline)'}`,
                background: isGuest ? 'var(--accent-soft)' : 'transparent',
                color: isGuest ? 'var(--accent)' : 'var(--text-secondary)',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <LogOut size={15} strokeWidth={1.5} />
              <span>{isGuest ? 'Sign in / Register' : 'Sign out'}</span>
            </button>
          </div>
        </aside>

        {/* Main Content Canvas */}
        <main style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
          <AnimatePresence mode="wait">
            {/* 1. OVERVIEW DASHBOARD */}
            {activeTab === 'dashboard' && (
              <motion.div
                key="dashboard"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1120, margin: '0 auto' }}>
                  <SectionHeader
                    label={todayFormatted}
                    title="Overview"
                    subtitle={`${userName} · Daily targets ${userTargetSteps.toLocaleString()} steps, ${userTargetWater.toFixed(2)} L hydration · Resting HR ${restingHeartRate} bpm`}
                    action={
                      <Card style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div>
                          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>Wellness score</p>
                          <p className="tabular" style={{ fontSize: 24, fontWeight: 500, margin: '2px 0 0', lineHeight: 1 }}>
                            {healthScore} <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>/ 100</span>
                          </p>
                        </div>
                        <span
                          className="mono"
                          style={{
                            fontSize: 11,
                            padding: '4px 8px',
                            borderRadius: 6,
                            background: healthScore >= 75 ? 'var(--positive-soft)' : 'var(--warning-soft)',
                            color: healthScore >= 75 ? 'var(--positive)' : 'var(--warning)',
                          }}
                        >
                          {healthScore >= 75 ? 'On track' : 'Building'}
                        </span>
                      </Card>
                    }
                  />

                  {/* Top AI Health Assistant (visible first without scrolling down) */}
                  <div style={{ marginBottom: 20 }}>
                    <AiAssistantPanel
                      id="dashboard-ai-bot"
                      messagesByMode={chatThreads}
                      setMessagesByMode={setChatThreads}
                      mode={chatMode}
                      setMode={setChatMode}
                      statusLabel={apiStatusLabel}
                      apiKeyConfigured={apiHealth.apiKeyConfigured}
                      variant="compact"
                      onOpenFullChat={() => handleNav('chat')}
                      isMobile={isMobile}
                      isDemo={isGuest}
                      onRequireAuth={() => handleRequireSignIn('unlimited AI chat & lab uploads', 'signup')}
                    />
                  </div>

                  {/* 4 Compact Stat Cards (Numbers only, equal height) */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 16,
                      marginBottom: 20,
                    }}
                  >
                    {/* Hydration */}
                    <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <Droplets size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                          Hydration
                        </span>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {Math.round(((waterGlasses * 0.25) / userTargetWater) * 100)}%
                        </span>
                      </div>
                      <div>
                        <p className="tabular" style={{ fontSize: 28, fontWeight: 500, lineHeight: 1, margin: 0 }}>
                          {(waterGlasses * 0.25).toFixed(2)} L
                        </p>
                        <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 0 0' }}>
                          {waterGlasses} glasses · goal {userTargetWater.toFixed(2)} L
                        </p>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setWaterGlasses((v) => Math.min(16, v + 1));
                            toast('Logged +250 ml water');
                          }}
                          style={{ ...btnSecondary, flex: 1, height: 32, fontSize: 12 }}
                        >
                          +250 ml
                        </button>
                        <button
                          type="button"
                          onClick={() => setWaterGlasses(0)}
                          aria-label="Reset daily water"
                          style={{ ...btnSecondary, width: 32, height: 32, padding: 0 }}
                        >
                          <RotateCcw size={14} strokeWidth={1.5} />
                        </button>
                      </div>
                    </Card>

                    {/* Steps */}
                    <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <Footprints size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                          Steps
                        </span>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {activeCalories} kcal
                        </span>
                      </div>
                      <div>
                        <p className="tabular" style={{ fontSize: 28, fontWeight: 500, lineHeight: 1, margin: 0 }}>
                          {dailySteps.toLocaleString()}
                        </p>
                        <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 0 0' }}>
                          {Math.round((dailySteps / userTargetSteps) * 100)}% of {userTargetSteps.toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDailySteps((v) => Math.min(30000, v + 500));
                          setActiveCalories((c) => c + 25);
                          toast('Logged +500 steps');
                        }}
                        style={{ ...btnSecondary, width: '100%', height: 32, fontSize: 12 }}
                      >
                        +500 steps
                      </button>
                    </Card>

                    {/* Sleep */}
                    <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <BedDouble size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                          Sleep
                        </span>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          88% quality
                        </span>
                      </div>
                      <div>
                        <p className="tabular" style={{ fontSize: 28, fontWeight: 500, lineHeight: 1, margin: 0 }}>
                          {sleepHours} hrs
                        </p>
                        <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 0 0' }}>
                          Target 8.0 hrs nightly
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSleepHours((h) => (h >= 10 ? 6 : Math.round((h + 0.5) * 10) / 10));
                          toast('Sleep log updated');
                        }}
                        style={{ ...btnSecondary, width: '100%', height: 32, fontSize: 12 }}
                      >
                        +30 min sleep
                      </button>
                    </Card>

                    {/* Mood */}
                    <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <Heart size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                          Mood check-in
                        </span>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--accent)' }}>{todayMood}</span>
                      </div>
                      <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
                        Current state logged for today&apos;s record
                      </p>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {['Great', 'Steady', 'Neutral', 'Low', 'Tense'].map((m) => {
                          const active = todayMood === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                setTodayMood(m);
                                toast(`Mood updated to ${m}`);
                              }}
                              style={{
                                flex: 1,
                                height: 32,
                                borderRadius: 6,
                                fontSize: 11,
                                fontWeight: 500,
                                border: `1px solid ${active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                                background: active ? 'var(--accent-soft)' : 'transparent',
                                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                                cursor: 'pointer',
                              }}
                            >
                              {m.slice(0, 3)}
                            </button>
                          );
                        })}
                      </div>
                    </Card>
                  </div>

                  {/* Asymmetric Main Area: Wide Weekly Chart (left) + Medications & Consults (right) */}
                  <div className="hc-two-col-asymmetric">
                    <WeeklyActivityChart
                      dailySteps={dailySteps}
                      targetSteps={userTargetSteps}
                      waterLiters={waterGlasses * 0.25}
                      targetWater={userTargetWater}
                      weeklyHistory={weeklyHistory}
                    />

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {/* Medications */}
                      <Card>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Pill size={16} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                            <h3 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>Today&apos;s doses</h3>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {medications.filter((m) => m.taken).length}/{medications.length}
                            </span>
                            <button
                              type="button"
                              onClick={() => setIsAddMedOpen(true)}
                              style={{ ...btnSecondary, height: 28, padding: '0 10px', fontSize: 12 }}
                            >
                              Add
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {medications.map((med) => (
                            <div
                              key={med.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '12px 12px',
                                borderRadius: 12,
                                background: 'var(--bg-page)',
                                border: '1px solid var(--border-hairline)',
                              }}
                            >
                              <div>
                                <p
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 500,
                                    margin: 0,
                                    textDecoration: med.taken ? 'line-through' : 'none',
                                    color: med.taken ? 'var(--text-muted)' : 'var(--text-primary)',
                                  }}
                                >
                                  {med.name}
                                </p>
                                  <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                                    {med.time}
                                  </p>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMedications((prev) => prev.filter((m) => m.id !== med.id));
                                      toast(`Removed ${med.name}`);
                                    }}
                                    aria-label={`Delete ${med.name}`}
                                    style={{
                                      width: 28,
                                      height: 28,
                                      borderRadius: 6,
                                      border: '1px solid var(--border-hairline)',
                                      background: 'transparent',
                                      color: 'var(--text-muted)',
                                      cursor: 'pointer',
                                      display: 'grid',
                                      placeItems: 'center',
                                    }}
                                  >
                                    <Trash2 size={13} strokeWidth={1.5} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMedications((prev) =>
                                        prev.map((m) => (m.id === med.id ? { ...m, taken: !m.taken } : m))
                                      );
                                      toast(med.taken ? `Marked ${med.name} pending` : `Logged ${med.name}`);
                                    }}
                                    aria-label={`Toggle ${med.name}`}
                                    style={{
                                      width: 28,
                                      height: 28,
                                      borderRadius: 6,
                                      border: `1px solid ${med.taken ? 'var(--positive)' : 'var(--border-strong)'}`,
                                      background: med.taken ? 'var(--positive)' : 'transparent',
                                      color: med.taken ? '#ffffff' : 'var(--text-muted)',
                                      cursor: 'pointer',
                                      display: 'grid',
                                      placeItems: 'center',
                                    }}
                                  >
                                    <Check size={14} strokeWidth={1.8} />
                                  </button>
                                </div>
                              </div>
                          ))}
                        </div>
                      </Card>

                      <MedicationAdherenceCard
                        medications={medications}
                        adherence={adherenceState}
                        setAdherence={setAdherenceState}
                        isGuest={isGuest}
                        onRequireAuth={(label) => handleRequireSignIn(label, 'signup')}
                        onMarkTaken={(medId) => {
                          setMedications((prev) =>
                            prev.map((m) => (m.id === medId ? { ...m, taken: true } : m))
                          );
                          setAdherenceState((prev) => ({
                            ...prev,
                            refillStock: {
                              ...(prev.refillStock || {}),
                              [medId]: Math.max(0, (prev.refillStock?.[medId] ?? 10) - 1),
                            },
                          }));
                          toast('Dose marked taken & refill count updated');
                        }}
                      />

                      {/* Appointments & Quick Telehealth */}
                      <Card>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                          <h3 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>
                            {isGuest ? 'Specialist consults' : 'Upcoming consults'}
                          </h3>
                          <button
                            type="button"
                            onClick={() => handleNav('doctors')}
                            style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 12, fontWeight: 500, cursor: 'pointer', padding: 0 }}
                          >
                            {isGuest ? 'Browse directory' : 'All specialists'}
                          </button>
                        </div>
                        {isGuest ? (
                          <div
                            style={{
                              padding: 12,
                              borderRadius: 12,
                              background: 'var(--bg-page)',
                              border: '1px solid var(--border-hairline)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: 12.5 }}>
                              <Lock size={14} strokeWidth={1.6} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                              <span>Specialist booking & telehealth consults are view-only in demo mode.</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRequireSignIn('consulting verified practitioners', 'signup')}
                              style={{ ...btnPrimary, width: '100%', height: 34, fontSize: 12 }}
                            >
                              Sign in to book consults
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {bookedAppointments.slice(0, 2).map((apt, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: 'var(--bg-page)',
                                  border: '1px solid var(--border-hairline)',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 12,
                                }}
                              >
                                <div>
                                  <p style={{ fontSize: 13, fontWeight: 500, margin: 0 }}>{apt.doctorName}</p>
                                  <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <Clock size={12} strokeWidth={1.5} />
                                    {apt.date} · {apt.slot}
                                  </p>
                                </div>
                                {apt.type === 'video' && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveVideoCallDoctor({ name: apt.doctorName, spec: 'Specialist' })}
                                    style={{ ...btnPrimary, height: 32, padding: '0 12px', fontSize: 12 }}
                                  >
                                    Join room
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                          <button type="button" onClick={() => handleNav('chat')} style={{ ...btnSecondary, flex: 1, fontSize: 12 }}>
                            AI health chat
                          </button>
                          <button type="button" onClick={() => handleNav('tools')} style={{ ...btnSecondary, flex: 1, fontSize: 12 }}>
                            Symptom triage
                          </button>
                        </div>
                      </Card>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* 2. HEALTH PASSPORT */}
            {activeTab === 'identity' && (
              <motion.div
                key="identity"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Health identity"
                    title="Digital Health Passport"
                    subtitle="Portable emergency summary card with blood group, known allergies, and primary emergency contact"
                  />

                  <div className="hc-two-col-asymmetric" style={{ marginBottom: 20 }}>
                    {/* Tactile Biometric ID Card */}
                    <div
                      style={{
                        borderRadius: 16,
                        padding: 24,
                        background: '#18201e',
                        color: '#eef1ef',
                        border: '1px solid rgba(238, 241, 239, 0.14)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        minHeight: 248,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <BrandMark size={24} />
                          <span className="mono" style={{ fontSize: 13, fontWeight: 500 }}>
                            HealthCatch ID {cardFlipped ? '· Clinical back' : ''}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="mono" style={{ fontSize: 11, color: '#4cc38a', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <ShieldCheck size={14} strokeWidth={1.5} /> Active
                          </span>
                          <button
                            type="button"
                            onClick={() => setCardFlipped(!cardFlipped)}
                            style={{
                              height: 28,
                              padding: '0 10px',
                              borderRadius: 6,
                              border: '1px solid rgba(238,241,239,0.2)',
                              background: 'rgba(255,255,255,0.06)',
                              color: '#eef1ef',
                              fontSize: 12,
                              cursor: 'pointer',
                            }}
                          >
                            {cardFlipped ? 'Front' : 'Back'}
                          </button>
                        </div>
                      </div>

                      <AnimatePresence mode="wait">
                      {!cardFlipped ? (
                        <motion.div
                          key="front"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        >
                          <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 24 }}>
                            <UserAvatar src={userPhoto} name={userName} size={56} />
                            <div>
                              <h3 style={{ fontSize: 20, fontWeight: 500, margin: 0 }}>{userName}</h3>
                              <p className="mono" style={{ fontSize: 12, color: '#a0a8a4', margin: '4px 0 0' }}>
                                ID #HC-9482 · Age {userAge}{userDob ? ` · DOB ${userDob}` : ''}
                              </p>
                              <p style={{ fontSize: 13, color: '#a0a8a4', margin: '4px 0 0' }}>
                                Blood type: <strong style={{ color: '#2dd4bf', fontWeight: 500 }}>{userBloodGroup}</strong>
                              </p>
                            </div>
                          </div>

                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                              gap: 12,
                              paddingTop: 16,
                              borderTop: '1px solid rgba(238,241,239,0.1)',
                            }}
                          >
                            <div>
                              <p className="mono" style={{ fontSize: 11, color: '#76807c', margin: 0 }}>Organ donor</p>
                              <p style={{ fontSize: 13, fontWeight: 500, margin: '2px 0 0' }}>Registered yes</p>
                            </div>
                            <div>
                              <p className="mono" style={{ fontSize: 11, color: '#76807c', margin: 0 }}>Emergency phone</p>
                              <p className="mono" style={{ fontSize: 13, fontWeight: 500, margin: '2px 0 0' }}>{userEmergencyContact || 'Not set'}</p>
                            </div>
                            <div>
                              <p className="mono" style={{ fontSize: 11, color: '#76807c', margin: 0 }}>Tier</p>
                              <p style={{ fontSize: 13, fontWeight: 500, margin: '2px 0 0' }}>Level {currentLevel}</p>
                            </div>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="back"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                          style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: '#a0a8a4' }}
                        >
                          <p style={{ margin: 0, color: '#eef1ef', fontWeight: 500 }}>Clinical & insurer notes</p>
                          <p style={{ margin: 0 }}>Primary clinic: Metro Care Network (#AP-849)</p>
                          <p style={{ margin: 0 }}>Policy reference: SH-48201-WB</p>
                          <p style={{ margin: 0 }}>Allergies: {allergies.length ? allergies.join(', ') : 'None listed'}</p>
                          <p className="mono" style={{ fontSize: 11, color: '#76807c', marginTop: 8, marginBottom: 0 }}>
                            Summary generated for emergency first-responder review
                          </p>
                        </motion.div>
                      )}
                      </AnimatePresence>
                    </div>

                    {/* Scannable Emergency QR Passport & Export */}
                    <Card style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 12 }}>
                      <div style={{ padding: 10, background: '#ffffff', borderRadius: 12, border: '1px solid var(--border-hairline)' }}>
                        <QrMatrixSvg
                          value={passportQrPayload}
                          size={172}
                        />
                      </div>
                      <div>
                        <h4 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>Emergency summary QR</h4>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '4px 0 0', maxWidth: 260 }}>
                          Scan with any phone camera to open your live Emergency Health Passport card
                        </p>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 }}>
                        <a
                          href={passportQrPayload}
                          target="_blank"
                          rel="noreferrer"
                          style={{ ...btnSecondary, textDecoration: 'none' }}
                        >
                          <Eye size={15} strokeWidth={1.5} />
                          <span>Open card</span>
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const pngUrl = await generateQrPngDataUrl(passportQrPayload, 512);
                              downloadDataUrl('HealthCatch_Emergency_QR.png', pngUrl);
                              toast('Saved scannable QR image');
                            } catch {
                              toast('Could not export QR image', 'error');
                            }
                          }}
                          style={btnSecondary}
                        >
                          <QrCode size={15} strokeWidth={1.5} />
                          <span>Save QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const content = [
                              'HEALTHCATCH AI — EMERGENCY HEALTH PASSPORT',
                              `Name: ${userName}`,
                              `ID: #HC-9482`,
                              `Age: ${userAge}`,
                              `Date of Birth: ${userDob || 'Not set'}`,
                              `Blood Group: ${userBloodGroup}`,
                              `Emergency Contact: ${userEmergencyContact || 'Not set'}`,
                              `Allergies: ${allergies.join(', ') || 'None'}`,
                              `Medications: ${medications.map((m) => `${m.name} (${m.time})`).join(', ') || 'None'}`,
                              `Generated: ${new Date().toISOString()}`,
                            ].join('\n');
                            downloadTextFile('HealthCatch_Passport_Summary.txt', content);
                            toast('Downloaded passport summary');
                          }}
                          style={btnSecondary}
                        >
                          <Download size={15} strokeWidth={1.5} />
                          <span>Export summary</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print?.()}
                          style={btnSecondary}
                        >
                          <Printer size={15} strokeWidth={1.5} />
                          <span>Print</span>
                        </button>
                      </div>
                    </Card>
                  </div>

                  {/* Known Allergies */}
                  <Card>
                    <h3 style={{ fontSize: 16, fontWeight: 500, margin: '0 0 6px' }}>Known allergies and medical flags</h3>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 16px' }}>
                      Displayed on your passport card before clinical visits
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                      {allergies.map((item) => (
                        <span
                          key={item}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '4px 10px',
                            borderRadius: 6,
                            background: 'var(--negative-soft)',
                            color: 'var(--negative)',
                            fontSize: 12,
                            fontWeight: 500,
                          }}
                        >
                          <span>{item}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setAllergies((al) => al.filter((x) => x !== item));
                              toast(`Removed ${item}`);
                            }}
                            aria-label={`Remove ${item}`}
                            style={{ background: 'none', border: 'none', color: 'var(--negative)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                          >
                            <X size={13} strokeWidth={1.5} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8, maxWidth: 420 }}>
                      <input
                        type="text"
                        placeholder="Add allergy (e.g. Latex)"
                        value={newAllergyInput}
                        onChange={(e) => setNewAllergyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newAllergyInput.trim()) {
                            const next = newAllergyInput.trim();
                            if (!allergies.includes(next)) setAllergies((a) => [...a, next]);
                            setNewAllergyInput('');
                            toast(`Added ${next}`);
                          }
                        }}
                        style={{ ...inputBase, flex: 1 }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newAllergyInput.trim()) return;
                          const next = newAllergyInput.trim();
                          if (!allergies.includes(next)) setAllergies((a) => [...a, next]);
                          setNewAllergyInput('');
                          toast(`Added ${next}`);
                        }}
                        style={btnPrimary}
                      >
                        Add
                      </button>
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}

            {/* 3. HABIT COACH */}
            {activeTab === 'coach' && (
              <motion.div
                key="coach"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Habit coach"
                    title="Breathing pacer and recovery habits"
                    subtitle="Guided 4-7-8 breath pacing, synthesized ambient audio, and daily circadian checkpoints"
                  />

                  {/* 4-7-8 Breathing Pacer */}
                  <Card style={{ marginBottom: 20, textAlign: 'center', padding: '32px 20px' }}>
                    <h3 style={{ fontSize: 18, fontWeight: 500, margin: '0 0 6px' }}>4-7-8 breathing pacer</h3>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 460, margin: '0 auto 24px' }}>
                      Inhale for 4 seconds, hold for 7 seconds, and exhale for 8 seconds
                    </p>

                    <div style={{ display: 'grid', placeItems: 'center', minHeight: 192, marginBottom: 20 }}>
                      <motion.button
                        type="button"
                        onClick={() => setIsBreathingActive(!isBreathingActive)}
                        animate={{
                          scale: isBreathingActive
                            ? breathPhase === 'Inhale' || breathPhase === 'Hold'
                              ? 1.32
                              : 1.0
                            : 1.0,
                        }}
                        transition={{
                          duration: breathPhase === 'Inhale' ? 4 : breathPhase === 'Hold' ? 0 : 8,
                          ease: 'easeInOut',
                        }}
                        style={{
                          width: 132,
                          height: 132,
                          borderRadius: '50%',
                          border: '2px solid var(--accent)',
                          background: isBreathingActive ? 'var(--accent)' : 'var(--bg-raised)',
                          color: isBreathingActive ? 'var(--accent-fg)' : 'var(--text-primary)',
                          display: 'grid',
                          placeItems: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <div>
                          <p style={{ fontSize: 12, fontWeight: 500, margin: 0 }}>{breathPhase}</p>
                          <p className="mono" style={{ fontSize: 28, fontWeight: 500, margin: '4px 0 0' }}>{breathCountdown}s</p>
                        </div>
                      </motion.button>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setIsBreathingActive(!isBreathingActive)}
                        style={isBreathingActive ? { ...btnSecondary, borderColor: 'var(--negative)', color: 'var(--negative)' } : btnPrimary}
                      >
                        {isBreathingActive ? <Pause size={15} strokeWidth={1.5} /> : <Play size={15} strokeWidth={1.5} />}
                        <span>{isBreathingActive ? 'Pause' : 'Start session'}</span>
                      </button>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        Completed cycles: {breathCyclesCompleted}
                      </span>
                    </div>
                  </Card>

                  {/* Web Audio Ambient Soundscape */}
                  <Card style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Volume2 size={18} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                        <h3 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>Ambient focus & sleep soundscapes</h3>
                      </div>
                      <span className="mono" style={{ fontSize: 12, color: isPlayingSoundscape ? 'var(--positive)' : 'var(--text-muted)' }}>
                        {isPlayingSoundscape ? 'Playing' : 'Stopped'}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
                      {SOUNDSCAPE_TRACKS.map((track) => {
                        const selected = activeSoundscape === track.id;
                        return (
                          <button
                            key={track.id}
                            type="button"
                            onClick={() => toggleSoundscape(track.id)}
                            style={{
                              textAlign: 'left',
                              padding: 16,
                              borderRadius: 12,
                              cursor: 'pointer',
                              background: selected ? 'var(--accent-soft)' : 'var(--bg-page)',
                              border: `1px solid ${selected ? 'var(--accent)' : 'var(--border-hairline)'}`,
                              color: 'var(--text-primary)',
                            }}
                          >
                            <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 4px' }}>{track.label}</p>
                            <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>{track.tone}</p>
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--border-hairline)' }}>
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                        Selected: <strong style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{activeSoundscape}</strong>
                      </span>
                      <button type="button" onClick={() => toggleSoundscape(activeSoundscape)} style={btnSecondary}>
                        {isPlayingSoundscape ? 'Stop audio' : 'Play soundscape'}
                      </button>
                    </div>
                  </Card>

                  {/* Daily Action Plan */}
                  <Card>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                      <h3 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>Daily habit anchors</h3>
                      <button
                        type="button"
                        onClick={() => handleNav('chat')}
                        style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 13, fontWeight: 500, cursor: 'pointer', padding: 0 }}
                      >
                        Ask AI chat
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                      {[
                        { title: 'Morning outdoor light', detail: '10 minutes shortly after waking anchors circadian rhythm.', time: '08:00', xp: 40 },
                        { title: 'Post-lunch walk', detail: '15 minutes of gentle walking blunts post-meal glucose spikes.', time: '13:30', xp: 50 },
                        { title: 'Electrolyte replenishment', detail: 'Maintain sodium and magnesium balance after exercise.', time: '16:00', xp: 30 },
                        { title: 'Screen dimming window', detail: 'Lower blue-light brightness 30 minutes prior to sleep.', time: '22:30', xp: 60 },
                      ].map((item) => {
                        const done = Boolean(completedHabits[item.title]);
                        return (
                          <button
                            key={item.title}
                            type="button"
                            onClick={() => {
                              setCompletedHabits((prev) => ({ ...prev, [item.title]: !done }));
                              setUserXP((prev) => Math.max(0, prev + (done ? -item.xp : item.xp)));
                              toast(done ? `Unchecked ${item.title}` : `Completed ${item.title} (+${item.xp} XP)`);
                            }}
                            style={{
                              textAlign: 'left',
                              padding: 16,
                              borderRadius: 12,
                              background: done ? 'var(--accent-soft)' : 'var(--bg-page)',
                              border: `1px solid ${done ? 'var(--accent)' : 'var(--border-hairline)'}`,
                              color: 'var(--text-primary)',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                              <span className="mono" style={{ fontSize: 11, color: 'var(--accent)' }}>{item.time}</span>
                              <span className="mono" style={{ fontSize: 11, color: done ? 'var(--positive)' : 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                {done ? <><Check size={12} strokeWidth={2} /> Done</> : `+${item.xp} XP`}
                              </span>
                            </div>
                            <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 4px' }}>{item.title}</h4>
                            <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>{item.detail}</p>
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}

            {/* 4. SMART CHALLENGES */}
            {activeTab === 'challenges' && (
              <motion.div
                key="challenges"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Habits & challenges"
                    title="Challenges and community standings"
                    subtitle="Daily step and hydration challenges sync directly with your dashboard logs"
                  />

                  <Card style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                      <div>
                        <p className="mono" style={{ fontSize: 12, color: 'var(--accent)', margin: 0 }}>Current tier</p>
                        <h3 style={{ fontSize: 20, fontWeight: 500, margin: '4px 0 0' }}>Level {currentLevel} · Active contributor</h3>
                        <p className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '4px 0 0' }}>
                          {userXP} XP earned · {Math.max(0, nextLevelThreshold - userXP)} XP to Level {currentLevel + 1}
                        </p>
                      </div>
                      <div style={{ width: 220 }}>
                        <div style={{ height: 8, borderRadius: 4, background: 'var(--bg-raised)', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${Math.min(100, ((userXP % 250) / 250) * 100)}%`,
                              height: '100%',
                              background: 'var(--accent)',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </Card>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 24 }}>
                    {syncedChallenges.map((c) => {
                      const pct = Math.min(100, Math.round((c.current / c.goal) * 100));
                      const isComplete = pct >= 100;
                      const isClaimed = claimedChallenges[c.id];
                      return (
                        <Card key={c.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                            <div>
                              <h4 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>{c.title}</h4>
                              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>+{c.xp} XP</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setChallenges((prev) => prev.map((ch) => (ch.id === c.id ? { ...ch, joined: !ch.joined } : ch)));
                                toast(c.joined ? `Left ${c.title}` : `Joined ${c.title}`);
                              }}
                              style={{
                                height: 28,
                                padding: '0 10px',
                                borderRadius: 6,
                                border: `1px solid ${c.joined ? 'var(--accent)' : 'var(--border-hairline)'}`,
                                background: c.joined ? 'var(--accent-soft)' : 'transparent',
                                color: c.joined ? 'var(--accent)' : 'var(--text-secondary)',
                                fontSize: 12,
                                fontWeight: 500,
                                cursor: 'pointer',
                              }}
                            >
                              {c.joined ? 'Active' : 'Join'}
                            </button>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                            <span>Progress</span>
                            <span className="mono">{pct}% ({c.current}/{c.goal} {c.unit})</span>
                          </div>

                          <div style={{ height: 6, borderRadius: 4, background: 'var(--bg-raised)', overflow: 'hidden', marginBottom: isComplete ? 12 : 0 }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: isComplete ? 'var(--positive)' : 'var(--accent)' }} />
                          </div>

                          {isComplete && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isClaimed) {
                                  setUserXP((x) => x + c.xp);
                                  setClaimedChallenges((p) => ({ ...p, [c.id]: true }));
                                  toast(`Claimed +${c.xp} XP`);
                                }
                              }}
                              disabled={isClaimed}
                              style={isClaimed ? { ...btnSecondary, width: '100%', height: 32, fontSize: 12 } : { ...btnPrimary, width: '100%', height: 32, fontSize: 12 }}
                            >
                              {isClaimed ? 'Claimed' : `Claim +${c.xp} XP`}
                            </button>
                          )}
                        </Card>
                      );
                    })}
                  </div>

                  <Card>
                    <h3 style={{ fontSize: 16, fontWeight: 500, margin: '0 0 16px' }}>Community standings</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {[
                        { name: 'Ankita Halder', xp: 1420, streak: '24 days' },
                        { name: 'Dr. Sneha Roy', xp: 1280, streak: '18 days' },
                        { name: `${userName} (You)`, xp: userXP, streak: '14 days', self: true },
                        { name: 'Rahul Bose', xp: 790, streak: '9 days' },
                        { name: 'Priya Sengupta', xp: 680, streak: '7 days' },
                      ]
                        .sort((a, b) => b.xp - a.xp)
                        .map((row, idx) => (
                          <div
                            key={row.name}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '12px 12px',
                              borderRadius: 12,
                              background: row.self ? 'var(--accent-soft)' : 'var(--bg-page)',
                              border: `1px solid ${row.self ? 'var(--accent)' : 'var(--border-hairline)'}`,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <span className="mono" style={{ width: 24, fontSize: 13, color: 'var(--text-muted)' }}>#{idx + 1}</span>
                              <UserAvatar name={row.name.replace(' (You)', '')} size={32} />
                              <div>
                                <p style={{ fontSize: 13, fontWeight: 500, margin: 0 }}>{row.name}</p>
                                <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>{row.streak} streak</p>
                              </div>
                            </div>
                            <span className="mono" style={{ fontSize: 13, color: 'var(--accent)' }}>{row.xp} XP</span>
                          </div>
                        ))}
                    </div>
                  </Card>
                </div>
              </motion.div>
            )}

            {/* 5. CONSULT SPECIALISTS */}
            {activeTab === 'doctors' && (
              <motion.div
                key="doctors"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Specialists"
                    title="Consult verified practitioners"
                    subtitle={
                      isGuest
                        ? 'Preview verified practitioners — sign in to book consultations, send messages, or join video calls'
                        : 'Manage booked appointments, message specialists, or join a live video room'
                    }
                  />

                  {isGuest && (
                    <Card
                      style={{
                        marginBottom: 20,
                        padding: '14px 16px',
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--border-strong)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Lock size={16} strokeWidth={1.6} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                          Demo view-only mode: you can browse and filter verified practitioners, but booking, messaging, and video consultations require a member account.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRequireSignIn('specialist consultations & booking', 'signup')}
                        style={{ ...btnPrimary, height: 34, fontSize: 12 }}
                      >
                        Sign in to book
                      </button>
                    </Card>
                  )}

                  {!isGuest && bookedAppointments.length > 0 && (
                    <Card style={{ marginBottom: 20 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <h3 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>Your booked appointments</h3>
                        <span className="mono" style={{ fontSize: 12, color: 'var(--accent)' }}>{bookedAppointments.length} scheduled</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {bookedAppointments.map((apt, idx) => {
                          const docObj = MOCK_DOCTORS_LIST.find((d) => d.id === apt.doctorId) || {
                            id: apt.doctorId || idx,
                            name: apt.doctorName,
                            spec: 'Specialist',
                            fee: 'Included',
                          };
                          return (
                            <div
                              key={apt.id || idx}
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                padding: 12,
                                borderRadius: 12,
                                background: 'var(--bg-page)',
                                border: '1px solid var(--border-hairline)',
                              }}
                            >
                              <div>
                                <p style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>{apt.doctorName}</p>
                                <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                                  {apt.date} · {apt.slot} · {apt.type === 'video' ? 'Video consult' : 'In clinic'}
                                  {apt.reason ? ` — ${apt.reason}` : ''}
                                </p>
                              </div>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {apt.type === 'video' && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveVideoCallDoctor(docObj)}
                                    style={{ ...btnPrimary, height: 32, padding: '0 12px', fontSize: 12 }}
                                  >
                                    <Video size={14} strokeWidth={1.5} />
                                    <span>Join video</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openChatWithSpecialist(docObj)}
                                  style={{ ...btnSecondary, height: 32, padding: '0 10px', fontSize: 12 }}
                                >
                                  Message
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReschedulingAppointment({ ...apt, _index: idx });
                                    setSelectedDoctorForBooking(docObj);
                                  }}
                                  style={{ ...btnSecondary, height: 32, padding: '0 10px', fontSize: 12 }}
                                >
                                  Reschedule
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBookedAppointments((prev) =>
                                      prev.filter((item, itemIdx) => (apt.id ? item.id !== apt.id : itemIdx !== idx))
                                    );
                                    toast(`Canceled appointment with ${apt.doctorName}`);
                                  }}
                                  style={{ ...btnSecondary, height: 32, padding: '0 10px', fontSize: 12, color: 'var(--negative)' }}
                                >
                                  Cancel
                                </button>
                                <AppointmentCalendarActions apt={apt} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </Card>
                  )}

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                      <Search size={15} strokeWidth={1.5} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        placeholder="Search"
                        value={doctorSearch}
                        onChange={(e) => setDoctorSearch(e.target.value)}
                        style={{ ...inputBase, paddingLeft: 36 }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {['All', 'Cardiologist', 'Clinical Psychologist', 'General Physician', 'Dermatologist'].map((spec) => {
                        const active = doctorSpecFilter === spec;
                        return (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => setDoctorSpecFilter(spec)}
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
                            {spec}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                    {MOCK_DOCTORS_LIST.filter(
                      (d) =>
                        (doctorSpecFilter === 'All' || d.spec.toLowerCase().includes(doctorSpecFilter.toLowerCase())) &&
                        (!doctorSearch ||
                          d.name.toLowerCase().includes(doctorSearch.toLowerCase()) ||
                          d.spec.toLowerCase().includes(doctorSearch.toLowerCase()))
                    ).map((doc) => (
                      <Card key={doc.id} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                              <UserAvatar name={doc.name} size={44} />
                              <div>
                                <h4 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>{doc.name}</h4>
                                <p style={{ fontSize: 12, color: 'var(--accent)', margin: '2px 0 0' }}>{doc.spec}</p>
                              </div>
                            </div>
                            <span className="mono" style={{ fontSize: 12, color: 'var(--positive)' }}>{doc.rating}/5</span>
                          </div>
                          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <MapPin size={14} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                            <span>{doc.clinic}</span>
                          </p>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
                            <span className="mono">{doc.exp}</span>
                            <span className="mono" style={{ color: 'var(--text-primary)' }}>{doc.fee}</span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          {isGuest ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleRequireSignIn(`booking with ${doc.name}`, 'signup')}
                                style={{
                                  ...btnSecondary,
                                  flex: 1,
                                  color: 'var(--text-secondary)',
                                  borderStyle: 'dashed',
                                }}
                              >
                                <Lock size={14} strokeWidth={1.6} />
                                <span>Sign in to book</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRequireSignIn(`messaging ${doc.name}`)}
                                style={{ ...btnSecondary, padding: '0 12px', opacity: 0.55 }}
                                title="Sign in to message specialist"
                                aria-label={`Sign in to message ${doc.name}`}
                              >
                                <MessageSquareText size={15} strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRequireSignIn(`video consults with ${doc.name}`)}
                                style={{ ...btnSecondary, opacity: 0.55 }}
                                title="Sign in for video consults"
                                aria-label={`Sign in for video consult with ${doc.name}`}
                              >
                                <Video size={15} strokeWidth={1.5} />
                                <span>Locked</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <button type="button" onClick={() => setSelectedDoctorForBooking(doc)} style={{ ...btnPrimary, flex: 1 }}>
                                Book
                              </button>
                              <button type="button" onClick={() => openChatWithSpecialist(doc)} style={{ ...btnSecondary, padding: '0 12px' }} title={`Message ${doc.name}`}>
                                <MessageSquareText size={15} strokeWidth={1.5} />
                              </button>
                              <button type="button" onClick={() => setActiveVideoCallDoctor(doc)} style={btnSecondary}>
                                <Video size={15} strokeWidth={1.5} />
                                <span>Video</span>
                              </button>
                            </>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 6. MULTIMODAL AI CHAT */}
            {activeTab === 'chat' && (
              <motion.div
                key="chat"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  padding: isMobile ? '16px 16px 80px' : '24px 32px 24px',
                  maxWidth: 960,
                  margin: '0 auto',
                  width: '100%',
                }}
              >
                <AiAssistantPanel
                  id="full-ai-bot"
                  messagesByMode={chatThreads}
                  setMessagesByMode={setChatThreads}
                  mode={chatMode}
                  setMode={setChatMode}
                  statusLabel={apiStatusLabel}
                  apiKeyConfigured={apiHealth.apiKeyConfigured}
                  variant="full"
                  isMobile={isMobile}
                  isDemo={isGuest}
                  onRequireAuth={() => handleRequireSignIn('unlimited AI chat & lab uploads', 'signup')}
                />
              </motion.div>
            )}

            {/* 7. MEDICAL VAULT */}
            {activeTab === 'labs' && (
              <motion.div
                key="labs"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <LabTrendsView
                  readings={labReadings}
                  setReadings={setLabReadings}
                  isGuest={isGuest}
                  onRequireAuth={(label) => handleRequireSignIn(label, 'signup')}
                />
              </motion.div>
            )}

            {activeTab === 'vaccines' && (
              <motion.div
                key="vaccines"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <VaccinationsView
                  vaccinations={vaccinations}
                  setVaccinations={setVaccinations}
                  userAge={activeFamilyProfile?.age ?? userAge}
                  userGender={metricsGender}
                  isGuest={isGuest}
                  onRequireAuth={(label) => handleRequireSignIn(label, 'signup')}
                />
              </motion.div>
            )}

            {activeTab === 'family' && (
              <motion.div
                key="family"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <FamilyProfilesView
                  profiles={familyProfiles}
                  setProfiles={setFamilyProfiles}
                  activeProfileId={activeFamilyId}
                  setActiveProfileId={setActiveFamilyId}
                  isGuest={isGuest}
                  onRequireAuth={(label) => handleRequireSignIn(label, 'signup')}
                />
              </motion.div>
            )}

            {activeTab === 'wearables' && (
              <motion.div
                key="wearables"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <WearablesSyncView
                  wearableState={wearableState}
                  setWearableState={setWearableState}
                  currentMetrics={{
                    steps: dailySteps,
                    sleepHours,
                    heartRate: restingHeartRate,
                    waterLiters: waterGlasses * 0.25,
                  }}
                  onApplyMetrics={(updates) => {
                    if (typeof updates.steps === 'number') setDailySteps(updates.steps);
                    if (typeof updates.sleepHours === 'number') setSleepHours(updates.sleepHours);
                    if (typeof updates.heartRate === 'number') setRestingHeartRate(updates.heartRate);
                    if (typeof updates.waterLiters === 'number') setWaterGlasses(Math.max(0, Math.round(updates.waterLiters / 0.25)));
                  }}
                  isGuest={isGuest}
                  onRequireAuth={(label) => handleRequireSignIn(label, 'signup')}
                />
              </motion.div>
            )}

            {activeTab === 'vault' && (
              <motion.div
                key="vault"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Document repository"
                    title="Medical Vault"
                    subtitle={
                      isGuest
                        ? 'Preview sample medical records — sign in to upload, download, or manage personal documents'
                        : 'Organize blood panels, imaging summaries, prescriptions, and vaccine records in local session storage'
                    }
                    action={
                      isGuest ? (
                        <button
                          type="button"
                          onClick={() => handleRequireSignIn('adding Medical Vault records', 'signup')}
                          style={{ ...btnSecondary, borderStyle: 'dashed' }}
                        >
                          <Lock size={15} strokeWidth={1.6} />
                          <span>Sign in to add records</span>
                        </button>
                      ) : (
                        <button type="button" onClick={() => setIsAddDocOpen(true)} style={btnPrimary}>
                          <Plus size={16} strokeWidth={1.5} />
                          <span>Add record</span>
                        </button>
                      )
                    }
                  />

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                      <Search size={15} strokeWidth={1.5} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        placeholder="Search"
                        value={vaultSearch}
                        onChange={(e) => setVaultSearch(e.target.value)}
                        style={{ ...inputBase, paddingLeft: 36 }}
                      />
                    </div>
                    {['All', 'Lab Reports', 'Prescriptions', 'Vaccines'].map((cat) => {
                      const active = vaultCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setVaultCategory(cat)}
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
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: 16 }}>
                    {vaultDocuments
                      .filter(
                        (d) =>
                          (vaultCategory === 'All' || d.category === vaultCategory) &&
                          (!vaultSearch || d.name.toLowerCase().includes(vaultSearch.toLowerCase()))
                      )
                      .map((doc) => (
                        <Card key={doc.id} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                              <FileText size={18} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} />
                              <span className="mono" style={{ fontSize: 11, color: 'var(--accent)' }}>{doc.category}</span>
                            </div>
                            <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {doc.name}
                            </h4>
                            <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '0 0 8px' }}>
                              {doc.date} · {doc.size}
                            </p>
                            {doc.summary && (
                              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>{doc.summary}</p>
                            )}
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                            <button
                              type="button"
                              onClick={() => setPreviewDocument(doc)}
                              style={{ ...btnSecondary, width: '100%', height: 32, padding: '0 10px', fontSize: 12 }}
                            >
                              <Eye size={14} strokeWidth={1.5} />
                              <span>Preview</span>
                            </button>
                            {isGuest ? (
                              <button
                                type="button"
                                onClick={() => handleRequireSignIn('downloading or managing Medical Vault records')}
                                style={{ ...btnSecondary, width: '100%', height: 32, padding: '0 10px', fontSize: 12, opacity: 0.65 }}
                              >
                                <Lock size={13} strokeWidth={1.6} />
                                <span>View only</span>
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setShareModalDoc(doc)}
                                  title="Create expiring share link"
                                  style={{ ...btnSecondary, width: '100%', height: 32, padding: '0 10px', fontSize: 12 }}
                                >
                                  <Link2 size={14} strokeWidth={1.5} />
                                  <span>Share</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadDocument(doc)}
                                  style={{ ...btnSecondary, width: '100%', height: 32, padding: '0 10px', fontSize: 12 }}
                                >
                                  <Download size={14} strokeWidth={1.5} />
                                  <span>Download</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVaultDocuments((prev) => prev.filter((d) => d.id !== doc.id));
                                    toast(`Removed ${doc.name}`);
                                  }}
                                  style={{ ...btnSecondary, width: '100%', height: 32, padding: '0 10px', fontSize: 12, color: 'var(--negative)', borderColor: 'var(--border-hairline)' }}
                                >
                                  <Trash2 size={13} strokeWidth={1.5} />
                                  <span>Remove</span>
                                </button>
                              </>
                            )}
                          </div>
                        </Card>
                      ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 8. CLINICAL TOOLS */}
            {activeTab === 'tools' && (
              <motion.div
                key="tools"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Clinical calculators"
                    title="Symptom triage and metabolic utilities"
                    subtitle="Urgency screening and Mifflin-St Jeor energy expenditure estimates"
                  />

                  <div className="hc-two-col-equal">
                    {/* Symptom Triage */}
                    <Card>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                        <h3 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>Symptom triage check</h3>
                        {isGuest && (
                          <span
                            className="mono"
                            style={{
                              fontSize: 11,
                              padding: '2px 8px',
                              borderRadius: 6,
                              background: demoTriageBlocked ? 'var(--negative-soft)' : 'var(--bg-raised)',
                              border: `1px solid ${demoTriageBlocked ? 'var(--negative)' : 'var(--border-hairline)'}`,
                              color: demoTriageBlocked ? 'var(--negative)' : 'var(--text-secondary)',
                            }}
                          >
                            Demo · {demoTriageRemaining}/{DEMO_TRIAGE_LIMIT} checks left
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 16px' }}>
                        Screens duration, severity, and red-flag indicators
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
                            Symptom description
                          </label>
                          <input
                            type="text"
                            placeholder="Frontal headache with mild photophobia"
                            value={symptomInput}
                            onChange={(e) => setSymptomInput(e.target.value)}
                            style={inputBase}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                          <div>
                            <label className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                              Duration: {symptomDays}d
                            </label>
                            <input
                              type="range"
                              min="1"
                              max="14"
                              value={symptomDays}
                              onChange={(e) => setSymptomDays(Number(e.target.value))}
                              style={{ width: '100%', accentColor: 'var(--accent)' }}
                            />
                          </div>
                          <div>
                            <label className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                              Severity: {symptomSeverity}/10
                            </label>
                            <input
                              type="range"
                              min="1"
                              max="10"
                              value={symptomSeverity}
                              onChange={(e) => setSymptomSeverity(Number(e.target.value))}
                              style={{ width: '100%', accentColor: 'var(--accent)' }}
                            />
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                            <input type="checkbox" checked={hasFever} onChange={(e) => setHasFever(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                            Fever
                          </label>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                            <input type="checkbox" checked={hasChestPain} onChange={(e) => setHasChestPain(e.target.checked)} style={{ accentColor: 'var(--negative)' }} />
                            Chest pain
                          </label>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                            <input type="checkbox" checked={hasShortnessOfBreath} onChange={(e) => setHasShortnessOfBreath(e.target.checked)} style={{ accentColor: 'var(--negative)' }} />
                            Shortness of breath
                          </label>
                        </div>

                        {demoTriageBlocked ? (
                          <button
                            type="button"
                            onClick={() => handleRequireSignIn('unlimited clinical symptom triage', 'signup')}
                            style={{ ...btnSecondary, width: '100%', height: 40, borderColor: 'var(--accent)', color: 'var(--accent)' }}
                          >
                            <Lock size={14} strokeWidth={1.6} />
                            <span>Demo limit reached · Sign in to continue</span>
                          </button>
                        ) : (
                          <button type="button" onClick={runSymptomTriage} disabled={isTriaging} style={{ ...btnPrimary, width: '100%', height: 40 }}>
                            {isTriaging ? 'Evaluating...' : 'Evaluate urgency'}
                          </button>
                        )}
                      </div>

                      {triageResult && (
                        <div
                          style={{
                            padding: 16,
                            borderRadius: 12,
                            background: triageResult.tier === 'EMERGENCY' ? 'var(--negative-soft)' : 'var(--bg-page)',
                            border: `1px solid ${triageResult.tier === 'EMERGENCY' ? 'var(--negative)' : 'var(--border-hairline)'}`,
                          }}
                        >
                          <p className="mono" style={{ fontSize: 11, color: triageResult.tier === 'EMERGENCY' ? 'var(--negative)' : 'var(--accent)', margin: 0 }}>
                            {triageResult.tier} · Risk {triageResult.risk_score}/10
                          </p>
                          <p style={{ fontSize: 13, fontWeight: 500, margin: '4px 0 0' }}>{triageResult.urgency}</p>
                          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '4px 0 0' }}>{triageResult.recommendation}</p>
                        </div>
                      )}
                    </Card>

                    {/* Metabolic Calculator */}
                    <Card>
                      <h3 style={{ fontSize: 16, fontWeight: 500, margin: '0 0 4px' }}>Metabolic & cardio zones</h3>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 16px' }}>
                        Computes BMI, BMR, TDEE, daily water intake, and heart-rate zones
                      </p>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                        <div>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Weight (kg)</label>
                          <input type="number" min={10} max={400} value={metricsWeight} onChange={(e) => setMetricsWeight(Number(e.target.value))} style={inputBase} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Height (cm)</label>
                          <input type="number" min={40} max={260} value={metricsHeight} onChange={(e) => setMetricsHeight(Number(e.target.value))} style={inputBase} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Age</label>
                          <input type="number" min={1} max={115} value={metricsAge} onChange={(e) => setMetricsAge(Number(e.target.value))} style={inputBase} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Gender</label>
                          <select value={metricsGender} onChange={(e) => setMetricsGender(e.target.value)} style={{ ...inputBase, cursor: 'pointer' }}>
                            <option value="male">Male</option>
                            <option value="female">Female</option>
                            <option value="unspecified">Other</option>
                          </select>
                        </div>
                        <div style={{ gridColumn: 'span 2' }}>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Activity level</label>
                          <select value={metricsActivity} onChange={(e) => setMetricsActivity(e.target.value)} style={{ ...inputBase, cursor: 'pointer' }}>
                            <option value="sedentary">Sedentary (minimal exercise)</option>
                            <option value="light">Light (1–3 days/week)</option>
                            <option value="moderate">Moderate (4–5 days/week)</option>
                            <option value="active">Active (daily intensive exercise)</option>
                            <option value="very_active">Very active (athletic training)</option>
                          </select>
                        </div>
                      </div>

                      <button type="button" onClick={runCalculateMetrics} disabled={isCalculatingMetrics} style={{ ...btnPrimary, width: '100%', height: 40, marginBottom: 16 }}>
                        {isCalculatingMetrics ? 'Calculating...' : 'Compute metrics'}
                      </button>

                      {metricsResult && (
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: 12,
                            padding: 16,
                            borderRadius: 12,
                            background: 'var(--bg-page)',
                            border: '1px solid var(--border-hairline)',
                          }}
                        >
                          <div>
                            <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>BMI</p>
                            <p className="tabular" style={{ fontSize: 14, fontWeight: 500, margin: '2px 0 0' }}>
                              {metricsResult.bmi} ({metricsResult.bmi_category})
                            </p>
                          </div>
                          <div>
                            <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>BMR</p>
                            <p className="tabular" style={{ fontSize: 14, fontWeight: 500, margin: '2px 0 0' }}>{metricsResult.bmr_calories} kcal</p>
                          </div>
                          <div>
                            <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>TDEE</p>
                            <p className="tabular" style={{ fontSize: 14, fontWeight: 500, margin: '2px 0 0' }}>{metricsResult.tdee_calories} kcal/day</p>
                          </div>
                          <div>
                            <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>Hydration / Aerobic HR</p>
                            <p className="tabular" style={{ fontSize: 13, fontWeight: 500, margin: '2px 0 0' }}>
                              {metricsResult.daily_water_liters} L · {metricsResult.aerobic_zone}
                            </p>
                          </div>
                        </div>
                      )}
                    </Card>
                  </div>
                </div>
              </motion.div>
            )}

            {/* 9. MARKETPLACE */}
            {activeTab === 'market' && (
              <motion.div
                key="market"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Pharmacy & devices"
                    title="Health Marketplace"
                    subtitle="Browse supplements, home diagnostic cuffs, and recovery supplies"
                    action={
                      <button type="button" onClick={() => setIsCartOpen(true)} style={btnPrimary}>
                        <ShoppingCart size={16} strokeWidth={1.5} />
                        <span>Cart ({cart.reduce((a, b) => a + b.qty, 0)})</span>
                      </button>
                    }
                  />

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                      <Search size={15} strokeWidth={1.5} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        placeholder="Search"
                        value={marketSearch}
                        onChange={(e) => setMarketSearch(e.target.value)}
                        style={{ ...inputBase, paddingLeft: 36 }}
                      />
                    </div>
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'supplements', label: 'Supplements' },
                      { id: 'devices', label: 'Devices' },
                      { id: 'wellness', label: 'Wellness' },
                    ].map((cat) => {
                      const active = marketFilter === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setMarketFilter(cat.id)}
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
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16 }}>
                    {INITIAL_MARKET_ITEMS.filter(
                      (i) =>
                        (marketFilter === 'all' || i.category === marketFilter) &&
                        (!marketSearch || i.title.toLowerCase().includes(marketSearch.toLowerCase()))
                    ).map((item) => (
                      <Card key={item.id} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
                        <div>
                          <Pill size={18} strokeWidth={1.5} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
                          <h4 style={{ fontSize: 15, fontWeight: 500, margin: '0 0 4px' }}>{item.title}</h4>
                          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 10px' }}>{item.desc}</p>
                          <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>{item.shop}</p>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--border-hairline)' }}>
                          <span className="mono" style={{ fontSize: 16, fontWeight: 500 }}>₹{item.price.toLocaleString()}</span>
                          <button type="button" onClick={() => addToCart(item)} style={btnPrimary}>
                            Add to cart
                          </button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 10. HEALTH CIRCLE FEED */}
            {activeTab === 'home' && (
              <motion.div
                key="home"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 680, margin: '0 auto' }}>
                  <SectionHeader
                    label="Community"
                    title="Health Circle"
                    subtitle="Peer progress notes and practical habits"
                  />

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
                    {['For you', 'Following', 'Trending', 'Clinical tips'].map((tab) => {
                      const active = feedFilterTab === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setFeedFilterTab(tab)}
                          style={{
                            height: 32,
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
                          {tab}
                        </button>
                      );
                    })}
                  </div>

                  {/* Post Composer */}
                  <Card style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
                      <UserAvatar src={userPhoto} name={userName} size={36} />
                      <input
                        type="text"
                        placeholder="Share a habit milestone or question"
                        value={newPostText}
                        onChange={(e) => setNewPostText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newPostText.trim()) {
                            setFeedPosts((prev) => [
                              {
                                id: Date.now(),
                                name: userName,
                                time: 'Just now',
                                text: newPostText.trim(),
                                likes: 1,
                                liked: true,
                                comments: 0,
                                category: newPostCategory,
                                following: true,
                              },
                              ...prev,
                            ]);
                            setNewPostText('');
                            toast('Post published');
                          }
                        }}
                        style={{ ...inputBase, flex: 1 }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {['Fitness', 'Mental Health', 'Nutrition', 'Recovery'].map((cat) => {
                          const active = newPostCategory === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setNewPostCategory(cat)}
                              style={{
                                height: 28,
                                padding: '0 10px',
                                borderRadius: 6,
                                border: `1px solid ${active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                                background: active ? 'var(--accent-soft)' : 'transparent',
                                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                                fontSize: 12,
                                cursor: 'pointer',
                              }}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newPostText.trim()) return;
                          setFeedPosts((prev) => [
                            {
                              id: Date.now(),
                              name: userName,
                              time: 'Just now',
                              text: newPostText.trim(),
                              likes: 1,
                              liked: true,
                              comments: 0,
                              category: newPostCategory,
                              following: true,
                            },
                            ...prev,
                          ]);
                          setNewPostText('');
                          toast('Post published');
                        }}
                        disabled={!newPostText.trim()}
                        style={{ ...btnPrimary, opacity: newPostText.trim() ? 1 : 0.45 }}
                      >
                        Publish
                      </button>
                    </div>
                  </Card>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {visibleFeedPosts.map((post) => (
                      <Card key={post.id}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <UserAvatar name={post.name} size={36} />
                            <div>
                              <p style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>{post.name}</p>
                              <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                                {post.time} · {post.category}
                              </p>
                            </div>
                          </div>
                          {post.name !== userName ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFeedPosts((prev) =>
                                  prev.map((p) => (p.id === post.id ? { ...p, following: !p.following } : p))
                                );
                                toast(post.following ? `Unfollowed ${post.name}` : `Following ${post.name}`);
                              }}
                              style={{
                                height: 28,
                                padding: '0 10px',
                                borderRadius: 6,
                                border: `1px solid ${post.following ? 'var(--accent)' : 'var(--border-hairline)'}`,
                                background: post.following ? 'var(--accent-soft)' : 'transparent',
                                color: post.following ? 'var(--accent)' : 'var(--text-secondary)',
                                fontSize: 12,
                                fontWeight: 500,
                                cursor: 'pointer',
                              }}
                            >
                              {post.following ? 'Following' : 'Follow'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label="Delete post"
                              onClick={() => {
                                setFeedPosts((prev) => prev.filter((p) => p.id !== post.id));
                                toast('Removed post');
                              }}
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 6,
                                border: '1px solid var(--border-hairline)',
                                background: 'transparent',
                                color: 'var(--text-muted)',
                                display: 'grid',
                                placeItems: 'center',
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={13} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                        <p style={{ fontSize: 14, lineHeight: 1.55, margin: '0 0 14px' }}>{post.text}</p>
                        <div style={{ display: 'flex', gap: 20, borderTop: '1px solid var(--border-hairline)', paddingTop: 12 }}>
                          <button
                            type="button"
                            onClick={() =>
                              setFeedPosts((prev) =>
                                prev.map((p) =>
                                  p.id === post.id ? { ...p, likes: p.liked ? p.likes - 1 : p.likes + 1, liked: !p.liked } : p
                                )
                              )
                            }
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: 'none',
                              border: 'none',
                              color: post.liked ? 'var(--accent)' : 'var(--text-secondary)',
                              fontSize: 13,
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            <ThumbsUp size={15} strokeWidth={1.5} />
                            <span className="mono">{post.likes}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveCommentsPost(post)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-secondary)',
                              fontSize: 13,
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            <MessageCircle size={15} strokeWidth={1.5} />
                            <span className="mono">{(postComments[post.id] || []).length || post.comments}</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (navigator.share) {
                                try {
                                  await navigator.share({ title: `${post.name} on HealthCatch AI`, text: post.text, url: window.location.href });
                                  return;
                                } catch {
                                  // user dismissed native share; fall back to clipboard
                                }
                              }
                              navigator.clipboard?.writeText(`${post.name}: "${post.text}" — ${window.location.href}`);
                              toast('Post link copied');
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-secondary)',
                              fontSize: 13,
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            <Share2 size={15} strokeWidth={1.5} />
                            <span>Share</span>
                          </button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 11. HEALTH GROUPS */}
            {activeTab === 'groups' && (
              <motion.div
                key="groups"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Groups"
                    title="Health groups"
                    subtitle="Focus cohorts organized by chronic care, mobility, sleep, and nutrition goals"
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16 }}>
                    {HEALTH_GROUPS.map((g) => {
                      const gJoined = joinedGroups[g.id] ?? g.joined;
                      return (
                        <Card key={g.id} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
                              <div>
                                <h4 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>{g.name}</h4>
                                <span className="mono" style={{ fontSize: 11, color: 'var(--accent)' }}>{g.category}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setJoinedGroups((prev) => ({ ...prev, [g.id]: !gJoined }));
                                  toast(gJoined ? `Left ${g.name}` : `Joined ${g.name}`);
                                }}
                                style={gJoined ? { ...btnSecondary, height: 32, padding: '0 12px', fontSize: 12 } : { ...btnPrimary, height: 32, padding: '0 12px', fontSize: 12 }}
                              >
                                {gJoined ? 'Leave' : 'Join'}
                              </button>
                            </div>
                            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>{g.desc}</p>
                          </div>

                          <div>
                            <div style={{ padding: '12px 12px', borderRadius: 8, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)', marginBottom: 12 }}>
                              <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>Current cohort goal</p>
                              <p style={{ fontSize: 12, fontWeight: 500, margin: '2px 0 0' }}>{g.challenge}</p>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                              <span className="mono" style={{ color: 'var(--text-muted)' }}>{g.members.toLocaleString()} members</span>
                              {gJoined && <span className="mono" style={{ color: 'var(--positive)' }}>Member</span>}
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 12. HEALTHCARE CAREERS */}
            {activeTab === 'jobs' && (
              <motion.div
                key="jobs"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Careers"
                    title="Healthcare job listings"
                    subtitle="Clinical and health-engineering roles across hospital networks and remote teams"
                  />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {HEALTHCARE_JOBS.map((job) => {
                      const isApplied = appliedJobs[job.id];
                      return (
                        <Card key={job.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
                                <h4 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>{job.title}</h4>
                                {job.urgent && (
                                  <span className="mono" style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: 'var(--negative-soft)', color: 'var(--negative)' }}>
                                    Priority role
                                  </span>
                                )}
                              </div>
                              <p style={{ fontSize: 13, color: 'var(--accent)', margin: 0 }}>{job.org}</p>
                              <div className="mono" style={{ display: 'flex', gap: 16, marginTop: 8, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-secondary)' }}>
                                <span>{job.location}</span>
                                <span>{job.type}</span>
                                <span style={{ color: 'var(--positive)' }}>{job.salary}</span>
                                <span style={{ color: 'var(--text-muted)' }}>Posted {job.posted}</span>
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 12 }}>
                                {job.skills.map((s) => (
                                  <span
                                    key={s}
                                    style={{
                                      fontSize: 11,
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      background: 'var(--bg-raised)',
                                      color: 'var(--text-secondary)',
                                      border: '1px solid var(--border-hairline)',
                                    }}
                                  >
                                    {s}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                if (!isApplied) {
                                  setAppliedJobs((prev) => ({ ...prev, [job.id]: true }));
                                  toast(`Application recorded for ${job.title}`);
                                }
                              }}
                              disabled={isApplied}
                              style={isApplied ? btnSecondary : btnPrimary}
                            >
                              {isApplied ? 'Applied' : 'Apply'}
                            </button>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 13. EMERGENCY BLOOD DONORS */}
            {activeTab === 'donors' && (
              <motion.div
                key="donors"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 1080, margin: '0 auto' }}>
                  <SectionHeader
                    label="Donor registry"
                    title="Emergency blood donors"
                    subtitle="Filter local registered blood donors by blood group and city"
                  />

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
                      <Search size={15} strokeWidth={1.5} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        placeholder="Search city or area"
                        value={donorSearchCity}
                        onChange={(e) => setDonorSearchCity(e.target.value)}
                        style={{ ...inputBase, paddingLeft: 36 }}
                      />
                    </div>
                    {['All', 'O+', 'O-', 'A+', 'B+', 'AB+'].map((bg) => {
                      const active = donorFilterBlood === bg;
                      return (
                        <button
                          key={bg}
                          type="button"
                          onClick={() => setDonorFilterBlood(bg)}
                          className="mono"
                          style={{
                            height: 36,
                            padding: '0 12px',
                            borderRadius: 8,
                            border: `1px solid ${active ? 'var(--negative)' : 'var(--border-hairline)'}`,
                            background: active ? 'var(--negative)' : 'var(--bg-card)',
                            color: active ? '#ffffff' : 'var(--text-secondary)',
                            fontSize: 12,
                            fontWeight: 500,
                            cursor: 'pointer',
                          }}
                        >
                          {bg}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 16 }}>
                    {BLOOD_DONORS.filter(
                      (d) =>
                        (donorFilterBlood === 'All' || d.blood === donorFilterBlood) &&
                        (!donorSearchCity || d.city.toLowerCase().includes(donorSearchCity.toLowerCase()))
                    ).map((d) => (
                      <Card key={d.name}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                            <UserAvatar name={d.name} size={40} />
                            <div>
                              <h4 style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>{d.name}</h4>
                              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>{d.city}</p>
                            </div>
                          </div>
                          <span
                            className="mono"
                            style={{
                              padding: '4px 10px',
                              borderRadius: 6,
                              background: 'var(--negative-soft)',
                              color: 'var(--negative)',
                              fontSize: 13,
                              fontWeight: 500,
                            }}
                          >
                            {d.blood}
                          </span>
                        </div>

                        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
                          <span>{d.donations} donations</span>
                          <span>Last: {d.lastDonated}</span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="mono" style={{ fontSize: 12, color: d.available ? 'var(--positive)' : 'var(--text-muted)' }}>
                            {d.available ? 'Available' : 'Unavailable'}
                          </span>
                          <button
                            type="button"
                            disabled={!d.available && !isGuest}
                            onClick={() => {
                              if (isGuest) {
                                handleRequireSignIn('requesting emergency donor contact', 'signup');
                                return;
                              }
                              const already = Boolean(requestedDonors[d.name]);
                              setRequestedDonors((prev) => ({ ...prev, [d.name]: !already }));
                              toast(already ? `Canceled contact request for ${d.name}` : `Contact request logged for ${d.name}`);
                            }}
                            style={
                              isGuest
                                ? { ...btnSecondary, height: 32, fontSize: 12, opacity: 0.72 }
                                : !d.available
                                ? { ...btnSecondary, height: 32, fontSize: 12, opacity: 0.45 }
                                : requestedDonors[d.name]
                                ? { ...btnSecondary, height: 32, fontSize: 12, color: 'var(--positive)', borderColor: 'var(--positive)' }
                                : { ...btnSecondary, height: 32, fontSize: 12, color: 'var(--negative)', borderColor: 'var(--negative)' }
                            }
                          >
                            {isGuest ? (
                              <>
                                <Lock size={12} strokeWidth={1.6} />
                                <span>Sign in to request</span>
                              </>
                            ) : !d.available ? (
                              'Offline'
                            ) : requestedDonors[d.name] ? (
                              'Request sent'
                            ) : (
                              'Request contact'
                            )}
                          </button>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 14. DIRECT MESSAGING */}
            {activeTab === 'messaging' && (
              <motion.div
                key="messaging"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 960, margin: '0 auto' }}>
                  <SectionHeader
                    label="Messaging"
                    title="Care conversations"
                    subtitle="Direct threads with specialists and care coordinators"
                  />

                  <div className="hc-dm-grid">
                    {/* Contact List */}
                    {(!isMobile || !mobileDmThreadOpen) && (
                      <Card style={{ padding: 0, overflow: 'hidden' }}>
                        <div style={{ padding: 12, borderBottom: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <input
                            type="text"
                            placeholder="Search conversations"
                            value={dmSearch}
                            onChange={(e) => setDmSearch(e.target.value)}
                            style={inputBase}
                          />
                          <select
                            aria-label="Start conversation with a specialist"
                            value=""
                            disabled={isGuest}
                            onChange={(e) => {
                              if (isGuest) {
                                handleRequireSignIn('messaging specialists');
                                return;
                              }
                              const doc = MOCK_DOCTORS_LIST.find((d) => String(d.id) === e.target.value);
                              if (doc) openChatWithSpecialist(doc);
                            }}
                            style={{ ...inputBase, height: 36, fontSize: 12, cursor: isGuest ? 'not-allowed' : 'pointer', opacity: isGuest ? 0.6 : 1 }}
                          >
                            <option value="">
                              {isGuest ? 'Specialist DMs locked in demo' : '+ Message a specialist...'}
                            </option>
                            {MOCK_DOCTORS_LIST.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.spec})
                              </option>
                            ))}
                          </select>
                        </div>
                        {dmContacts.filter((c) => {
                          const thread = conversations[c.name] || [];
                          const latestText = thread[thread.length - 1]?.text || '';
                          const q = dmSearch.toLowerCase();
                          return !q || c.name.toLowerCase().includes(q) || latestText.toLowerCase().includes(q);
                        }).map((c) => {
                          const thread = conversations[c.name] || [];
                          const latest = thread[thread.length - 1];
                          const unread = unreadMap[c.name] ?? c.unread;
                          const active = activeChatContact === c.name;
                          return (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() => {
                                setActiveChatContact(c.name);
                                setUnreadMap((prev) => ({ ...prev, [c.name]: 0 }));
                                if (isMobile) setMobileDmThreadOpen(true);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 12,
                                padding: '12px 16px',
                                border: 'none',
                                borderBottom: '1px solid var(--border-hairline)',
                                background: active ? 'var(--bg-raised)' : 'transparent',
                                cursor: 'pointer',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <div style={{ position: 'relative', flexShrink: 0 }}>
                                <UserAvatar name={c.name} size={36} />
                                {c.online && (
                                  <span
                                    style={{
                                      position: 'absolute',
                                      bottom: 0,
                                      right: 0,
                                      width: 8,
                                      height: 8,
                                      borderRadius: '50%',
                                      background: 'var(--positive)',
                                      border: '2px solid var(--bg-card)',
                                    }}
                                  />
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                  <span style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {c.name}
                                  </span>
                                  <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                    {latest?.time || ''}
                                  </span>
                                </div>
                                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {latest?.text || c.role}
                                </p>
                              </div>
                              {unread > 0 && (
                                <span
                                  className="mono"
                                  style={{
                                    minWidth: 20,
                                    height: 20,
                                    padding: '0 4px',
                                    borderRadius: 999,
                                    background: 'var(--accent)',
                                    color: 'var(--accent-fg)',
                                    fontSize: 11,
                                    display: 'grid',
                                    placeItems: 'center',
                                  }}
                                >
                                  {unread}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </Card>
                    )}

                    {/* Active Thread */}
                    {(!isMobile || mobileDmThreadOpen) && (
                      <Card style={{ display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden', minHeight: 420 }}>
                        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {isMobile && (
                              <button
                                type="button"
                                onClick={() => setMobileDmThreadOpen(false)}
                                style={{ ...btnSecondary, height: 32, padding: '0 12px', fontSize: 12 }}
                              >
                                Back
                              </button>
                            )}
                            <UserAvatar name={activeChatContact} size={34} />
                            <div>
                              <p style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>{activeChatContact}</p>
                              <p className="mono" style={{ fontSize: 11, color: 'var(--positive)', margin: 0 }}>Online</p>
                            </div>
                          </div>
                        </div>

                        <div style={{ flex: 1, padding: 16, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
                          {(conversations[activeChatContact] || []).map((msg, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: msg.sender === 'me' ? 'flex-end' : 'flex-start' }}>
                              <div
                                style={{
                                  maxWidth: '75%',
                                  padding: '10px 14px',
                                  borderRadius: 12,
                                  background: msg.sender === 'me' ? 'var(--accent)' : 'var(--bg-page)',
                                  color: msg.sender === 'me' ? 'var(--accent-fg)' : 'var(--text-primary)',
                                  border: msg.sender === 'me' ? 'none' : '1px solid var(--border-hairline)',
                                  fontSize: 13,
                                  lineHeight: 1.5,
                                }}
                              >
                                {msg.text}
                              </div>
                            </div>
                          ))}
                        </div>

                        {isGuest && isPractitionerContact(activeChatContact) ? (
                          <div style={{ padding: 12, borderTop: '1px solid var(--border-hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, background: 'var(--bg-raised)' }}>
                            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <Lock size={14} strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                              Practitioner messaging requires a signed-in account.
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRequireSignIn(`messaging ${activeChatContact}`, 'signup')}
                              style={{ ...btnPrimary, height: 34, fontSize: 12 }}
                            >
                              Sign in to message
                            </button>
                          </div>
                        ) : (
                          <div style={{ padding: 12, borderTop: '1px solid var(--border-hairline)', display: 'flex', gap: 8 }}>
                            <input
                              type="text"
                              placeholder="Write a message"
                              value={dmInput}
                              onChange={(e) => setDmInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && dmInput.trim()) {
                                  handleSendDm();
                                }
                              }}
                              style={{ ...inputBase, flex: 1 }}
                            />
                            <button
                              type="button"
                              onClick={() => handleSendDm()}
                              style={{ ...btnPrimary, height: 40 }}
                            >
                              <Send size={15} strokeWidth={1.5} />
                              <span>Send</span>
                            </button>
                          </div>
                        )}
                      </Card>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* 15. PROFILE & SETTINGS */}
            {activeTab === 'profile' && (
              <motion.div
                key="profile"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="hc-scroll"
                style={{ height: '100%', overflowY: 'auto', padding: isMobile ? '20px 16px 96px' : '24px 32px 64px' }}
              >
                <div style={{ maxWidth: 760, margin: '0 auto' }}>
                  <SectionHeader
                    label="Settings"
                    title="Profile and targets"
                    subtitle="Manage display preferences, emergency contact info, and daily hydration or step targets"
                  />

                  <Card>
                    <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 24 }}>
                      <UserAvatar src={userPhoto} name={userName} size={64} />
                      <div>
                        <h3 style={{ fontSize: 20, fontWeight: 500, margin: 0 }}>{userName}</h3>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '2px 0 0' }}>{userEmail}</p>
                        <p className="mono" style={{ color: 'var(--accent)', fontSize: 12, margin: '4px 0 0' }}>
                          Level {currentLevel} · {userXP} XP
                        </p>
                      </div>
                    </div>

                    <div className="hc-two-col-equal" style={{ marginBottom: 20 }}>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Display name</label>
                        <input type="text" value={userName} onChange={(e) => setUserName(e.target.value)} style={inputBase} />
                      </div>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Date of birth</label>
                        <input
                          type="date"
                          max={getLocalDateKey()}
                          value={userDob}
                          onChange={(e) => {
                            const nextDob = e.target.value;
                            setUserDob(nextDob);
                            const computed = calculateAgeFromDob(nextDob);
                            if (computed !== null) setUserAge(computed);
                          }}
                          style={inputBase}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Age</label>
                        <input type="number" min={1} max={115} value={userAge} onChange={(e) => setUserAge(Number(e.target.value))} style={inputBase} />
                      </div>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Blood group</label>
                        <select
                          aria-label="Blood group"
                          value={userBloodGroup}
                          onChange={(e) => setUserBloodGroup(e.target.value)}
                          style={{ ...inputBase, cursor: 'pointer' }}
                        >
                          {!BLOOD_GROUP_OPTIONS.includes(userBloodGroup) && userBloodGroup && (
                            <option value={userBloodGroup}>{userBloodGroup}</option>
                          )}
                          {BLOOD_GROUP_OPTIONS.map((bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Emergency contact phone</label>
                        <input type="text" value={userEmergencyContact} onChange={(e) => setUserEmergencyContact(e.target.value)} style={inputBase} />
                      </div>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Daily target steps</label>
                        <input type="number" min={1000} max={50000} value={userTargetSteps} onChange={(e) => setUserTargetSteps(Math.max(1000, Number(e.target.value)))} style={inputBase} />
                      </div>
                      <div>
                        <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Daily hydration target (L)</label>
                        <input type="number" min={1} max={6} step="0.5" value={userTargetWater} onChange={(e) => setUserTargetWater(Math.max(1, Number(e.target.value)))} style={inputBase} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                      <button type="button" onClick={handleSavePreferences} style={btnPrimary}>
                        Save preferences
                      </button>
                      <button type="button" onClick={() => setIsDarkMode(!isDarkMode)} style={btnSecondary}>
                        {isDarkMode ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
                        <span>{isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'}</span>
                      </button>
                    </div>
                  </Card>

                  <Card style={{ marginTop: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                      <div style={{ maxWidth: 480 }}>
                        <h3 style={{ fontSize: 16, fontWeight: 500, margin: '0 0 6px', color: 'var(--text-primary)' }}>
                          Account deletion
                        </h3>
                        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>
                          Requesting deletion immediately locks workspace access and opens a 14-day recovery cooldown. Sign back in any time during those 14 days to cancel deletion and restore your account.
                        </p>
                      </div>
                      {!deletePanelOpen && (
                        <button
                          type="button"
                          disabled={Boolean(userSession?.isGuest)}
                          onClick={() => setDeletePanelOpen(true)}
                          style={{
                            ...btnSecondary,
                            color: 'var(--negative)',
                            borderColor: 'var(--negative)',
                            opacity: userSession?.isGuest ? 0.45 : 1,
                            cursor: userSession?.isGuest ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <Trash2 size={15} strokeWidth={1.5} />
                          <span>Delete account</span>
                        </button>
                      )}
                    </div>

                    {userSession?.isGuest && (
                      <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12, marginBottom: 0 }}>
                        Account deletion is only available for signed-in member accounts.
                      </p>
                    )}

                    {deletePanelOpen && !userSession?.isGuest && (
                      <div
                        style={{
                          marginTop: 16,
                          paddingTop: 16,
                          borderTop: '1px solid var(--border-hairline)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 12,
                        }}
                      >
                        <div>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                            Reason (optional)
                          </label>
                          <input
                            type="text"
                            placeholder="Taking a break or switching accounts"
                            value={deleteReason}
                            onChange={(e) => setDeleteReason(e.target.value)}
                            style={inputBase}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                            Type <span className="mono">DELETE</span> to start the 14-day deletion cooldown
                          </label>
                          <input
                            type="text"
                            placeholder="DELETE"
                            value={deleteConfirmInput}
                            onChange={(e) => setDeleteConfirmInput(e.target.value)}
                            style={inputBase}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={isSchedulingDelete || deleteConfirmInput.trim().toUpperCase() !== 'DELETE'}
                            onClick={handleScheduleAccountDeletion}
                            style={{
                              ...btnPrimary,
                              background: 'var(--negative)',
                              color: '#ffffff',
                              opacity: isSchedulingDelete || deleteConfirmInput.trim().toUpperCase() !== 'DELETE' ? 0.55 : 1,
                              cursor: isSchedulingDelete || deleteConfirmInput.trim().toUpperCase() !== 'DELETE' ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {isSchedulingDelete ? 'Scheduling...' : 'Confirm 14-day deletion'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeletePanelOpen(false);
                              setDeleteConfirmInput('');
                              setDeleteReason('');
                            }}
                            style={btnSecondary}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </Card>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* ── MOBILE BOTTOM NAVIGATION ── */}
      {isMobile && (
        <nav
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            height: 64,
            background: 'var(--bg-deep)',
            borderTop: '1px solid var(--border-hairline)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-around',
            zIndex: 50,
          }}
        >
          {[
            { id: 'chat', label: 'AI chat', icon: <MessageSquare size={18} strokeWidth={1.5} /> },
            { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard size={18} strokeWidth={1.5} /> },
            { id: 'coach', label: 'Coach', icon: <Activity size={18} strokeWidth={1.5} /> },
            { id: 'doctors', label: 'Doctors', icon: <Stethoscope size={18} strokeWidth={1.5} /> },
            { id: 'market', label: 'Market', icon: <Pill size={18} strokeWidth={1.5} /> },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleNav(tab.id)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  background: 'none',
                  border: 'none',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  fontSize: 11,
                  fontWeight: active ? 500 : 400,
                  cursor: 'pointer',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* ── MODALS & DRAWERS ── */}
      <AnimatePresence>
        {!isGuest && selectedDoctorForBooking && (
          <AppointmentBookingModal
            doctor={selectedDoctorForBooking}
            initialBooking={reschedulingAppointment}
            onClose={() => {
              setSelectedDoctorForBooking(null);
              setReschedulingAppointment(null);
            }}
            onConfirm={(appData) => {
              if (reschedulingAppointment) {
                setBookedAppointments((prev) =>
                  prev.map((item, idx) =>
                    (reschedulingAppointment.id ? item.id === reschedulingAppointment.id : idx === reschedulingAppointment._index)
                      ? { ...appData, id: item.id || `apt-${Date.now()}` }
                      : item
                  )
                );
                toast(`Rescheduled appointment with ${appData.doctorName} to ${appData.date} at ${appData.slot}`);
              } else {
                setBookedAppointments((prev) => [{ ...appData, id: `apt-${Date.now()}` }, ...prev]);
                toast(`Appointment booked with ${appData.doctorName} for ${appData.date} at ${appData.slot}`);
              }
              setSelectedDoctorForBooking(null);
              setReschedulingAppointment(null);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!isGuest && activeVideoCallDoctor && (
          <TelehealthVideoRoomModal
            doctor={activeVideoCallDoctor}
            patientName={userName}
            onClose={() => setActiveVideoCallDoctor(null)}
            onSaveSummary={(doc) => setVaultDocuments((prev) => [doc, ...prev])}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!isGuest && shareModalDoc && (
          <ShareDocumentModal doc={shareModalDoc} onClose={() => setShareModalDoc(null)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {previewDocument && (
          <DocumentPreviewModal
            doc={previewDocument}
            onClose={() => setPreviewDocument(null)}
            onDownload={handleDownloadDocument}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isCartOpen && (
          <ShoppingCartDrawer
            cart={cart}
            onClose={() => setIsCartOpen(false)}
            onUpdateQty={updateCartQty}
            onRemove={removeFromCart}
            onCheckout={() => {
              setIsCartOpen(false);
              setCart([]);
              toast('Demo order recorded (#HC-ORD-8492)');
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isSOSOpen && <SOSModal onClose={() => setIsSOSOpen(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {isAddMedOpen && (
          <AddMedicationModal
            onClose={() => setIsAddMedOpen(false)}
            onAdd={(med) => {
              setMedications((prev) => [...prev, med]);
              toast(`Added ${med.name}`);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!isGuest && isAddDocOpen && (
          <AddDocumentModal
            onClose={() => setIsAddDocOpen(false)}
            onAdd={(doc) => {
              setVaultDocuments((prev) => [doc, ...prev]);
              toast(`Saved ${doc.name} to Medical Vault`);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeCommentsPost && (
          <CommentsDrawer
            post={activeCommentsPost}
            comments={postComments[activeCommentsPost.id] || []}
            onClose={() => setActiveCommentsPost(null)}
            onAddComment={(text) => {
              const targetId = activeCommentsPost.id;
              const newComment = {
                id: `cm-${Date.now()}`,
                user: userName,
                text,
                time: 'Just now',
              };
              const nextCount = (postComments[targetId] || []).length + 1;
              setPostComments((prev) => ({
                ...prev,
                [targetId]: [...(prev[targetId] || []), newComment],
              }));
              setFeedPosts((posts) =>
                posts.map((p) => (p.id === targetId ? { ...p, comments: nextCount } : p))
              );
              toast('Reply published');
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
