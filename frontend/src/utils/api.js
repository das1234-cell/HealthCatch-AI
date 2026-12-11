// Same-origin /api routing works on Vercel serverless and Vite local dev proxy.
// Only set VITE_API_URL when hosting the FastAPI backend on a separate external origin.
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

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

export async function sendAiChatMessage({ message = '', mode = 'general', file = null }) {
  const formData = new FormData();
  formData.append('message', message);
  formData.append('mode', mode);
  if (file) formData.append('file', file);

  try {
    const response = await fetch(apiUrl('/api/chat'), {
      method: 'POST',
      body: formData,
    });

    if (response.status === 429) {
      const errData = await parseJsonSafe(response);
      return {
        reply: errData.error || 'Rate limit reached. Wait a few seconds before sending another message.',
        meta: 'Rate limiter',
      };
    }

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    return {
      reply: data.reply || 'Share a few more details so I can help.',
      meta: data.notice || (data.model ? `Model: ${data.model}` : 'Clinical assistant'),
    };
  } catch {
    return {
      reply: `Unable to reach the API server right now. General note for "${message.slice(0, 60)}": maintain steady hydration, monitor symptom duration, and contact a clinician or emergency services if severe warning signs appear.`,
      meta: 'Offline fallback',
    };
  }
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
