import { useState, useEffect, useRef, type ReactNode } from 'react';
import {
  BrainCircuit, LayoutDashboard, Sparkles, BookOpen, FileText, Bot, Database,
  ClipboardCheck, BarChart3, Settings, Search, Bell, LogOut, Menu, X, ChevronDown, Users,
  User as UserIcon, Pencil, ShieldCheck, LifeBuoy,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';

export type PageKey =
  | 'overview' | 'assistant' | 'knowledge' | 'documents' | 'agents'
  | 'sql' | 'approvals' | 'analytics' | 'users' | 'notifications' | 'settings';

const NAV: { key: PageKey; label: string; icon: typeof FileText }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'assistant', label: 'AI Assistant', icon: Sparkles },
  { key: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
  { key: 'documents', label: 'Document Management', icon: FileText },
  { key: 'agents', label: 'AI Agents', icon: Bot },
  { key: 'sql', label: 'SQL Intelligence', icon: Database },
  { key: 'approvals', label: 'Approvals', icon: ClipboardCheck },
  { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'users', label: 'Users', icon: Users },
  { key: 'settings', label: 'Settings', icon: Settings },
];

const NOTIFICATIONS: { icon: typeof Bell; text: string; time: string; tone: string }[] = [
  { icon: FileText, text: 'New document processed and searchable', time: 'recently', tone: 'text-blue-400' },
  { icon: Bot, text: 'Agent pipeline completed a complex query', time: 'today', tone: 'text-cyan-400' },
  { icon: ClipboardCheck, text: 'Ticket awaiting manager approval', time: 'today', tone: 'text-orange-400' },
];

export function DashboardShell({
  page, onNavigate, children,
}: {
  page: PageKey;
  onNavigate: (p: PageKey) => void;
  children: ReactNode;
}) {
  const { profile, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  // click-outside-to-close for both dropdowns
  useEffect(() => {
    if (!profileOpen && !notifOpen) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (profileOpen && profileRef.current && !profileRef.current.contains(t)) setProfileOpen(false);
      if (notifOpen && notifRef.current && !notifRef.current.contains(t)) setNotifOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setProfileOpen(false); setNotifOpen(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [profileOpen, notifOpen]);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 text-white shadow-lg shadow-violet-500/30">
          <BrainCircuit className="h-5 w-5" />
        </div>
        <span className="bg-gradient-to-r from-white to-slate-400 bg-clip-text text-base font-bold tracking-tight text-transparent">
          SynaptIQ AI
        </span>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {NAV.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => { onNavigate(key); setMobileOpen(false); }}
            className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              page === key
                ? 'bg-gradient-to-r from-violet-500/20 to-blue-500/10 text-white shadow-sm shadow-violet-500/10'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
            }`}
          >
            <Icon className={`h-[18px] w-[18px] ${page === key ? 'text-violet-300' : 'text-slate-500 group-hover:text-slate-300'}`} />
            {label}
            {page === key && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-gradient-to-r from-violet-400 to-cyan-400" />}
          </button>
        ))}
      </nav>
      <div className="border-t border-slate-800/80 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 text-sm font-bold text-white">
            {profile?.full_name?.slice(0, 1).toUpperCase() ?? '?'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{profile?.full_name}</p>
            <span className="text-xs capitalize text-slate-500">{profile?.role}</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#0b0e17]">
      {/* sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 bg-slate-950/60 lg:block">
        {sidebar}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 border-r border-slate-800 bg-slate-950 shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* top nav */}
        <header className="glass-nav flex items-center gap-3 px-4 py-3 sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>

          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  onNavigate('assistant');
                  window.dispatchEvent(new CustomEvent('eiq-ask', { detail: search.trim() }));
                  setSearch('');
                }
              }}
              placeholder="Search documents, ask AI…"
              className="input-field py-2 pl-9 text-sm"
            />
          </div>

          <div className="relative ml-auto flex items-center gap-1.5">
            <div ref={notifRef} className="relative">
              <button
                onClick={() => { setNotifOpen(!notifOpen); setProfileOpen(false); }}
                className={`relative rounded-lg p-2 transition hover:bg-slate-800 hover:text-slate-100 ${notifOpen ? 'bg-slate-800 text-slate-100' : 'text-slate-400'}`}
              >
                <Bell className="h-5 w-5" />
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-gradient-to-r from-pink-500 to-orange-400" />
              </button>

              {notifOpen && (
                <div className="card absolute right-0 top-12 z-50 w-80 animate-fade-up p-2">
                  <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Notifications</p>
                  {NOTIFICATIONS.map((n, i) => (
                    <div key={i} className="flex items-start gap-3 rounded-lg px-3 py-2.5 transition hover:bg-slate-800/60">
                      <n.icon className={`mt-0.5 h-4 w-4 shrink-0 ${n.tone}`} />
                      <div>
                        <p className="text-sm text-slate-200">{n.text}</p>
                        <p className="text-xs text-slate-500">{n.time}</p>
                      </div>
                    </div>
                  ))}
                  <button
                    onClick={() => { setNotifOpen(false); onNavigate('notifications'); }}
                    className="mt-1 w-full rounded-lg border-t border-slate-800 px-3 py-2.5 text-center text-xs font-medium text-violet-300 transition hover:bg-slate-800"
                  >
                    View all notifications
                  </button>
                </div>
              )}
            </div>

            <div ref={profileRef} className="relative">
              <button
                onClick={() => { setProfileOpen(!profileOpen); setNotifOpen(false); }}
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-slate-800 ${profileOpen ? 'bg-slate-800' : ''}`}
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 text-sm font-bold text-white">
                  {profile?.full_name?.slice(0, 1).toUpperCase() ?? '?'}
                </div>
                <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${profileOpen ? 'rotate-180' : ''}`} />
              </button>

              {profileOpen && (
                <div role="menu" className="card absolute right-0 top-12 z-50 w-72 animate-fade-up overflow-hidden p-0">
                  {/* identity header */}
                  <div className="bg-gradient-to-r from-violet-500/15 to-blue-500/10 px-4 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 text-base font-bold text-white ring-2 ring-white/10">
                        {profile?.full_name?.slice(0, 1).toUpperCase() ?? '?'}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{profile?.full_name}</p>
                        <p className="truncate text-xs text-slate-400">{profile?.email}</p>
                        <span className="badge mt-1 bg-violet-500/20 text-violet-300">
                          <ShieldCheck className="h-3 w-3" /> {profile?.role}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-2">
                    <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Account</p>
                    <MenuItem icon={UserIcon} label="View Profile" onClick={() => { setProfileOpen(false); onNavigate('users'); }} />
                    <MenuItem icon={Pencil} label="Edit Profile" onClick={() => { setProfileOpen(false); onNavigate('users'); }} />
                    <MenuItem icon={ShieldCheck} label="My Account" onClick={() => { setProfileOpen(false); onNavigate('users'); }} />

                    <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Workspace</p>
                    <MenuItem icon={Settings} label="Settings" onClick={() => { setProfileOpen(false); onNavigate('settings'); }} />
                    <MenuItem icon={Bell} label="Notifications" onClick={() => { setProfileOpen(false); onNavigate('notifications'); }} />
                    {(profile?.role === 'admin' || profile?.role === 'manager') && (
                      <MenuItem icon={ClipboardCheck} label="Security & Privacy" hint={profile?.role === 'admin' ? 'Full access' : 'Team scope'}
                        onClick={() => { setProfileOpen(false); onNavigate('approvals'); }} />
                    )}
                    <MenuItem icon={LifeBuoy} label="Help & Support" onClick={() => { setProfileOpen(false); onNavigate('assistant'); }} />

                    <div className="my-2 border-t border-slate-800" />
                    <button
                      onClick={signOut}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-red-400 transition hover:bg-red-500/10"
                    >
                      <LogOut className="h-4 w-4" /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

function MenuItem({ icon: Icon, label, hint, onClick }: {
  icon: typeof UserIcon;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className="group flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
    >
      <Icon className="h-4 w-4 text-slate-500 transition group-hover:text-violet-300" />
      <span className="flex-1 text-left">{label}</span>
      {hint && <span className="text-[10px] uppercase tracking-wide text-slate-500">{hint}</span>}
    </button>
  );
}

export function PageHeader({
  title, subtitle, actions,
}: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 bg-[#0b0e17]/85 px-4 py-4 backdrop-blur-xl sm:px-6">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="grid gap-4 p-4 sm:p-6 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="skeleton h-28" />
      ))}
      <p className="col-span-full text-center text-sm text-slate-500">{label}</p>
    </div>
  );
}
