import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { ChatMessage, Document, Ticket } from '@/lib/types';

export type DateRange = '7d' | '30d' | '90d' | 'all';

export interface DashboardData {
  kpis: {
    totalUsers: number;
    documents: number;
    aiQueries: number;
    accuracy: number | null;
    activeAgents: number;
  };
  usageTrend: { label: string; value: number }[];
  docTrend: { label: string; value: number }[];
  agentExec: { label: string; value: number }[];
  ragAccuracy: { label: string; value: number }[];
  modelPerf: { label: string; value: number }[];
  docStats: { label: string; value: number; color: string }[];
  queryDist: { label: string; value: number; color: string }[];
  heatmap: { day: string; hour: number; count: number }[];
  activity: {
    id: string;
    kind: 'upload' | 'query' | 'agent' | 'system' | 'ticket';
    title: string;
    detail: string;
    at: string;
  }[];
}

const QUERY_COLORS = ['#8b5cf6', '#22d3ee', '#2dd4bf', '#f97316'];
const DOC_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ec4899'];
const AGENT_LABELS: Record<string, string> = {
  Router: 'Router',
  RetrievalAgent: 'Retrieval',
  QAAgent: 'Q&A',
  SQLAgent: 'SQL',
  SourceVerifierAgent: 'Verifier',
  ContradictionAgent: 'Contradiction',
  TicketAgent: 'Ticket',
  SummarizeAgent: 'Summarize',
  CompareAgent: 'Compare',
  CalcAgent: 'Calc',
};

function rangeStart(range: DateRange): string {
  if (range === 'all') return '1970-01-01';
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  return new Date(Date.now() - days * 86400_000).toISOString();
}

function bucketByDay(items: { at: string }[], range: DateRange): { label: string; value: number }[] {
  const days = range === '7d' ? 7 : range === '30d' ? 14 : range === '90d' ? 30 : 30;
  const buckets = new Map<string, number>();
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * (range === '90d' ? 3 : range === '30d' ? 2 : 1) * 86400_000);
    buckets.set(d.toISOString().slice(0, 10), 0);
  }
  for (const item of items) {
    const key = item.at.slice(0, 10);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) || 0) + 1);
  }
  return [...buckets.entries()].map(([k, v]) => ({
    label: new Date(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    value: v,
  }));
}

export function useDashboardData(): { data: DashboardData | null; loading: boolean; range: DateRange; setRange: (r: DateRange) => void } {
  const { profile } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<DateRange>('30d');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const since = rangeStart(range);

      const [usersRes, docsRes, msgsRes, sessionsRes, ticketsRes] = await Promise.all([
        supabase.from('profiles').select('id, created_at, role, full_name, department, email'),
        supabase.from('documents').select('id, title, file_name, access_level, uploaded_by, created_at, mime_type, page_count'),
        supabase.from('chat_messages').select('id, session_id, role, status, confidence, duration_ms, agent_timings, created_at'),
        supabase.from('chat_sessions').select('id, user_id'),
        supabase.from('support_tickets').select('id, status, created_at'),
      ]);

      const profiles = (usersRes.data || []) as (Profile & { created_at: string })[];
      const docs = (docsRes.data || []) as Document[];
      const allMsgs = (msgsRes.data || []) as ChatMessage[];
      const sessions = (sessionsRes.data || []) as { id: string }[];
      const tickets = (ticketsRes.data || []) as Ticket[];

      const assistant = allMsgs.filter((m) => m.role === 'assistant');
      const answered = assistant.filter((m) => m.duration_ms && m.duration_ms > 0);
      const successes = assistant.filter((m) => m.status === 'success').length;

      const perAgent = new Map<string, number>();
      for (const m of answered) {
        for (const t of m.agent_timings || []) {
          perAgent.set(t.agent, (perAgent.get(t.agent) || 0) + (t.ms || 0));
        }
      }

      // model performance: average confidence per week bucket (proxy for RAG accuracy)
      const weekKeys = [...new Set(answered.map((m) => m.created_at.slice(0, 10)))].sort().slice(-8);
      const ragAccuracy = weekKeys.map((day) => {
        const dayMsgs = answered.filter((m) => m.created_at.slice(0, 10) === day && m.confidence !== null);
        const avg = dayMsgs.length ? dayMsgs.reduce((s, m) => s + (m.confidence || 0), 0) / dayMsgs.length : 0;
        return { label: new Date(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), value: Math.round(avg * 100) };
      });

      const docByLevel = new Map<string, number>();
      for (const d of docs) docByLevel.set(d.access_level, (docByLevel.get(d.access_level) || 0) + 1);

      const docsInRange = docs.filter((d) => d.created_at >= since);
      const msgsInRange = allMsgs.filter((m) => m.created_at >= since);

      // activity feed: merge all event sources
      const activity: DashboardData['activity'] = [
        ...docs.map((d) => ({
          id: `doc-${d.id}`, kind: 'upload' as const, title: 'Document uploaded',
          detail: d.title, at: d.created_at,
        })),
        ...answered.slice(-15).map((m) => ({
          id: `msg-${m.id}`, kind: 'query' as const, title: 'AI query answered',
          detail: `${(m.duration_ms! / 1000).toFixed(1)}s · confidence ${m.confidence !== null ? `${Math.round(m.confidence * 100)}%` : '—'}`,
          at: m.created_at,
        })),
        ...tickets.map((t) => ({
          id: `tkt-${t.id}`, kind: 'ticket' as const, title: `Ticket ${t.status.replace('_', ' ')}`,
          detail: t.title, at: t.created_at,
        })),
      ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);

      // heatmap from query + upload timestamps
      const heat: { day: string; hour: number; count: number }[] = [];
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      for (const m of msgsInRange) {
        const d = new Date(m.created_at);
        heat.push({ day: dayNames[d.getUTCDay()], hour: d.getUTCHours(), count: 1 });
      }
      const heatAgg = new Map<string, number>();
      for (const h of heat) {
        const k = `${h.day}-${h.hour}`;
        heatAgg.set(k, (heatAgg.get(k) || 0) + 1);
      }
      const heatmap = [...heatAgg.entries()].map(([k, count]) => {
        const [day, hour] = k.split('-');
        return { day, hour: Number(hour), count };
      });

      setData({
        kpis: {
          totalUsers: profiles.length,
          documents: docs.length,
          aiQueries: allMsgs.filter((m) => m.role === 'user').length,
          accuracy: assistant.length ? Math.round((successes / assistant.length) * 100) : null,
          activeAgents: 10,
        },
        usageTrend: bucketByDay(msgsInRange.map((m) => ({ at: m.created_at })), range),
        docTrend: bucketByDay(docsInRange.map((d) => ({ at: d.created_at })), range),
        agentExec: [...perAgent.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 7)
          .map(([agent, ms]) => ({ label: AGENT_LABELS[agent] ?? agent, value: Math.round(ms / 100) / 10 })),
        ragAccuracy,
        modelPerf: answered.slice(-10).map((m, i) => ({
          label: `Q${i + 1}`,
          value: Math.round(((m.duration_ms || 0) / 1000) * 10) / 10,
        })),
        docStats: [...docByLevel.entries()].map(([label, value], i) => ({
          label, value, color: DOC_COLORS[i % DOC_COLORS.length],
        })),
        queryDist: [
          { label: 'Q&A', value: answered.filter((m) => (m.agent_timings || []).some((t) => t.agent === 'QAAgent')).length, color: QUERY_COLORS[0] },
          { label: 'Summaries', value: answered.filter((m) => (m.agent_timings || []).some((t) => t.agent === 'SummarizeAgent')).length, color: QUERY_COLORS[1] },
          { label: 'Comparisons', value: answered.filter((m) => (m.agent_timings || []).some((t) => t.agent === 'CompareAgent')).length, color: QUERY_COLORS[2] },
          { label: 'Calculations', value: answered.filter((m) => (m.agent_timings || []).some((t) => t.agent === 'CalcAgent')).length, color: QUERY_COLORS[3] },
        ],
        heatmap,
        activity,
      });
      setLoading(false);
    })();
  }, [range]);

  return { data, loading, range, setRange };
}

interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: string;
  department: string;
}
