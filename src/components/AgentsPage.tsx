import { useEffect, useState } from 'react';
import { Bot, Gauge, CheckCircle2, Activity, Settings as SettingsIcon } from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { BarChart, LineChart } from './charts';
import { supabase } from '@/lib/supabase';
import type { AgentTiming, ChatMessage } from '@/lib/types';

interface AgentStat {
  agent: string;
  runs: number;
  avgMs: number;
  totalMs: number;
}

const DESCRIPTIONS: Record<string, string> = {
  Router: 'Classifies every request and plans which agents run',
  RetrievalAgent: 'Hybrid semantic + keyword search with reranking',
  QAAgent: 'Composes extractive answers with page-level citations',
  SQLAgent: 'Aggregates structured metrics from ingested spreadsheets',
  SourceVerifierAgent: 'Scores answer confidence against cited sources',
  ContradictionAgent: 'Flags conflicting figures across documents',
  TicketAgent: 'Drafts support tickets for human approval',
  SummarizeAgent: 'Condenses multi-passage content into cited summaries',
  CompareAgent: 'Side-by-side document comparison with provenance',
  CalcAgent: 'Computes sums, differences and averages from document figures',
};

export default function AgentsPage() {
  const [stats, setStats] = useState<AgentStat[]>([]);
  const [trend, setTrend] = useState<{ label: string; value: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data: msgs } = await supabase
        .from('chat_messages')
        .select('agent_timings, duration_ms, status, created_at')
        .eq('role', 'assistant');
      const rows = (msgs || []) as ChatMessage[];

      const per = new Map<string, { runs: number; totalMs: number }>();
      for (const m of rows) {
        for (const t of (m.agent_timings || []) as AgentTiming[]) {
          const cur = per.get(t.agent) || { runs: 0, totalMs: 0 };
          cur.runs += 1;
          cur.totalMs += t.ms;
          per.set(t.agent, cur);
        }
      }

      const stats = [...per.entries()]
        .map(([agent, { runs, totalMs }]) => ({
          agent,
          runs,
          avgMs: Math.round(totalMs / runs),
          totalMs,
        }))
        .sort((a, b) => b.runs - a.runs);

      const days = [...new Set(rows.map((m) => m.created_at.slice(0, 10)))].sort().slice(-14);
      setTrend(days.map((d) => ({
        label: new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        value: rows.filter((m) => m.created_at.slice(0, 10) === d).length,
      })));

      setStats(stats);
      setLoading(false);
    })();
  }, []);

  if (loading) return <Loading label="Loading agent telemetry…" />;

  const totalRuns = stats.reduce((s, a) => s + a.runs, 0);
  const busiest = stats[0];

  return (
    <div>
      <PageHeader title="AI Agents" subtitle="Live status and performance of the agent pipeline" />
      <div className="space-y-6 p-4 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: 'Agents online', value: '10', icon: Bot, tone: 'from-violet-500 to-purple-600' },
            { label: 'Total executions', value: totalRuns.toLocaleString(), icon: CheckCircle2, tone: 'from-emerald-500 to-teal-500' },
            { label: 'Busiest agent', value: busiest ? busiest.agent.replace('Agent', '') : '—', icon: Gauge, tone: 'from-orange-500 to-pink-500' },
          ].map((s) => (
            <div key={s.label} className="card relative overflow-hidden p-5">
              <div className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${s.tone}`} />
              <div className={`inline-flex rounded-xl bg-gradient-to-br ${s.tone} p-2.5`}>
                <s.icon className="h-5 w-5 text-white" />
              </div>
              <p className="mt-3 text-2xl font-bold text-white">{s.value}</p>
              <p className="text-sm text-slate-400">{s.label}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-violet-400" /> Agent executions over time
            </h3>
            <div className="mt-4">
              {trend.length
                ? <LineChart data={trend} color="#8b5cf6" />
                : <p className="text-sm text-slate-500">No agent runs recorded yet.</p>}
            </div>
          </div>
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Gauge className="h-4 w-4 text-cyan-400" /> Average time per agent (s)
            </h3>
            <div className="mt-4">
              {stats.length
                ? <BarChart
                    data={stats.slice(0, 7).map((s) => ({ label: s.agent.replace('Agent', ''), value: Math.round(s.avgMs / 100) / 10 }))}
                    formatValue={(v) => `${v}s`}
                  />
                : <p className="text-sm text-slate-500">No timings yet.</p>}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {['Router', 'RetrievalAgent', 'QAAgent', 'SQLAgent', 'SourceVerifierAgent', 'ContradictionAgent', 'TicketAgent', 'SummarizeAgent', 'CompareAgent', 'CalcAgent'].map((agent) => {
            const s = stats.find((x) => x.agent === agent);
            return (
              <div key={agent} className="card p-5 transition hover:border-violet-500/40">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/20 to-blue-500/20">
                      <Bot className="h-5 w-5 text-violet-300" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">{agent}</p>
                      <p className="text-xs text-emerald-400">active</p>
                    </div>
                  </div>
                  <SettingsIcon className="h-4 w-4 text-slate-600" />
                </div>
                <p className="mt-3 min-h-[32px] text-xs leading-relaxed text-slate-400">{DESCRIPTIONS[agent]}</p>
                <div className="mt-3 flex gap-4 text-xs text-slate-500">
                  <span>{s ? `${s.runs} run${s.runs === 1 ? '' : 's'}` : 'no runs yet'}</span>
                  {s && <span>avg {(s.avgMs / 1000).toFixed(2)}s</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
