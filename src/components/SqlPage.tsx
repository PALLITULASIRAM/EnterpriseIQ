import { useEffect, useState } from 'react';
import { Database, Table2, FunctionSquare, Layers } from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { BarChart } from './charts';
import { supabase } from '@/lib/supabase';
import type { Document } from '@/lib/types';

interface TableInfo {
  name: string;
  columns: number;
  rows: string;
}

export default function SqlPage() {
  const [docs, setDocs] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [tables] = useState<TableInfo[]>([
    { name: 'profiles', columns: 6, rows: 'users & roles' },
    { name: 'documents', columns: 11, rows: 'uploaded files' },
    { name: 'document_chunks', columns: 7, rows: 'embeddings (vector 384)' },
    { name: 'support_tickets', columns: 10, rows: 'approval workflow' },
    { name: 'chat_sessions', columns: 5, rows: 'conversations' },
    { name: 'chat_messages', columns: 12, rows: 'messages + telemetry' },
  ]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('documents')
        .select('id, title, file_name, mime_type, size_bytes, content, page_count, access_level, department_scope, uploaded_by, created_at');
      setDocs((data || []) as Document[]);
      setLoading(false);
    })();
  }, []);

  if (loading) return <Loading label="Loading SQL intelligence…" />;

  // structured (spreadsheet) docs the SQLAgent can aggregate
  const tabular = docs.filter((d) => d.content.includes('[Sheet:'));

  return (
    <div>
      <PageHeader title="SQL Intelligence" subtitle="Structured data sources the SQLAgent queries" />
      <div className="space-y-6 p-4 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: 'Database tables', value: String(tables.length), icon: Table2, tone: 'from-blue-500 to-cyan-500' },
            { label: 'Tabular documents', value: String(tabular.length), icon: Layers, tone: 'from-violet-500 to-purple-600' },
            { label: 'Search functions', value: '1', icon: FunctionSquare, tone: 'from-emerald-500 to-teal-500' },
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

        <div className="card p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Table2 className="h-4 w-4 text-cyan-400" /> Schema overview
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
                  <th className="pb-2 pr-4 font-medium">Table</th>
                  <th className="pb-2 pr-4 font-medium">Columns</th>
                  <th className="pb-2 font-medium">Purpose</th>
                </tr>
              </thead>
              <tbody>
                {tables.map((t) => (
                  <tr key={t.name} className="border-b border-slate-800/50 transition hover:bg-slate-800/40">
                    <td className="py-2.5 pr-4 font-mono text-cyan-300">{t.name}</td>
                    <td className="py-2.5 pr-4 text-slate-300">{t.columns}</td>
                    <td className="py-2.5 text-slate-400">{t.rows}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Database className="h-4 w-4 text-violet-400" /> Queryable spreadsheets
          </h3>
          <p className="mt-1 text-xs text-slate-500">Ask things like "what was total revenue last year?" in AI Assistant to aggregate these.</p>
          <div className="mt-4">
            {tabular.length ? (
              <BarChart
                data={tabular.slice(0, 8).map((d) => ({ label: d.title.slice(0, 12), value: d.page_count || 1 }))}
                formatValue={(v) => `${v} sheet page(s)`}
              />
            ) : (
              <p className="py-4 text-sm text-slate-500">
                No spreadsheet (CSV/XLSX) documents ingested yet — upload one in Document Management.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
