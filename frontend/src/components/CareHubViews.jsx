import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Watch,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  LAB_MARKERS,
  LAB_MARKER_MAP,
  evaluateLabReading,
  buildScreeningRecommendations,
  WEARABLE_PROVIDERS,
  INITIAL_WEARABLE_STATE,
  parseWearableImportText,
  detectWearableConflicts,
  downloadIcsEvent,
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  parseSlotStartDate,
  requestNotificationPermission,
  getNotificationPermission,
  sendLocalNotification,
} from '../utils/mvp';
import { downloadTextFile } from '../utils/storage';
import {
  extractLabReport,
  createVaultShareLink,
  accessVaultShareLink,
  revokeVaultShareLink,
  fetchVaultShareAudit,
} from '../utils/api';
import { toast } from '../utils/toast';
import { BrandMark, Card, SectionHeader } from './ui';

const btnPrimary = {
  height: 36,
  padding: '0 14px',
  borderRadius: 8,
  border: 'none',
  background: 'var(--accent)',
  color: 'var(--accent-fg)',
  fontSize: 12.5,
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
};

const btnSecondary = {
  height: 36,
  padding: '0 12px',
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--bg-raised)',
  color: 'var(--text-primary)',
  fontSize: 12.5,
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
};

const fieldBase = {
  width: '100%',
  height: 38,
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--input-bg)',
  color: 'var(--text-primary)',
  padding: '0 12px',
  fontSize: 13,
};

function LabTrendChartSvg({ markerDef, readings }) {
  const w = 620;
  const h = 210;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const sorted = useMemo(
    () => [...readings].sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [readings]
  );
  const vals = sorted.map((r) => Number(r.value));
  const rawMin = Math.min(markerDef.min, ...(vals.length ? vals : [markerDef.min]));
  const rawMax = Math.max(markerDef.max, ...(vals.length ? vals : [markerDef.max]));
  const span = Math.max(1, rawMax - rawMin);
  const yMin = Math.max(0, rawMin - span * 0.2);
  const yMax = rawMax + span * 0.2;
  const yRange = Math.max(0.1, yMax - yMin);

  const toY = (v) => padT + plotH - ((v - yMin) / yRange) * plotH;
  const toX = (i) =>
    sorted.length <= 1 ? padL + plotW / 2 : padL + (i / (sorted.length - 1)) * plotW;

  const refTop = toY(markerDef.max);
  const refBot = toY(markerDef.min);
  const linePts = sorted.map((r, i) => `${toX(i)},${toY(Number(r.value))}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 210, display: 'block', overflow: 'visible' }}>
      <rect x={padL} y={refTop} width={plotW} height={Math.max(2, refBot - refTop)} fill="var(--positive-soft)" rx={4} />
      <line x1={padL} x2={w - padR} y1={refTop} y2={refTop} stroke="var(--positive)" strokeDasharray="3 3" strokeOpacity={0.55} />
      <line x1={padL} x2={w - padR} y1={refBot} y2={refBot} stroke="var(--positive)" strokeDasharray="3 3" strokeOpacity={0.55} />
      <text x={padL - 6} y={refTop + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="IBM Plex Mono, monospace">
        {markerDef.max}
      </text>
      <text x={padL - 6} y={refBot + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="IBM Plex Mono, monospace">
        {markerDef.min}
      </text>

      {sorted.length > 1 && (
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2} points={linePts} />
      )}

      {sorted.map((r, i) => {
        const cx = toX(i);
        const cy = toY(Number(r.value));
        const ev = evaluateLabReading(markerDef.id, r.value);
        return (
          <g key={r.id}>
            <circle cx={cx} cy={cy} r={5} fill={ev.color} stroke="var(--bg-card)" strokeWidth={2} />
            <text x={cx} y={cy - 10} textAnchor="middle" fontSize="10" fill="var(--text-primary)" fontFamily="IBM Plex Mono, monospace">
              {r.value}
            </text>
            <text x={cx} y={h - 8} textAnchor="middle" fontSize="10" fill="var(--text-muted)" fontFamily="IBM Plex Mono, monospace">
              {String(r.date).slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── 1. Lab Report Tracking & Trends ──────────────────────────────────────
export function LabTrendsView({ readings, setReadings, isGuest, onRequireAuth }) {
  const [selectedMarker, setSelectedMarker] = useState('glucose_fasting');
  const [entryValue, setEntryValue] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [isExtracting, setIsExtracting] = useState(false);

  const markerDef = LAB_MARKER_MAP[selectedMarker] || LAB_MARKERS[0];
  const filteredReadings = useMemo(
    () => readings.filter((r) => r.marker === selectedMarker).sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [readings, selectedMarker]
  );
  const abnormalCount = useMemo(
    () => readings.filter((r) => evaluateLabReading(r.marker, r.value).flag !== 'normal').length,
    [readings]
  );

  const handleAddReading = (e) => {
    e.preventDefault();
    if (isGuest) {
      onRequireAuth('logging personal lab results');
      return;
    }
    const val = Number(entryValue);
    if (!entryValue || Number.isNaN(val) || val < 0) {
      toast('Enter a valid numeric lab value', 'error');
      return;
    }
    setReadings((prev) => [
      { id: `lr-${Date.now()}`, marker: selectedMarker, value: Math.round(val * 100) / 100, date: entryDate, source: 'manual' },
      ...prev,
    ]);
    setEntryValue('');
    toast(`Logged ${markerDef.label}: ${val} ${markerDef.unit}`);
  };

  const handleOcrUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isGuest) {
      onRequireAuth('OCR extraction of lab reports');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast('File must be 4 MB or smaller', 'error');
      return;
    }
    setIsExtracting(true);
    try {
      const idToken = auth?.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await extractLabReport(idToken, file);
      const list = res.extracted || [];
      if (!list.length) {
        toast(res.notice || 'No lab markers detected automatically — enter manually.', 'error');
        return;
      }
      const next = list.map((item, idx) => ({
        id: `lr-ocr-${Date.now()}-${idx}`,
        marker: item.marker,
        value: item.value,
        date: item.date || new Date().toISOString().split('T')[0],
        source: 'ocr',
      }));
      setReadings((prev) => [...next, ...prev]);
      setSelectedMarker(next[0].marker);
      toast(`Extracted ${next.length} marker(s) from ${file.name}`);
    } catch (err) {
      toast(err.message || 'Lab extraction failed', 'error');
    } finally {
      setIsExtracting(false);
    }
  };

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <SectionHeader
        label="Diagnostics"
        title="Lab report trends"
        subtitle="Track glucose, HbA1c, cholesterol, thyroid, and CBC values over time with reference bands"
        action={
          isGuest ? (
            <button type="button" onClick={() => onRequireAuth('uploading lab PDFs for OCR extraction')} style={{ ...btnSecondary, borderStyle: 'dashed' }}>
              <Lock size={14} strokeWidth={1.6} />
              <span>Sign in to scan PDF</span>
            </button>
          ) : (
            <label style={{ ...btnPrimary, cursor: isExtracting ? 'wait' : 'pointer' }}>
              <Upload size={14} strokeWidth={1.6} />
              <span>{isExtracting ? 'Scanning report...' : 'Upload PDF / OCR'}</span>
              <input type="file" accept="image/*,application/pdf" onChange={handleOcrUpload} disabled={isExtracting} style={{ display: 'none' }} />
            </label>
          )
        }
      />

      <div
        style={{
          padding: '10px 14px',
          borderRadius: 10,
          background: 'var(--warning-soft)',
          border: '1px solid var(--warning)',
          color: 'var(--warning)',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 16,
        }}
      >
        <AlertTriangle size={15} strokeWidth={1.6} style={{ flexShrink: 0 }} />
        <span>Educational reference ranges vary by laboratory, age, and clinical context. Never adjust medication or self-diagnose without a licensed clinician.</span>
      </div>

      <div className="hc-scroll" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 16 }}>
        {LAB_MARKERS.map((m) => {
          const active = m.id === selectedMarker;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMarker(m.id)}
              style={{
                height: 34,
                padding: '0 12px',
                borderRadius: 8,
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                background: active ? 'var(--accent)' : 'var(--bg-card)',
                color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="hc-two-col-asymmetric">
        <Card style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>{markerDef.label}</h3>
              <p className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Reference: {markerDef.min}–{markerDef.max} {markerDef.unit}
              </p>
            </div>
            <span className="mono" style={{ fontSize: 11, color: abnormalCount ? 'var(--warning)' : 'var(--positive)' }}>
              {abnormalCount} abnormal flag{abnormalCount === 1 ? '' : 's'} total
            </span>
          </div>
          <LabTrendChartSvg markerDef={markerDef} readings={filteredReadings} />
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>{markerDef.note}</p>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 12px' }}>Log {markerDef.label}</h4>
            <form onSubmit={handleAddReading} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="number"
                step="0.01"
                placeholder={`Value (${markerDef.unit})`}
                value={entryValue}
                disabled={isGuest}
                onChange={(e) => setEntryValue(e.target.value)}
                style={{ ...fieldBase, opacity: isGuest ? 0.6 : 1 }}
              />
              <input
                type="date"
                value={entryDate}
                disabled={isGuest}
                onChange={(e) => setEntryDate(e.target.value)}
                style={{ ...fieldBase, opacity: isGuest ? 0.6 : 1 }}
              />
              {isGuest ? (
                <button type="button" onClick={() => onRequireAuth('saving personal lab readings')} style={{ ...btnSecondary, borderStyle: 'dashed' }}>
                  <Lock size={14} strokeWidth={1.6} />
                  <span>Sign in to save reading</span>
                </button>
              ) : (
                <button type="submit" style={btnPrimary}>
                  <Plus size={14} strokeWidth={1.6} />
                  <span>Save reading</span>
                </button>
              )}
            </form>
          </Card>

          <Card>
            <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 10px' }}>Recorded entries</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredReadings.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>No entries logged for {markerDef.label} yet.</p>
              ) : (
                filteredReadings.map((r) => {
                  const ev = evaluateLabReading(r.marker, r.value);
                  return (
                    <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)' }}>
                      <div>
                        <p className="mono" style={{ fontSize: 13, fontWeight: 500, margin: 0 }}>
                          {r.value} {markerDef.unit}
                        </p>
                        <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>
                          {r.date} · {r.source}
                        </p>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="mono" style={{ fontSize: 11, color: ev.color }}>{ev.label}</span>
                        {!isGuest && (
                          <button
                            type="button"
                            onClick={() => setReadings((prev) => prev.filter((x) => x.id !== r.id))}
                            aria-label="Delete lab entry"
                            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
                          >
                            <Trash2 size={13} strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ── 2. Vaccination & Preventive Care Timeline ────────────────────────────
export function VaccinationsView({ vaccinations, setVaccinations, userAge, userGender, isGuest, onRequireAuth }) {
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [nextDue, setNextDue] = useState('');

  const screenings = useMemo(
    () => buildScreeningRecommendations({ age: userAge, gender: userGender }),
    [userAge, userGender]
  );

  const handleAddVaccine = (e) => {
    e.preventDefault();
    if (isGuest) {
      onRequireAuth('adding immunization records');
      return;
    }
    if (!name.trim()) {
      toast('Enter a vaccine name', 'error');
      return;
    }
    setVaccinations((prev) => [
      {
        id: `vax-${Date.now()}`,
        vaccine: name.trim(),
        dose: dose.trim() || 'Dose 1',
        date,
        nextDue,
        provider: 'Logged by user',
        status: date ? 'completed' : 'upcoming',
      },
      ...prev,
    ]);
    setName('');
    setDose('');
    setNextDue('');
    toast('Immunization record added');
  };

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <SectionHeader
        label="Preventive care"
        title="Vaccinations & screenings"
        subtitle="Dose history, upcoming booster schedules, calendar reminders, and age-based screening prompts"
      />

      <div className="hc-two-col-asymmetric">
        <Card>
          <h3 style={{ fontSize: 15, fontWeight: 500, margin: '0 0 12px' }}>Immunization timeline</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {vaccinations.map((v) => {
              const dueDate = v.nextDue || v.date;
              return (
                <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 12, borderRadius: 10, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <p style={{ fontSize: 13.5, fontWeight: 500, margin: 0 }}>{v.vaccine}</p>
                      <span className="mono" style={{ fontSize: 10.5, color: v.status === 'upcoming' ? 'var(--warning)' : 'var(--positive)' }}>
                        {v.status === 'upcoming' ? 'Upcoming' : 'Completed'}
                      </span>
                    </div>
                    <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '3px 0 0' }}>
                      {v.dose} {v.date ? `· Given ${v.date}` : ''} {v.nextDue ? `· Next due ${v.nextDue}` : ''}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {dueDate && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadIcsEvent({
                            title: `Vaccine Reminder: ${v.vaccine}`,
                            description: `${v.dose} · ${v.provider}`,
                            startDate: new Date(`${dueDate}T09:00:00`),
                          });
                          toast('Downloaded .ics calendar reminder');
                        }}
                        style={{ ...btnSecondary, height: 30, padding: '0 10px', fontSize: 11.5 }}
                      >
                        <Calendar size={13} strokeWidth={1.5} />
                        <span>.ics</span>
                      </button>
                    )}
                    {!isGuest && (
                      <button
                        type="button"
                        onClick={() => setVaccinations((prev) => prev.filter((x) => x.id !== v.id))}
                        aria-label={`Remove ${v.vaccine}`}
                        style={{ ...btnSecondary, height: 30, padding: '0 8px', color: 'var(--negative)' }}
                      >
                        <Trash2 size={13} strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 12px' }}>Log vaccine dose</h4>
            <form onSubmit={handleAddVaccine} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input type="text" placeholder="Vaccine name (e.g. Hepatitis A)" value={name} disabled={isGuest} onChange={(e) => setName(e.target.value)} style={fieldBase} />
              <input type="text" placeholder="Dose label (e.g. Dose 2 / Booster)" value={dose} disabled={isGuest} onChange={(e) => setDose(e.target.value)} style={fieldBase} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input type="date" aria-label="Date administered" value={date} disabled={isGuest} onChange={(e) => setDate(e.target.value)} style={fieldBase} />
                <input type="date" aria-label="Next due date" value={nextDue} disabled={isGuest} onChange={(e) => setNextDue(e.target.value)} style={fieldBase} />
              </div>
              {isGuest ? (
                <button type="button" onClick={() => onRequireAuth('saving vaccine records')} style={{ ...btnSecondary, borderStyle: 'dashed' }}>
                  <Lock size={14} strokeWidth={1.6} />
                  <span>Sign in to add dose</span>
                </button>
              ) : (
                <button type="submit" style={btnPrimary}>
                  <Plus size={14} strokeWidth={1.6} />
                  <span>Add record</span>
                </button>
              )}
            </form>
          </Card>

          <Card>
            <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 4px' }}>Routine screenings</h4>
            <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Based on age {userAge || 28} · {userGender || 'unspecified'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {screenings.map((s) => (
                <div key={s.id} style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <p style={{ fontSize: 12.5, fontWeight: 500, margin: 0 }}>{s.title}</p>
                    <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: 0 }}>{s.cadence} · {s.dueNote}</p>
                  </div>
                  <span className="mono" style={{ fontSize: 10.5, color: s.priority === 'due' ? 'var(--warning)' : 'var(--text-muted)', flexShrink: 0 }}>
                    {s.priority === 'due' ? 'Review' : 'Routine'}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ── 3. Family & Caregiver Profiles ───────────────────────────────────────
export function FamilyProfilesView({
  profiles,
  setProfiles,
  activeProfileId,
  setActiveProfileId,
  isGuest,
  onRequireAuth,
}) {
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('Parent');
  const [age, setAge] = useState('60');
  const [role, setRole] = useState('caregiver');
  const [consent, setConsent] = useState(false);
  const [emergencyAccess, setEmergencyAccess] = useState(true);

  const handleAddProfile = (e) => {
    e.preventDefault();
    if (isGuest) {
      onRequireAuth('creating family and caregiver profiles');
      return;
    }
    if (!name.trim()) {
      toast('Enter a profile name', 'error');
      return;
    }
    if (!consent) {
      toast('Explicit consent confirmation is required to manage another person’s record', 'error');
      return;
    }
    const next = {
      id: `fam-${Date.now()}`,
      name: name.trim(),
      relation,
      age: Math.max(1, Math.min(115, Number(age) || 30)),
      bloodGroup: 'Not set',
      role,
      consentGiven: true,
      emergencyAccess,
      conditions: '',
    };
    setProfiles((prev) => [...prev, next]);
    setName('');
    setConsent(false);
    toast(`Added ${next.name} (${relation})`);
  };

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <SectionHeader
        label="Household care"
        title="Family & caregiver profiles"
        subtitle="Switch between separate dependant or elderly profiles with explicit consent and emergency access controls"
      />

      <div className="hc-two-col-asymmetric">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {profiles.map((p) => {
            const active = p.id === activeProfileId;
            return (
              <Card key={p.id} style={{ borderColor: active ? 'var(--accent)' : 'var(--border-hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Users size={15} strokeWidth={1.6} style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />
                    <h4 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>{p.name}</h4>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--accent)' }}>{p.relation}</span>
                  </div>
                  <p className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '4px 0 0' }}>
                    Role: {p.role} · Age {p.age} · Consent {p.consentGiven ? 'verified' : 'pending'} · Emergency access {p.emergencyAccess ? 'on' : 'off'}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveProfileId(p.id);
                      toast(`Switched active context to ${p.name}`);
                    }}
                    style={active ? btnPrimary : btnSecondary}
                  >
                    {active ? <Check size={14} strokeWidth={1.7} /> : null}
                    <span>{active ? 'Active' : 'Switch'}</span>
                  </button>
                  {p.id !== 'primary' && !isGuest && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfiles((prev) => prev.filter((x) => x.id !== p.id));
                        if (active) setActiveProfileId('primary');
                      }}
                      aria-label={`Remove ${p.name}`}
                      style={{ ...btnSecondary, color: 'var(--negative)' }}
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        <Card>
          <h4 style={{ fontSize: 14, fontWeight: 500, margin: '0 0 12px' }}>Add dependant or caregiver</h4>
          <form onSubmit={handleAddProfile} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input type="text" placeholder="Full name" value={name} disabled={isGuest} onChange={(e) => setName(e.target.value)} style={fieldBase} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 8 }}>
              <select value={relation} disabled={isGuest} onChange={(e) => setRelation(e.target.value)} style={{ ...fieldBase, cursor: 'pointer' }}>
                <option>Parent</option>
                <option>Child</option>
                <option>Spouse</option>
                <option>Sibling</option>
                <option>Grandparent</option>
              </select>
              <input type="number" min={1} max={115} value={age} disabled={isGuest} onChange={(e) => setAge(e.target.value)} style={fieldBase} />
            </div>
            <select value={role} disabled={isGuest} onChange={(e) => setRole(e.target.value)} style={{ ...fieldBase, cursor: 'pointer' }}>
              <option value="caregiver">Role: Caregiver (manage meds & reminders)</option>
              <option value="viewer">Role: Viewer (read-only updates)</option>
              <option value="emergency_only">Role: Emergency access only</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={consent} disabled={isGuest} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 2, accentColor: 'var(--accent)' }} />
              <span>I have explicit consent (or legal guardianship) to manage this person&apos;s health profile.</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input type="checkbox" checked={emergencyAccess} disabled={isGuest} onChange={(e) => setEmergencyAccess(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
              <span>Allow delegated emergency card access</span>
            </label>
            {isGuest ? (
              <button type="button" onClick={() => onRequireAuth('family & caregiver profiles')} style={{ ...btnSecondary, borderStyle: 'dashed' }}>
                <Lock size={14} strokeWidth={1.6} />
                <span>Sign in to add profile</span>
              </button>
            ) : (
              <button type="submit" style={btnPrimary}>
                <Plus size={14} strokeWidth={1.6} />
                <span>Add profile</span>
              </button>
            )}
          </form>
        </Card>
      </div>
    </div>
  );
}

// ── 4. Wearable / Device Integrations ────────────────────────────────────
function getDeviceState(wearableState, providerId) {
  const fallback = INITIAL_WEARABLE_STATE.devices[providerId] || {
    connected: false,
    permissions: { steps: true, sleep: true, heartRate: true, hydration: false },
    lastSync: '',
    lastStatus: 'Not imported',
  };
  const saved = wearableState?.devices?.[providerId] || {};
  return {
    ...fallback,
    ...saved,
    permissions: { ...fallback.permissions, ...(saved.permissions || {}) },
  };
}

export function WearablesSyncView({
  wearableState,
  setWearableState,
  currentMetrics,
  onApplyMetrics,
  isGuest,
  onRequireAuth,
}) {
  const [pendingImport, setPendingImport] = useState(null); // { providerId, incoming, conflicts, source }
  const conflictRef = useRef(null);

  useEffect(() => {
    if (pendingImport) {
      try {
        conflictRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      } catch {
        // ignore environments without scrollIntoView options
      }
    }
  }, [pendingImport]);

  const togglePermission = (providerId, key) => {
    const dev = getDeviceState(wearableState, providerId);
    const nextPermissions = { ...dev.permissions, [key]: !dev.permissions[key] };
    setWearableState((prev) => {
      const prevDev = getDeviceState(prev, providerId);
      return {
        ...prev,
        devices: {
          ...(prev?.devices || {}),
          [providerId]: {
            ...prevDev,
            permissions: { ...prevDev.permissions, [key]: !prevDev.permissions[key] },
          },
        },
      };
    });
    if (pendingImport && pendingImport.providerId === providerId) {
      const updatedConflicts = detectWearableConflicts(pendingImport.incoming, currentMetrics, nextPermissions);
      setPendingImport(updatedConflicts.length > 0 ? { ...pendingImport, conflicts: updatedConflicts } : null);
    }
  };

  const getPermittedFields = (incoming, perms) => {
    const parts = [];
    if (perms.steps && incoming.steps !== null) parts.push(`${incoming.steps.toLocaleString()} steps`);
    if (perms.sleep && incoming.sleepHours !== null) parts.push(`${incoming.sleepHours}h sleep`);
    if (perms.heartRate && incoming.heartRate !== null) parts.push(`${incoming.heartRate} bpm`);
    if (perms.hydration && incoming.waterLiters !== null) parts.push(`${incoming.waterLiters} L water`);
    return parts;
  };

  const applyImported = (providerId, incoming, strategy = 'incoming') => {
    const dev = getDeviceState(wearableState, providerId);
    const perms = dev.permissions;
    const summaryParts = getPermittedFields(incoming, perms);
    if (summaryParts.length === 0) {
      toast('Enable at least one matching metric permission before importing', 'error');
      setPendingImport(null);
      return;
    }

    const updates = {};
    if (strategy !== 'current') {
      if (perms.steps && incoming.steps !== null) {
        updates.steps = strategy === 'average'
          ? Math.round((currentMetrics.steps + incoming.steps) / 2)
          : incoming.steps;
      }
      if (perms.sleep && incoming.sleepHours !== null) {
        updates.sleepHours = strategy === 'average'
          ? Math.round(((currentMetrics.sleepHours + incoming.sleepHours) / 2) * 10) / 10
          : incoming.sleepHours;
      }
      if (perms.heartRate && incoming.heartRate !== null) {
        const baseHr = typeof currentMetrics.heartRate === 'number' ? currentMetrics.heartRate : incoming.heartRate;
        updates.heartRate = strategy === 'average'
          ? Math.round((baseHr + incoming.heartRate) / 2)
          : incoming.heartRate;
      }
      if (perms.hydration && incoming.waterLiters !== null) {
        updates.waterLiters = strategy === 'average'
          ? Math.round(((currentMetrics.waterLiters + incoming.waterLiters) / 2) * 100) / 100
          : incoming.waterLiters;
      }
      if (Object.keys(updates).length > 0) {
        onApplyMetrics(updates);
      }
    }

    const stamp = new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const nextStatus = strategy === 'current' ? 'Kept local' : strategy === 'average' ? 'Averaged' : 'Imported';
    const providerName = WEARABLE_PROVIDERS.find((p) => p.id === providerId)?.name || providerId;
    setWearableState((prev) => ({
      devices: {
        ...(prev?.devices || {}),
        [providerId]: { ...getDeviceState(prev, providerId), connected: true, lastSync: stamp, lastStatus: nextStatus },
      },
      history: [
        {
          id: `imp-${Date.now()}`,
          providerId,
          providerName,
          time: stamp,
          status: nextStatus,
          summary: strategy === 'current' ? `Kept local (${summaryParts.join(' · ')})` : summaryParts.join(' · '),
        },
        ...(prev?.history || []).slice(0, 7),
      ],
    }));
    setPendingImport(null);
    toast(
      strategy === 'current'
        ? `Kept local vitals (${providerName} marked synced)`
        : `Updated vitals from ${providerName}`
    );
  };

  const runImport = (providerId, incoming, source = 'file') => {
    if (isGuest) {
      onRequireAuth('syncing wearable device metrics');
      return;
    }
    const dev = getDeviceState(wearableState, providerId);
    const perms = dev.permissions;
    if (getPermittedFields(incoming, perms).length === 0) {
      toast('Enable at least one matching metric (Steps, Sleep, Heart rate, Hydration) before syncing', 'error');
      return;
    }
    const conflicts = detectWearableConflicts(incoming, currentMetrics, perms);
    if (conflicts.length > 0) {
      setPendingImport({ providerId, incoming, conflicts, source });
      return;
    }
    applyImported(providerId, incoming, 'incoming');
  };

  const handleDisconnect = (providerId) => {
    const providerName = WEARABLE_PROVIDERS.find((p) => p.id === providerId)?.name || providerId;
    setWearableState((prev) => {
      const prevDev = getDeviceState(prev, providerId);
      return {
        ...prev,
        devices: {
          ...(prev?.devices || {}),
          [providerId]: { ...prevDev, connected: false, lastSync: '', lastStatus: 'Not imported' },
        },
      };
    });
    if (pendingImport?.providerId === providerId) {
      setPendingImport(null);
    }
    toast(`Reset sync state for ${providerName}`);
  };

  const handleFileImport = async (providerId, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isGuest) {
      onRequireAuth('importing wearable device exports');
      return;
    }
    try {
      const text = await file.text();
      const incoming = parseWearableImportText(text);
      runImport(providerId, incoming, 'file');
    } catch (err) {
      toast(err.message || 'Could not parse XML/CSV/JSON import', 'error');
    }
  };

  const handleDownloadTemplate = () => {
    const today = new Date().toISOString().split('T')[0];
    const sample = [
      'date,steps,sleep_hours,heart_rate,water_liters',
      `${today},9450,7.7,61,2.5`,
    ].join('\n');
    downloadTextFile('HealthCatch_Wearable_Sample.csv', sample);
    toast('Downloaded sample wearable CSV template');
  };

  const pendingProviderName = pendingImport
    ? WEARABLE_PROVIDERS.find((p) => p.id === pendingImport.providerId)?.name || pendingImport.providerId
    : '';

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto' }}>
      <SectionHeader
        label="Devices & sync"
        title="Wearable integrations"
        subtitle="Manage permissions, import XML/CSV/JSON exports, and resolve data conflicts across Google Fit, Apple HealthKit, Fitbit, Garmin, and Samsung Health"
        action={
          <button type="button" onClick={handleDownloadTemplate} style={btnSecondary}>
            <Download size={14} strokeWidth={1.5} />
            <span>Sample CSV</span>
          </button>
        }
      />

      {/* Live Synced Daily Vitals Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
        <Card style={{ padding: '10px 14px' }}>
          <p className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', margin: 0 }}>Synced steps</p>
          <p className="tabular" style={{ fontSize: 18, fontWeight: 600, margin: '2px 0 0' }}>{Number(currentMetrics.steps || 0).toLocaleString()}</p>
        </Card>
        <Card style={{ padding: '10px 14px' }}>
          <p className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', margin: 0 }}>Sleep duration</p>
          <p className="tabular" style={{ fontSize: 18, fontWeight: 600, margin: '2px 0 0' }}>{currentMetrics.sleepHours ?? 0} hrs</p>
        </Card>
        <Card style={{ padding: '10px 14px' }}>
          <p className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', margin: 0 }}>Resting heart rate</p>
          <p className="tabular" style={{ fontSize: 18, fontWeight: 600, margin: '2px 0 0' }}>{currentMetrics.heartRate ?? '—'} bpm</p>
        </Card>
        <Card style={{ padding: '10px 14px' }}>
          <p className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', margin: 0 }}>Hydration</p>
          <p className="tabular" style={{ fontSize: 18, fontWeight: 600, margin: '2px 0 0' }}>{Number(currentMetrics.waterLiters || 0).toFixed(2)} L</p>
        </Card>
      </div>

      {pendingImport && (
        <div ref={conflictRef}>
          <Card className="hc-enter" style={{ marginBottom: 16, borderColor: 'var(--warning)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={16} strokeWidth={1.6} style={{ color: 'var(--warning)' }} />
                <h4 style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>Sync conflict detected · {pendingProviderName}</h4>
              </div>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                aria-label="Cancel conflict resolution"
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
              >
                <X size={15} strokeWidth={1.6} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
              {pendingImport.conflicts.map((c) => (
                <div key={c.metric} className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {c.label}: local <strong>{c.current} {c.unit}</strong> vs. wearable <strong>{c.incoming} {c.unit}</strong>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => applyImported(pendingImport.providerId, pendingImport.incoming, 'incoming')} style={btnPrimary}>
                Use wearable values
              </button>
              <button type="button" onClick={() => applyImported(pendingImport.providerId, pendingImport.incoming, 'average')} style={btnSecondary}>
                Average values
              </button>
              <button type="button" onClick={() => applyImported(pendingImport.providerId, pendingImport.incoming, 'current')} style={btnSecondary}>
                Keep local values
              </button>
            </div>
          </Card>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(290px, 100%), 1fr))', gap: 16 }}>
        {WEARABLE_PROVIDERS.map((prov) => {
          const state = getDeviceState(wearableState, prov.id);
          const isApple = prov.id === 'apple_health';
          const acceptTypes = isApple
            ? '.xml,.csv,.json,text/xml,application/xml,text/csv,application/json'
            : '.csv,.json,text/csv,application/json';
          return (
            <Card key={prov.id} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Watch size={16} strokeWidth={1.6} style={{ color: state.connected ? 'var(--positive)' : 'var(--text-muted)', flexShrink: 0 }} />
                    <h4 style={{ fontSize: 14.5, fontWeight: 500, margin: 0 }}>{prov.name}</h4>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <span className="mono" style={{ fontSize: 10.5, color: state.connected ? 'var(--positive)' : 'var(--text-muted)' }}>
                      {state.lastStatus}
                    </span>
                    {state.connected && !isGuest && (
                      <button
                        type="button"
                        onClick={() => handleDisconnect(prov.id)}
                        title={`Reset ${prov.name} connection`}
                        aria-label={`Reset ${prov.name} sync state`}
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2, display: 'inline-flex' }}
                      >
                        <RotateCcw size={12} strokeWidth={1.6} />
                      </button>
                    )}
                  </div>
                </div>
                <p className="mono" style={{ fontSize: 11, color: 'var(--accent)', margin: '6px 0 4px' }}>{prov.mode}</p>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>{prov.note}</p>
                {state.lastSync && (
                  <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '6px 0 0' }}>Last sync: {state.lastSync}</p>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {[
                    ['steps', 'Steps'],
                    ['sleep', 'Sleep'],
                    ['heartRate', 'Heart rate'],
                    ['hydration', 'Hydration'],
                  ].map(([k, label]) => (
                    <label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={Boolean(state.permissions?.[k])} onChange={() => togglePermission(prov.id, k)} style={{ accentColor: 'var(--accent)' }} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                {isGuest ? (
                  <button type="button" onClick={() => onRequireAuth('importing wearable CSV/JSON files')} style={{ ...btnSecondary, flex: 1, borderStyle: 'dashed' }}>
                    <Lock size={13} strokeWidth={1.6} />
                    <span>Sign in to import</span>
                  </button>
                ) : (
                  <label style={{ ...btnSecondary, flex: 1, cursor: 'pointer' }}>
                    <Upload size={13} strokeWidth={1.5} />
                    <span>{isApple ? 'Import XML/CSV' : 'Import CSV/JSON'}</span>
                    <input type="file" accept={acceptTypes} onChange={(e) => handleFileImport(prov.id, e)} style={{ display: 'none' }} />
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => runImport(prov.id, prov.samplePayload || { steps: 9120, sleepHours: 7.8, heartRate: 63, waterLiters: 2.5 }, 'sample')}
                  style={{ ...btnSecondary, opacity: isGuest ? 0.65 : 1 }}
                  title="Run a sample wearable sync payload to test conflict resolution"
                >
                  {isGuest ? <Lock size={13} strokeWidth={1.6} /> : <RefreshCw size={13} strokeWidth={1.5} />}
                  <span>Test sync</span>
                </button>
              </div>
            </Card>
          );
        })}
      </div>

      {(wearableState?.history || []).length > 0 && (
        <Card style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <h4 style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>Recent sync history</h4>
            {!isGuest && (
              <button
                type="button"
                onClick={() => {
                  setWearableState((prev) => ({ ...prev, history: [] }));
                  toast('Cleared wearable sync history');
                }}
                style={{ ...btnSecondary, height: 28, padding: '0 10px', fontSize: 11.5 }}
              >
                Clear log
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {wearableState.history.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--bg-page)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div>
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>
                    {item.providerName || WEARABLE_PROVIDERS.find((p) => p.id === item.providerId)?.name || item.providerId}
                  </span>
                  <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginLeft: 8 }}>
                    {item.summary}
                  </span>
                </div>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {item.status ? `${item.status} · ` : ''}{item.time}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ── 5. Medication Adherence & Refill Companion Card (Overview) ───────────
export function MedicationAdherenceCard({
  medications,
  adherence,
  setAdherence,
  onMarkTaken,
  isGuest,
  onRequireAuth,
}) {
  const [notifPerm, setNotifPerm] = useState(getNotificationPermission);
  const lowStockMeds = medications.filter((m) => {
    const qty = adherence.refillStock?.[m.id];
    return typeof qty === 'number' && qty <= 7;
  });
  const totalMissedWeek = (adherence.weeklyMissed || []).reduce((acc, d) => acc + (d.missed || 0), 0);
  const totalScheduledWeek = Math.max(1, (adherence.weeklyMissed || []).reduce((acc, d) => acc + (d.total || 0), 0));
  const adherenceRate = Math.round(((totalScheduledWeek - totalMissedWeek) / totalScheduledWeek) * 100);
  const nextPending = medications.find((m) => !m.taken);

  const handleEnableNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      setAdherence((p) => ({ ...p, notificationsEnabled: true }));
      sendLocalNotification('HealthCatch AI', 'Medication & appointment reminders enabled.');
      toast('Browser reminders enabled');
    } else if (perm === 'unsupported') {
      toast('Browser notifications are not supported here', 'error');
    } else {
      toast('Notification permission blocked in browser settings', 'error');
    }
  };

  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={16} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
          <h3 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>Adherence & refills</h3>
        </div>
        <span className="mono" style={{ fontSize: 12, color: adherenceRate >= 85 ? 'var(--positive)' : 'var(--warning)' }}>
          {adherenceRate}% 7d
        </span>
      </div>

      {/* 7-day Dose Missed trend mini-bars */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 42 }}>
        {(adherence.weeklyMissed || []).map((d) => (
          <div key={d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
            <div
              title={`${d.day}: ${d.missed} missed`}
              style={{
                width: '100%',
                height: d.missed > 0 ? 18 : 6,
                borderRadius: 3,
                background: d.missed > 0 ? 'var(--warning)' : 'var(--positive)',
                opacity: d.missed > 0 ? 0.9 : 0.45,
              }}
            />
            <span className="mono" style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{d.day[0]}</span>
          </div>
        ))}
      </div>

      {lowStockMeds.length > 0 && (
        <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--warning-soft)', border: '1px solid var(--warning)', fontSize: 12, color: 'var(--warning)' }}>
          Refill soon: {lowStockMeds.map((m) => `${m.name} (${adherence.refillStock[m.id]} left)`).join(', ')}
        </div>
      )}

      {nextPending && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => onMarkTaken(nextPending.id)} style={{ ...btnPrimary, flex: 1, height: 32, fontSize: 12 }}>
            <Check size={13} strokeWidth={1.6} />
            <span>Take {nextPending.name.split(' ')[0]}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const until = new Date(Date.now() + 30 * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              setAdherence((p) => ({ ...p, snoozedUntil: { ...(p.snoozedUntil || {}), [nextPending.id]: until } }));
              toast(`Snoozed ${nextPending.name} until ${until}`);
            }}
            style={{ ...btnSecondary, height: 32, fontSize: 12 }}
          >
            <Clock size={13} strokeWidth={1.5} />
            <span>Snooze 30m</span>
          </button>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-hairline)' }}>
        <button type="button" onClick={handleEnableNotifications} style={{ ...btnSecondary, height: 30, fontSize: 11.5 }}>
          <Bell size={13} strokeWidth={1.5} />
          <span>{notifPerm === 'granted' ? 'Alerts active' : 'Enable reminders'}</span>
        </button>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={Boolean(adherence.caregiverAlerts)}
            onChange={(e) => {
              if (isGuest) {
                onRequireAuth('caregiver missed-dose alerts');
                return;
              }
              setAdherence((p) => ({ ...p, caregiverAlerts: e.target.checked }));
              toast(e.target.checked ? 'Caregiver alerts enabled' : 'Caregiver alerts paused');
            }}
            style={{ accentColor: 'var(--accent)' }}
          />
          <span>Caregiver alert</span>
        </label>
      </div>
    </Card>
  );
}

// ── 6. Secure External Document Share Modal ──────────────────────────────
export function ShareDocumentModal({ doc, onClose }) {
  const [ttl, setTtl] = useState('24h');
  const [pin, setPin] = useState('');
  const [recipientLabel, setRecipientLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [shareInfo, setShareInfo] = useState(null);
  const [audit, setAudit] = useState([]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!auth?.currentUser) {
      toast('Sign in to generate a share link', 'error');
      return;
    }
    setBusy(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await createVaultShareLink(idToken, { doc, ttl, pin, recipientLabel });
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setShareInfo({
        ...res,
        url: `${origin}/?share=${encodeURIComponent(res.token)}`,
      });
      setAudit(res.audit || []);
      toast('Created secure time-limited share link');
    } catch (err) {
      toast(err.message || 'Could not create link', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshAudit = async () => {
    if (!auth?.currentUser || !shareInfo?.share_id) return;
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetchVaultShareAudit(idToken, shareInfo.share_id);
      setAudit(res.audit || []);
      setShareInfo((prev) => (prev ? { ...prev, revoked: res.revoked } : prev));
    } catch (err) {
      toast(err.message || 'Could not refresh audit log', 'error');
    }
  };

  const handleRevoke = async () => {
    if (!auth?.currentUser || !shareInfo?.share_id) return;
    try {
      const idToken = await auth.currentUser.getIdToken();
      await revokeVaultShareLink(idToken, shareInfo.share_id);
      setShareInfo((prev) => (prev ? { ...prev, revoked: true } : prev));
      toast('Share link revoked immediately');
    } catch (err) {
      toast(err.message || 'Could not revoke link', 'error');
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(12,15,14,0.64)', display: 'grid', placeItems: 'center', padding: 16 }} onClick={onClose} role="dialog" aria-modal="true" aria-label="Share vault document">
      <div className="hc-enter" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 460, background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow-float)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <p className="mono" style={{ fontSize: 11, color: 'var(--accent)', margin: 0 }}>Secure sharing</p>
            <h3 style={{ fontSize: 17, fontWeight: 500, margin: '4px 0 0' }}>{doc.name}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close share dialog" style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}>
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        {!shareInfo ? (
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Link expiry</label>
              <select value={ttl} onChange={(e) => setTtl(e.target.value)} style={{ ...fieldBase, cursor: 'pointer' }}>
                <option value="1h">1 hour</option>
                <option value="24h">24 hours</option>
                <option value="7d">7 days</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Optional access PIN (4–8 digits)</label>
              <input type="text" inputMode="numeric" placeholder="Leave blank for link-only" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} style={fieldBase} />
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Recipient label (for audit log)</label>
              <input type="text" placeholder="e.g. Dr. Patel / Insurance desk" value={recipientLabel} onChange={(e) => setRecipientLabel(e.target.value)} style={fieldBase} />
            </div>
            <button type="submit" disabled={busy} style={{ ...btnPrimary, marginTop: 6 }}>
              <Link2 size={14} strokeWidth={1.6} />
              <span>{busy ? 'Generating...' : 'Create revocable link'}</span>
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ padding: 10, borderRadius: 8, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)', fontSize: 11.5, wordBreak: 'break-all' }} className="mono">
              {shareInfo.url}
            </div>
            <p className="mono" style={{ fontSize: 11, color: shareInfo.revoked ? 'var(--negative)' : 'var(--text-muted)', margin: 0 }}>
              {shareInfo.revoked ? 'REVOKED' : `Expires ${new Date(shareInfo.expires_at).toLocaleString()}`} {shareInfo.has_pin ? '· PIN protected' : ''}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(shareInfo.url).catch(() => {});
                  toast('Copied share link');
                }}
                style={{ ...btnPrimary, flex: 1 }}
              >
                <Copy size={14} strokeWidth={1.5} />
                <span>Copy link</span>
              </button>
              <button type="button" onClick={handleRefreshAudit} style={btnSecondary}>
                <RefreshCw size={14} strokeWidth={1.5} />
                <span>Audit</span>
              </button>
              {!shareInfo.revoked && (
                <button type="button" onClick={handleRevoke} style={{ ...btnSecondary, color: 'var(--negative)', borderColor: 'var(--negative)' }}>
                  Revoke
                </button>
              )}
            </div>
            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-hairline)' }}>
              <p style={{ fontSize: 12, fontWeight: 500, margin: '0 0 6px' }}>Recipient access log</p>
              {audit.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>No views logged yet.</p>
              ) : (
                audit.map((ev, idx) => (
                  <p key={idx} className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', margin: '2px 0' }}>
                    {ev.event} · {ev.viewer} · {new Date(ev.time).toLocaleTimeString()}
                  </p>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 7. Public Shared Vault Document Viewer (/?share=...) ─────────────────
export function SharedDocumentViewer({ token, onExit }) {
  const [pin, setPin] = useState('');
  const [state, setState] = useState({ loading: true, error: '', pinRequired: false, data: null });

  const loadDoc = async (pinValue = '') => {
    setState((p) => ({ ...p, loading: true, error: '' }));
    try {
      const res = await accessVaultShareLink(token, pinValue);
      if (res.pin_required) {
        setState({ loading: false, error: '', pinRequired: true, data: res });
      } else {
        setState({ loading: false, error: '', pinRequired: false, data: res });
      }
    } catch (err) {
      setState({ loading: false, error: err.message || 'Unable to load shared record.', pinRequired: false, data: null });
    }
  };

  useEffect(() => {
    let active = true;
    accessVaultShareLink(token, '')
      .then((res) => {
        if (!active) return;
        if (res.pin_required) setState({ loading: false, error: '', pinRequired: true, data: res });
        else setState({ loading: false, error: '', pinRequired: false, data: res });
      })
      .catch((err) => {
        if (!active) return;
        setState({ loading: false, error: err.message || 'Unable to load shared record.', pinRequired: false, data: null });
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-page)', color: 'var(--text-primary)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div className="hc-enter" style={{ width: '100%', maxWidth: 500, background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 16, padding: 24, boxShadow: 'var(--shadow-float)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <BrandMark size={28} />
          <span style={{ fontSize: 15, fontWeight: 600 }}>HealthCatch AI · Shared Record</span>
        </div>

        {state.loading ? (
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Verifying secure share link...</p>
        ) : state.error ? (
          <div style={{ padding: 12, borderRadius: 8, background: 'var(--negative-soft)', color: 'var(--negative)', fontSize: 13, marginBottom: 14 }}>
            {state.error}
          </div>
        ) : state.pinRequired ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadDoc(pin);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
              <strong>{state.data?.owner_name}</strong> protected <strong>{state.data?.doc_name}</strong> with a PIN.
            </p>
            <input type="text" inputMode="numeric" placeholder="Enter access PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} style={fieldBase} />
            <button type="submit" style={btnPrimary}>
              <ShieldCheck size={14} strokeWidth={1.6} />
              <span>Unlock record</span>
            </button>
          </form>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={18} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
              <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>{state.data?.document?.name}</h2>
            </div>
            <p className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: 0 }}>
              {state.data?.document?.category} · {state.data?.document?.date || 'Dated record'} · Shared by {state.data?.owner_name}
            </p>
            {state.data?.document?.summary && (
              <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)', fontSize: 13, lineHeight: 1.55 }}>
                {state.data.document.summary}
              </div>
            )}
            {state.data?.document?.content && (
              <pre style={{ margin: 0, padding: 12, borderRadius: 10, background: 'var(--bg-page)', border: '1px solid var(--border-hairline)', fontSize: 12, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)' }}>
                {state.data.document.content}
              </pre>
            )}
          </div>
        )}

        <button type="button" onClick={onExit} style={{ ...btnSecondary, width: '100%', marginTop: 16 }}>
          Open HealthCatch AI
        </button>
      </div>
    </div>
  );
}

// ── Calendar Action Strip for Booked Appointments ────────────────────────
export function AppointmentCalendarActions({ apt }) {
  const startDate = parseSlotStartDate(apt?.date, apt?.slot);

  const eventOpts = {
    title: `Consult: ${apt.doctorName}`,
    description: apt.reason || 'HealthCatch AI scheduled consultation',
    location: apt.type === 'video' ? 'HealthCatch Telehealth Video Room' : 'Clinic Visit',
    startDate,
  };

  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={() => {
          downloadIcsEvent(eventOpts);
          toast('Exported appointment (.ics)');
        }}
        style={{ ...btnSecondary, height: 30, padding: '0 8px', fontSize: 11.5 }}
      >
        <Download size={12} strokeWidth={1.5} />
        <span>.ics</span>
      </button>
      <a
        href={buildGoogleCalendarUrl(eventOpts)}
        target="_blank"
        rel="noreferrer"
        style={{ ...btnSecondary, height: 30, padding: '0 8px', fontSize: 11.5, textDecoration: 'none' }}
      >
        Google
      </a>
      <a
        href={buildOutlookCalendarUrl(eventOpts)}
        target="_blank"
        rel="noreferrer"
        style={{ ...btnSecondary, height: 30, padding: '0 8px', fontSize: 11.5, textDecoration: 'none' }}
      >
        Outlook
      </a>
    </div>
  );
}
