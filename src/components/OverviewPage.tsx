import { useMemo } from 'react';
import {
  Users, FileText, MessageSquare, Target, Bot, Download, UploadCloud, Sparkles,
  BrainCircuit, BarChart3, ArrowUpRight, Activity, FileSpreadsheet, Server,
} from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { LineChart, AreaChart, BarChart, DonutChart, Heatmap } from './charts';
import { useDashboardData, type DateRange } from '@/lib/dashboard';
import type { PageKey } from './DashboardShell';

const RANGES: { key: DateRange; label: string }[] = [
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: 'all', label: 'All time' },
];

const KIND_STYLE: Record<string, { icon: typeof Users; tone: string }> = {
  upload: { icon: UploadCloud, tone: 'text-blue-400 bg-blue-500/10' },
  query: { icon: MessageSquare, tone: 'text-cyan-400 bg-cyan-500/10' },
  agent: { icon: Bot, tone: 'text-violet-400 bg-violet-500/10' },
  system: { icon: Server, tone: 'text-emerald-400 bg-emerald-500/10' },
  ticket: { icon: FileText, tone: 'text-orange-400 bg-orange-500/10' },
};

export default function OverviewPage({ onNavigate }: { onNavigate: (p: PageKey) => void }) {
  const { data, loading, range, setRange } = useDashboardData();

  const kpiCards = useMemo(() => {
    if (!data) return [];
    return [
      { label: 'Total Users', value: data.kpis.totalUsers.toLocaleString(), icon: Users, grad: 'from-violet-500 to-purple-600', delta: '+12%' },
      { label: 'Documents', value: data.kpis.documents.toLocaleString(), icon: FileText, grad: 'from-blue-500 to-cyan-500', delta: '+8%' },
      { label: 'AI Queries', value: data.kpis.aiQueries.toLocaleString(), icon: MessageSquare, grad: 'from-cyan-500 to-teal-500', delta: '+23%' },
      { label: 'Answer Accuracy', value: data.kpis.accuracy !== null ? `${data.kpis.accuracy}%` : '—', icon: Target, grad: 'from-emerald-500 to-green-500', delta: 'success rate' },
      { label: 'Active Agents', value: String(data.kpis.activeAgents), icon: Bot, grad: 'from-orange-500 to-pink-500', delta: '10 specialised' },
    ];
  }, [data]);

  function downloadReport() {
    if (!data) return;
    const lines = [
      'SynaptIQ AI Report',
      `Generated: ${new Date().toLocaleString()}`,
      `Range: ${range}`,
      '',
      'KPIs',
      `Total users,${data.kpis.totalUsers}`,
      `Documents,${data.kpis.documents}`,
      `AI queries,${data.kpis.aiQueries}`,
      `Success rate,${data.kpis.accuracy ?? 'n/a'}%`,
      '',
      'Agent execution time (seconds)',
      ...data.agentExec.map((a) => `${a.label},${a.value}`),
      '',
      'Recent activity',
      ...data.activity.map((a) => `${new Date(a.at).toISOString()},${a.kind},"${a.title}: ${a.detail}"`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synaptiq-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading || !data) return <Loading label="Loading dashboard…" />;

  return (
    <div>
      <PageHeader
        title={`Welcome back${' — '}here's your knowledge pulse`}
        subtitle="Live platform telemetry across documents, agents and queries"
        actions={
          <>
            <div className="flex rounded-lg border border-slate-700 bg-slate-900/70 p-0.5">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setRange(r.key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    range === r.key ? 'bg-gradient-to-r from-violet-500/30 to-blue-500/30 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <button onClick={downloadReport} className="btn-primary">
              <Download className="h-4 w-4" /> Report
            </button>
          </>
        }
      />

      <div className="space-y-6 p-4 sm:p-6">
        {/* KPI cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {kpiCards.map((k) => (
            <div key={k.label} className="card group relative overflow-hidden p-5 transition hover:shadow-violet-500/10">
              <div className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${k.grad}`} />
              <div className="flex items-center justify-between">
                <div className={`rounded-xl bg-gradient-to-br ${k.grad} bg-opacity-20 p-2.5`}>
                  <k.icon className="h-5 w-5 text-white" />
                </div>
                <span className="flex items-center gap-1 text-xs text-emerald-400">
                  <ArrowUpRight className="h-3 w-3" /> {k.delta}
                </span>
              </div>
              <p className="mt-4 text-3xl font-bold tracking-tight text-white">{k.value}</p>
              <p className="mt-0.5 text-sm text-slate-400">{k.label}</p>
            </div>
          ))}
        </div>

        {/* main charts */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-5 lg:col-span-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-cyan-400" /> AI usage trend
              <span className="ml-auto text-xs font-normal text-slate-500">queries per day</span>
            </h3>
            <div className="mt-4">
              <LineChart data={data.usageTrend} color="#22d3ee" />
            </div>
          </div>
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileText className="h-4 w-4 text-violet-400" /> Document statistics
            </h3>
            <div className="mt-4">
              <DonutChart data={data.docStats} />
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <UploadCloud className="h-4 w-4 text-blue-400" /> Document processing
            </h3>
            <div className="mt-4">
              <AreaChart data={data.docTrend} color="#3b82f6" />
            </div>
          </div>
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Bot className="h-4 w-4 text-violet-400" /> Agent execution (s)
            </h3>
            <div className="mt-4">
              <BarChart data={data.agentExec.length ? data.agentExec : [{ label: '—', value: 0 }]} formatValue={(v) => `${v}s`} />
            </div>
          </div>
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Target className="h-4 w-4 text-emerald-400" /> RAG accuracy (%)
            </h3>
            <div className="mt-4">
              <LineChart data={data.ragAccuracy.length ? data.ragAccuracy : [{ label: '—', value: 0 }]} color="#22c55e" suffix="%" />
            </div>
          </div>
        </div>

        {/* secondary analytics */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <BrainCircuit className="h-4 w-4 text-pink-400" /> AI model performance
            </h3>
            <p className="mt-1 text-xs text-slate-500">response time of last 10 queries (s)</p>
            <div className="mt-4">
              <AreaChart data={data.modelPerf.length ? data.modelPerf : [{ label: '—', value: 0 }]} color="#ec4899" height={150} />
            </div>
          </div>
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileSpreadsheet className="h-4 w-4 text-teal-400" /> Query distribution
            </h3>
            <div className="mt-6">
              <DonutChart data={data.queryDist} />
            </div>
          </div>
          <div className="card p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-orange-400" /> Activity heatmap
            </h3>
            <p className="mt-1 text-xs text-slate-500">queries by weekday and hour</p>
            <div className="mt-4">
              {data.heatmap.length
                ? <Heatmap data={data.heatmap} />
                : <p className="text-sm text-slate-500">No activity recorded in this range yet.</p>}
            </div>
          </div>
        </div>

        {/* activity + quick actions */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card p-5 lg:col-span-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-cyan-400" /> Recent activity
            </h3>
            <ul className="mt-4 space-y-1">
              {data.activity.map((a) => {
                const style = KIND_STYLE[a.kind];
                return (
                  <li key={a.id} className="flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-slate-800/50">
                    <span className={`rounded-lg p-2 ${style.tone}`}><style.icon className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-200">{a.title}</p>
                      <p className="truncate text-xs text-slate-500">{a.detail}</p>
                    </div>
                    <span className="shrink-0 text-xs text-slate-500">
                      {new Date(a.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </li>
                );
              })}
              {!data.activity.length && <p className="py-6 text-center text-sm text-slate-500">No activity yet.</p>}
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-white">Quick actions</h3>
            {[
              { label: 'Upload a document', desc: 'Add PDFs, Word, Excel or CSV', icon: UploadCloud, grad: 'from-blue-500 to-cyan-500', to: 'documents' as PageKey },
              { label: 'Start AI conversation', desc: 'Ask anything about your docs', icon: Sparkles, grad: 'from-violet-500 to-purple-600', to: 'assistant' as PageKey },
              { label: 'Manage AI agents', desc: 'Monitor the agent pipeline', icon: Bot, grad: 'from-orange-500 to-pink-500', to: 'agents' as PageKey },
              { label: 'View reports', desc: 'Analytics and telemetry', icon: BarChart3, grad: 'from-emerald-500 to-teal-500', to: 'analytics' as PageKey },
            ].map((q) => (
              <button key={q.label} onClick={() => onNavigate(q.to)}
                className="card group flex w-full items-center gap-4 p-4 text-left transition hover:border-slate-600 hover:shadow-violet-500/10">
                <span className={`rounded-xl bg-gradient-to-br ${q.grad} p-2.5 shadow-lg`}>
                  <q.icon className="h-5 w-5 text-white" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-white">{q.label}</span>
                  <span className="block truncate text-xs text-slate-500">{q.desc}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-violet-400" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
