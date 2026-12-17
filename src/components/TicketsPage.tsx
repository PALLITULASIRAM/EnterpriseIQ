import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Clock, Loader2, Ticket as TicketIcon } from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Ticket } from '@/lib/types';

const STATUS_BADGE: Record<Ticket['status'], string> = {
  pending_approval: 'bg-amber-500/15 text-amber-300',
  open: 'bg-sky-500/15 text-sky-300',
  resolved: 'bg-emerald-500/15 text-emerald-300',
  rejected: 'bg-red-500/15 text-red-300',
};

const PRIORITY_BADGE: Record<Ticket['priority'], string> = {
  low: 'bg-slate-700/60 text-slate-300',
  medium: 'bg-sky-500/15 text-sky-300',
  high: 'bg-orange-500/15 text-orange-300',
  urgent: 'bg-red-500/15 text-red-300',
};

export default function TicketsPage() {
  const { profile } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | Ticket['status']>('all');

  const isApprover = profile?.role === 'manager' || profile?.role === 'admin';

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('support_tickets')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && data) setTickets(data as Ticket[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function decide(ticket: Ticket, status: 'open' | 'rejected') {
    setActing(ticket.id);
    const { error } = await supabase
      .from('support_tickets')
      .update({
        status,
        approved_by: profile!.id,
        decided_at: new Date().toISOString(),
        decision_note: status === 'open' ? 'Approved via dashboard' : 'Rejected via dashboard',
      })
      .eq('id', ticket.id);
    setActing(null);
    if (error) alert('Update failed: ' + error.message);
    load();
  }

  const visible = tickets.filter((t) => filter === 'all' || t.status === filter);

  if (loading) return <Loading label="Loading tickets…" />;

  return (
    <div>
      <PageHeader
        title="Support Tickets"
        subtitle={isApprover ? 'Review and approve AI-drafted or employee-submitted tickets' : 'Tickets you requested, and their approval status'}
        actions={
          <select className="input-field w-auto" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            {['all', 'pending_approval', 'open', 'resolved', 'rejected'].map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ')}</option>
            ))}
          </select>
        }
      />
      <div className="space-y-3 p-4 sm:p-6">
        {visible.map((t) => (
          <div key={t.id} className="card animate-fade-up p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="rounded-lg bg-slate-800/70 p-2">
                  <TicketIcon className="h-5 w-5 text-slate-400" />
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-white">{t.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm text-slate-400">{t.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`badge ${STATUS_BADGE[t.status]}`}><Clock className="h-3 w-3" /> {t.status.replace('_', ' ')}</span>
                    <span className={`badge ${PRIORITY_BADGE[t.priority]}`}>{t.priority}</span>
                    <span className="badge bg-slate-800 text-slate-400">{t.category}</span>
                    <span className="text-xs text-slate-400">{new Date(t.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>
              {isApprover && t.status === 'pending_approval' && (
                <div className="flex gap-2">
                  <button onClick={() => decide(t, 'open')} disabled={acting === t.id} className="btn-primary">
                    {acting === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Approve
                  </button>
                  <button onClick={() => decide(t, 'rejected')} disabled={acting === t.id} className="btn-secondary">
                    <XCircle className="h-4 w-4" /> Reject
                  </button>
                </div>
              )}
              {!isApprover && t.status === 'pending_approval' && (
                <span className="badge bg-amber-500/15 text-amber-300">Awaiting manager approval</span>
              )}
            </div>
          </div>
        ))}
        {!visible.length && (
          <div className="py-16 text-center text-sm text-slate-400">
            {tickets.length ? 'No tickets match this filter.' : 'No tickets yet — ask the AI chat to create one.'}
          </div>
        )}
      </div>
    </div>
  );
}
