import { useCallback, useEffect, useRef, useState } from 'react';
import {
  UploadCloud, FileText, Trash2, Loader2, Search, FileSpreadsheet, FileType, Lock,
} from 'lucide-react';
import { PageHeader, Loading } from './DashboardShell';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { extractFromFile } from '@/lib/extract';
import { chunkPages, embed } from '@/lib/embeddings';
import type { AccessLevel, Document } from '@/lib/types';

const ACCESS_OPTIONS: { value: AccessLevel; label: string }[] = [
  { value: 'public', label: 'Public' },
  { value: 'internal', label: 'Internal' },
  { value: 'confidential', label: 'Confidential' },
  { value: 'restricted', label: 'Restricted' },
];

const ACCESS_BADGE: Record<AccessLevel, string> = {
  public: 'bg-emerald-500/15 text-emerald-300',
  internal: 'bg-sky-500/15 text-sky-300',
  confidential: 'bg-amber-500/15 text-amber-300',
  restricted: 'bg-red-500/15 text-red-300',
};

function fileIcon(mime: string, name: string) {
  if (name.endsWith('.pdf')) return <FileText className="h-5 w-5 text-red-400" />;
  if (name.match(/\.(xlsx|xls|csv)$/)) return <FileSpreadsheet className="h-5 w-5 text-emerald-400" />;
  if (name.match(/\.(docx|doc)$/)) return <FileType className="h-5 w-5 text-sky-400" />;
  return <FileText className="h-5 w-5 text-slate-400" />;
}

export default function DocumentsPage({ knowledgeMode }: { knowledgeMode?: boolean }) {
  const { profile } = useAuth();
  const [docs, setDocs] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [access, setAccess] = useState<AccessLevel>('internal');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('documents')
      .select('id, title, file_name, mime_type, size_bytes, page_count, access_level, department_scope, uploaded_by, created_at')
      .order('created_at', { ascending: false });
    if (!error && data) setDocs(data as Document[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleFiles(files: FileList | null) {
    if (!files?.length || !profile) return;
    setUploading(true);
    setUploadError(null);

    for (const file of Array.from(files)) {
      try {
        const extracted = await extractFromFile(file);
        if (!extracted.text.trim()) throw new Error('No readable text found in this file (scanned PDFs are not supported).');

        const { data: doc, error: docError } = await supabase
          .from('documents')
          .insert({
            title: file.name.replace(/\.[^.]+$/, ''),
            file_name: file.name,
            mime_type: file.type || 'application/octet-stream',
            size_bytes: file.size,
            content: extracted.text.slice(0, 500_000),
            page_count: extracted.pageCount,
            access_level: access,
            department_scope: profile.department,
          })
          .select()
          .single();
        if (docError) throw docError;

        const chunks = chunkPages(extracted.pages).map((c, i) => ({
          document_id: doc.id,
          chunk_index: c.index,
          content: c.content,
          embedding: embed(c.content),
          page_number: c.pageNumber,
          chunk_metadata: { fileName: file.name },
        }));

        // insert in batches of 50
        for (let i = 0; i < chunks.length; i += 50) {
          const { error: chunkError } = await supabase
            .from('document_chunks')
            .insert(chunks.slice(i, i + 50));
          if (chunkError) throw chunkError;
        }
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `Failed to process ${file.name}`);
      }
    }

    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
    load();
  }

  async function handleDelete(doc: Document) {
    if (!confirm(`Delete "${doc.title}"? This also removes its search index.`)) return;
    const { error } = await supabase.from('documents').delete().eq('id', doc.id);
    if (error) alert('Delete failed: ' + error.message);
    load();
  }

  const filtered = docs.filter((d) =>
    d.title.toLowerCase().includes(query.toLowerCase()) ||
    d.file_name.toLowerCase().includes(query.toLowerCase()),
  );

  if (loading) return <Loading label="Loading documents…" />;

  return (
    <div>
      <PageHeader
        title={knowledgeMode ? 'Knowledge Base' : 'Document Management'}
        subtitle={knowledgeMode
          ? 'Browse and search everything the AI can see'
          : 'Upload, classify and search your knowledge base'}
      />
      <div className="p-4 sm:p-6">
        {/* upload zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragging ? 'border-violet-500 bg-violet-500/10' : 'border-slate-700 bg-slate-900/60 hover:border-violet-500/60'
          }`}
        >
          <UploadCloud className="h-10 w-10 text-violet-400" />
          <p className="mt-3 text-sm font-medium text-slate-200">
            {uploading ? 'Processing…' : 'Drag files here, or click to browse'}
          </p>
          <p className="mt-1 text-xs text-slate-400">PDF, DOCX, TXT, CSV, XLSX — chunked, embedded and searchable on upload</p>
          <input
            ref={fileRef} type="file" multiple hidden
            accept=".pdf,.docx,.doc,.txt,.md,.csv,.xlsx,.xls"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button className="btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
              Choose files
            </button>
            <select value={access} onChange={(e) => setAccess(e.target.value as AccessLevel)} className="input-field w-auto">
              {ACCESS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>Access: {o.label}</option>
              ))}
            </select>
          </div>
          {uploadError && <p className="mt-3 text-sm text-red-400">{uploadError}</p>}
        </div>

        {/* search + list */}
        <div className="relative mt-8 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input-field pl-9" placeholder="Filter documents…"
            value={query} onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((doc) => (
            <div key={doc.id} className="card animate-fade-up flex flex-col p-4 transition hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-slate-800/70 p-2">{fileIcon(doc.mime_type, doc.file_name)}</div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{doc.title}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {doc.page_count} page{doc.page_count === 1 ? '' : 's'} · {(doc.size_bytes / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </div>
                {doc.uploaded_by === profile?.id && (
                  <button onClick={() => handleDelete(doc)} title="Delete"
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-500/10 hover:text-red-400">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <span className={`badge ${ACCESS_BADGE[doc.access_level]}`}>
                  <Lock className="h-3 w-3" /> {doc.access_level}
                </span>
                <span className="badge bg-slate-800 text-slate-400">{doc.department_scope}</span>
              </div>
            </div>
          ))}
        </div>

        {!filtered.length && (
          <div className="py-16 text-center text-sm text-slate-400">
            {docs.length ? 'No documents match your filter.' : 'No documents yet — upload your first file above.'}
          </div>
        )}
      </div>
    </div>
  );
}
