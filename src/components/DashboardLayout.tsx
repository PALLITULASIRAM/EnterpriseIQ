import { useState, type ReactNode } from 'react';
import {
  BrainCircuit, FileText, MessageSquare, Ticket, BarChart3, LogOut, Menu, X, Loader2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import type { Profile } from '@/lib/types';

export type TabKey = 'documents' | 'chat' | 'tickets' | 'analytics';

const NAV: { key: TabKey; label: string; icon: typeof FileText }[] = [
  { key: 'documents', label: 'Documents', icon: FileText },
  { key: 'chat', label: 'AI Chat', icon: MessageSquare },
  { key: 'tickets', label: 'Tickets', icon: Ticket },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
];

const ROLE_BADGE: Record<Profile['role'], string> = {
  employee: 'bg-slate-100 text-slate-600',
  manager: 'bg-amber-100 text-amber-700',
  admin: 'bg-brand-100 text-brand-700',
};

export default function DashboardLayout({
  tab, onTabChange, children,
}: { tab: TabKey; onTabChange: (t: TabKey) => void; children: ReactNode }) {
  const { profile, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const nav = (
    <nav className="space-y-1">
      {NAV.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          onClick={() => { onTabChange(key); setMobileOpen(false); }}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
            tab === key
              ? 'bg-brand-50 text-brand-700'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Icon className={`h-4.5 w-4.5 h-[18px] w-[18px] ${tab === key ? 'text-brand-600' : 'text-slate-400'}`} />
          {label}
        </button>
      ))}
    </nav>
  );

  const sidebar = (profile: Profile) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
          <BrainCircuit className="h-5 w-5" />
        </div>
        <span className="text-base font-semibold tracking-tight text-slate-900">SynaptIQ AI</span>
      </div>
      <div className="flex-1 px-3">{nav}</div>
      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
            {profile.full_name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{profile.full_name}</p>
            <span className={`badge mt-0.5 ${ROLE_BADGE[profile.role]}`}>{profile.role}</span>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-slate-50">
      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white md:block">
        {profile && sidebar(profile)}
      </aside>

      {/* mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 bg-white shadow-xl">
            {profile && sidebar(profile)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* mobile top bar */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 hover:bg-slate-100">
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <span className="font-semibold text-slate-900">SynaptIQ AI</span>
          <div className="w-9" />
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 py-4 backdrop-blur sm:px-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex h-full items-center justify-center gap-3 py-24 text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
      {label}
    </div>
  );
}
