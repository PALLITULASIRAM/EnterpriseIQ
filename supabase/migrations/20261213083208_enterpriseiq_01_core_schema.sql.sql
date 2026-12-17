/*
# EnterpriseIQ core schema: extensions, profiles, documents, chunks, tickets, chats

1. Extensions
- `vector` (pgvector) for embedding storage and similarity search.
- `pg_trgm` for fuzzy keyword search support.

2. New Tables
- `profiles` (public employee profile, 1:1 with auth.users)
  - `id` uuid PK, defaults to auth.uid()
  - `email` text not null
  - `full_name` text not null
  - `role` text not null default 'employee', one of 'employee', 'manager', 'admin'
  - `department` text not null default 'general'
  - `created_at` timestamptz
- `documents` (uploaded files and ingested reports)
  - `id` uuid PK
  - `title` text not null
  - `file_name` text not null
  - `mime_type` text not null
  - `size_bytes` bigint not null default 0
  - `content` text not null default ''
  - `page_count` int not null default 0
  - `access_level` text not null default 'internal' — 'public' | 'internal' | 'confidential' | 'restricted'
  - `department_scope` text not null default 'general'
  - `uploaded_by` uuid, defaults to auth.uid()
  - `created_at` timestamptz
- `document_chunks`
  - `id` uuid PK
  - `document_id` uuid FK -> documents on delete cascade
  - `chunk_index` int not null
  - `content` text not null
  - `embedding` vector(384) — local hashed TF embedding, dim 384
  - `page_number` int not null default 1
  - `chunk_metadata` jsonb not null default '{}'
  - `created_at` timestamptz
- `support_tickets`
  - `id` uuid PK
  - `title`, `description` text not null
  - `priority` text default 'medium' — 'low'|'medium'|'high'|'urgent'
  - `status` text default 'pending_approval' — 'pending_approval'|'open'|'resolved'|'rejected'
  - `category` text default 'general'
  - `requested_by` uuid not null default auth.uid()
  - `approved_by` uuid null
  - `decision_note` text
  - `created_at` timestamptz
  - `decided_at` timestamptz
- `chat_sessions`
  - `id`, `title`, `user_id` (default auth.uid()), timestamps
- `chat_messages`
  - `id`, `session_id` FK cascade, `role` ('user'|'assistant'), `content`
  - `citations` jsonb, `agents_used` jsonb, `confidence` numeric(4,3), `contradictions` jsonb, `created_at`

3. Security
- RLS enabled on all tables; separate policies per verb scoped TO authenticated.
- profiles: all authenticated users read profiles (approver names), insert/update own.
- documents: all authenticated users read (fine-grained access enforced in app agent layer),
  insert/update/delete by owner only.
- document_chunks: readable by authenticated (search RPC runs as invoker); writes scoped to doc owner.
- support_tickets: employees see own; managers/admins see all via role check in policy.
- chat_sessions/chat_messages: strictly owner-scoped.

4. Notes
- Embeddings are 384-dim locally computed hashed-TF vectors (no external API key needed).
- Ticket approval: UPDATE policy allows owner or manager/admin roles.
*/

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============ profiles ============
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid(),
  email text NOT NULL,
  full_name text NOT NULL,
  role text NOT NULL DEFAULT 'employee' CHECK (role IN ('employee','manager','admin')),
  department text NOT NULL DEFAULT 'general',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT
TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- ============ documents ============
CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0,
  content text NOT NULL DEFAULT '',
  page_count int NOT NULL DEFAULT 0,
  access_level text NOT NULL DEFAULT 'internal' CHECK (access_level IN ('public','internal','confidential','restricted')),
  department_scope text NOT NULL DEFAULT 'general',
  uploaded_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_uploaded_by ON public.documents(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_documents_access ON public.documents(access_level, department_scope);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;

DROP POLICY IF EXISTS "documents_select" ON public.documents;
CREATE POLICY "documents_select" ON public.documents FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "documents_insert_own" ON public.documents;
CREATE POLICY "documents_insert_own" ON public.documents FOR INSERT
TO authenticated WITH CHECK (auth.uid() = uploaded_by);

DROP POLICY IF EXISTS "documents_update_own" ON public.documents;
CREATE POLICY "documents_update_own" ON public.documents FOR UPDATE
TO authenticated USING (auth.uid() = uploaded_by) WITH CHECK (auth.uid() = uploaded_by);

DROP POLICY IF EXISTS "documents_delete_own" ON public.documents;
CREATE POLICY "documents_delete_own" ON public.documents FOR DELETE
TO authenticated USING (auth.uid() = uploaded_by);

-- ============ document_chunks ============
CREATE TABLE IF NOT EXISTS public.document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  chunk_index int NOT NULL,
  content text NOT NULL,
  embedding vector(384) NOT NULL,
  page_number int NOT NULL DEFAULT 1,
  chunk_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chunks_document ON public.document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw ON public.document_chunks
  USING hnsw (embedding vector_l2_ops) WITH (m = 16, ef_construction = 64);

ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.document_chunks TO authenticated;

DROP POLICY IF EXISTS "chunks_select" ON public.document_chunks;
CREATE POLICY "chunks_select" ON public.document_chunks FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id)
);

DROP POLICY IF EXISTS "chunks_insert_own_doc" ON public.document_chunks;
CREATE POLICY "chunks_insert_own_doc" ON public.document_chunks FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.uploaded_by = auth.uid())
);

DROP POLICY IF EXISTS "chunks_delete_own_doc" ON public.document_chunks;
CREATE POLICY "chunks_delete_own_doc" ON public.document_chunks FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id AND d.uploaded_by = auth.uid())
);

-- ============ support_tickets ============
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval','open','resolved','rejected')),
  category text NOT NULL DEFAULT 'general',
  requested_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_tickets_requested_by ON public.support_tickets(requested_by);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.support_tickets(status);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO authenticated;

DROP POLICY IF EXISTS "tickets_select_own_or_approver" ON public.support_tickets;
CREATE POLICY "tickets_select_own_or_approver" ON public.support_tickets FOR SELECT
TO authenticated USING (
  auth.uid() = requested_by
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('manager','admin')
  )
);

DROP POLICY IF EXISTS "tickets_insert_own" ON public.support_tickets;
CREATE POLICY "tickets_insert_own" ON public.support_tickets FOR INSERT
TO authenticated WITH CHECK (auth.uid() = requested_by);

DROP POLICY IF EXISTS "tickets_update_own_or_approver" ON public.support_tickets;
CREATE POLICY "tickets_update_own_or_approver" ON public.support_tickets FOR UPDATE
TO authenticated
USING (
  auth.uid() = requested_by
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('manager','admin')
  )
)
WITH CHECK (
  auth.uid() = requested_by
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role IN ('manager','admin')
  )
);

DROP POLICY IF EXISTS "tickets_delete_own" ON public.support_tickets;
CREATE POLICY "tickets_delete_own" ON public.support_tickets FOR DELETE
TO authenticated USING (auth.uid() = requested_by);

-- ============ chat_sessions ============
CREATE TABLE IF NOT EXISTS public.chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'New conversation',
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_sessions TO authenticated;

DROP POLICY IF EXISTS "sessions_select_own" ON public.chat_sessions;
CREATE POLICY "sessions_select_own" ON public.chat_sessions FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "sessions_insert_own" ON public.chat_sessions;
CREATE POLICY "sessions_insert_own" ON public.chat_sessions FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "sessions_update_own" ON public.chat_sessions;
CREATE POLICY "sessions_update_own" ON public.chat_sessions FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "sessions_delete_own" ON public.chat_sessions;
CREATE POLICY "sessions_delete_own" ON public.chat_sessions FOR DELETE
TO authenticated USING (auth.uid() = user_id);

-- ============ chat_messages ============
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  agents_used jsonb NOT NULL DEFAULT '[]'::jsonb,
  confidence numeric(4,3),
  contradictions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_session ON public.chat_messages(session_id);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.chat_messages TO authenticated;

DROP POLICY IF EXISTS "messages_select_own" ON public.chat_messages;
CREATE POLICY "messages_select_own" ON public.chat_messages FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM public.chat_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
);

DROP POLICY IF EXISTS "messages_insert_own" ON public.chat_messages;
CREATE POLICY "messages_insert_own" ON public.chat_messages FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM public.chat_sessions s WHERE s.id = session_id AND s.user_id = auth.uid())
);

-- ============ hybrid search function ============
-- Runs as invoker; RLS on chunks/documents applies.
CREATE OR REPLACE FUNCTION public.hybrid_search(
  p_query text,
  p_embedding vector(384),
  p_access_levels text[] DEFAULT ARRAY['public','internal']::text[],
  p_department text DEFAULT 'general',
  p_match_count int DEFAULT 6
)
RETURNS TABLE (
  chunk_id uuid,
  document_id uuid,
  document_title text,
  file_name text,
  chunk_index int,
  page_number int,
  content text,
  semantic_score numeric,
  keyword_score numeric,
  combined_score numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH keyword AS (
    SELECT c.id,
      ts_rank(to_tsvector('english', c.content), plainto_tsquery('english', p_query)) AS k_rank
    FROM public.document_chunks c
    WHERE c.content % p_query
       OR to_tsvector('english', c.content) @@ plainto_tsquery('english', p_query)
  ),
  semantic AS (
    SELECT c.id,
      1 - (c.embedding <=> p_embedding) AS s_rank
    FROM public.document_chunks c
    ORDER BY c.embedding <=> p_embedding
    LIMIT 50
  )
  SELECT ch.id, ch.document_id, d.title, d.file_name, ch.chunk_index, ch.page_number, ch.content,
    ROUND(s.s_rank::numeric, 4),
    ROUND(COALESCE(k.k_rank, 0)::numeric, 4),
    ROUND((0.6 * COALESCE(s.s_rank, 0) + 0.4 * COALESCE(k.k_rank, 0) * 4)::numeric, 4) AS score
  FROM public.document_chunks ch
  JOIN public.documents d ON d.id = ch.document_id
  JOIN semantic s ON s.id = ch.id
  LEFT JOIN keyword k ON k.id = ch.id
  WHERE d.access_level = ANY(p_access_levels)
    AND (d.department_scope = 'general' OR d.department_scope = p_department)
  ORDER BY score DESC
  LIMIT p_match_count;
$$;

REVOKE EXECUTE ON FUNCTION public.hybrid_search(text, vector(384), text[], text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hybrid_search(text, vector(384), text[], text, int) TO authenticated;