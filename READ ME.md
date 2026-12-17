# TrustIQ AI

**Secure and Verifiable Enterprise AI Assistant**

TrustIQ AI turns an organization's documents and operational data into a secure, conversational knowledge system. Employees ask questions in plain language; a pipeline of specialized AI agents retrieves the relevant sources, answers with verifiable citations, scores its own confidence, flags conflicting information, and routes sensitive actions to a human for approval.

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20pgvector-3ECF8E?logo=supabase&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-LangGraph-009688?logo=fastapi&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

---

## Why TrustIQ

Enterprise knowledge is scattered across PDFs, spreadsheets and reports, and generic chatbots answer confidently without proving where the answer came from. TrustIQ is built around three principles:

- **Grounded answers only.** Responses are extractive and cite document, page and match strength. If no relevant source exists, the assistant declines instead of guessing.
- **Access-aware by design.** What a user can retrieve depends on their role and department.
- **Humans stay in control.** Agents may draft actions such as support tickets, but a manager or admin must approve them.

---

## Key Features

| Area | Capabilities |
|---|---|
| **Multi-agent assistant** | Router, Retrieval, QA, SQL, Summarize, Compare, Calc, Source Verifier, Contradiction and Ticket agents, with a live per-agent pipeline view while answers stream |
| **Hybrid RAG** | Semantic vector search (pgvector) combined with keyword and trigram search, followed by re-ranking |
| **Explainable trust layer** | Citations with page numbers and match strength; an estimated confidence score (High / Medium / Low) that expands into a three-factor breakdown; automatic detection of conflicting figures across sources |
| **Evidence and source preview** | Each citation expands to show the exact supporting sentences, highlighted inside the full source passage, with a one-click document preview panel |
| **Document ingestion** | Drag-and-drop upload for PDF, DOCX, XLSX, CSV and TXT with page-aware, overlapping chunking and per-document access levels |
| **SQL Intelligence** | Natural-language questions over tabular data and metrics, restricted to read-only queries |
| **Human-in-the-loop** | Tickets are drafted by an agent with `pending_approval` status; only managers and admins can approve or reject |
| **Analytics** | KPI cards, latency and success breakdowns, token and cost estimates, activity feed and CSV export |
| **Notifications** | Role-scoped alerts for ticket decisions, new documents and team changes |
| **Voice input** | Hands-free dictation in the chat composer via the native Web Speech API, with graceful fallback |
| **Admin tools** | User management, role assignment and profile settings |

---

## Architecture

The repository contains two deliverables built on the same domain model.

1. **Live web application** (`src/`, `supabase/`): React + Vite + Tailwind frontend on Supabase (Postgres, pgvector, Auth, Row Level Security). The agent pipeline runs client-side and streams its progress to the UI.
2. **Reference backend** (`backend/`): a production-style FastAPI service with a LangGraph multi-agent graph, PostgreSQL + pgvector, JWT auth and Alembic migrations, runnable with Docker Compose.

### Agent pipeline

```mermaid
flowchart TD
    Q[User question] --> R[Router<br/>intent classification]
    R -->|knowledge| RET[Retrieval Agent<br/>hybrid search + rerank]
    R -->|data query| SQL[SQL Agent<br/>read-only metrics]
    R -->|ticket request| T[Ticket Agent<br/>draft ticket]
    RET --> QA[QA Agent<br/>grounded synthesis]
    SQL --> QA
    QA --> V[Source Verifier<br/>confidence scoring]
    V --> C[Contradiction Agent<br/>conflicting figures]
    C --> A[Answer + citations]
    T --> H{{Manager / Admin<br/>approval}}
```

### Retrieval

1. Documents are extracted, split into overlapping chunks and embedded (384 dimensions).
2. A query runs a vector similarity search and a full-text and trigram keyword search in parallel.
3. Scores are merged (weighted semantic and keyword), then re-ranked.
4. A grounding guard refuses to answer when no source meets the relevance threshold.

### Explainable confidence

Every answer carries an estimated confidence score, computed by a single shared module so the pipeline and the interface always agree:

| Factor | Weight | What it measures |
|---|:---:|---|
| Retrieval similarity | 40% | Mean hybrid-search score of the cited sources |
| Evidence coverage | 35% | Share of answer sentences grounded in a cited passage |
| Answer / source consistency | 25% | Lexical agreement between the answer and each citation |

Scores map to High (60% and above), Medium (35 to 59%) and Low bands. The score is a transparent proxy for source strength, labeled in the UI as an estimate and not a guarantee of correctness.

### Role-based access

| Role | Public | Internal | Confidential | Restricted |
|---|:---:|:---:|:---:|:---:|
| Employee | ✅ | ✅ | — | — |
| Manager | ✅ | ✅ | ✅ | — |
| Admin | ✅ | ✅ | ✅ | ✅ |

Row Level Security is enabled on every table. Document visibility is further filtered by department scope in the retrieval layer, and ticket approval is limited to managers and admins.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, lucide-react |
| **Document parsing (client)** | pdf.js, mammoth, SheetJS (xlsx) |
| **Data and auth** | Supabase (PostgreSQL, Auth, RLS), pgvector, pg_trgm |
| **Reference backend** | FastAPI, LangGraph, SQLAlchemy (async), Alembic, Pydantic Settings |
| **AI / RAG** | sentence-transformers (`all-MiniLM-L6-v2`), cross-encoder re-ranking, optional OpenAI or Anthropic LLM, offline extractive mode |
| **Security** | JWT, bcrypt, RBAC, Row Level Security |
| **DevOps and testing** | Docker, Docker Compose, pytest, ESLint, TypeScript strict checks |

---

## Getting Started

### Prerequisites

- Node.js 18+
- A Supabase project (for the web app)
- Docker and Docker Compose (for the optional backend)

### 1. Web application

```bash
npm install
```

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Apply the SQL files in `supabase/migrations/` to your Supabase project (core schema, message telemetry, token usage), then run:

```bash
npm run dev
```

Other scripts: `npm run build`, `npm run preview`, `npm run lint`, `npm run typecheck`.

### 2. Reference backend (optional)

```bash
cd backend
cp .env.example .env
docker compose up --build
# API docs: http://localhost:8000/docs
```

The first user to sign up with `ADMIN_EMAIL` is promoted to admin. Without an LLM key (`LLM_PROVIDER=none`), the backend runs fully offline using extractive answers.

Run the tests:

```bash
cd backend
pytest tests/
```

---

## API Overview (reference backend)

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/signup`, `/api/auth/login` | Registration and JWT login |
| GET | `/api/auth/me` | Current user profile |
| POST / GET / DELETE | `/api/documents` | Upload, list and remove documents (role-filtered) |
| POST | `/api/chat` | Question answering with citations and agent trace |
| POST | `/api/chat/stream` | Same, streamed over SSE (`agent_step`, `answer`, `done`) |
| POST / GET | `/api/tickets` | Create and list tickets |
| POST | `/api/tickets/{id}/decision` | Approve or reject (manager/admin) |
| GET | `/api/analytics` | Document, chunk and ticket statistics |
| GET | `/health` | Liveness and configuration summary |

Interactive documentation is available at `/docs` when the server is running.

---

## Project Structure

```
.
├── src/
│   ├── components/      # Chat, Documents, Agents, SQL, Approvals, Analytics, Users, Notifications, Settings
│   └── lib/             # Agent pipeline, confidence scoring, embeddings, extraction, auth, Supabase client, voice input
├── supabase/migrations/ # Schema, RLS policies, hybrid_search function, telemetry tables
└── backend/
    ├── app/
    │   ├── agents/      # LangGraph nodes: router, retrieval, qa, sql, verifier, contradiction, ticket
    │   ├── api/         # FastAPI routers: auth, documents, chat, tickets, analytics
    │   ├── services/    # Chunking, embeddings, extraction, LLM, hybrid search
    │   ├── models/      # SQLAlchemy models
    │   └── core/        # Config, security, logging
    ├── alembic/         # Database migrations
    └── tests/           # Chunking, RBAC and routing tests
```

---

## Roadmap

- Per-item read state and unread badge for notifications
- Full-document reader with page-level navigation (evidence highlighting and chunk preview already ship)
- Connect the web app to the FastAPI backend as the production data layer
- Neural embeddings (Hugging Face) in the web app in place of local hashed-TF vectors
- Real token accounting with a hosted LLM, plus per-agent and per-conversation cost breakdowns
- Higher-precision contradiction detection

---

## Author

**Palli Tulasiram**
[LinkedIn](https://linkedin.com/in/tulasi-ram-54029a24b) · [GitHub](https://github.com/PALLITULASIRAM)
