import { useState, useEffect, useRef } from 'react';
import { Bot, Send, Paperclip, RotateCcw, X, ArrowUpRight, Lock } from 'lucide-react';
import { sendAiChatMessage } from '../utils/api';
import { toast } from '../utils/toast';
import { DEMO_AI_LIMIT, incrementDemoUsage, readDemoUsage } from '../utils/storage';
import { AI_MODES, AI_MODE_CONFIG, INITIAL_AI_MESSAGE } from '../data/mockData';
import { Card, FormattedText } from './ui';

export default function AiAssistantPanel({
  id,
  messages,
  setMessages,
  messagesByMode,
  setMessagesByMode,
  mode,
  setMode,
  statusLabel = 'Clinical fallback',
  apiKeyConfigured = false,
  variant = 'compact', // 'hero' | 'compact' | 'full'
  onOpenFullChat,
  isMobile = false,
  isDemo = false,
  onRequireAuth,
}) {
  const [input, setInput] = useState('');
  const [file, setFile] = useState(null);
  const [loadingByMode, setLoadingByMode] = useState({});
  const [demoAiUsed, setDemoAiUsed] = useState(() => readDemoUsage().aiMessages);
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 640px)').matches
      : false
  );
  const threadRef = useRef(null);
  const inputRef = useRef(null);

  const activePersona = AI_MODE_CONFIG[mode] || AI_MODES[0];
  const activeMessages = messagesByMode
    ? Array.isArray(messagesByMode[mode]) && messagesByMode[mode].length > 0
      ? messagesByMode[mode]
      : [activePersona.initialMessage]
    : Array.isArray(messages) && messages.length > 0
    ? messages
    : [INITIAL_AI_MESSAGE];
  const isLoading = Boolean(loadingByMode[mode]);
  const prevMsgCountRef = useRef(activeMessages.length);
  const prevModeRef = useRef(mode);

  const updateThreadForMode = (targetMode, updater) => {
    const persona = AI_MODE_CONFIG[targetMode] || AI_MODES[0];
    if (setMessagesByMode) {
      setMessagesByMode((prev) => {
        const baseMap = prev && typeof prev === 'object' ? prev : {};
        const prevList =
          Array.isArray(baseMap[targetMode]) && baseMap[targetMode].length > 0
            ? baseMap[targetMode]
            : [{ ...persona.initialMessage }];
        const nextList = typeof updater === 'function' ? updater(prevList) : updater;
        return { ...baseMap, [targetMode]: nextList };
      });
    } else if (setMessages) {
      setMessages(updater);
    }
  };

  useEffect(() => {
    const syncDemo = (e) => {
      const next = e?.detail?.aiMessages ?? readDemoUsage().aiMessages;
      setDemoAiUsed(next);
    };
    window.addEventListener('hc-demo-usage', syncDemo);
    return () => window.removeEventListener('hc-demo-usage', syncDemo);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = (e) => setIsNarrow(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const modeChanged = mode !== prevModeRef.current;
    const appended = !modeChanged && activeMessages.length > prevMsgCountRef.current;
    if ((modeChanged || appended || isLoading) && threadRef.current) {
      if (typeof threadRef.current.scrollTo === 'function') {
        threadRef.current.scrollTo({
          top: threadRef.current.scrollHeight,
          behavior: appended ? 'smooth' : 'auto',
        });
      } else {
        threadRef.current.scrollTop = threadRef.current.scrollHeight;
      }
    }
    prevMsgCountRef.current = activeMessages.length;
    prevModeRef.current = mode;
  }, [mode, activeMessages.length, isLoading]);

  const demoRemaining = Math.max(0, DEMO_AI_LIMIT - demoAiUsed);
  const demoLimitReached = isDemo && demoRemaining <= 0;

  const handleSend = async (overrideText) => {
    const targetMode = mode;
    const text = (overrideText ?? input).trim();
    const attached = isDemo ? null : file;
    if (!text && !attached) return;

    if (demoLimitReached) {
      toast('Demo AI limit reached (3/3). Sign in to continue chatting.', 'error');
      onRequireAuth?.();
      return;
    }

    const sessionHistory = activeMessages.slice(1).slice(-8);
    const userMsg = {
      sender: 'user',
      text: text || `Attached file: ${attached?.name}`,
      attachmentName: attached?.name || null,
    };

    updateThreadForMode(targetMode, (prev) => [...prev, userMsg]);
    setInput('');
    setFile(null);
    setLoadingByMode((prev) => ({ ...prev, [targetMode]: true }));

    try {
      const result = await sendAiChatMessage({
        message: text,
        mode: targetMode,
        history: sessionHistory,
        file: attached,
        isDemo,
      });
      updateThreadForMode(targetMode, (prev) => [
        ...prev,
        {
          sender: 'bot',
          text: result.reply,
          meta: result.meta,
        },
      ]);
      if (isDemo) {
        if (result.blocked && result.status === 429) {
          const nextUsage = incrementDemoUsage('aiMessages', DEMO_AI_LIMIT);
          setDemoAiUsed(nextUsage.aiMessages);
        } else if (!result.blocked) {
          const nextVal =
            typeof result.demoRemaining === 'number'
              ? Math.max(demoAiUsed + 1, DEMO_AI_LIMIT - result.demoRemaining)
              : undefined;
          const nextUsage = incrementDemoUsage('aiMessages', nextVal);
          setDemoAiUsed(nextUsage.aiMessages);
        }
      }
    } finally {
      setLoadingByMode((prev) => ({ ...prev, [targetMode]: false }));
    }
  };

  const compactMobile = isMobile || isNarrow;
  const isFull = variant === 'full';
  const isHero = variant === 'hero';
  const threadHeight = isFull ? undefined : compactMobile ? 160 : isHero ? 216 : 196;

  return (
    <Card
      id={id}
      style={{
        padding: compactMobile ? 12 : isFull ? 20 : 16,
        minWidth: 0,
        width: '100%',
        maxWidth: '100%',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        ...(isFull ? { flex: 1, minHeight: 0 } : {}),
      }}
    >
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 200px' }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: 'var(--bg-raised)',
              border: '1px solid var(--border-hairline)',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--accent)',
              flexShrink: 0,
            }}
          >
            <Bot size={16} strokeWidth={1.5} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 8px' }}>
              <h3 style={{ fontSize: isFull ? 18 : 15, fontWeight: 500, margin: 0 }}>
                {activePersona.personaTitle}
              </h3>
              <span
                className="mono"
                style={{
                  fontSize: 11,
                  color: apiKeyConfigured ? 'var(--positive)' : 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span
                  className="hc-pulse-dot"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: apiKeyConfigured ? 'var(--positive)' : 'var(--accent)',
                  }}
                />
                {statusLabel}
              </span>
              {isDemo && (
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 6,
                    background: demoLimitReached ? 'var(--negative-soft)' : 'var(--bg-raised)',
                    border: `1px solid ${demoLimitReached ? 'var(--negative)' : 'var(--border-hairline)'}`,
                    color: demoLimitReached ? 'var(--negative)' : 'var(--text-secondary)',
                  }}
                >
                  Demo · {demoRemaining}/{DEMO_AI_LIMIT} left
                </span>
              )}
            </div>
            {!isFull && (
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                {isDemo ? activePersona.demoSubtitle : activePersona.subtitle}
              </p>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', maxWidth: '100%' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 4,
              background: 'var(--bg-raised)',
              padding: 4,
              borderRadius: 8,
              border: '1px solid var(--border-hairline)',
              maxWidth: '100%',
            }}
          >
            {AI_MODES.map((m) => {
              const active = mode === m.id;
              const hasSavedHistory = Boolean(
                messagesByMode && Array.isArray(messagesByMode[m.id]) && messagesByMode[m.id].length > 1
              );
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (m.id !== mode) {
                      setMode(m.id);
                    }
                  }}
                  style={{
                    height: 28,
                    padding: compactMobile ? '0 8px' : '0 10px',
                    borderRadius: 6,
                    border: 'none',
                    background: active ? 'var(--bg-card)' : 'transparent',
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    boxShadow: active ? 'var(--shadow-sm)' : 'none',
                    transition: 'background-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <span>{m.label}</span>
                  {hasSavedHistory && (
                    <span
                      title={`Saved ${m.label} conversation`}
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        background: 'var(--accent)',
                        opacity: active ? 1 : 0.75,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {activeMessages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                updateThreadForMode(mode, () => [{ ...activePersona.initialMessage }]);
                toast(`Started fresh ${activePersona.label} session`);
              }}
              style={{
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
                gap: 6,
              }}
            >
              <RotateCcw size={14} strokeWidth={1.5} />
              <span>Clear</span>
            </button>
          )}

          {onOpenFullChat && (
            <button
              type="button"
              onClick={onOpenFullChat}
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 8,
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-page)',
                color: 'var(--text-primary)',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Full chat</span>
              <ArrowUpRight size={14} strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      {/* Quick Prompt Chips */}
      <div className="hc-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto', maxWidth: '100%', minWidth: 0, paddingBottom: 4 }}>
        {activePersona.quickPrompts.map((promptText) => (
          <button
            key={promptText}
            type="button"
            onClick={() => {
              setInput(promptText);
              inputRef.current?.focus();
            }}
            style={{
              height: 32,
              padding: '0 12px',
              borderRadius: 8,
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-page)',
              color: 'var(--text-secondary)',
              fontSize: 12,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {promptText}
          </button>
        ))}
      </div>

      {/* Message Thread */}
      <div
        key={mode}
        ref={threadRef}
        className="hc-scroll hc-enter"
        style={{
          ...(isFull ? { flex: 1, minHeight: 240 } : { height: threadHeight }),
          overflowY: 'auto',
          minWidth: 0,
          padding: compactMobile ? 12 : 16,
          borderRadius: 12,
          background: 'var(--bg-page)',
          border: '1px solid var(--border-hairline)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {activeMessages.map((msg, i) => (
          <div
            key={i}
            className={i > 0 ? 'hc-enter' : undefined}
            style={{ display: 'flex', justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start', gap: 8, minWidth: 0 }}
          >
            {msg.sender === 'bot' && (
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 8,
                  background: 'var(--bg-raised)',
                  border: '1px solid var(--border-hairline)',
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--accent)',
                  flexShrink: 0,
                }}
              >
                <Bot size={15} strokeWidth={1.5} />
              </div>
            )}
            <div style={{ maxWidth: compactMobile ? '88%' : '84%', minWidth: 0 }}>
              <div
                style={{
                  padding: compactMobile ? '12px 12px' : '12px 16px',
                  borderRadius: 12,
                  background: msg.sender === 'user' ? 'var(--accent)' : 'var(--bg-card)',
                  color: msg.sender === 'user' ? 'var(--accent-fg)' : 'var(--text-primary)',
                  border: msg.sender === 'user' ? 'none' : '1px solid var(--border-hairline)',
                  fontSize: 13.5,
                  lineHeight: 1.55,
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                }}
              >
                {msg.sender === 'bot' ? <FormattedText text={msg.text} /> : msg.text}
                {msg.attachmentName && (
                  <p className="mono" style={{ fontSize: 11, margin: '6px 0 0', opacity: 0.85 }}>
                    File: {msg.attachmentName}
                  </p>
                )}
              </div>
              {msg.meta && (
                <p className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', margin: '4px 0 0' }}>
                  {msg.meta}
                </p>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="hc-enter" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                background: 'var(--bg-raised)',
                border: '1px solid var(--border-hairline)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--accent)',
              }}
            >
              <Bot size={15} strokeWidth={1.5} />
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className="hc-typing-dot" style={{ animationDelay: '0ms' }} />
              <span className="hc-typing-dot" style={{ animationDelay: '150ms' }} />
              <span className="hc-typing-dot" style={{ animationDelay: '300ms' }} />
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 }}>
                Thinking...
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Attachment Chip */}
      {file && (
        <div className="hc-enter" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 12px',
              borderRadius: 6,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              fontSize: 12,
            }}
          >
            <span>{file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)</span>
            <button
              type="button"
              onClick={() => setFile(null)}
              aria-label="Remove attached file"
              style={{ background: 'none', border: 'none', color: 'var(--accent)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </span>
        </div>
      )}

      {/* Input Row */}
      {demoLimitReached ? (
        <div
          className="hc-enter"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'var(--bg-raised)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <Lock size={15} strokeWidth={1.6} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Demo AI limit reached ({DEMO_AI_LIMIT}/{DEMO_AI_LIMIT}). Sign in to unlock unlimited AI chat and lab uploads.
            </span>
          </div>
          {onRequireAuth && (
            <button
              type="button"
              onClick={onRequireAuth}
              style={{
                height: 34,
                padding: '0 14px',
                borderRadius: 8,
                border: 'none',
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
                fontSize: 12.5,
                fontWeight: 500,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              Sign in to unlock
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0, width: '100%' }}>
          {isDemo ? (
            <button
              type="button"
              onClick={() => {
                toast('Sign in or create a free account to analyze lab PDFs and images');
                onRequireAuth?.();
              }}
              aria-label="Sign in to attach medical files"
              title="Sign in to upload lab PDFs or images"
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-raised)',
                color: 'var(--text-muted)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
                flexShrink: 0,
                opacity: 0.75,
              }}
            >
              <Lock size={15} strokeWidth={1.5} />
            </button>
          ) : (
            <label
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                border: '1px solid var(--border-strong)',
                background: 'var(--bg-page)',
                color: file ? 'var(--accent)' : 'var(--text-secondary)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
              title="Attach image or PDF (max 4 MB)"
            >
              <Paperclip size={16} strokeWidth={1.5} />
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (!picked) return;
                  if (picked.size > 4 * 1024 * 1024) {
                    toast('File must be 4 MB or smaller for serverless upload', 'error');
                    return;
                  }
                  setFile(picked);
                  toast(`Attached ${picked.name}`);
                }}
                style={{ display: 'none' }}
              />
            </label>
          )}

          <input
            ref={inputRef}
            type="text"
            placeholder={
              isDemo
                ? `Demo ${activePersona.label} (${demoRemaining}/${DEMO_AI_LIMIT} left)`
                : activePersona.placeholder
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            style={{
              flex: 1,
              minWidth: 0,
              width: '100%',
              height: 40,
              borderRadius: 8,
              border: '1px solid var(--border-strong)',
              background: 'var(--input-bg)',
              color: 'var(--text-primary)',
              padding: '0 12px',
              fontSize: 13,
            }}
          />

          <button
            type="button"
            onClick={() => handleSend()}
            disabled={isLoading || (!input.trim() && (isDemo || !file))}
            style={{
              height: 40,
              padding: compactMobile ? '0 12px' : '0 16px',
              borderRadius: 8,
              border: 'none',
              background: 'var(--accent)',
              color: 'var(--accent-fg)',
              fontSize: 13,
              fontWeight: 500,
              cursor: isLoading || (!input.trim() && (isDemo || !file)) ? 'not-allowed' : 'pointer',
              opacity: input.trim() || (!isDemo && file) ? 1 : 0.45,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              flexShrink: 0,
            }}
          >
            <Send size={15} strokeWidth={1.5} />
            <span>Send</span>
            {!compactMobile && (
              <kbd
                className="mono"
                style={{
                  fontSize: 10,
                  padding: '1px 5px',
                  borderRadius: 4,
                  background: 'rgba(255,255,255,0.16)',
                }}
              >
                ↵
              </kbd>
            )}
          </button>
        </div>
      )}
    </Card>
  );
}
