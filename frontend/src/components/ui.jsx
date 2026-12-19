import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle, CheckCircle } from 'lucide-react';
import { buildQrMatrix } from '../utils/qr';

// ── Global Toast Host ────────────────────────────────────────────────────

export function ToastHost() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const handler = (e) => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, ...e.detail }]);
      setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 3200);
    };
    window.addEventListener('hc-toast', handler);
    return () => window.removeEventListener('hc-toast', handler);
  }, []);

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        alignItems: 'center',
        pointerEvents: 'none',
      }}
    >
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            style={{
              pointerEvents: 'auto',
              padding: '12px 16px',
              borderRadius: 12,
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              border: `1px solid ${t.tone === 'error' ? 'var(--negative)' : 'var(--border-strong)'}`,
              boxShadow: 'var(--shadow-float)',
              fontSize: 13,
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              maxWidth: '88vw',
            }}
          >
            {t.tone === 'error' ? (
              <AlertCircle size={16} strokeWidth={1.5} style={{ color: 'var(--negative)', flexShrink: 0 }} />
            ) : (
              <CheckCircle size={16} strokeWidth={1.5} style={{ color: 'var(--positive)', flexShrink: 0 }} />
            )}
            <span>{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ── Clean Brand Logo Mark ────────────────────────────────────────────────
export function BrandMark({ size = 28 }) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        background: 'var(--accent)',
        color: 'var(--accent-fg)',
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <svg width={Math.round(size * 0.6)} height={Math.round(size * 0.6)} viewBox="0 0 20 20" fill="none">
        <path
          d="M2.5 10.5H6L8 5L11.5 15L14 9L15.5 10.5H17.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

// ── Inline Google Icon ───────────────────────────────────────────────────
export function GoogleIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.8 12.23c0-.7-.06-1.38-.18-2.03H12v3.84h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.46Z" />
      <path fill="#34A853" d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.98-3.45.98-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.3 13.75a6.01 6.01 0 0 1 0-3.5V7.61H2.89a10 10 0 0 0 0 8.78l3.41-2.64Z" />
      <path fill="#EA4335" d="M12 6.05c1.5 0 2.84.51 3.9 1.53l2.92-2.92A9.97 9.97 0 0 0 12 2a10 10 0 0 0-9.11 5.61l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2Z" />
    </svg>
  );
}

// ── Initials Avatar (Zero external third-party image dependencies) ─────────
function initialsAvatarDataUri(name = 'User') {
  const initials =
    (name || '?')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || '?';

  const palette = ['#2f4f4a', '#3a4b53', '#49473d', '#35493f', '#424752'];
  let hash = 0;
  for (let i = 0; i < (name || '').length; i += 1) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const bg = palette[Math.abs(hash) % palette.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">
    <rect width="96" height="96" rx="48" fill="${bg}"/>
    <text x="50%" y="53%" font-family="IBM Plex Sans, sans-serif" font-size="34" font-weight="500" fill="#eef1ef" text-anchor="middle" dominant-baseline="middle">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function UserAvatar({ src, name = 'User', size = 36, style = {} }) {
  const [loadError, setLoadError] = useState(false);
  const fallback = useMemo(() => initialsAvatarDataUri(name), [name]);
  const avatarSrc = !loadError && src ? src : fallback;

  return (
    <img
      src={avatarSrc}
      alt={name}
      onError={() => setLoadError(true)}
      referrerPolicy="no-referrer"
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        objectFit: 'cover',
        border: '1px solid var(--border-hairline)',
        flexShrink: 0,
        display: 'block',
        ...style,
      }}
    />
  );
}

// ── Quiet Surface Card ───────────────────────────────────────────────────
export function Card({ children, style = {}, className = '', onClick, ...props }) {
  return (
    <div
      onClick={onClick}
      className={className ? `hc-card ${className}` : 'hc-card'}
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-hairline)',
        borderRadius: 16,
        padding: 20,
        boxShadow: 'var(--shadow-sm)',
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}

// ── Section Header (Sentence case, no uppercase hype) ────────────────────
export function SectionHeader({ label, title, subtitle, action }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        flexWrap: 'wrap',
        gap: 16,
        marginBottom: 24,
      }}
    >
      <div>
        {label && (
          <p className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, marginBottom: 4 }}>
            {label}
          </p>
        )}
        <h2 style={{ fontSize: 'clamp(24px, 3vw, 32px)', fontWeight: 500, lineHeight: 1.15, letterSpacing: '-0.02em', margin: 0 }}>
          {title}
        </h2>
        {subtitle && (
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginTop: 8, maxWidth: '46rem' }}>
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

// ── Form Input ───────────────────────────────────────────────────────────
export function InputField({ icon, label, style = {}, ...props }) {
  return (
    <div style={{ marginBottom: 12, ...style }}>
      {label && (
        <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>
          {label}
        </label>
      )}
      <div style={{ position: 'relative' }}>
        {icon && (
          <span
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              pointerEvents: 'none',
            }}
          >
            {icon}
          </span>
        )}
        <input
          style={{
            width: '100%',
            height: 40,
            background: 'var(--input-bg)',
            border: '1px solid var(--border-strong)',
            borderRadius: 8,
            color: 'var(--text-primary)',
            padding: icon ? '0 12px 0 38px' : '0 12px',
            fontSize: 14,
            transition: 'border-color 150ms var(--ease-out)',
          }}
          {...props}
        />
      </div>
    </div>
  );
}

// ── Safe Inline Formatted Text for Chat Replies ──────────────────────────
function renderInlineBold(text) {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={idx} style={{ fontWeight: 600 }}>
          {seg.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{seg}</span>;
  });
}

export function FormattedText({ text }) {
  const lines = (text || '').split('\n');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} style={{ height: 4 }} />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={i} style={{ display: 'flex', gap: 8, paddingLeft: 4 }}>
              <span style={{ color: 'var(--text-muted)' }}>·</span>
              <span>{renderInlineBold(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i} style={{ margin: 0 }}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

// ── Scannable ISO QR Code SVG ────────────────────────────────────────────
export function QrMatrixSvg({ value, size = 148, margin = 3 }) {
  const { total, pathData } = useMemo(() => {
    const matrix = buildQrMatrix(value || 'HC-9482');
    const cells = matrix.length;
    const totalSize = cells + margin * 2;
    let d = '';

    for (let r = 0; r < cells; r += 1) {
      const row = matrix[r];
      let c = 0;
      while (c < cells) {
        if (row[c]) {
          const start = c;
          while (c < cells && row[c]) c += 1;
          d += `M${start + margin} ${r + margin}h${c - start}v1h-${c - start}z`;
        } else {
          c += 1;
        }
      }
    }

    return { total: totalSize, pathData: d };
  }, [value, margin]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={`Scannable emergency health passport QR code for ${value}`}
      style={{ display: 'block', shapeRendering: 'crispEdges' }}
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={pathData} fill="#111614" />
    </svg>
  );
}

// ── Centerpiece 7-Day Activity & Hydration SVG Chart ─────────────────────
export function WeeklyActivityChart({ dailySteps, targetSteps, waterLiters, targetWater, weeklyHistory }) {
  const [metric, setMetric] = useState('steps');
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const series = useMemo(() => {
    if (Array.isArray(weeklyHistory) && weeklyHistory.length === 7) {
      const baselinesSteps = [6400, 7100, 6900, 7800, 6600, 8100, 7200];
      const baselinesWater = [2.0, 2.25, 2.25, 2.5, 2.25, 2.5, 2.25];
      return weeklyHistory.map((item, idx) => {
        const isLast = idx === 6;
        return {
          day: isLast ? 'Today' : item.day,
          value: metric === 'steps' ? (isLast ? dailySteps : item.steps) : Number((isLast ? waterLiters : item.waterLiters).toFixed(2)),
          baseline: metric === 'steps' ? baselinesSteps[idx] : baselinesWater[idx],
          isCurrent: isLast,
        };
      });
    }

    if (metric === 'steps') {
      return [
        { day: 'Mon', value: 6820, baseline: 6400 },
        { day: 'Tue', value: 8240, baseline: 7100 },
        { day: 'Wed', value: 7410, baseline: 6900 },
        { day: 'Thu', value: 9180, baseline: 7800 },
        { day: 'Fri', value: 6150, baseline: 6600 },
        { day: 'Sat', value: 9640, baseline: 8100 },
        { day: 'Today', value: dailySteps, baseline: 7200, isCurrent: true },
      ];
    }
    return [
      { day: 'Mon', value: 2.25, baseline: 2.0 },
      { day: 'Tue', value: 2.75, baseline: 2.25 },
      { day: 'Wed', value: 2.5, baseline: 2.25 },
      { day: 'Thu', value: 3.0, baseline: 2.5 },
      { day: 'Fri', value: 2.0, baseline: 2.25 },
      { day: 'Sat', value: 2.75, baseline: 2.5 },
      { day: 'Today', value: waterLiters, baseline: 2.25, isCurrent: true },
    ];
  }, [metric, dailySteps, waterLiters, weeklyHistory]);

  const maxVal = useMemo(() => {
    const rawMax = Math.max(...series.map((d) => d.value), metric === 'steps' ? targetSteps : targetWater);
    return metric === 'steps' ? Math.ceil(rawMax / 2000) * 2000 : Math.ceil(rawMax);
  }, [series, metric, targetSteps, targetWater]);

  const avg = useMemo(() => {
    const sum = series.reduce((acc, d) => acc + d.value, 0);
    return metric === 'steps' ? Math.round(sum / series.length).toLocaleString() : (sum / series.length).toFixed(1);
  }, [series, metric]);

  const deltaPct = useMemo(() => {
    const currentTotal = series.reduce((acc, d) => acc + d.value, 0);
    const prevTotal = series.reduce((acc, d) => acc + d.baseline, 0);
    if (!prevTotal) return 0;
    return Math.round(((currentTotal - prevTotal) / prevTotal) * 100);
  }, [series]);

  const chartW = 640;
  const chartH = 280;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const colW = plotW / series.length;
  const barW = Math.min(36, colW * 0.48);

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const baselinePoints = series
    .map((d, i) => {
      const x = padL + i * colW + colW / 2;
      const y = padT + plotH - (d.baseline / maxVal) * plotH;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
            {metric === 'steps' ? 'Daily step volume' : 'Daily hydration intake'}
          </p>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 4 }}>
            <span className="tabular" style={{ fontSize: 28, fontWeight: 500, lineHeight: 1 }}>
              {metric === 'steps' ? avg : `${avg} L`}
            </span>
            <span className="mono" style={{ fontSize: 12, color: deltaPct >= 0 ? 'var(--positive)' : 'var(--negative)' }}>
              {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`} vs prior 7 days
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'inline-flex',
            padding: 4,
            borderRadius: 8,
            background: 'var(--bg-raised)',
            border: '1px solid var(--border-hairline)',
            gap: 4,
          }}
        >
          {[
            { id: 'steps', label: 'Steps' },
            { id: 'hydration', label: 'Hydration' },
          ].map((opt) => {
            const active = metric === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMetric(opt.id)}
                style={{
                  height: 28,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: 'none',
                  background: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  boxShadow: active ? 'var(--shadow-sm)' : 'none',
                  transition: 'background-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ position: 'relative', width: '100%' }}>
        <svg viewBox={`0 0 ${chartW} ${chartH}`} style={{ width: '100%', height: 280, display: 'block', overflow: 'visible' }}>
          {/* Horizontal muted gridlines */}
          {ticks.map((ratio) => {
            const y = padT + plotH - ratio * plotH;
            const labelVal = metric === 'steps'
              ? (ratio === 0 ? '0' : `${Math.round((maxVal * ratio) / 1000)}k`)
              : `${(maxVal * ratio).toFixed(1)}`;
            return (
              <g key={ratio}>
                <line
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  stroke="var(--border-hairline)"
                  strokeWidth={1}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--text-muted)"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Prior-week baseline dashed curve */}
          <polyline
            fill="none"
            stroke="var(--text-muted)"
            strokeOpacity={0.45}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            points={baselinePoints}
          />

          {/* Bars */}
          {series.map((d, i) => {
            const xCenter = padL + i * colW + colW / 2;
            const barH = Math.max(4, (d.value / maxVal) * plotH);
            const y = padT + plotH - barH;
            const isHovered = hoveredIndex === i;
            const fill = d.isCurrent ? 'var(--accent)' : 'var(--bg-raised)';
            const stroke = d.isCurrent ? 'var(--accent)' : 'var(--border-strong)';

            return (
              <g
                key={d.day}
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                style={{ cursor: 'default' }}
              >
                <rect
                  key={`${metric}-${d.day}`}
                  x={xCenter - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={fill}
                  stroke={isHovered && !d.isCurrent ? 'var(--text-muted)' : stroke}
                  strokeWidth={1}
                  className="hc-chart-bar"
                  style={{ animationDelay: `${i * 35}ms` }}
                  opacity={hoveredIndex !== null && !isHovered ? 0.65 : 1}
                />
                <text
                  x={xCenter}
                  y={chartH - 6}
                  textAnchor="middle"
                  fill={d.isCurrent ? 'var(--text-primary)' : 'var(--text-muted)'}
                  fontWeight={d.isCurrent ? 500 : 400}
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {d.day}
                </text>
                {isHovered && (
                  <g className="hc-enter">
                    <rect
                      x={Math.min(chartW - 86, Math.max(padL, xCenter - 40))}
                      y={Math.max(0, y - 28)}
                      width={80}
                      height={22}
                      rx={6}
                      fill="var(--bg-deep)"
                      stroke="var(--border-strong)"
                    />
                    <text
                      x={Math.min(chartW - 46, Math.max(padL + 40, xCenter))}
                      y={Math.max(15, y - 13)}
                      textAnchor="middle"
                      fill="var(--text-primary)"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {metric === 'steps' ? d.value.toLocaleString() : `${d.value.toFixed(2)} L`}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div style={{ display: 'flex', gap: 16, alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--accent)', display: 'inline-block' }} />
          Today (live)
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--bg-raised)', border: '1px solid var(--border-strong)', display: 'inline-block' }} />
          Prior 6 days
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 12, borderTop: '1.5px dashed var(--text-muted)', display: 'inline-block' }} />
          Prior week baseline
        </span>
      </div>
    </Card>
  );
}
