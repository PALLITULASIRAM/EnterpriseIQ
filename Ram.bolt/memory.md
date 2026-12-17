# Project memory

## Product intent & audience

- **SynaptIQ AI** (rebranded from EnterpriseIQ): Enterprise Agentic Intelligence Platform for employees.
- Core capabilities: multi-format document ingestion (PDF, DOCX, TXT, CSV, XLSX), Hybrid RAG (semantic + keyword + reranking), multi-agent chat with citations (doc + page + match strength), role-based access, human-in-the-loop ticket approvals, analytics.
- AI assistant is strictly extractive with a grounding guard (refuses without relevant sources); supports summarize, compare, extract, calculate, follow-ups.
- Voice dictation via native Web Speech API in the chat composer.
- Roles: employees (query), managers (approvals, confidential access), admins (full access).
- Dual deliverable: live Vite React + Supabase web app plus reference Python/FastAPI/LangGraph/pgvector/Docker backend under `backend/` (compiles, doesn't run here); dashboard reads live data from Supabase.

## Brand personality & voice

- Enterprise-professional, trustworthy, precise — "Enterprise Agentic Intelligence Platform" tagline; explanatory UI feedback (permission-denied guidance, listening hints, empty states).
- Identity assets: purple-gradient favicon; name applied across app, login/registration, loading screens, CSV exports, READMEs, and Python backend labels/config examples.

## Visual design & UX direction

- **Premium dark theme**: purple/blue/cyan/teal/green/orange/pink accents, gradients, glassmorphism, subtle shadows, rounded cards, hover/transition animations.
- **App shell**: top nav (global search routing a typed question into AI Assistant and auto-asking, notifications dropdown, profile menu) + sidebar (Overview, AI Assistant, Knowledge Base, Document Management, AI Agents, SQL Intelligence, Approvals, Analytics, Users, Settings), collapsing to a drawer on mobile.
- **Profile dropdown**: click-opened wide panel with gradient header (avatar initial, name, email, role badge) and grouped items — View/Edit Profile, My Account, Settings, Notifications, Security & Privacy (admins/managers only), Help & Support, Logout. Closes on outside click/Escape.
- **Notifications page** (new): real DB-derived alerts for the logged-in user — ticket decisions (approved/rejected/resolved) on requested tickets, newly available documents; managers/admins additionally see new team members and team profile updates. Grouped by day with timestamps, colour-coded icons per type, hover highlights, friendly empty state. Reached via profile dropdown "Notifications" and a "View all notifications" link in the bell panel.
- Overview: welcome header, 7/30/90-day/all-time filters, CSV download, five KPI cards, main + secondary analytics, activity feed, quick actions.
- Chat UX: streaming pipeline card with per-agent checklist, word-by-word typing, collapsible pipeline summary, citations; mic pulses red while listening, hidden if unsupported.
- Documents: drag-and-drop upload, processing view, per-doc access selector; Approvals queue; Analytics with latency bars, success splits, token/cost estimates; Users page with routing restored.
- Tailwind + lucide-react, `@/` alias; fully responsive; all dashboard data from real Supabase tables; charts show empty states until usage accumulates. Gotchas: no `require()` in Tailwind config; font `@import` first in CSS.

## Decisions, constraints & rationale

- Dashboard pulls live data directly from Postgres/Supabase rather than FastAPI — runtime executes web apps only; FastAPI stays reference code deployed via Docker Compose.
- Notifications built as a real-data page (no static text), scoped by role: managers see only their department's activity, matching platform RBAC.
- Grounding guard refuses on no/low-confidence sources; router merges prior-question context for follow-ups; dedicated summarization/comparison/calculation agents with provenance.
- Streaming: generator-based `runAgentPipeline` emits agent step events + chunked text, fully client-side.
- Telemetry: per-message/per-agent timings persisted; token/cost estimates via chars÷4 proxy at GPT-4o-mini-class rate, labeled as estimates.
- Embeddings: local 384-dim hashed TF-IDF, swappable for HF later; hybrid search via Postgres function + client-side reranking.
- RBAC enforced twice: DB rules + agent-level filtering; role-aware UI mirrors role logic.
- Voice input: native Web Speech API only — no packages, graceful degradation.
- Rebrand applied as pure relabeling — DB connections, auth, and features untouched.

## Open questions & assumptions

- Notifications v1 shipped; remaining: mark-as-read per item, unread badge count on bell, in-app delivery of new alerts while page is open.
- Profile-editing DB rules (secure update function, audit log, account-status field) may need re-applying — confirm if profile editing is blocked when testing.
- Dashboard charts/metrics and notifications compile but need real-usage validation; panels show empty states until activity occurs.
- Voice dictation unverified with real microphone; SpeechRecognition behavior varies by browser/network.
- Confirm whether FastAPI should become the live data layer once deployed (currently bypassed).
- Token-cost roadmap: configurable rate, per-agent breakdowns, per-conversation rollup, real counts with hosted LLM.
- Remaining roadmap: per-document reader view, promoted-admin tooling, contradiction-detection precision.
- Assumed Supabase acceptable as pgvector substitute; HF integration deferred. Verify schema state if DB issues arise.