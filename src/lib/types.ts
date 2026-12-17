export type UserRole = 'employee' | 'manager' | 'admin';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department: string;
  account_status: 'active' | 'suspended';
  created_at: string;
}

export type AccessLevel = 'public' | 'internal' | 'confidential' | 'restricted';

export interface Document {
  id: string;
  title: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  content: string;
  page_count: number;
  access_level: AccessLevel;
  department_scope: string;
  uploaded_by: string;
  created_at: string;
}

export interface Citation {
  documentId: string;
  title: string;
  fileName: string;
  chunkIndex: number;
  pageNumber: number;
  snippet: string;
  score: number;
  /** full chunk text for the source preview (newer messages) */
  chunkContent?: string;
  /** exact sentences in the source that support the answer */
  evidence?: string[];
}

export interface Contradiction {
  description: string;
  sources: string[];
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending_approval' | 'open' | 'resolved' | 'rejected';
  category: string;
  requested_by: string;
  approved_by: string | null;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  agents_used: string[];
  confidence: number | null;
  contradictions: Contradiction[];
  duration_ms: number | null;
  status: 'success' | 'error';
  agent_timings: AgentTiming[];
  tokens_in: number | null;
  tokens_out: number | null;
  est_cost_usd: number | null;
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface SearchResult {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  chunkIndex: number;
  pageNumber: number;
  content: string;
  semanticScore: number;
  keywordScore: number;
  combinedScore: number;
}

export interface AgentStep {
  agent: string;
  action: string;
  detail?: string;
  ms?: number;
}

export interface AgentTiming {
  agent: string;
  ms: number;
}

export interface AgentResponse {
  answer: string;
  citations: Citation[];
  agentsUsed: string[];
  confidence: number | null;
  contradictions: Contradiction[];
  proposedTicket: ProposedTicket | null;
  steps: AgentStep[];
}

export interface ProposedTicket {
  title: string;
  description: string;
  priority: Ticket['priority'];
  category: string;
}

export interface AgentRunOptions {
  profile: Profile;
  ticketDraft?: ProposedTicket | null;
}

export type { SearchResult as HybridSearchResult };
