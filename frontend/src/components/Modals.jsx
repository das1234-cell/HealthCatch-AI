import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  X, Video, Stethoscope, PhoneOff, VideoOff, FileText,
  Mic, MicOff, Monitor, MonitorOff, Download, RefreshCw, Eye,
  ShoppingCart, Pill, Trash2, Plus, Minus, AlertTriangle, Upload
} from 'lucide-react';
import { downloadTextFile } from '../utils/storage';
import { toast } from '../utils/toast';
import { EMERGENCY_HOTLINES } from '../data/mockData';

function useEscapeKey(onClose) {
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);
}

const modalBackdropStyle = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  background: 'rgba(12, 15, 14, 0.64)',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
};

const primaryBtnStyle = {
  height: 40,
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

const secondaryBtnStyle = {
  height: 40,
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

const fieldStyle = {
  width: '100%',
  height: 40,
  borderRadius: 8,
  border: '1px solid var(--border-strong)',
  background: 'var(--input-bg)',
  color: 'var(--text-primary)',
  padding: '0 12px',
  fontSize: 13,
};

// ── Appointment Booking Modal ────────────────────────────────────────────
export function AppointmentBookingModal({ doctor, initialBooking, onClose, onConfirm }) {
  useEscapeKey(onClose);
  const [date, setDate] = useState(
    () => initialBooking?.date || new Date(Date.now() + 86400000).toISOString().split('T')[0]
  );
  const [slot, setSlot] = useState(() => initialBooking?.slot || '11:00 AM');
  const [type, setType] = useState(() => initialBooking?.type || 'video');
  const [reason, setReason] = useState(() => initialBooking?.reason || '');

  const slots = ['09:30 AM', '11:00 AM', '02:00 PM', '04:30 PM', '06:00 PM'];

  return (
    <div style={modalBackdropStyle} onClick={onClose} role="dialog" aria-modal="true" aria-label={initialBooking ? 'Reschedule appointment' : 'Book appointment'}>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 480,
          background: 'var(--bg-card)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-primary)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <p className="mono" style={{ fontSize: 12, color: 'var(--accent)', margin: 0 }}>
              {initialBooking ? 'Reschedule appointment' : 'Appointment booking'}
            </p>
            <h3 style={{ fontSize: 20, fontWeight: 500, marginTop: 4 }}>{doctor.name}</h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>{doctor.spec} · {doctor.fee}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking dialog"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
            Consultation date
          </label>
          <input type="date" min={new Date().toISOString().split('T')[0]} value={date} onChange={(e) => setDate(e.target.value)} style={fieldStyle} />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 8 }}>
            Available slots
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 }}>
            {slots.map((s) => {
              const active = slot === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSlot(s)}
                  className="mono"
                  style={{
                    height: 36,
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                    background: active ? 'var(--accent-soft)' : 'var(--bg-raised)',
                    color: active ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 8 }}>
            Consultation mode
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[
              { id: 'video', label: 'Video consult', icon: <Video size={16} strokeWidth={1.5} /> },
              { id: 'clinic', label: 'In clinic', icon: <Stethoscope size={16} strokeWidth={1.5} /> },
            ].map((mode) => {
              const active = type === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setType(mode.id)}
                  style={{
                    flex: 1,
                    height: 40,
                    borderRadius: 8,
                    fontSize: 13,
                    fontWeight: 500,
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border-hairline)'}`,
                    background: active ? 'var(--accent-soft)' : 'var(--bg-raised)',
                    color: active ? 'var(--accent)' : 'var(--text-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  {mode.icon}
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: 20 }}>
          <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
            Reason for visit (optional)
          </label>
          <input
            type="text"
            placeholder="Routine blood pressure review"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            style={fieldStyle}
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={onClose} style={{ ...secondaryBtnStyle, flex: 1 }}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm({ doctorId: doctor.id, doctorName: doctor.name, date, slot, type, reason })}
            style={{ ...primaryBtnStyle, flex: 2 }}
          >
            {initialBooking ? 'Save new time' : 'Confirm booking'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ── Telehealth Video Room Modal (Live WebRTC Camera / Mic / Screen Share) ──
export function TelehealthVideoRoomModal({ doctor, patientName, onClose, onSaveSummary }) {
  const localVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const mountedRef = useRef(true);

  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [hasVideoTrack, setHasVideoTrack] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [mediaStatus, setMediaStatus] = useState('Requesting camera and microphone...');
  const [callDuration, setCallDuration] = useState(0);
  const [notesText, setNotesText] = useState(() => (
    `Patient: ${patientName || 'Member'}\n` +
    `Clinician: ${doctor?.name || 'Dr. Amit Patel'} (${doctor?.spec || 'Specialist'})\n` +
    `Date: ${new Date().toISOString().split('T')[0]}\n\n` +
    `Assessment:\nRoutine vitals and daily activity review.\n\n` +
    `Clinical remarks:\nResting metrics and hydration cadence reviewed during consult.\n\n` +
    `Plan:\n- Continue 2.5 to 3.0 L daily hydration\n- Maintain 30 minutes moderate aerobic activity\n- Follow up in 4 weeks or earlier if symptoms shift`
  ));

  const stopAllMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
  }, []);

  const connectLocalMedia = useCallback(async () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaStatus('Browser camera/microphone API unavailable (requires HTTPS or supported browser)');
      setHasVideoTrack(false);
      setHasAudioTrack(false);
      setIsVideoOff(true);
      return;
    }

    let stream;
    let fallbackReason = '';

    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    } catch (err) {
      fallbackReason = err?.name || 'PermissionDenied';
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        stream = null;
      }
    }

    if (!mountedRef.current) {
      stream?.getTracks().forEach((t) => t.stop());
      return;
    }

    if (!stream) {
      setHasVideoTrack(false);
      setHasAudioTrack(false);
      setIsVideoOff(true);
      setIsMuted(true);
      setMediaStatus(
        fallbackReason === 'NotAllowedError'
          ? 'Camera/microphone permission denied — notes & screen share active'
          : 'No active camera/microphone detected — notes & screen share active'
      );
      return;
    }

    localStreamRef.current = stream;
    const videoTracks = stream.getVideoTracks();
    const audioTracks = stream.getAudioTracks();
    setHasVideoTrack(videoTracks.length > 0);
    setHasAudioTrack(audioTracks.length > 0);
    setIsVideoOff(videoTracks.length === 0);
    setIsMuted(audioTracks.length === 0);

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    setMediaStatus(
      videoTracks.length > 0 && audioTracks.length > 0
        ? 'Live camera and microphone active'
        : audioTracks.length > 0
        ? 'Live microphone connected (camera unavailable)'
        : 'Live camera connected'
    );
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const timer = setInterval(() => setCallDuration((d) => d + 1), 1000);
    const bootstrapTimer = setTimeout(() => {
      void connectLocalMedia();
    }, 0);
    return () => {
      mountedRef.current = false;
      clearInterval(timer);
      clearTimeout(bootstrapTimer);
      stopAllMedia();
    };
  }, [connectLocalMedia, stopAllMedia]);

  const handleCloseWithCleanup = useCallback(() => {
    stopAllMedia();
    onClose();
  }, [stopAllMedia, onClose]);

  useEscapeKey(handleCloseWithCleanup);

  const toggleMic = () => {
    if (!localStreamRef.current || !hasAudioTrack) {
      toast('No microphone track available. Check browser permissions.');
      return;
    }
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  };

  const toggleCamera = () => {
    if (!localStreamRef.current || !hasVideoTrack) {
      toast('No camera track available. Check browser permissions.');
      return;
    }
    const nextOff = !isVideoOff;
    localStreamRef.current.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
    setIsVideoOff(nextOff);
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
      setIsScreenSharing(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast('Screen sharing is not supported in this browser');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      if (!mountedRef.current) {
        displayStream.getTracks().forEach((t) => t.stop());
        return;
      }
      screenStreamRef.current = displayStream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = displayStream;
      }
      setIsScreenSharing(true);
      const [videoTrack] = displayStream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          screenStreamRef.current = null;
          if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
          setIsScreenSharing(false);
        };
      }
    } catch {
      toast('Screen sharing canceled');
    }
  };

  const formatTime = (s) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleDownloadTranscript = () => {
    const filename = `Telehealth_Transcript_${(doctor?.name || 'Doctor').replace(/\s+/g, '_')}.txt`;
    downloadTextFile(filename, `${notesText}\n\nDuration: ${formatTime(callDuration)}\n`);
    toast('Transcript downloaded');
  };

  const handleEndCall = () => {
    stopAllMedia();
    if (onSaveSummary) {
      const fullContent = `${notesText.trim()}\n\nSession duration: ${formatTime(callDuration)}`;
      const kb = Math.max(1, Math.ceil(new Blob([fullContent]).size / 1024));
      onSaveSummary({
        id: `v-sum-${Date.now()}`,
        name: `Clinical_Summary_${(doctor?.name || 'Doctor').replace(/\s+/g, '_')}.txt`,
        date: new Date().toISOString().split('T')[0],
        category: 'Prescriptions',
        size: `${kb} KB`,
        mimeType: 'text/plain',
        content: fullContent,
        summary: notesText.split('\n').filter(Boolean).slice(0, 4).join(' · '),
      });
    }
    toast('Consultation completed and saved to Medical Vault');
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: '#111413',
        color: '#eef1ef',
        display: 'flex',
        flexDirection: 'column',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Telehealth consultation room"
    >
      <div
        style={{
          height: 64,
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(238,241,239,0.08)',
          background: '#151817',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: hasAudioTrack || hasVideoTrack ? '#4cc38a' : '#e5a93c' }} />
          <span style={{ fontSize: 13, fontWeight: 500 }}>Telehealth room</span>
          <span className="mono" style={{ color: '#a0a8a4', fontSize: 12 }}>{formatTime(callDuration)}</span>
        </div>
        <span style={{ fontSize: 13, color: '#a0a8a4' }}>
          With <strong style={{ color: '#eef1ef', fontWeight: 500 }}>{doctor?.name || 'Dr. Amit Patel'}</strong>
        </span>
      </div>

      <div className="hc-telehealth-grid" style={{ flex: 1, padding: 20, overflowY: 'auto' }}>
        <div
          style={{
            position: 'relative',
            minHeight: 340,
            background: '#1b1f1e',
            borderRadius: 16,
            border: '1px solid rgba(238,241,239,0.08)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            overflow: 'hidden',
          }}
        >
          <video
            ref={screenVideoRef}
            autoPlay
            playsInline
            muted
            style={{
              display: isScreenSharing ? 'block' : 'none',
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              background: '#0d100f',
            }}
          />

          {!isScreenSharing && (
            <>
              <div
                style={{
                  width: 80,
                  height: 80,
                  borderRadius: '50%',
                  background: '#242928',
                  border: '1px solid rgba(238,241,239,0.12)',
                  display: 'grid',
                  placeItems: 'center',
                  marginBottom: 16,
                }}
              >
                <Stethoscope size={32} strokeWidth={1.5} color="#2dd4bf" />
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 500, margin: 0 }}>{doctor?.name || 'Dr. Amit Patel'}</h3>
              <p style={{ color: '#a0a8a4', fontSize: 13, marginTop: 4 }}>{doctor?.spec || 'Specialist'}</p>
              <p className="mono" style={{ color: hasAudioTrack || hasVideoTrack ? '#4cc38a' : '#a0a8a4', fontSize: 12, marginTop: 12, textAlign: 'center' }}>
                {mediaStatus}
              </p>
              {!hasAudioTrack && !hasVideoTrack && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaStatus('Connecting camera and microphone...');
                    void connectLocalMedia();
                  }}
                  style={{
                    marginTop: 12,
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(238,241,239,0.16)',
                    background: '#242928',
                    color: '#eef1ef',
                    fontSize: 12,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <RefreshCw size={13} strokeWidth={1.5} />
                  <span>Retry camera / mic access</span>
                </button>
              )}
            </>
          )}

          {/* Local self-view preview */}
          <div
            style={{
              position: 'absolute',
              bottom: 16,
              right: 16,
              width: 176,
              height: 112,
              borderRadius: 12,
              background: '#111413',
              border: '1px solid rgba(238,241,239,0.18)',
              overflow: 'hidden',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              style={{
                display: hasVideoTrack && !isVideoOff ? 'block' : 'none',
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: 'scaleX(-1)',
              }}
            />
            {(!hasVideoTrack || isVideoOff) && (
              <span style={{ fontSize: 12, color: '#a0a8a4', padding: '0 8px', textAlign: 'center' }}>
                {isVideoOff ? 'Camera off' : 'No camera feed'}
              </span>
            )}
            <span
              className="mono"
              style={{
                position: 'absolute',
                left: 8,
                bottom: 6,
                fontSize: 10,
                padding: '2px 6px',
                borderRadius: 4,
                background: 'rgba(17,20,19,0.75)',
                color: '#eef1ef',
              }}
            >
              {patientName || 'You'} {isMuted ? '· muted' : ''}
            </span>
          </div>
        </div>

        <div
          style={{
            background: '#1b1f1e',
            borderRadius: 16,
            padding: 20,
            border: '1px solid rgba(238,241,239,0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={16} strokeWidth={1.5} color="#a0a8a4" />
              <h4 style={{ fontSize: 15, fontWeight: 500, margin: 0 }}>Consultation notes</h4>
            </div>
            <button
              type="button"
              onClick={handleDownloadTranscript}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 6,
                border: '1px solid rgba(238,241,239,0.14)',
                background: '#242928',
                color: '#eef1ef',
                fontSize: 12,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Download size={13} strokeWidth={1.5} />
              <span>Export</span>
            </button>
          </div>
          <textarea
            value={notesText}
            onChange={(e) => setNotesText(e.target.value)}
            aria-label="Editable consultation notes"
            style={{
              flex: 1,
              minHeight: 240,
              background: '#151817',
              borderRadius: 12,
              padding: 16,
              fontSize: 13,
              lineHeight: 1.6,
              color: '#eef1ef',
              border: '1px solid rgba(238,241,239,0.12)',
              resize: 'vertical',
              fontFamily: 'inherit',
            }}
          />
          <p style={{ fontSize: 12, color: '#76807c', margin: 0 }}>
            Edit these notes live. Ending the session saves the full clinical note to your Medical Vault.
          </p>
        </div>
      </div>

      <div
        style={{
          height: 80,
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          borderTop: '1px solid rgba(238,241,239,0.08)',
          background: '#151817',
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onClick={toggleMic}
          title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 8,
            border: '1px solid rgba(238,241,239,0.14)',
            background: isMuted ? '#e5484d' : '#242928',
            color: '#eef1ef',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {isMuted ? <MicOff size={18} strokeWidth={1.5} /> : <Mic size={18} strokeWidth={1.5} />}
        </button>
        <button
          type="button"
          onClick={toggleCamera}
          title={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
          aria-label={isVideoOff ? 'Enable camera' : 'Disable camera'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 8,
            border: '1px solid rgba(238,241,239,0.14)',
            background: isVideoOff ? '#e5484d' : '#242928',
            color: '#eef1ef',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {isVideoOff ? <VideoOff size={18} strokeWidth={1.5} /> : <Video size={18} strokeWidth={1.5} />}
        </button>
        <button
          type="button"
          onClick={toggleScreenShare}
          title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
          aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 8,
            border: '1px solid rgba(238,241,239,0.14)',
            background: isScreenSharing ? '#0f766e' : '#242928',
            color: '#eef1ef',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {isScreenSharing ? <MonitorOff size={18} strokeWidth={1.5} /> : <Monitor size={18} strokeWidth={1.5} />}
        </button>
        <button
          type="button"
          onClick={handleEndCall}
          style={{
            padding: '0 20px',
            height: 44,
            borderRadius: 8,
            border: 'none',
            background: '#e5484d',
            color: '#ffffff',
            fontWeight: 500,
            fontSize: 13,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <PhoneOff size={16} strokeWidth={1.5} />
          <span>End & save notes</span>
        </button>
      </div>
    </div>
  );
}

// ── Shopping Cart Drawer ─────────────────────────────────────────────────
export function ShoppingCartDrawer({ cart, onClose, onUpdateQty, onRemove, onCheckout }) {
  useEscapeKey(onClose);
  const subtotal = cart.reduce((acc, item) => acc + item.price * item.qty, 0);
  const tax = Math.round(subtotal * 0.05);
  const total = subtotal + tax;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(12, 15, 14, 0.56)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Health Marketplace cart"
    >
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          height: '100%',
          background: 'var(--bg-card)',
          borderLeft: '1px solid var(--border-hairline)',
          boxShadow: 'var(--shadow-float)',
          display: 'flex',
          flexDirection: 'column',
          color: 'var(--text-primary)',
        }}
      >
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--border-hairline)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <ShoppingCart size={18} strokeWidth={1.5} style={{ color: 'var(--text-secondary)' }} />
            <h3 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>Marketplace cart</h3>
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {cart.reduce((a, b) => a + b.qty, 0)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {cart.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '64px 0', color: 'var(--text-secondary)' }}>
              <ShoppingCart size={28} strokeWidth={1.5} style={{ margin: '0 auto 12px', color: 'var(--text-muted)' }} />
              <p style={{ fontSize: 14, fontWeight: 500, margin: 0 }}>Your cart is empty</p>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Add supplements or monitoring devices from the marketplace
              </p>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  gap: 12,
                  padding: 12,
                  borderRadius: 12,
                  background: 'var(--bg-page)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 8,
                    background: 'var(--bg-raised)',
                    display: 'grid',
                    placeItems: 'center',
                    color: 'var(--text-secondary)',
                    flexShrink: 0,
                  }}
                >
                  <Pill size={18} strokeWidth={1.5} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h4 style={{ fontSize: 13, fontWeight: 500, margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.title}
                  </h4>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 0' }}>{item.shop}</p>
                  <p className="mono" style={{ fontSize: 13, color: 'var(--text-primary)', margin: '6px 0 0' }}>
                    ₹{(item.price * item.qty).toLocaleString()}
                  </p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.title}`}
                    style={{ background: 'none', border: 'none', color: 'var(--negative)', cursor: 'pointer', padding: 2 }}
                  >
                    <Trash2 size={15} strokeWidth={1.5} />
                  </button>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      background: 'var(--bg-raised)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 6,
                      padding: '2px 6px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, -1)}
                      aria-label="Decrease quantity"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)', padding: 2 }}
                    >
                      <Minus size={12} strokeWidth={1.5} />
                    </button>
                    <span className="mono" style={{ fontSize: 12, minWidth: 16, textAlign: 'center' }}>{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, 1)}
                      aria-label="Increase quantity"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)', padding: 2 }}
                    >
                      <Plus size={12} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div style={{ padding: 20, borderTop: '1px solid var(--border-hairline)', background: 'var(--bg-page)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }}>
              <span>Subtotal</span>
              <span className="mono">₹{subtotal.toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
              <span>Estimated 5% GST</span>
              <span className="mono">₹{tax.toLocaleString()}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 500, marginBottom: 16 }}>
              <span>Total</span>
              <span className="mono" style={{ color: 'var(--accent)' }}>₹{total.toLocaleString()}</span>
            </div>
            <button type="button" onClick={onCheckout} style={{ ...primaryBtnStyle, width: '100%', height: 44 }}>
              Place demo order
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}

// ── Emergency SOS Hotlines Modal ─────────────────────────────────────────
export function SOSModal({ onClose }) {
  useEscapeKey(onClose);

  return (
    <div style={modalBackdropStyle} onClick={onClose} role="dialog" aria-modal="true" aria-label="Emergency crisis hotlines">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 460,
          background: 'var(--bg-card)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-primary)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: 'var(--negative-soft)',
                color: 'var(--negative)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <AlertTriangle size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 500, margin: 0 }}>Emergency crisis hotlines</h3>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>Tap a hotline to dial directly</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emergency dialog"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
          {EMERGENCY_HOTLINES.map((line) => (
            <a
              key={line.num}
              href={`tel:${line.num.replace(/[^0-9]/g, '')}`}
              onClick={() => toast(`Dialing ${line.num}`)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 16px',
                borderRadius: 12,
                textDecoration: 'none',
                background: 'var(--bg-page)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div>
                <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', margin: 0 }}>{line.country}</p>
                <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>{line.desc}</p>
              </div>
              <span
                className="mono"
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  color: 'var(--negative)',
                  padding: '4px 10px',
                  borderRadius: 6,
                  background: 'var(--negative-soft)',
                }}
              >
                {line.num}
              </span>
            </a>
          ))}
        </div>

        <button type="button" onClick={onClose} style={{ ...secondaryBtnStyle, width: '100%' }}>
          Close
        </button>
      </motion.div>
    </div>
  );
}

// ── Add Medication Modal ─────────────────────────────────────────────────
export function AddMedicationModal({ onClose, onAdd }) {
  useEscapeKey(onClose);
  const [name, setName] = useState('');
  const [time, setTime] = useState('Morning (08:00 AM)');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({ id: Date.now(), name: name.trim(), time, taken: false });
    onClose();
  };

  return (
    <div style={modalBackdropStyle} onClick={onClose} role="dialog" aria-modal="true" aria-label="Add medication">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'var(--bg-card)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-primary)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 18, fontWeight: 500, margin: 0 }}>Add medication</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Medication or supplement
            </label>
            <input
              type="text"
              placeholder="Omega-3 1000mg"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={fieldStyle}
              autoFocus
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Schedule
            </label>
            <select value={time} onChange={(e) => setTime(e.target.value)} style={{ ...fieldStyle, cursor: 'pointer' }}>
              <option>Morning (08:00 AM)</option>
              <option>With lunch (01:00 PM)</option>
              <option>Evening (06:00 PM)</option>
              <option>Before bed (10:00 PM)</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onClose} style={{ ...secondaryBtnStyle, flex: 1 }}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              style={{ ...primaryBtnStyle, flex: 1, opacity: name.trim() ? 1 : 0.45 }}
            >
              Save dose
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Add Vault Document Modal (Supports real file capture & local persistence) ──
export function AddDocumentModal({ onClose, onAdd }) {
  useEscapeKey(onClose);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Lab Reports');
  const [sizeLabel, setSizeLabel] = useState('420 KB');
  const [summary, setSummary] = useState('');
  const [mimeType, setMimeType] = useState('text/plain');
  const [fileDataUrl, setFileDataUrl] = useState('');
  const [fileTextContent, setFileTextContent] = useState('');

  const handleFilePick = (e) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    if (!title.trim()) setTitle(picked.name);
    const kb = Math.max(1, Math.round(picked.size / 1024));
    setSizeLabel(kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);
    setMimeType(picked.type || 'application/octet-stream');

    if (picked.size <= 1572864) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setFileDataUrl(reader.result);
        }
      };
      reader.readAsDataURL(picked);

      if (picked.type.startsWith('text/') || picked.name.endsWith('.txt') || picked.name.endsWith('.csv')) {
        const textReader = new FileReader();
        textReader.onload = () => {
          if (typeof textReader.result === 'string') {
            setFileTextContent(textReader.result.slice(0, 50000));
          }
        };
        textReader.readAsText(picked);
      } else {
        setFileTextContent('');
      }
    } else {
      setFileDataUrl('');
      setFileTextContent('');
      toast('File metadata stored (files over 1.5 MB exceed browser vault limit)');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    const noteSummary = summary.trim() || `Logged under ${category} in browser record vault.`;
    onAdd({
      id: `v-${Date.now()}`,
      name: title.trim(),
      date: new Date().toISOString().split('T')[0],
      category,
      size: sizeLabel,
      mimeType,
      fileDataUrl: fileDataUrl || undefined,
      content: fileTextContent || noteSummary,
      summary: noteSummary,
    });
    onClose();
  };

  return (
    <div style={modalBackdropStyle} onClick={onClose} role="dialog" aria-modal="true" aria-label="Add document">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'var(--bg-card)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-primary)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 18, fontWeight: 500, margin: 0 }}>Add medical record</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 12 }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                height: 44,
                borderRadius: 8,
                border: '1px dashed var(--border-strong)',
                background: 'var(--bg-page)',
                color: 'var(--text-secondary)',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <Upload size={16} strokeWidth={1.5} />
              <span>Attach local file (optional)</span>
              <input type="file" accept=".pdf,image/*,.txt" onChange={handleFilePick} style={{ display: 'none' }} />
            </label>
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Document title
            </label>
            <input
              type="text"
              placeholder="Lipid_Panel_Nov2026.pdf"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={fieldStyle}
            />
          </div>

          <div style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Category
            </label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...fieldStyle, cursor: 'pointer' }}>
              <option>Lab Reports</option>
              <option>Prescriptions</option>
              <option>Vaccines</option>
            </select>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Clinical note (optional)
            </label>
            <input
              type="text"
              placeholder="Fasting morning blood draw"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              style={fieldStyle}
            />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={onClose} style={{ ...secondaryBtnStyle, flex: 1 }}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              style={{ ...primaryBtnStyle, flex: 1, opacity: title.trim() ? 1 : 0.45 }}
            >
              Save record
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

// ── Document Preview Modal ───────────────────────────────────────────────
export function DocumentPreviewModal({ doc, onClose, onDownload }) {
  useEscapeKey(onClose);
  if (!doc) return null;

  const isImage = Boolean(doc.fileDataUrl && doc.mimeType?.startsWith('image/'));
  const isPdf = Boolean(doc.fileDataUrl && doc.mimeType === 'application/pdf');

  return (
    <div style={modalBackdropStyle} onClick={onClose} role="dialog" aria-modal="true" aria-label="Document preview">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 640,
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-card)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-float)',
          color: 'var(--text-primary)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent)', marginBottom: 4 }}>
              <Eye size={14} strokeWidth={1.5} />
              <span className="mono" style={{ fontSize: 12 }}>{doc.category} · {doc.size}</span>
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 500, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {doc.name}
            </h3>
            <p className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{doc.date}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 220,
            overflowY: 'auto',
            borderRadius: 12,
            border: '1px solid var(--border-hairline)',
            background: 'var(--bg-page)',
            padding: 16,
            marginBottom: 16,
          }}
        >
          {isImage ? (
            <img
              src={doc.fileDataUrl}
              alt={doc.name}
              style={{ maxWidth: '100%', maxHeight: 420, display: 'block', margin: '0 auto', borderRadius: 8 }}
            />
          ) : isPdf ? (
            <iframe
              src={doc.fileDataUrl}
              title={doc.name}
              style={{ width: '100%', height: 420, border: 'none', borderRadius: 8 }}
            />
          ) : (
            <pre
              style={{
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontFamily: 'inherit',
                fontSize: 13,
                lineHeight: 1.65,
                color: 'var(--text-primary)',
              }}
            >
              {doc.content || doc.summary || 'No clinical summary attached.'}
            </pre>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" onClick={onClose} style={secondaryBtnStyle}>
            Close
          </button>
          <button type="button" onClick={() => onDownload(doc)} style={primaryBtnStyle}>
            <Download size={15} strokeWidth={1.5} />
            <span>Download</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// ── Comments Drawer ──────────────────────────────────────────────────────
export function CommentsDrawer({ post, comments, onClose, onAddComment }) {
  useEscapeKey(onClose);
  const [commentText, setCommentText] = useState('');
  const commentsList = comments || [];

  const submitComment = () => {
    const clean = commentText.trim();
    if (!clean) return;
    if (onAddComment) onAddComment(clean);
    setCommentText('');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(12, 15, 14, 0.56)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Post comments"
    >
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 420,
          height: '100%',
          background: 'var(--bg-card)',
          borderLeft: '1px solid var(--border-hairline)',
          display: 'flex',
          flexDirection: 'column',
          color: 'var(--text-primary)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--border-hairline)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h4 style={{ fontSize: 16, fontWeight: 500, margin: 0 }}>
              Comments <span className="mono" style={{ color: 'var(--text-muted)', fontSize: 13 }}>({commentsList.length})</span>
            </h4>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>Post by {post?.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {commentsList.map((c) => (
            <div
              key={c.id}
              style={{
                padding: 12,
                borderRadius: 12,
                background: 'var(--bg-page)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 13, fontWeight: 500 }}>{c.user}</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.time}</span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>{c.text}</p>
            </div>
          ))}
        </div>

        <div style={{ padding: 16, borderTop: '1px solid var(--border-hairline)', display: 'flex', gap: 8 }}>
          <input
            type="text"
            placeholder="Write a reply"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitComment();
            }}
            style={{ ...fieldStyle, flex: 1 }}
          />
          <button type="button" onClick={submitComment} style={primaryBtnStyle}>
            Reply
          </button>
        </div>
      </motion.div>
    </div>
  );
}
