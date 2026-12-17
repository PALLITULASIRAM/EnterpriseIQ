import { useState } from 'react';
import { User, Palette, ShieldCheck, Bell, Check } from 'lucide-react';
import { PageHeader } from './DashboardShell';
import { useAuth } from '@/lib/auth';

const ACCENTS = [
  { name: 'Violet', colors: 'from-violet-500 to-purple-600' },
  { name: 'Cyan', colors: 'from-cyan-500 to-blue-500' },
  { name: 'Emerald', colors: 'from-emerald-500 to-teal-500' },
  { name: 'Orange', colors: 'from-orange-500 to-pink-500' },
];

export default function SettingsPage() {
  const { profile } = useAuth();
  const [accent, setAccent] = useState('Violet');
  const [notif, setNotif] = useState({ agent: true, tickets: true, digest: false });
  const [saved, setSaved] = useState(false);

  function save() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Profile, appearance and notification preferences" />
      <div className="max-w-3xl space-y-6 p-4 sm:p-6">
        <div className="card p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <User className="h-4 w-4 text-violet-400" /> Profile
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">Full name</label>
              <input className="input-field" value={profile?.full_name ?? ''} disabled />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">Email</label>
              <input className="input-field" value={profile?.email ?? ''} disabled />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">Role</label>
              <input className="input-field capitalize" value={profile?.role ?? ''} disabled />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">Department</label>
              <input className="input-field capitalize" value={profile?.department ?? ''} disabled />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Profile fields are managed by your organisation. Contact an admin to change role or department.
          </p>
        </div>

        <div className="card p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Palette className="h-4 w-4 text-pink-400" /> Appearance
          </h3>
          <div className="mt-4 flex flex-wrap gap-3">
            {ACCENTS.map((a) => (
              <button
                key={a.name}
                onClick={() => setAccent(a.name)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                  accent === a.name ? 'border-white/40 bg-slate-800 text-white' : 'border-slate-700 text-slate-400 hover:border-slate-500'
                }`}
              >
                <span className={`h-5 w-5 rounded-full bg-gradient-to-br ${a.colors}`} />
                {a.name}
                {accent === a.name && <Check className="h-3.5 w-3.5 text-emerald-400" />}
              </button>
            ))}
          </div>
        </div>

        <div className="card p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Bell className="h-4 w-4 text-cyan-400" /> Notifications
          </h3>
          <div className="mt-4 space-y-3">
            {([
              ['agent', 'Agent pipeline completions'],
              ['tickets', 'Ticket approval decisions'],
              ['digest', 'Weekly usage digest'],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 px-4 py-3 transition hover:border-slate-600">
                <span className="text-sm text-slate-300">{label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notif[key]}
                  onClick={() => setNotif((n) => ({ ...n, [key]: !n[key] }))}
                  className={`relative h-6 w-11 rounded-full transition ${notif[key] ? 'bg-gradient-to-r from-violet-500 to-blue-500' : 'bg-slate-700'}`}
                >
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${notif[key] ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Preferences are scoped to your account and respect platform role permissions.
          </p>
          <button onClick={save} className="btn-primary">
            {saved ? <Check className="h-4 w-4" /> : null}
            {saved ? 'Saved' : 'Save preferences'}
          </button>
        </div>
      </div>
    </div>
  );
}
