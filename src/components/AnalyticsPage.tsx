import { useEffect, useState } from 'react';
import {
  FileText, MessageSquare, Ticket as TicketIcon, Gauge, ShieldCheck, AlertTriangle,
  Activity, Users, HardDrive, Coins,
} from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { supabase } from '@/lib/supabase';
import type { AgentTiming, ChatSession, Document, Ticket } from '@/lib/types';

interface MessageRow {
  duration_ms: number | null;
  status: 'success' | 'error';
  agent_timings: AgentTiming[];
  tokens_in: number | null;
  tokens_out: number | null;
  est_cost_usd: number | null;
  created_at: string;
}

interface Stat {
  label: string;
  value: string;
  icon: typeof FileText;
  tone: string;
}

function pct(part: number, total: number): string {
  return total ? `${((part / total) * 100).toFixed(0)}%` : '—';
}

export default function AnalyticsPage() {
  const [stats, setStats] = useState<Stat[]>([]);
  const [latencies, setLatencies] = useState<{ label: string; ms: number }[]>([]);
  const [agentTimings, setAgentTimings] = useState<{ agent: string; avgMs: number; runs: number }[]>([]);
  const [successRate, setSuccessRate] = useState<{ success: number; error: number } | null>(null);
  const [tokenUsage, setTokenUsage] = useState<{ totalIn: number; totalOut: number; cost: number; queries: number } | null>(null);
  const [docsByLevel, setDocsByLevel] = useState<{ level: string; count: number }[]>([]);
  const [ticketStatus, setTicketStatus] = useState<{ status: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [docsRes, msgsRes, sessionsRes, ticketsRes] = await Promise.all([
        supabase.from('documents').select('id, size_bytes, access_level, content'),
        supabase.from('chat_messages').select('duration_ms, status, agent_timings, created_at, role'),
        supabase.from('chat_sessions').select('id'),
        supabase.from('support_tickets').select('id, status'),
      ]);

      const docs = (docsRes.data || []) as Document[];
      const allMsgs = (msgsRes.data || []) as (MessageRow & { role: string })[];
      const sessions = (sessionsRes.data || []) as ChatSession[];
      const tickets = (ticketsRes.data || []) as Ticket[];

      const msgs = allMsgs.filter((m) => m.role === 'assistant');
      const timed = msgs.filter((m) => typeof m.duration_ms === 'number' && m.duration_ms > 0);
      const avgLatency = timed.length
        ? Math.round(timed.reduce((s, m) => s + (m.duration_ms || 0), 0) / timed.length)
        : null;
      const successes = msgs.filter((m) => m.status === 'success').length;
      const errors = msgs.length - successes;

      const totalTokensIn = msgs.reduce((s, m) => s + (m.tokens_in || 0), 0);
      const totalTokensOut = msgs.reduce((s, m) => s + (m.tokens_out || 0), 0);
      const totalCost = msgs.reduce((s, m) => s + (m.est_cost_usd || 0), 0);

      const totalChars = docs.reduce((s, d) => s + (d.content?.length || 0), 0);

      setStats([
        { label: 'Documents indexed', value: String(docs.length), icon: FileText, tone: 'bg-blue-500/15 text-blue-300' },
        { label: 'Knowledge chunks', value: Math.ceil(totalChars / 900).toLocaleString(), icon: HardDrive, tone: 'bg-cyan-500/15 text-cyan-300' },
        {
          label: 'Avg agent latency',
          value: avgLatency !== null ? `${(avgLatency / 1000).toFixed(1)}s` : '—',
          icon: Gauge,
          tone: 'bg-violet-500/15 text-violet-300',
        },
        { label: 'Query success rate', value: pct(successes, msgs.length), icon: ShieldCheck, tone: 'bg-emerald-500/15 text-emerald-300' },
      ]);

      setLatencies(
        timed.slice(-20).map((m, i) => ({
          label: `Q${i + 1}`,
          ms: m.duration_ms || 0,
        })),
      );

      const perAgent = new Map<string, { total: number; runs: number }>();
      for (const m of timed) {
        for (const t of m.agent_timings || []) {
          const cur = perAgent.get(t.agent) || { total: 0, runs: 0 };
          cur.total += t.ms;
          cur.runs += 1;
          perAgent.set(t.agent, cur);
        }
      }
      setAgentTimings(
        [...perAgent.entries()]
          .map(([agent, { total, runs }]) => ({ agent, avgMs: Math.round(total / runs), runs }))
          .sort((a, b) => b.avgMs - a.avgMs),
      );

      setSuccessRate({ success: successes, error: errors });
      setTokenUsage({ totalIn: totalTokensIn, totalOut: totalTokensOut, cost: totalCost, queries: msgs.length });

      const byLevel = new Map<string, number>();
      for (const d of docs) byLevel.set(d.access_level, (byLevel.get(d.access_level) || 0) + 1);
      setDocsByLevel([...byLevel.entries()].map(([level, count]) => ({ level, count })).sort((a, b) => b.count - a.count));

      const byStatus = new Map<string, number>();
      for (const t of tickets) byStatus.set(t.status, (byStatus.get(t.status) || 0) + 1);
      setTicketStatus(
        ['pending_approval', 'open', 'resolved', 'rejected']
          .filter((s) => byStatus.has(s))
          .map((status) => ({ status, count: byStatus.get(status)! })),
      );

      setLoading(false);
    })();
  }, []);

  if (loading) return <Loading label="Computing analytics…" />;

  const maxLatency = Math.max(1, ...latencies.map((l) => l.ms));
  const maxAgentMs = Math.max(1, ...agentTimings.map((a) => a.avgMs));
  const maxLevel = Math.max(1, ...docsByLevel.map((d) => d.count));
  const maxTicket = Math.max(1, ...ticketStatus.map((t) => t.count));
  const totalQueries = successRate ? successRate.success + successRate.error : 0;

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Document usage, agent performance and system reliability" />
      <div className="space-y-6 p-4 sm:p-6">
        {/* headline stats */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="card flex items-center gap-4 p-5">
              <div className={`rounded-xl p-3 ${s.tone}`}><s.icon className="h-5 w-5" /></div>
              <div>
                <p className="text-2xl font-semibold text-white">{s.value}</p>
                <p className="text-sm text-slate-400">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* latency per query */}
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-cyan-400" /> Agent query latency
              <span className="ml-auto text-xs font-normal text-slate-400">last {latencies.length} answered queries</span>
            </h3>
            <div className="mt-4 flex h-36 items-end gap-1.5">
              {latencies.map((l, i) => (
                <div key={i} className="group relative flex-1">
                  <div
                    className="w-full rounded-t bg-gradient-to-t from-cyan-500 to-blue-400 transition-all"
                    style={{ height: `${Math.max(4, (l.ms / maxLatency) * 128)}px` }}
                  />
                  <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white group-hover:block">
                    {(l.ms / 1000).toFixed(1)}s
                  </span>
                </div>
              ))}
              {!latencies.length && <p className="text-sm text-slate-400">No answered queries yet — ask something in AI Chat.</p>}
            </div>
            {latencies.length > 0 && (
              <div className="mt-2 flex justify-between text-[11px] text-slate-400">
                <span>oldest</span><span>0–{(maxLatency / 1000).toFixed(1)}s range</span><span>latest</span>
              </div>
            )}
          </div>

          {/* per-agent timing */}
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Users className="h-4 w-4 text-violet-400" /> Agent involvement & timing
            </h3>
            <div className="mt-4 space-y-3">
              {agentTimings.map((a) => (
                <div key={a.agent}>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span className="font-medium text-slate-200">{a.agent}</span>
                    <span>avg {(a.avgMs / 1000).toFixed(2)}s · {a.runs} run{a.runs === 1 ? '' : 's'}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-800">
                    <div className="h-2 rounded-full bg-gradient-to-r from-violet-500 to-cyan-500 transition-all" style={{ width: `${(a.avgMs / maxAgentMs) * 100}%` }} />
                  </div>
                </div>
              ))}
              {!agentTimings.length && <p className="text-sm text-slate-400">No timed agent runs yet.</p>}
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* success rate */}
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" /> System success rate
            </h3>
            {successRate && totalQueries > 0 ? (
              <>
                <div className="mt-4 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold text-emerald-400">{pct(successRate.success, totalQueries)}</span>
                  <span className="text-sm text-slate-400">{successRate.success}/{totalQueries} answered cleanly</span>
                </div>
                <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-3 bg-emerald-500" style={{ width: `${(successRate.success / totalQueries) * 100}%` }} />
                  <div className="h-3 bg-red-400" style={{ width: `${(successRate.error / totalQueries) * 100}%` }} />
                </div>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                  <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                  {successRate.error} failed quer{successRate.error === 1 ? 'y' : 'ies'}
                </p>
              </>
            ) : (
              <p className="mt-4 text-sm text-slate-400">No queries recorded yet.</p>
            )}
          </div>

          {/* token usage */}
          <div className="card p-5 lg:col-span-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Coins className="h-4 w-4 text-amber-400" /> Token usage and estimated API cost
              <span className="ml-auto text-xs font-normal text-slate-400">estimates — chars/4 proxy at GPT-4o-mini class rates</span>
            </h3>
            {tokenUsage && tokenUsage.queries > 0 ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-2xl font-semibold text-white">{(tokenUsage.totalIn + tokenUsage.totalOut).toLocaleString()}</p>
                  <p className="text-sm text-slate-400">total tokens ({tokenUsage.totalIn.toLocaleString()} in / {tokenUsage.totalOut.toLocaleString()} out)</p>
                </div>
                <div>
                  <p className="text-2xl font-semibold text-white">${tokenUsage.cost.toFixed(4)}</p>
                  <p className="text-sm text-slate-400">estimated cost across {tokenUsage.queries} quer{tokenUsage.queries === 1 ? 'y' : 'ies'}</p>
                </div>
                <div>
                  <p className="text-2xl font-semibold text-white">${(tokenUsage.cost / tokenUsage.queries).toFixed(5)}</p>
                  <p className="text-sm text-slate-400">average cost per query</p>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-400">No token usage recorded yet — ask something in AI Chat.</p>
            )}
          </div>

          {/* documents by level */}
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileText className="h-4 w-4 text-blue-400" /> Documents by access level
            </h3>
            <div className="mt-4 space-y-3">
              {docsByLevel.map((d) => (
                <div key={d.level}>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span className="capitalize">{d.level}</span><span>{d.count}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-800">
                    <div className="h-2 rounded-full bg-blue-500 transition-all" style={{ width: `${(d.count / maxLevel) * 100}%` }} />
                  </div>
                </div>
              ))}
              {!docsByLevel.length && <p className="text-sm text-slate-400">No documents yet.</p>}
            </div>
          </div>

          {/* tickets by status */}
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <TicketIcon className="h-4 w-4 text-orange-400" /> Tickets by status
            </h3>
            <div className="mt-4 space-y-3">
              {ticketStatus.map((t) => (
                <div key={t.status}>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span className="capitalize">{t.status.replace('_', ' ')}</span><span>{t.count}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-800">
                    <div className="h-2 rounded-full bg-amber-500 transition-all" style={{ width: `${(t.count / maxTicket) * 100}%` }} />
                  </div>
                </div>
              ))}
              {!ticketStatus.length && <p className="text-sm text-slate-400">No tickets yet.</p>}
            </div>
          </div>
        </div>

        {/* conversations footnote stat */}
        <p className="flex items-center gap-2 text-xs text-slate-400">
          <MessageSquare className="h-3.5 w-3.5" />
          Tracking {stats.find((s) => s.label === 'Knowledge chunks')?.value} chunks across{' '}
          {stats.find((s) => s.label === 'Documents indexed')?.value} documents · {sessionsLabelPlaceholder()}
        </p>
      </div>
    </div>
  );
}

function sessionsLabelPlaceholder(): string {
  return 'conversation history is preserved per employee';
}
