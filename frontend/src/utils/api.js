import { auth } from '../firebase';

// Same-origin /api routing works on Vercel serverless and Vite local dev proxy.
// Only set VITE_API_URL when hosting the FastAPI backend on a separate external origin.
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

async function getOptionalAuthHeaders() {
  if (!auth?.currentUser) return {};
  try {
    const idToken = await auth.currentUser.getIdToken();
    return idToken ? { Authorization: `Bearer ${idToken}` } : {};
  } catch {
    return {};
  }
}

export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export async function fetchApiHealth() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(apiUrl('/api/health'), { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return null;
  }
}

export async function checkAdminRouteMatch(pathname, hash = '') {
  const normPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const normHash = (hash || '').trim();
  if (normPath === '/' && !normHash.startsWith('#/')) {
    return false;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(apiUrl('/api/admin/route-match'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: normPath, hash: normHash }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.matched);
  } catch {
    return false;
  }
}

export function computeMetricsFallback({ weight, height, age, gender, activity }) {
  const hm = height / 100;
  const bmi = Math.round((weight / (hm * hm)) * 10) / 10;
  let bmi_category = 'Normal (Healthy Weight)';
  if (bmi < 18.5) bmi_category = 'Underweight';
  else if (bmi >= 30) bmi_category = 'Obesity Range';
  else if (bmi >= 25) bmi_category = 'Overweight';

  const g = (gender || 'unspecified').toLowerCase();
  const offset = g === 'male' ? 5 : g === 'female' ? -161 : -78;
  const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + offset);

  const multipliers = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    very_active: 1.9,
  };
  const tdee = Math.round(bmr * (multipliers[activity] || 1.55));
  const maxHr = Math.max(100, 220 - age);

  return {
    bmi,
    bmi_category,
    bmr_calories: bmr,
    tdee_calories: tdee,
    daily_water_liters: Math.round(weight * 0.035 * 10) / 10,
    max_heart_rate: maxHr,
    fat_burn_zone: `${Math.round(maxHr * 0.5)} - ${Math.round(maxHr * 0.7)} bpm`,
    aerobic_zone: `${Math.round(maxHr * 0.7)} - ${Math.round(maxHr * 0.85)} bpm`,
  };
}

const EMERGENCY_TERMS = [
  'suicide', 'kill myself', 'want to die', 'end my life', 'self harm', 'self-harm',
  'severe chest pain', 'chest pain', "can't breathe", 'cannot breathe', 'shortness of breath',
  'coughing blood', 'stroke', 'facial drooping', 'paralysis', 'anaphylaxis', 'choking', 'unconscious',
];

export function computeTriageFallback({ description, days, severity, hasFever, hasChestPain, hasShortnessOfBreath }) {
  const lower = (description || '').toLowerCase();
  if (hasChestPain || hasShortnessOfBreath || EMERGENCY_TERMS.some((term) => lower.includes(term))) {
    return {
      tier: 'EMERGENCY',
      urgency: 'Immediate emergency care (Call 911 / 112 / 999)',
      risk_score: 10,
      recommendation: 'Do not wait. Have someone take you to the nearest emergency department or call emergency services now.',
      home_care_suitable: false,
    };
  }
  if (severity >= 7 || (hasFever && days >= 3)) {
    return {
      tier: 'URGENT_CARE',
      urgency: 'Urgent medical evaluation within 12 to 24 hours',
      risk_score: 7,
      recommendation: 'Schedule an urgent clinic or telehealth evaluation with a licensed clinician.',
      home_care_suitable: false,
    };
  }
  if (days >= 5 || severity >= 5) {
    return {
      tier: 'PRIMARY_CARE',
      urgency: 'Standard outpatient appointment recommended',
      risk_score: 4,
      recommendation: 'Book a routine appointment with your primary care physician to review persistent symptoms.',
      home_care_suitable: true,
    };
  }
  return {
    tier: 'HOME_OBSERVATION',
    urgency: 'Mild symptoms — home rest and observation',
    risk_score: 2,
    recommendation: 'Maintain hydration, rest, and symptom notes. Consult a clinician if symptoms worsen or persist beyond 72 hours.',
    home_care_suitable: true,
  };
}

export async function sendAiChatMessage({
  message = '',
  mode = 'general',
  history = [],
  file = null,
  isDemo = false,
}) {
  const formData = new FormData();
  formData.append('message', message);
  formData.append('mode', mode);
  if (Array.isArray(history) && history.length > 0) {
    const serialized = history
      .slice(-8)
      .map((item) => ({
        role: item?.sender === 'user' ? 'user' : 'model',
        text: String(item?.text || '').slice(0, 1200),
      }))
      .filter((item) => item.text.trim().length > 0);
    if (serialized.length > 0) {
      formData.append('history', JSON.stringify(serialized));
    }
  }
  if (file) formData.append('file', file);

  try {
    const headers = isDemo ? {} : await getOptionalAuthHeaders();
    const response = await fetch(apiUrl('/api/chat'), {
      method: 'POST',
      headers,
      body: formData,
    });

    if (response.status === 429 || response.status === 403) {
      const errData = await parseJsonSafe(response);
      const detail = errData.detail || errData.error || 'Demo AI limit reached. Sign in or create a free account to continue.';
      return {
        reply: detail,
        meta: response.status === 403 ? 'Sign in required' : 'Demo quota reached',
        blocked: true,
        status: response.status,
      };
    }

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    return {
      reply: data.reply || 'Share a few more details so I can help.',
      meta: data.notice || (data.model ? `Model: ${data.model}` : 'Clinical assistant'),
      demoMode: Boolean(data.demo_mode),
      demoRemaining: typeof data.demo_remaining === 'number' ? data.demo_remaining : null,
      blocked: false,
    };
  } catch {
    return {
      reply: `Unable to reach the API server right now. General note for "${message.slice(0, 60)}": maintain steady hydration, monitor symptom duration, and contact a clinician or emergency services if severe warning signs appear.`,
      meta: 'Offline fallback',
      blocked: false,
    };
  }
}

export async function submitSymptomTriage({
  description,
  days,
  severity,
  hasFever,
  hasChestPain,
  hasShortnessOfBreath,
  isDemo = false,
}) {
  const formData = new FormData();
  formData.append('symptom_description', description.trim());
  formData.append('duration_days', String(days));
  formData.append('severity_1_to_10', String(severity));
  formData.append('has_fever', hasFever ? 'true' : 'false');
  formData.append('has_chest_pain', hasChestPain ? 'true' : 'false');
  formData.append('has_shortness_of_breath', hasShortnessOfBreath ? 'true' : 'false');

  const headers = isDemo ? {} : await getOptionalAuthHeaders();
  const res = await fetch(apiUrl('/api/symptom-triage'), {
    method: 'POST',
    headers,
    body: formData,
  });

  if (res.status === 429) {
    const errData = await parseJsonSafe(res);
    const err = new Error(
      errData.detail || errData.error || 'Demo symptom triage limit reached. Sign in to continue.'
    );
    err.status = 429;
    throw err;
  }

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

// ── Account Governance & Stealth Admin APIs (Supabase-backed) ───────────
async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function checkEmailAuthenticity(email, fullName = '', context = 'signup') {
  const form = new FormData();
  form.append('email', (email || '').trim());
  form.append('full_name', (fullName || '').trim());
  form.append('context', context);

  try {
    const res = await fetch(apiUrl('/api/auth/check-email'), {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      const errData = await parseJsonSafe(res);
      if (res.status === 400 && errData.detail) {
        return { allowed: false, reason: errData.detail, suggested_email: null, source: 'server-validation' };
      }
      return { allowed: true, reason: '', suggested_email: null, source: 'check-unavailable' };
    }
    return await res.json();
  } catch {
    return { allowed: true, reason: '', suggested_email: null, source: 'offline-skip' };
  }
}

export async function syncMemberAccount(idToken, profile = {}) {
  if (!idToken) return null;
  try {
    const form = new FormData();
    form.append('full_name', profile.fullName || '');
    form.append('phone', profile.phone || '');
    form.append('dob', profile.dob || '');
    form.append('age', profile.age ? String(profile.age) : '');
    form.append('gender', profile.gender || '');
    form.append('blood_group', profile.bloodGroup || '');
    form.append('auth_provider', profile.authProvider || '');
    form.append('verified', profile.verified ? 'true' : 'false');
    form.append('verified_method', profile.verifiedMethod || '');

    const res = await fetch(apiUrl('/api/account/sync'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: form,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchMemberAccountStatus(idToken) {
  if (!idToken) return null;
  try {
    const res = await fetch(apiUrl('/api/account/status'), {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function requestMemberAccountDeletion(idToken, reason = '') {
  const form = new FormData();
  form.append('reason', reason);
  const res = await fetch(apiUrl('/api/account/request-deletion'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const err = new Error(data.detail || 'Could not schedule account deletion.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function recoverMemberAccount(idToken) {
  const res = await fetch(apiUrl('/api/account/recover'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const err = new Error(data.detail || 'Could not recover account.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function unlockAdminConsole(idToken, passkey) {
  const form = new FormData();
  form.append('passkey', passkey);
  const res = await fetch(apiUrl('/api/admin/unlock'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Access denied.');
  }
  return data;
}

export async function fetchAdminAccounts(idToken, adminToken) {
  const res = await fetch(apiUrl('/api/admin/accounts'), {
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-Admin-Session': adminToken,
    },
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const err = new Error(data.detail || 'Could not fetch accounts.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function runAdminAccountAction(idToken, adminToken, targetUid, action, reason = '') {
  const form = new FormData();
  form.append('action', action);
  form.append('reason', reason);
  const res = await fetch(apiUrl(`/api/admin/accounts/${encodeURIComponent(targetUid)}/action`), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-Admin-Session': adminToken,
    },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Action failed.');
  }
  return data;
}

export async function purgeExpiredAdminAccounts(idToken, adminToken) {
  const res = await fetch(apiUrl('/api/admin/purge-expired'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-Admin-Session': adminToken,
    },
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Purge sweep failed.');
  }
  return data;
}

export async function fetchAdminRoster(idToken, adminToken) {
  const res = await fetch(apiUrl('/api/admin/admins'), {
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-Admin-Session': adminToken,
    },
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const err = new Error(data.detail || 'Could not load authorized admins.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function addAdminEmails(idToken, adminToken, emails, note = '') {
  const form = new FormData();
  form.append('emails', emails);
  form.append('note', note);
  const res = await fetch(apiUrl('/api/admin/admins'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-Admin-Session': adminToken,
    },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Could not add admin email(s).');
  }
  return data;
}

export async function removeAdminEmail(idToken, adminToken, email) {
  const form = new FormData();
  form.append('email', email);
  const res = await fetch(apiUrl('/api/admin/admins/remove'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'X-Admin-Session': adminToken,
    },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Could not remove admin email.');
  }
  return data;
}

// ── Lab Report OCR & Secure Vault Sharing APIs ───────────────────────────
export async function extractLabReport(idToken, file) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(apiUrl('/api/labs/extract'), {
    method: 'POST',
    headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Could not extract lab values.');
  }
  return data;
}

export async function createVaultShareLink(idToken, { doc, ttl = '24h', pin = '', recipientLabel = '' }) {
  const form = new FormData();
  form.append('doc_name', doc?.name || 'Medical Record');
  form.append('doc_category', doc?.category || 'Record');
  form.append('doc_date', doc?.date || '');
  form.append('doc_size', doc?.size || '');
  form.append('doc_summary', doc?.summary || '');
  form.append('doc_content', doc?.content || '');
  form.append('ttl', ttl);
  form.append('pin', pin);
  form.append('recipient_label', recipientLabel);

  const res = await fetch(apiUrl('/api/vault/share'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Could not create share link.');
  }
  return data;
}

export async function accessVaultShareLink(token, pin = '', viewerNote = '') {
  const form = new FormData();
  form.append('token', token);
  form.append('pin', pin);
  form.append('viewer_note', viewerNote);
  const res = await fetch(apiUrl('/api/vault/share/access'), {
    method: 'POST',
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    const err = new Error(data.detail || 'Unable to access shared document.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function revokeVaultShareLink(idToken, shareId) {
  const form = new FormData();
  form.append('share_id', shareId);
  const res = await fetch(apiUrl('/api/vault/share/revoke'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    body: form,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Could not revoke share link.');
  }
  return data;
}

export async function fetchVaultShareAudit(idToken, shareId) {
  const res = await fetch(apiUrl(`/api/vault/share/${encodeURIComponent(shareId)}/audit`), {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await parseJsonSafe(res);
  if (!res.ok) {
    throw new Error(data.detail || 'Could not fetch audit log.');
  }
  return data;
}
