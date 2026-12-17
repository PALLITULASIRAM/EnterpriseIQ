import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Send, Loader2, Bot, User, FileText, ShieldCheck, AlertTriangle, Sparkles, Plus,
  Ticket as TicketIcon, BrainCircuit, ChevronDown, BadgeCheck, Activity, Mic, MicOff,
  ChevronRight, X, ExternalLink, Gauge,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useVoiceInput } from '@/lib/voice';
import { runAgentPipeline, type AgentStreamEvent } from '@/lib/agents';
import { estimateConfidence, type ConfidenceBreakdown } from '@/lib/confidence';
import type {
  AgentStep, ChatMessage, ChatSession, Citation, Contradiction, ProposedTicket,
} from '@/lib/types';

interface DraftTicket extends ProposedTicket {
  confirmed: boolean;
}

function sessionTitle(question: string): string {
  return question.length > 48 ? question.slice(0, 45) + '…' : question;
}

export default function ChatPage({ seedQuestion }: { seedQuestion?: string | null }) {
  const { profile } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [streamText, setStreamText] = useState<string | null>(null);
  const [draftTicket, setDraftTicket] = useState<DraftTicket | null>(null);
  const [ticketBusy, setTicketBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const baseInputRef = useRef('');

  // voice dictation: interim results replace the drafted segment, finals append to it
  const voice = useVoiceInput((text, isFinal) => {
    setInput(isFinal
      ? `${baseInputRef.current}${baseInputRef.current ? ' ' : ''}${text}`.trim()
      : `${baseInputRef.current}${baseInputRef.current ? ' ' : ''}${text}`.trim()
    );
    if (isFinal) baseInputRef.current = `${baseInputRef.current}${baseInputRef.current ? ' ' : ''}${text}`.trim();
  });

  const loadSessions = useCallback(async () => {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('*')
      .order('updated_at', { ascending: false });
    if (!error && data) {
      setSessions(data as ChatSession[]);
      if (!activeId && data.length) setActiveId((data[0] as ChatSession).id);
    }
  }, [activeId]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    (async () => {
      const { data } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('session_id', activeId)
        .order('created_at', { ascending: true });
      if (data) setMessages(data as ChatMessage[]);
    })();
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking, streamText, liveSteps]);

  async function newChat() {
    const { data, error } = await supabase
      .from('chat_sessions')
      .insert({ title: 'New conversation' })
      .select()
      .single();
    if (!error && data) {
      setSessions((s) => [data as ChatSession, ...s]);
      setActiveId((data as ChatSession).id);
      setMessages([]);
      setSteps([]);
      setDraftTicket(null);
    }
  }

  async function handleSend(e?: FormEvent, override?: string) {
    e?.preventDefault();
    const question = (override ?? input).trim();
    if (!question || !profile || thinking) return;

    let sessionId = activeId;
    if (!sessionId) {
      const { data, error } = await supabase
        .from('chat_sessions')
        .insert({ title: sessionTitle(question) })
        .select()
        .single();
      if (error || !data) return;
      sessionId = (data as ChatSession).id;
      setSessions((s) => [data as ChatSession, ...s]);
      setActiveId(sessionId);
    }

    setInput('');
    setThinking(true);
    setSteps([]);
    setLiveSteps([]);
    setStreamText(null);
    setDraftTicket(null);
    const startedAt = performance.now();

    const userMsg: Partial<ChatMessage> = {
      session_id: sessionId, role: 'user', content: question,
      citations: [], agents_used: [], contradictions: [], created_at: new Date().toISOString(),
    };
    setMessages((m) => [...m, userMsg as ChatMessage]);

    await supabase.from('chat_messages').insert({ session_id: sessionId, role: 'user', content: question });

    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));

    try {
      const response = await runAgentPipeline(question, history, { profile }, (event: AgentStreamEvent) => {
        if (event.type === 'step') {
          setLiveSteps((s) => [...s, event.step]);
        } else {
          setStreamText(event.text);
        }
      });

      const tokensIn = Math.round((question.length + messages.slice(-6).reduce((s, m) => s + m.content.length, 0)) / 4);
      const tokensOut = Math.round(response.answer.length / 4);
      const estCost = (tokensIn * 0.15 + tokensOut * 0.6) / 1_000_000;

      const assistantMsg: Partial<ChatMessage> = {
        session_id: sessionId!, role: 'assistant', content: response.answer,
        citations: response.citations, agents_used: response.agentsUsed,
        confidence: response.confidence, contradictions: response.contradictions,
        duration_ms: response.durationMs, status: 'success', agent_timings: response.agentTimings,
        tokens_in: tokensIn, tokens_out: tokensOut, est_cost_usd: estCost,
        created_at: new Date().toISOString(),
      };
      setMessages((m) => [...m, assistantMsg as ChatMessage]);
      setSteps(response.steps);
      setStreamText(null);
      setLiveSteps([]);

      await supabase.from('chat_messages').insert({
        session_id: sessionId!, role: 'assistant', content: response.answer,
        citations: response.citations, agents_used: response.agentsUsed,
        confidence: response.confidence, contradictions: response.contradictions,
        duration_ms: response.durationMs, status: 'success', agent_timings: response.agentTimings,
        tokens_in: tokensIn, tokens_out: tokensOut, est_cost_usd: estCost,
      });

      if (response.proposedTicket) setDraftTicket({ ...response.proposedTicket, confirmed: false });

      if (response.citations.length || response.agentsUsed.length > 1) {
        await supabase
          .from('chat_sessions')
          .update({ title: sessionTitle(question), updated_at: new Date().toISOString() })
          .eq('id', sessionId!);
        loadSessions();
      }
    } catch (err) {
      const errMsg: Partial<ChatMessage> = {
        id: 'tmp-err', session_id: sessionId!, role: 'assistant',
        content: 'Something went wrong while processing your question. Please try again.',
        citations: [], agents_used: [], confidence: null, contradictions: [],
        duration_ms: Math.round(performance.now() - startedAt), status: 'error', agent_timings: [],
        tokens_in: null, tokens_out: null, est_cost_usd: null,
        created_at: new Date().toISOString(),
      };
      setMessages((m) => [...m, errMsg as ChatMessage]);
      await supabase.from('chat_messages').insert({
        session_id: sessionId!, role: 'assistant',
        content: 'Something went wrong while processing your question. Please try again.',
        duration_ms: errMsg.duration_ms, status: 'error', agent_timings: [],
      });
    } finally {
      setThinking(false);
    }
  }

  // auto-ask a question seeded from the global search bar (once per seed)
  const seedRef = useRef<string | null>(null);
  useEffect(() => {
    if (seedQuestion && seedRef.current !== seedQuestion) {
      seedRef.current = seedQuestion;
      handleSend(undefined, seedQuestion);
    }
  }, [seedQuestion]);

  async function approveTicket() {
    if (!draftTicket) return;
    setTicketBusy(true);
    const { error } = await supabase.from('support_tickets').insert({
      title: draftTicket.title,
      description: draftTicket.description,
      priority: draftTicket.priority,
      category: draftTicket.category,
      status: 'pending_approval',
    });
    setTicketBusy(false);
    if (error) {
      alert('Could not submit ticket: ' + error.message);
      return;
    }
    setDraftTicket(null);
    setMessages((m) => [...m, {
      id: 'tmp-ticket-ok', session_id: activeId!, role: 'assistant',
      content: 'Ticket submitted for approval. A manager or admin will review it — track it on the Tickets page.',
      citations: [], agents_used: ['TicketAgent'], confidence: null, contradictions: [],
      duration_ms: null, status: 'success', agent_timings: [],
      tokens_in: null, tokens_out: null, est_cost_usd: null,
      created_at: new Date().toISOString(),
    } as ChatMessage]);
  }

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* history sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 bg-slate-950/60 lg:flex lg:flex-col">
        <div className="p-3">
          <button onClick={newChat} className="btn-primary w-full">
            <Plus className="h-4 w-4" /> New conversation
          </button>
        </div>
        <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {sessions.map((s) => (
            <button
              key={s.id}
              onClick={() => { setActiveId(s.id); setSteps([]); setDraftTicket(null); }}
              className={`block w-full truncate rounded-lg px-3 py-2 text-left text-sm transition ${
                activeId === s.id ? 'bg-gradient-to-r from-violet-500/20 to-blue-500/10 font-medium text-white' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              {s.title}
            </button>
          ))}
          {!sessions.length && <p className="px-3 py-6 text-center text-xs text-slate-500">No conversations yet</p>}
        </div>
      </aside>

      {/* chat column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-6 sm:px-6">
          {!messages.length && !thinking && (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-blue-500/20">
                <BrainCircuit className="h-7 w-7 text-violet-300" />
              </div>
              <h2 className="mt-4 font-serif text-2xl font-semibold text-white">Ask your company knowledge</h2>
              <p className="mt-2 max-w-md text-sm text-slate-400">
                I search your documents with hybrid AI retrieval, verify sources, detect contradictions,
                and can draft support tickets — with your approval before anything is submitted.
              </p>
              <div className="mt-6 grid w-full max-w-lg gap-2 sm:grid-cols-2">
                {[
                  'What is our remote work policy?',
                  'Summarize the Q3 report',
                  'Compare the two quarterly reports',
                  'What was total revenue last year?',
                ].map((s) => (
                  <button key={s} onClick={() => setInput(s)}
                    className="card px-4 py-3 text-left text-sm text-slate-300 transition hover:border-violet-500/40 hover:text-white hover:shadow-violet-500/10">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => <MessageBubble key={m.id} message={m} />)}

          {thinking && (
            <StreamingReply steps={liveSteps} text={streamText} />
          )}

          {draftTicket && (
            <TicketApproval
              draft={draftTicket}
              busy={ticketBusy}
              onChange={(d) => setDraftTicket(d)}
              onApprove={approveTicket}
              onReject={() => setDraftTicket(null)}
            />
          )}

          <div ref={bottomRef} />
        </div>

        {/* agent steps */}
        {steps.length > 0 && !thinking && (
          <div className="border-t border-slate-800/80 bg-slate-950/40 px-4 py-2 sm:px-6">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-medium text-slate-400">
                <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" />
                Agent pipeline ({steps.length} steps)
              </summary>
              <ul className="mt-2 space-y-1 pb-1">
                {steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-slate-400">
                    <BadgeCheck className="mt-0.5 h-3 w-3 shrink-0 text-cyan-400" />
                    <span><span className="font-medium text-slate-600">{s.agent}</span> — {s.action}{s.detail ? `: ${s.detail}` : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}

        {/* composer */}
        <form onSubmit={handleSend} className="border-t border-slate-800/80 bg-slate-950/60 px-4 py-3 sm:px-6">
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => { baseInputRef.current = e.target.value; setInput(e.target.value); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
              }}
              rows={1}
              placeholder={voice.listening ? 'Listening… speak your question' : 'Ask about policies, reports, metrics — or request a ticket…'}
              className="input-field max-h-32 min-h-[44px] flex-1 resize-none"
            />
            {voice.supported && (
              <button
                type="button"
                onClick={() => {
                  if (voice.listening) { voice.stop(); return; }
                  baseInputRef.current = input;
                  voice.start();
                }}
                title={voice.listening ? 'Stop dictation' : 'Dictate your question'}
                aria-pressed={voice.listening}
                className={`h-11 w-11 shrink-0 rounded-lg border transition ${
                  voice.listening
                    ? 'border-red-500/40 bg-red-500/10 text-red-400 animate-pulse'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                }`}
              >
                {voice.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
            <button type="submit" disabled={!input.trim() || thinking} className="btn-primary h-11 w-11 p-0">
              <Send className="h-4 w-4" />
            </button>
          </div>
          {(voice.error || voice.listening) && (
            <p className={`mt-2 text-[11px] ${voice.error ? 'text-red-400' : 'text-cyan-400'}`}>
              {voice.error ?? 'Listening — click the mic again to stop dictation.'}
            </p>
          )}
          <p className="mt-2 text-[11px] text-slate-500">
            Answers include page-level citations. Ticket creation always requires your approval.
          </p>
        </form>
      </div>
    </div>
  );
}

const AGENT_LABEL: Record<string, string> = {
  Router: 'Understanding your question',
  RetrievalAgent: 'Searching your documents',
  QAAgent: 'Composing the answer',
  SQLAgent: 'Computing structured metrics',
  SourceVerifierAgent: 'Verifying against sources',
  ContradictionAgent: 'Checking for conflicts',
  TicketAgent: 'Drafting support ticket',
};

function StreamingReply({ steps, text }: { steps: AgentStep[]; text: string | null }) {
  const latest = steps[steps.length - 1];
  const done = steps.filter((s, i) => i < steps.length - 1 || text !== null);
  const hasAnswer = text !== null;

  return (
    <div className="flex gap-3 animate-fade-up">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-blue-500 text-white">
        <Bot className="h-4 w-4" />
      </div>
      <div className="card max-w-2xl flex-1 p-4">
        {/* live pipeline */}
        <div className="space-y-1.5">
          {done.slice(-5).map((s, i) => (
            <div key={`${s.agent}-${i}`} className="flex items-center gap-2 text-xs text-slate-500">
              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="font-medium text-slate-400">{AGENT_LABEL[s.agent] ?? s.agent}</span>
              <span className="text-slate-400">— {s.action}</span>
            </div>
          ))}
          {!hasAnswer && latest && (
            <div className="flex items-center gap-2 text-xs font-medium text-cyan-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
              {AGENT_LABEL[latest.agent] ?? latest.agent}
              <span className="font-normal text-slate-400">{latest.action}</span>
            </div>
          )}
        </div>

        {/* streaming answer text */}
        {hasAnswer && (
          <div className="mt-3 border-t border-slate-800 pt-3">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
              {text}
              <span className="ml-0.5 inline-block h-4 w-[2px] animate-pulse bg-cyan-400 align-middle" />
            </p>
          </div>
        )}

        {!steps.length && !hasAnswer && (
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <Activity className="h-4 w-4 animate-pulse text-cyan-400" />
            Waking up the agent team…
          </div>
        )}
      </div>
    </div>
  );
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  const confidence = message.confidence;
  const breakdown = !isUser && message.citations.length
    ? estimateConfidence(message.content, message.citations)
    : null;
  const [preview, setPreview] = useState<Citation | null>(null);

  return (
    <div className={`flex gap-3 animate-fade-up ${isUser ? 'justify-end' : ''}`}>
      {!isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-blue-500 text-white">
          <Bot className="h-4 w-4" />
        </div>
      )}
      <div className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed ${
        isUser ? 'bg-gradient-to-r from-violet-500 to-blue-500 text-white shadow-lg shadow-violet-500/20' : 'card'
      }`}>
        <p className="whitespace-pre-wrap">{message.content}</p>

        {confidence !== null && !isUser && breakdown && (
          <div className="mt-3">
            <ConfidenceBadge breakdown={breakdown} />
          </div>
        )}

        {!!message.contradictions.length && (
          <div className="mt-3 rounded-lg bg-orange-500/10 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-orange-300">
              <AlertTriangle className="h-3.5 w-3.5" /> Potential contradictions detected
            </p>
            <ul className="mt-1.5 space-y-1 text-xs text-orange-300/90">
              {message.contradictions.map((c: Contradiction, i: number) => (
                <li key={i}>{c.description}</li>
              ))}
            </ul>
          </div>
        )}

        {!!message.citations.length && (
          <div className="mt-3 border-t border-slate-800 pt-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              <FileText className="h-3.5 w-3.5" /> Sources
              <span className="ml-auto font-normal text-slate-500">relevance shown per source</span>
            </p>
            <ul className="space-y-1.5">
              {message.citations.map((c: Citation, i: number) => (
                <SourceCard key={i} index={i + 1} citation={c} onPreview={() => setPreview(c)} />
              ))}
            </ul>
          </div>
        )}

        {!isUser && !!message.agents_used.length && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-violet-400" />
            {message.agents_used.map((a) => (
              <span key={a} className="badge bg-violet-500/15 text-violet-300">{a}</span>
            ))}
          </div>
        )}
      </div>
      {isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-slate-300">
          <User className="h-4 w-4" />
        </div>
      )}
      {preview && <SourcePreview citation={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

const BAND_STYLE = {
  High: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  Medium: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  Low: 'border-red-500/30 bg-red-500/10 text-red-300',
} as const;

function ConfidenceBadge({ breakdown }: { breakdown: ConfidenceBreakdown }) {
  const [open, setOpen] = useState(false);
  const { band, confidence, retrieval, coverage, consistency } = breakdown;
  const rows: [string, number][] = [
    ['Retrieval similarity', retrieval],
    ['Evidence coverage', coverage],
    ['Answer/source consistency', consistency],
  ];

  return (
    <div className={`rounded-lg border px-3 py-2 ${BAND_STYLE[band]}`}>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
        <Gauge className="h-4 w-4 shrink-0" />
        <span className="text-xs font-semibold">{band} confidence</span>
        <span className="text-xs opacity-80">· {Math.round(confidence * 100)}% estimated</span>
        <ChevronDown className={`ml-auto h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
          {rows.map(([label, v]) => (
            <div key={label}>
              <div className="flex justify-between text-[11px] opacity-90">
                <span>{label}</span><span>{Math.round(Math.min(1, Math.max(0, v)) * 100)}%</span>
              </div>
              <div className="mt-0.5 h-1.5 rounded-full bg-white/10">
                <div className="h-1.5 rounded-full bg-current transition-all" style={{ width: `${Math.min(100, Math.max(0, v * 100))}%` }} />
              </div>
            </div>
          ))}
          <p className="pt-1 text-[10px] italic opacity-75">
            Estimated confidence based on source strength — not a guarantee of correctness.
          </p>
        </div>
      )}
    </div>
  );
}

function highlightEvidence(text: string, evidence: string[]): ReactNode[] {
  const trimmed = evidence.map((e) => e.trim()).filter(Boolean);
  if (!trimmed.length) return [text];
  const pattern = new RegExp(`(${trimmed.map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return text.split(pattern).map((part, i) =>
    trimmed.includes(part.trim()) && part.trim()
      ? <mark key={i} className="rounded bg-yellow-400/25 px-0.5 text-yellow-100">{part}</mark>
      : <span key={i}>{part}</span>,
  );
}

function SourceCard({ index, citation, onPreview }: {
  index: number;
  citation: Citation;
  onPreview: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pct = Math.round(citation.score * 100);
  const evidence = citation.evidence ?? [];

  return (
    <li className="rounded-lg bg-slate-800/60 text-xs">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 p-2.5 text-left">
        <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`} />
        <span className="shrink-0 font-medium text-cyan-300">[{index}]</span>
        <span className="min-w-0 flex-1 truncate font-medium text-slate-200">{citation.title}</span>
        <span className="shrink-0 text-slate-500">p.{citation.pageNumber}</span>
        <span className="badge shrink-0 bg-violet-500/20 text-violet-300">{pct}% match</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-slate-800 px-3 pb-3 pt-2">
          <p className="text-[11px] text-slate-500">
            File: <span className="font-mono text-slate-400">{citation.fileName}</span> · section {citation.chunkIndex + 1}
          </p>
          {evidence.length > 0 && (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Supporting evidence</p>
              <blockquote className="rounded-md border-l-2 border-cyan-500/60 bg-slate-900/70 px-3 py-2 leading-relaxed text-slate-300">
                {evidence.map((e, i) => (
                  <p key={i} className="mb-1 last:mb-0">{e}</p>
                ))}
              </blockquote>
            </div>
          )}
          <p className="line-clamp-3 text-slate-400">
            {highlightEvidence(citation.chunkContent ?? citation.snippet, evidence)}
          </p>
          <button
            onClick={onPreview}
            className="flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 font-medium text-violet-300 transition hover:bg-slate-700 hover:text-violet-200"
          >
            <ExternalLink className="h-3 w-3" /> Open document preview
          </button>
        </div>
      )}
    </li>
  );
}

function SourcePreview({ citation, onClose }: { citation: Citation; onClose: () => void }) {
  const evidence = citation.evidence ?? [];
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="card relative z-10 flex max-h-[80vh] w-full max-w-2xl flex-col p-0">
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
          <FileText className="h-5 w-5 shrink-0 text-cyan-400" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{citation.title}</p>
            <p className="truncate text-xs text-slate-500">
              {citation.fileName} · page {citation.pageNumber} · {Math.round(citation.score * 100)}% match
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">
          {evidence.length > 0 && (
            <div className="mb-4">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Sentences supporting the answer
              </p>
              <div className="space-y-1.5">
                {evidence.map((e, i) => (
                  <p key={i} className="rounded-md border-l-2 border-cyan-500/60 bg-cyan-500/5 px-3 py-2 text-xs leading-relaxed text-cyan-100">{e}</p>
                ))}
              </div>
            </div>
          )}
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Full section</p>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
            {highlightEvidence(citation.chunkContent ?? citation.snippet, evidence)}
          </p>
        </div>
      </div>
    </div>
  );
}

function TicketApproval({
  draft, busy, onChange, onApprove, onReject,
}: {
  draft: DraftTicket;
  busy: boolean;
  onChange: (d: DraftTicket) => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <div className="flex gap-3 animate-fade-up">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-orange-400 to-pink-500 text-white">
        <TicketIcon className="h-4 w-4" />
      </div>
      <div className="card max-w-2xl flex-1 border-orange-500/30 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-white">
          <TicketIcon className="h-4 w-4 text-orange-400" />
          Approval required — review this ticket before submission
        </p>
        <div className="mt-3 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Title</label>
            <input className="input-field" value={draft.title}
              onChange={(e) => onChange({ ...draft, title: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Description</label>
            <textarea className="input-field min-h-[72px] resize-y" value={draft.description}
              onChange={(e) => onChange({ ...draft, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Priority</label>
              <select className="input-field" value={draft.priority}
                onChange={(e) => onChange({ ...draft, priority: e.target.value as ProposedTicket['priority'] })}>
                {['low', 'medium', 'high', 'urgent'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">Category</label>
              <select className="input-field" value={draft.category}
                onChange={(e) => onChange({ ...draft, category: e.target.value })}>
                {['general', 'it', 'hr', 'finance', 'operations'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button onClick={onReject} disabled={busy} className="btn-secondary">Discard</button>
          <button onClick={onApprove} disabled={busy} className="btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
            Approve & submit
          </button>
        </div>
      </div>
    </div>
  );
}
