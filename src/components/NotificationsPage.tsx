import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, FileText, CheckCircle2, XCircle, ShieldCheck, Loader2, Ticket as TicketIcon,
} from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Profile, Ticket } from '@/lib/types';

interface AuditRow {
  id: string;
  actor_id: string;
  target_id: string;
  changes: Record<string, [string, string]>;
  created_at: string;
}

interface TicketLite {
  id: string;
  title: string;
  status: Ticket['status'];
  decided_at: string | null;
  updated_at: string | null;
  created_at: string;
}

interface NotificationItem {
  id: string;
  icon: typeof Bell;
  tone: string;
  title: string;
  detail: string;
  at: string;
}

const FIELD_LABEL: Record<string, string> = {
  full_name: 'name', department: 'department', role: 'role', account_status: 'account status',
};

export default function NotificationsPage() {
  const { profile: me } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) return;
    const isApprover = me.role === 'manager' || me.role === 'admin';

    // Tickets the user requested (decision updates) — approvers also see pending ones
    const ticketsReq = supabase
      .from('support_tickets')
      .select('id, title, status, decided_at, updated_at, created_at')
      .eq('requested_by', me.id)
      .order('created_at', { ascending: false })
      .limit(30);

    const [ticketsRes, docsRes, profilesRes] = await Promise.all([
      ticketsReq,
      supabase.from('documents').select('id, title, created_at').order('created_at', { ascending: false }).limit(15),
      supabase.from('profiles').select('id, full_name, role, department, created_at'),
    ]);

    if (ticketsRes.error || docsRes.error || profilesRes.error) {
      setError('Could not load your notifications. Please try again.');
      setLoading(false);
      return;
    }

    const out: NotificationItem[] = [];

    for (const t of (ticketsRes.data || []) as TicketLite[]) {
      if (t.status === 'open' && t.decided_at) {
        out.push({
          id: `t-open-${t.id}`, icon: CheckCircle2, tone: 'text-emerald-400',
          title: 'Your ticket was approved', detail: t.title, at: t.decided_at,
        });
      } else if (t.status === 'rejected') {
        out.push({
          id: `t-rej-${t.id}`, icon: XCircle, tone: 'text-red-400',
          title: 'Your ticket was rejected', detail: t.title, at: t.decided_at || t.updated_at || t.created_at,
        });
      } else if (t.status === 'resolved') {
        out.push({
          id: `t-res-${t.id}`, icon: CheckCircle2, tone: 'text-emerald-400',
          title: 'Ticket resolved', detail: t.title, at: t.updated_at || t.created_at,
        });
      }
    }

    for (const d of (docsRes.data || []) as { id: string; title: string; created_at: string }[]) {
      out.push({
        id: `d-${d.id}`, icon: FileText, tone: 'text-blue-400',
        title: 'New document available', detail: d.title, at: d.created_at,
      });
    }

    const profiles = (profilesRes.data || []) as Profile[];
    if (isApprover) {
      for (const p of profiles) {
        if (p.id === me.id) continue;
        if (me.role === 'manager' && p.department !== me.department) continue;
        out.push({
          id: `p-${p.id}`, icon: TicketIcon, tone: 'text-orange-400',
          title: p.created_at && Date.now() - new Date(p.created_at).getTime() < 7 * 864e5
            ? 'New team member joined' : 'Team profile update',
          detail: `${p.full_name} · ${p.department}`, at: p.created_at,
        });
      }
    }

    out.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    setItems(out.slice(0, 50));
    setLoading(false);
  }, [me]);

  useEffect(() => { load(); }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, NotificationItem[]>();
    for (const n of items) {
      const key = new Date(n.at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
      const list = map.get(key) ?? [];
      list.push(n);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [items]);

  if (loading) return <Loading label="Loading notifications…" />;

  return (
    <div>
      <PageHeader title="Notifications" subtitle="Recent system alerts and updates for your account" />
      <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            <XCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {grouped.map(([day, list]) => (
          <div key={day}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{day}</p>
            <div className="card divide-y divide-slate-800/60 p-1">
              {list.map((n) => (
                <div key={n.id} className="flex items-start gap-3 rounded-lg px-3 py-3 transition hover:bg-slate-800/50">
                  <span className={`mt-0.5 rounded-lg bg-slate-800/80 p-2`}>
                    {n.icon === Loader2
                      ? <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                      : <n.icon className={`h-4 w-4 ${n.tone}`} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-100">{n.title}</p>
                    <p className="truncate text-xs text-slate-500">{n.detail}</p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-500">
                    {new Date(n.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}

        {!items.length && (
          <div className="card flex flex-col items-center py-16 text-center">
            <Bell className="h-10 w-10 text-slate-600" />
            <p className="mt-4 text-sm text-slate-400">No notifications yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Ticket decisions, new documents and account updates will appear here.
            </p>
          </div>
        )}

        <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          You only see notifications you are authorised to see.
        </p>
      </div>
    </div>
  );
}
