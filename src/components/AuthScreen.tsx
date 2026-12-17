import { useState, type FormEvent } from 'react';
import { BrainCircuit, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export default function AuthScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('general');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: err } = await signIn(email.trim(), password);
        if (err) setError(err);
      } else {
        const { error: err, needsEmailCheck } = await signUp(email.trim(), password, fullName.trim(), department);
        if (err) setError(err);
        else if (needsEmailCheck) setNotice('Account created. Check your inbox to confirm your email, then sign in.');
        else setNotice('Account created. Signing you in...');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen">
      {/* left panel */}
      <div className="relative hidden flex-1 overflow-hidden bg-[#0b0e17] lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,0.35),transparent_60%),radial-gradient(ellipse_at_bottom_right,rgba(34,211,238,0.2),transparent_60%)]" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 shadow-lg shadow-violet-500/30">
              <BrainCircuit className="h-6 w-6" />
            </div>
            <span className="text-xl font-semibold tracking-tight">SynaptIQ AI</span>
          </div>
          <div className="max-w-md">
            <h1 className="font-serif text-4xl font-semibold leading-tight">
              Your company's knowledge, working for every employee.
            </h1>
            <p className="mt-4 text-slate-300/90 leading-relaxed">
              Hybrid semantic search across PDFs, Word, Excel and CSV. Multi-agent answers with
              verifiable citations, role-based access, and human-approved actions.
            </p>
            <ul className="mt-8 space-y-3 text-sm text-brand-100">
              {[
                'Hybrid retrieval with reranking and page-level citations',
                'Specialised agents for documents, data and support tickets',
                'Source verification and contradiction detection built in',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-brand-200/60">Enterprise Agentic Intelligence Platform</p>
        </div>
      </div>

      {/* right panel: form */}
      <div className="flex flex-1 items-center justify-center bg-[#0b0e17] px-6 py-12">
        <div className="w-full max-w-md animate-fade-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 text-white">
              <BrainCircuit className="h-6 w-6" />
            </div>
            <span className="text-xl font-semibold text-white">SynaptIQ AI</span>
          </div>

          <div className="card p-8">
            <div className="mb-6 flex rounded-lg bg-slate-800/70 p-1">
              {(['signin', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMode(m); setError(null); setNotice(null); }}
                  className={`flex-1 rounded-md px-4 py-2 text-sm font-medium transition ${
                    mode === m ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'signin' ? 'Sign in' : 'Create account'}
                </button>
              ))}
            </div>

            <h2 className="text-xl font-semibold text-white">
              {mode === 'signin' ? 'Welcome back' : 'Join your workspace'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {mode === 'signin'
                ? 'Sign in to access your company knowledge base.'
                : 'Create your employee account to get started.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {mode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="fullName" className="mb-1.5 block text-sm font-medium text-slate-300">Full name</label>
                    <input id="fullName" className="input-field" value={fullName}
                      onChange={(e) => setFullName(e.target.value)} required placeholder="Jane Cooper" />
                  </div>
                  <div>
                    <label htmlFor="department" className="mb-1.5 block text-sm font-medium text-slate-300">Department</label>
                    <select id="department" className="input-field" value={department}
                      onChange={(e) => setDepartment(e.target.value)}>
                      {['general', 'engineering', 'sales', 'finance', 'hr', 'operations'].map((d) => (
                        <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-300">Work email</label>
                <input id="email" type="email" className="input-field" value={email} autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)} required placeholder="you@company.com" />
              </div>
              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-300">Password</label>
                <input id="password" type="password" className="input-field" value={password}
                  onChange={(e) => setPassword(e.target.value)} required minLength={6}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} placeholder="••••••••" />
              </div>

              {error && (
                <p className="rounded-lg bg-red-500/10 px-3.5 py-2.5 text-sm text-red-400" role="alert">{error}</p>
              )}
              {notice && (
                <p className="rounded-lg bg-cyan-500/10 px-3.5 py-2.5 text-sm text-cyan-300">{notice}</p>
              )}

              <button type="submit" disabled={busy} className="btn-primary w-full">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            </form>
          </div>
          <p className="mt-6 text-center text-xs text-slate-500">
            Protected by role-based access control. New accounts start with employee permissions.
          </p>
        </div>
      </div>
    </div>
  );
}
