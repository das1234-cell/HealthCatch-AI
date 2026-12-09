import { useState, useEffect, useRef } from 'react';
import { Bot, Send, Paperclip, RotateCcw, X, ArrowUpRight } from 'lucide-react';
import { sendAiChatMessage } from '../utils/api';
import { toast } from '../utils/toast';
import { INITIAL_AI_MESSAGE } from '../data/mockData';
import { Card, FormattedText } from './ui';

const CHAT_MODES = [
  { id: 'general', label: 'General' },
  { id: 'symptoms', label: 'Symptoms' },
  { id: 'mental_health', label: 'Counselor' },
  { id: 'nutrition', label: 'Nutrition' },
];

const QUICK_PROMPTS = [
  'Explain a 118/76 mmHg reading',
  'How to reduce afternoon fatigue',
  'Hydration plan for 10k steps',
  'What do elevated neutrophils mean',
];

export default function AiAssistantPanel({
  id,
  messages,
  setMessages,
  mode,
  setMode,
  statusLabel = 'Clinical fallback',
  apiKeyConfigured = false,
  variant = 'compact', // 'hero' | 'compact' | 'full'
  onOpenFullChat,
  isMobile = false,
}) {
  const [input, setInput] = useState('');
  const [file, setFile] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 640px)').matches
      : false
  );
  const threadRef = useRef(null);
  const inputRef = useRef(null);
  const prevMsgCountRef = useRef(messages.length);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = (e) => setIsNarrow(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const appended = messages.length > prevMsgCountRef.current;
    if ((appended || isLoading) && threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
    prevMsgCountRef.current = messages.length;
  }, [messages.length, isLoading]);

  const handleSend = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text && !file) return;

    const attached = file;
    const userMsg = {
      sender: 'user',
      text: text || `Attached file: ${attached?.name}`,
      attachmentName: attached?.name || null,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setFile(null);
    setIsLoading(true);

    try {
      const result = await sendAiChatMessage({
        message: text,
        mode,
        file: attached,
      });
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: result.reply,
          meta: result.meta,
        },
      ]);
    } finally {
      setIsLoading(false);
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
                AI Health Assistant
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
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: apiKeyConfigured ? 'var(--positive)' : 'var(--accent)',
                  }}
                />
                {statusLabel}
              </span>
            </div>
            {!isFull && (
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                Ask health questions, screen symptoms, or attach a lab PDF or image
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
            {CHAT_MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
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
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {messages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setMessages([INITIAL_AI_MESSAGE]);
                toast('Started new chat thread');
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
        {QUICK_PROMPTS.map((promptText) => (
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
        ref={threadRef}
        className="hc-scroll"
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
        {messages.map((msg, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: msg.sender === 'user' ? 'flex-end' : 'flex-start', gap: 8, minWidth: 0 }}>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Generating response...
            </span>
          </div>
        )}
      </div>

      {/* Attachment Chip */}
      {file && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', minWidth: 0, width: '100%' }}>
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

        <input
          ref={inputRef}
          type="text"
          placeholder={compactMobile ? 'Ask about symptoms or labs' : 'Ask about symptoms, labs, or nutrition'}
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
          disabled={isLoading || (!input.trim() && !file)}
          style={{
            height: 40,
            padding: compactMobile ? '0 12px' : '0 16px',
            borderRadius: 8,
            border: 'none',
            background: 'var(--accent)',
            color: 'var(--accent-fg)',
            fontSize: 13,
            fontWeight: 500,
            cursor: isLoading || (!input.trim() && !file) ? 'not-allowed' : 'pointer',
            opacity: input.trim() || file ? 1 : 0.45,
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
    </Card>
  );
}
