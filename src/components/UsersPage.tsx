import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users as UsersIcon, ShieldCheck, Loader2, Save, X, ScrollText, Pencil,
  Ban, CheckCircle2,
} from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Profile, UserRole } from '@/lib/types';

const ERROR_COPY: Record<string, string> = {
  ACCESS_DENIED: "You don't have permission to make that change.",
  TARGET_NOT_FOUND: 'That profile no longer exists.',
  INVALID_ROLE: 'Role must be employee, manager or admin.',
  INVALID_ACCOUNT_STATUS: 'Account status must be active or suspended.',
  INVALID_FULL_NAME: 'Name must be between 1 and 120 characters.',
  INVALID_DEPARTMENT: 'Department must be between 1 and 60 characters.',
  NOT_AUTHENTICATED: 'Please sign in again.',
};

const ROLE_BADGE: Record<UserRole, string> = {
  admin: 'bg-violet-500/15 text-violet-300',
  manager: 'bg-cyan-500/15 text-cyan-300',
  employee: 'bg-slate-700/60 text-slate-300',
};

interface AuditRow {
  id: string;
  actor_id: string;
  target_id: string;
  changes: Record<string, [string, string]>;
  created_at: string;
}

interface Draft {
  full_name: string;
  department: string;
  role: UserRole;
  account_status: 'active' | 'suspended';
}

export default function UsersPage() {
  const { profile: me, refreshProfile } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isAdmin = me?.role === 'admin';
  const isManager = me?.role === 'manager';

  const load = useCallback(async () => {
    const [profilesRes, auditRes] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name'),
      supabase
        .from('profile_audit_logs')
        .select('id, actor_id, target_id, changes, created_at')
        .order('created_at', { ascending: false })
        .limit(10),
    ]);
    if (!profilesRes.error && profilesRes.data) setProfiles(profilesRes.data as Profile[]);
    if (!auditRes.error && auditRes.data) setAudit(auditRes.data as AuditRow[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    if (isAdmin) return profiles;
    if (isManager) return profiles.filter((p) => p.department === me?.department);
    return profiles.filter((p) => p.id === me?.id);
  }, [profiles, isAdmin, isManager, me]);

  const canEditField = (target: Profile, field: 'full_name' | 'department' | 'role' | 'account_status') => {
    if (isAdmin) return true;
    if (isManager) return target.department === me?.department && (field === 'full_name' || field === 'department');
    return target.id === me?.id && field === 'full_name';
  };

  function startEdit(p: Profile) {
    setError(null);
    setEditing(p.id);
    setDraft({
      full_name: p.full_name,
      department: p.department,
      role: p.role,
      account_status: p.account_status ?? 'active',
    });
  }

  function describeChanges(changes: Record<string, [string, string]>): string {
    const labels: Record<string, string> = {
      full_name: 'name', department: 'department', role: 'role', account_status: 'status',
    };
    return Object.entries(changes)
      .map(([field, [from, to]]) => `${labels[field] ?? field}: "${from}" → "${to}"`)
      .join(', ');
  }

  async function save(p: Profile) {
    if (!draft) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('update_profile', {
      p_target: p.id,
      p_full_name: draft.full_name.trim() === p.full_name ? null : draft.full_name.trim(),
      p_department: draft.department.trim() === p.department ? null : draft.department.trim(),
      p_role: draft.role === p.role ? null : draft.role,
      p_account_status: draft.account_status === p.account_status ? null : draft.account_status,
    });
    setBusy(false);

    if (rpcError) {
      const code = rpcError.message.replace(/^.*?"?(\w+)"?$/, '$1');
      setError(ERROR_COPY[code] ?? 'Could not save changes. Please try again.');
      return;
    }

    setEditing(null);
    setDraft(null);
    const changed = (data as { changes: Record<string, [string, string]> }).changes ?? {};
    if (p.id === me?.id) await refreshProfile();
    await load();
    if (Object.keys(changed).length) {
      setToast(`Profile updated: ${describeChanges(changed)}`);
      setTimeout(() => setToast(null), 5000);
    }
  }

  if (loading) return <Loading label="Loading users…" />;

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'User Management' : 'Team Profiles'}
        subtitle={
          isAdmin
            ? 'View, edit and manage all user profiles'
            : isManager
              ? `Profiles in your team (${me?.department}) — editable fields are limited`
              : 'Your profile — you can edit your own name'
        }
      />
      <div className="space-y-6 p-4 sm:p-6">
        {toast && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {toast}
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            <Ban className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => {
            const isEditing = editing === p.id;
            return (
              <div key={p.id} className="card p-5 transition hover:border-violet-500/40">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-blue-500 text-sm font-bold text-white">
                      {p.full_name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{p.full_name}</p>
                      <p className="truncate text-xs text-slate-400">{p.email}</p>
                    </div>
                  </div>
                  {!isEditing && canEditField(p, 'full_name') && (
                    <button onClick={() => startEdit(p)} title="Edit profile"
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-violet-300">
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className={`badge ${ROLE_BADGE[p.role]}`}>{p.role}</span>
                  <span className="badge bg-slate-800 text-slate-400">{p.department}</span>
                  {p.account_status === 'suspended' && (
                    <span className="badge bg-red-500/15 text-red-300">suspended</span>
                  )}
                  {p.id === me?.id && <span className="badge bg-emerald-500/15 text-emerald-300">you</span>}
                </div>

                {isEditing && draft ? (
                  <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">Full name</label>
                      <input className="input-field" value={draft.full_name} disabled={!canEditField(p, 'full_name')}
                        onChange={(e) => setDraft({ ...draft, full_name: e.target.value })} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-400">Department</label>
                      <input className="input-field" value={draft.department} disabled={!canEditField(p, 'department')}
                        onChange={(e) => setDraft({ ...draft, department: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-400">Role</label>
                        <select className="input-field" value={draft.role} disabled={!canEditField(p, 'role')}
                          onChange={(e) => setDraft({ ...draft, role: e.target.value as UserRole })}>
                          {['employee', 'manager', 'admin'].map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-400">Status</label>
                        <select className="input-field" value={draft.account_status} disabled={!canEditField(p, 'account_status')}
                          onChange={(e) => setDraft({ ...draft, account_status: e.target.value as Draft['account_status'] })}>
                          <option value="active">active</option>
                          <option value="suspended">suspended</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => { setEditing(null); setDraft(null); setError(null); }} className="btn-secondary" disabled={busy}>
                        <X className="h-4 w-4" /> Cancel
                      </button>
                      <button onClick={() => save(p)} className="btn-primary" disabled={busy}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                        Save changes
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    {isAdmin
                      ? 'All fields editable (admin)'
                      : isManager && p.department === me?.department && p.id !== me?.id
                        ? 'Name and department editable'
                        : p.id === me?.id
                          ? 'Only your name is editable'
                          : 'View only'}
                  </p>
                )}
              </div>
            );
          })}
          {!visible.length && (
            <p className="col-span-full py-16 text-center text-sm text-slate-400">No profiles to show.</p>
          )}
        </div>

        <div className="card p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <ScrollText className="h-4 w-4 text-orange-400" /> Audit log
            <span className="ml-auto text-xs font-normal text-slate-500">last {audit.length} profile changes</span>
          </h3>
          <ul className="mt-4 space-y-1">
            {audit.map((a) => (
              <li key={a.id} className="flex items-start gap-3 rounded-lg px-2 py-2 transition hover:bg-slate-800/50">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-200">{describeChanges(a.changes)}</p>
                  <p className="text-xs text-slate-500">
                    {a.target_id === me?.id ? 'your profile' : 'profile'} ·{' '}
                    {new Date(a.created_at).toLocaleString()}
                  </p>
                </div>
              </li>
            ))}
            {!audit.length && (
              <li className="flex items-center gap-2 py-4 text-sm text-slate-500">
                <UsersIcon className="h-4 w-4" /> No profile changes recorded yet.
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
