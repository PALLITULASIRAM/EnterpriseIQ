import { supabase } from './supabase';
import { embed } from './embeddings';
import { estimateConfidence, evidenceFor } from './confidence';
import type {
  AgentResponse,
  AgentRunOptions,
  AgentStep,
  AgentTiming,
  Citation,
  Contradiction,
  ProposedTicket,
  SearchResult,
} from './types';

const AGENT_NAMES = {
  router: 'Router',
  retrieval: 'RetrievalAgent',
  qa: 'QAAgent',
  sql: 'SQLAgent',
  verifier: 'SourceVerifierAgent',
  contradiction: 'ContradictionAgent',
  ticket: 'TicketAgent',
  summarize: 'SummarizeAgent',
  compare: 'CompareAgent',
  calc: 'CalcAgent',
} as const;

type AgentName = (typeof AGENT_NAMES)[keyof typeof AGENT_NAMES];

export type AgentStreamEvent =
  | { type: 'step'; step: AgentStep }
  | { type: 'delta'; text: string };

type StepEmitter = (step: AgentStep) => void;

const STREAM_DELAY_MS = 14;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Emit answer text token-by-token for real-time rendering. */
async function streamAnswer(text: string, onEvent: (e: AgentStreamEvent) => void) {
  const tokens = text.match(/\S+\s*|\s+/g) ?? [text];
  let acc = '';
  for (const token of tokens) {
    acc += token;
    onEvent({ type: 'delta', text: acc });
    await sleep(STREAM_DELAY_MS);
  }
}

// ---------- access control ----------

function accessLevelsFor(role: string): string[] {
  if (role === 'admin') return ['public', 'internal', 'confidential', 'restricted'];
  if (role === 'manager') return ['public', 'internal', 'confidential'];
  return ['public', 'internal'];
}

function isDepartmentScoped(profile: { role: string; department: string }): boolean {
  return profile.role !== 'admin';
}

// ---------- routing (LangGraph-style plan) ----------

type Intent = 'document_qa' | 'data_query' | 'ticket_request' | 'general' | 'summarize' | 'compare';

interface RoutePlan {
  intent: Intent;
  useRetrieval: boolean;
  useVerification: boolean;
}

function route(question: string, hasTicketDraft: boolean): RoutePlan {
  const q = question.toLowerCase();
  const plan: RoutePlan = { intent: 'document_qa', useRetrieval: true, useVerification: true };

  if (hasTicketDraft) {
    plan.intent = 'ticket_request';
    plan.useRetrieval = false;
    plan.useVerification = false;
    return plan;
  }

  const dataSignals = [
    'how many', 'count', 'total', 'average', 'sum of', 'list all',
    'metric', 'kpi', 'revenue', 'expenses', 'headcount',
  ];
  const ticketSignals = ['create a ticket', 'open a ticket', 'raise a ticket', 'file a ticket', 'support ticket', 'ticket for'];
  const smallTalk = ['hi', 'hello', 'hey', 'thanks', 'thank you'];
  const summarizeSignals = ['summarize', 'summarise', 'summary of', 'give me an overview', 'tl;dr', 'key points of'];
  const compareSignals = ['compare', 'difference between', 'versus', ' vs ', 'similarities between'];

  if (ticketSignals.some((s) => q.includes(s))) {
    plan.intent = 'ticket_request';
    plan.useRetrieval = false;
    plan.useVerification = false;
  } else if (compareSignals.some((s) => q.includes(s))) {
    plan.intent = 'compare';
  } else if (summarizeSignals.some((s) => q.includes(s))) {
    plan.intent = 'summarize';
  } else if (dataSignals.some((s) => q.includes(s))) {
    plan.intent = 'data_query';
    plan.useVerification = true;
  } else if (smallTalk.some((s) => q === s || q === s + '!' || q === s + '.')) {
    plan.intent = 'general';
    plan.useRetrieval = false;
    plan.useVerification = false;
  }

  return plan;
}

// ---------- follow-up question rewriting ----------

const FOLLOW_UP_PATTERNS = /^(and |also |what about |how about |why |tell me more|more detail|that|this|it |they |those |these )/i;
const PRONOUNS = /\b(it|its|they|their|them|that|this|those|these|he|she|his|her|the document|the report|the file)\b/gi;

/**
 * Resolves follow-up questions like "what about page 2?" or "why is that the case?"
 * by carrying conversation context into the search query.
 */
function rewriteFollowUp(
  question: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  emit: StepEmitter,
): string {
  const isFollowUp = FOLLOW_UP_PATTERNS.test(question) || PRONOUNS.test(question);
  const recentTopics = history
    .filter((m) => m.role === 'user')
    .slice(-2)
    .map((m) => m.content)
    .join(' ');

  if (!isFollowUp || !recentTopics) return question;

  emit({ agent: AGENT_NAMES.router, action: 'Detected follow-up question — merging prior conversation context' });
  // Blend prior topic terms with the new question so retrieval stays anchored to the topic.
  const priorTerms = [...new Set((recentTopics.toLowerCase().match(/[a-z0-9]{4,}/g) || []))].slice(-8).join(' ');
  return `${question} ${priorTerms}`;
}

// ---------- retrieval agent (hybrid search + rerank) ----------

async function retrievalAgent(
  question: string,
  profile: AgentRunOptions['profile'],
  emit: StepEmitter,
): Promise<SearchResult[]> {
  emit({ agent: AGENT_NAMES.retrieval, action: 'Running hybrid semantic + keyword search' });

  const queryVector = embed(question).toString();

  const { data, error } = await supabase.rpc('hybrid_search', {
    p_query: question,
    p_embedding: queryVector,
    p_access_levels: accessLevelsFor(profile.role),
    p_department: profile.department,
    p_match_count: 12,
  });

  if (error) {
    emit({ agent: AGENT_NAMES.retrieval, action: 'Search failed', detail: error.message });
    return [];
  }

  const results: SearchResult[] = (data || []).map((row: Record<string, unknown>) => ({
    chunkId: String(row.chunk_id),
    documentId: String(row.document_id),
    documentTitle: String(row.document_title ?? ''),
    fileName: String(row.file_name ?? ''),
    chunkIndex: Number(row.chunk_index ?? 0),
    pageNumber: Number(row.page_number ?? 1),
    content: String(row.content ?? ''),
    semanticScore: Number(row.semantic_score ?? 0),
    keywordScore: Number(row.keyword_score ?? 0),
    combinedScore: Number(row.combined_score ?? 0),
  }));

  emit({
    agent: AGENT_NAMES.retrieval,
    action: `Retrieved ${results.length} candidate passages`,
  });

  return rerank(question, results);
}

/** Cross-encoder-style rerank: term-overlap relevance blended with retrieval score. */
function rerank(question: string, results: SearchResult[]): SearchResult[] {
  const qTerms = new Set(question.toLowerCase().match(/[a-z0-9]+/g) || []);

  const scored = results.map((r) => {
    const rTerms = r.content.toLowerCase().match(/[a-z0-9]+/g) || [];
    const overlap = rTerms.filter((t) => qTerms.has(t)).length;
    const lexical = rTerms.length ? overlap / Math.sqrt(rTerms.length) : 0;
    return { r, rerankScore: 0.55 * r.combinedScore + 0.45 * lexical };
  });

  return scored
    .sort((a, b) => b.rerankScore - a.rerankScore)
    .slice(0, 5)
    .map((s) => s.r);
}

// ---------- QA agent (extractive synthesis with citations) ----------

function qaAgent(question: string, results: SearchResult[]): { answer: string; citations: Citation[] } {
  if (!results.length) {
    return {
      answer:
        'I could not find relevant information in the documents you have access to. Try uploading related documents, or rephrase your question.',
      citations: [],
    };
  }

  const citations: Citation[] = results.map((r) => ({
    documentId: r.documentId,
    title: r.documentTitle,
    fileName: r.fileName,
    chunkIndex: r.chunkIndex,
    pageNumber: r.pageNumber,
    snippet: r.content.slice(0, 260),
    score: Number(r.combinedScore.toFixed(3)),
    chunkContent: r.content,
    evidence: evidenceFor(r.content, question),
  }));

  const topSentences: string[] = [];
  for (const r of results) {
    const sentences = r.content.match(/[^.!?]+[.!?]+/g) || [r.content];
    for (const sentence of sentences) {
      const overlap = (sentence.toLowerCase().match(/[a-z0-9]+/g) || [])
        .filter((t) => question.toLowerCase().includes(t)).length;
      if (overlap >= 2) topSentences.push(sentence.trim());
      if (topSentences.length >= 6) break;
    }
    if (topSentences.length >= 6) break;
  }

  const parts: string[] = [];
  if (topSentences.length) {
    parts.push('Based on your documents:');
    parts.push('');
    topSentences.forEach((s, i) => parts.push(`${i + 1}. ${s} [${i + 1}]`));
    parts.push('');
    parts.push('Sources are listed below with page numbers.');
  } else {
    parts.push('Here is the most relevant passage I found:');
    parts.push('');
    parts.push(`${results[0].content.slice(0, 500)} [1]`);
  }

  return { answer: parts.join('\n'), citations };
}

// ---------- SQL agent (structured metrics from ingested tabular docs) ----------

interface MetricRow {
  label: string;
  value: number;
  documentTitle: string;
}

async function sqlAgent(
  question: string,
  profile: AgentRunOptions['profile'],
  emit: StepEmitter,
): Promise<{ summary: string; rows: MetricRow[] } | null> {
  const numbersInQuestion = question.match(/\b(total|sum|count|average|avg|revenue|expenses|headcount|metric)\b/i);
  if (!numbersInQuestion) return null;

  emit({ agent: AGENT_NAMES.sql, action: 'Parsing structured metrics from ingested tables' });

  const { data: docs, error } = await supabase
    .from('documents')
    .select('id, title, content, access_level, department_scope')
    .like('content', '%[Sheet:%');

  if (error || !docs?.length) {
    emit({ agent: AGENT_NAMES.sql, action: 'No structured tabular documents found' });
    return null;
  }

  const visible = docs.filter((d: { access_level: string; department_scope: string }) => {
    const levels = accessLevelsFor(profile.role);
    const levelOk = levels.includes(d.access_level);
    const deptOk = !isDepartmentScoped(profile) || d.department_scope === 'general' || d.department_scope === profile.department;
    return levelOk && deptOk;
  });

  // Parse sheet CSVs into label -> sum aggregation
  const aggregated = new Map<string, number>();
  const docTitleByLabel = new Map<string, string>();

  for (const doc of visible) {
    const sheetMatch = doc.content.match(/\[Sheet: ([^\]]+)\]\n([\s\S]*)/);
    if (!sheetMatch) continue;
    const lines = sheetMatch[2].trim().split('\n');
    if (lines.length < 2) continue;

    const header = lines[0].split(',');
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(',');
      const label = cells[0]?.trim();
      for (let c = 1; c < cells.length; c++) {
        const num = Number(cells[c]?.replace(/[^0-9.-]/g, ''));
        if (label && Number.isFinite(num) && cells[c]) {
          const key = `${header[c] ?? 'value'} — ${label}`;
          aggregated.set(key, (aggregated.get(key) || 0) + num);
          docTitleByLabel.set(key, doc.title);
        }
      }
    }
  }

  const qLower = question.toLowerCase();
  const relevant = [...aggregated.entries()]
    .filter(([key]) => qLower.split(/\s+/).some((w) => w.length > 2 && key.toLowerCase().includes(w)))
    .slice(0, 8)
    .map(([key, value]) => ({
      label: key,
      value,
      documentTitle: docTitleByLabel.get(key) || '',
    }));

  if (!relevant.length) {
    emit({ agent: AGENT_NAMES.sql, action: 'No matching metrics found' });
    return null;
  }

  emit({ agent: AGENT_NAMES.sql, action: `Aggregated ${relevant.length} metric rows` });

  const summary = relevant
    .map((r) => `- ${r.label}: ${r.value.toLocaleString()} (from "${r.documentTitle}")`)
    .join('\n');

  return { summary: `Structured metrics I computed from your ingested spreadsheets:\n\n${summary}`, rows: relevant };
}

// ---------- summarization agent ----------

function summarizeAgent(results: SearchResult[], emit: StepEmitter): { answer: string; citations: Citation[] } {
  if (!results.length) {
    return {
      answer: 'I could not find enough content to summarize. Try uploading the document or asking about a different topic.',
      citations: [],
    };
  }

  emit({ agent: AGENT_NAMES.summarize, action: `Condensing ${results.length} passages into a summary` });

  const citations: Citation[] = results.slice(0, 5).map((r) => ({
    documentId: r.documentId,
    title: r.documentTitle,
    fileName: r.fileName,
    chunkIndex: r.chunkIndex,
    pageNumber: r.pageNumber,
    snippet: r.content.slice(0, 260),
    score: Number(r.combinedScore.toFixed(3)),
  }));

  // Extractive summary: leading sentences of the strongest passages, one bullet each.
  const bullets = results.slice(0, 5).map((r, i) => {
    const first = (r.content.match(/[^.!?]+[.!?]+/g) || [r.content])[0].trim();
    return `- ${first.length > 220 ? first.slice(0, 217) + '…' : first} [${i + 1}]`;
  });

  const docNames = [...new Set(results.map((r) => r.documentTitle))];
  const answer = [
    `Here is a summary drawn from ${results.length} relevant passages across ${docNames.length} document${docNames.length === 1 ? '' : 's'} (${docNames.slice(0, 3).join(', ')}${docNames.length > 3 ? ', …' : ''}):`,
    '',
    ...bullets,
  ].join('\n');

  return { answer, citations };
}

// ---------- comparison agent ----------

function compareAgent(question: string, results: SearchResult[], emit: StepEmitter): { answer: string; citations: Citation[] } | null {
  // Need passages from at least two distinct documents to compare
  const byDoc = new Map<string, SearchResult[]>();
  for (const r of results) {
    const list = byDoc.get(r.documentId) || [];
    list.push(r);
    byDoc.set(r.documentId, list);
  }

  if (byDoc.size < 2) {
    emit({ agent: AGENT_NAMES.compare, action: 'Retrieved content spans only one document — falling back to Q&A' });
    return null;
  }

  emit({ agent: AGENT_NAMES.compare, action: `Comparing findings across ${byDoc.size} documents` });

  const citations: Citation[] = results.slice(0, 6).map((r) => ({
    documentId: r.documentId,
    title: r.documentTitle,
    fileName: r.fileName,
    chunkIndex: r.chunkIndex,
    pageNumber: r.pageNumber,
    snippet: r.content.slice(0, 260),
    score: Number(r.combinedScore.toFixed(3)),
  }));

  const topic = question.replace(/compare|difference between|versus|vs|similarities between/gi, '').trim() || 'the requested topic';
  const parts: string[] = [`Comparison of ${topic} across documents:`, ''];
  let citIdx = 1;
  for (const [, docResults] of byDoc) {
    const first = docResults[0];
    const keySentence = (first.content.match(/[^.!?]+[.!?]+/g) || [first.content])[0].trim();
    parts.push(`- "${first.documentTitle}" (p.${first.pageNumber}): ${keySentence.slice(0, 240)} [${citIdx++}]`);
  }
  parts.push('');
  parts.push('Each point is cited to the exact document and page so you can verify the differences.');

  return { answer: parts.join('\n'), citations };
}

// ---------- calculation agent (arithmetic over numbers found in documents) ----------

function calcAgent(question: string, results: SearchResult[], emit: StepEmitter): string | null {
  const wantsMath = /\b(how much|total|sum|add|added|combined|difference|minus|subtract|multiply|times|divide|average|mean|percent more|percent less|increase|decrease)\b/i.test(question);
  if (!wantsMath || results.length < 2) return null;

  emit({ agent: AGENT_NAMES.calc, action: 'Extracting figures from sources to compute the answer' });

  const numbers: { value: number; src: string }[] = [];
  for (const r of results) {
    const matches = r.content.match(/-?\d[\d,]*(?:\.\d+)?/g) || [];
    for (const m of matches) {
      const v = Number(m.replace(/,/g, ''));
      if (Number.isFinite(v)) numbers.push({ value: v, src: `${r.documentTitle} (p.${r.pageNumber})` });
    }
  }

  if (numbers.length < 2) return null;

  const q = question.toLowerCase();
  const isAverage = /\b(average|mean)\b/.test(q);
  const isDifference = /\b(difference|minus|subtract|decrease)\b/.test(q);
  const values = numbers.slice(0, 20);
  const total = values.reduce((s, n) => s + n.value, 0);
  let result: number;
  let label: string;

  if (isAverage) {
    result = total / values.length;
    label = `Average of ${values.length} figures`;
  } else if (isDifference) {
    result = values[0].value - values[1].value;
    label = `Difference between the two largest sources`;
  } else {
    result = total;
    label = `Sum of ${values.length} figures`;
  }

  const formatted = Number.isInteger(result) ? result.toLocaleString() : result.toFixed(2);
  const sourcesUsed = [...new Set(values.map((n) => n.src))].slice(0, 4).join(', ');

  emit({ agent: AGENT_NAMES.calc, action: `Computed ${label.toLowerCase()}: ${formatted}` });

  return `Calculation: ${label} = ${formatted}.\nFigures drawn from: ${sourcesUsed}. This is a direct computation from the retrieved document values — see the cited sources below.`;
}

// ---------- verification agent ----------

function verifierAgent(
  answer: string,
  citations: Citation[],
  emit: StepEmitter,
): { confidence: number | null; notes: string[] } {
  if (!citations.length) return { confidence: null, notes: [] };

  emit({ agent: AGENT_NAMES.verifier, action: 'Cross-checking answer against cited sources' });

  // Confidence: retrieval similarity + evidence coverage + answer/source consistency,
  // computed by the shared estimator so UI and pipeline always agree.
  const breakdown = estimateConfidence(answer, citations);
  const confidence = breakdown ? breakdown.confidence : null;

  if (confidence === null) {
    return { confidence: null, notes: [] };
  }

  emit({
    agent: AGENT_NAMES.verifier,
    action: `Confidence estimated at ${(confidence * 100).toFixed(0)}%`,
  });

  return {
    confidence: Number(confidence.toFixed(2)),
    notes: confidence < 0.35 ? ['Low confidence — verify with the source documents.'] : [],
  };
}

// ---------- contradiction agent ----------

function contradictionAgent(citations: Citation[], emit: StepEmitter): Contradiction[] {
  if (citations.length < 2) return [];

  emit({ agent: AGENT_NAMES.contradiction, action: 'Scanning sources for conflicting statements' });

  const contradictions: Contradiction[] = [];
  const numberPattern = /(\d[\d,.]*)\s*(%|percent|dollars|usd|eur|units|users|employees|customers)?/gi;

  const numericClaims = citations.map((c) => ({
    citation: c,
    numbers: (c.snippet.match(numberPattern) || []).map((s) => s.toLowerCase()),
  }));

  for (let i = 0; i < numericClaims.length; i++) {
    for (let j = i + 1; j < numericClaims.length; j++) {
      const a = numericClaims[i];
      const b = numericClaims[j];
      const shared = a.numbers.filter((n) => b.numbers.includes(n));
      // Same documents would not be contradictions; look for differing key figures on similar topics
      const differing = a.numbers.filter((n) => n && !b.numbers.includes(n) && b.numbers.some((m) => m && m[0] === n[0]));
      if (a.citation.documentId !== b.citation.documentId && differing.length) {
        contradictions.push({
          description: `Sources report different figures for a similar metric: "${differing.join('", "')}" appears in "${a.citation.title}" (p.${a.citation.pageNumber}) but not in "${b.citation.title}" (p.${b.citation.pageNumber}).`,
          sources: [a.citation.title, b.citation.title],
        });
        break;
      }
      if (shared.length && a.citation.documentId !== b.citation.documentId) {
        // agreement — no contradiction
      }
    }
    if (contradictions.length >= 2) break;
  }

  if (contradictions.length) {
    emit({ agent: AGENT_NAMES.contradiction, action: `Flagged ${contradictions.length} potential conflict(s)` });
  }

  return contradictions;
}

// ---------- ticket agent ----------

function ticketAgent(question: string, emit: StepEmitter): ProposedTicket | null {
  const q = question.toLowerCase();
  const isTicket = ['create a ticket', 'open a ticket', 'raise a ticket', 'file a ticket', 'support ticket', 'ticket for'].some((s) => q.includes(s));
  if (!isTicket) return null;

  emit({ agent: AGENT_NAMES.ticket, action: 'Drafting support ticket for your approval' });

  const priority: ProposedTicket['priority'] = q.includes('urgent') || q.includes('asap') || q.includes('critical')
    ? 'urgent'
    : q.includes('high') ? 'high'
    : q.includes('low') ? 'low'
    : 'medium';

  const category = q.includes('it') || q.includes('software') || q.includes('access')
    ? 'it'
    : q.includes('hr') || q.includes('benefit') ? 'hr'
    : q.includes('finance') || q.includes('expense') ? 'finance'
    : 'general';

  return {
    title: question.replace(/^(please\s+)?(create|open|raise|file)\s+(a\s+)?(support\s+)?ticket\s+(for|to|about)\s*/i, '').slice(0, 120) || 'Support request from AI chat',
    description: `Drafted by TicketAgent from the request: "${question}". Review, edit, and approve before it is submitted.`,
    priority,
    category,
  };
}

// ---------- orchestrator (LangGraph-style streaming flow) ----------

export interface AgentRunResult {
  answer: string;
  citations: Citation[];
  agentsUsed: string[];
  confidence: number | null;
  contradictions: Contradiction[];
  proposedTicket: ProposedTicket | null;
  steps: AgentStep[];
  durationMs: number;
  agentTimings: AgentTiming[];
}

function finalizeRun(events: AgentStreamEvent[], durationMs: number) {
  const steps = events
    .filter((e) => e.type === 'step')
    .map((e) => (e as { step: AgentStep }).step);
  const perAgent = new Map<string, number>();
  for (const s of steps) perAgent.set(s.agent, (perAgent.get(s.agent) ?? 0) + (s.ms ?? 0));
  return {
    steps,
    agentTimings: [...perAgent].map(([agent, ms]) => ({ agent, ms })),
    durationMs,
  };
}

type StreamSink = (event: AgentStreamEvent) => void;

export async function runAgentPipeline(
  question: string,
  history: { role: 'user' | 'assistant'; content: string }[],
  options: AgentRunOptions,
  onEvent?: StreamSink,
): Promise<AgentRunResult> {
  const runStart = performance.now();
  let lastStepAt = performance.now();
  const events: AgentStreamEvent[] = [];
  const emitStep: StepEmitter = (step) => {
    const now = performance.now();
    step.ms = Math.round(now - lastStepAt);
    lastStepAt = now;
    const event: AgentStreamEvent = { type: 'step', step };
    events.push(event);
    onEvent?.(event);
  };
  const emitDelta = (text: string) => {
    const event: AgentStreamEvent = { type: 'delta', text };
    events.push(event);
    onEvent?.(event);
  };

  // follow-up rewriting: merge context from prior turns before anything else
  const effectiveQuestion = rewriteFollowUp(question, history, emitStep);
  const plan = route(effectiveQuestion, Boolean(options.ticketDraft));

  emitStep({
    agent: AGENT_NAMES.router,
    action: `Classified request as "${plan.intent}" and planned the agent graph`,
  });

  if (plan.intent === 'general') {
    const answer = 'Hello! Ask me anything about your company documents — I can search them, compute metrics from spreadsheets, verify sources, and open approved support tickets.';
    await streamAnswer(answer, (e) => emitDelta(e.type === 'delta' ? e.text : ''));
    return {
      answer,
      citations: [],
      agentsUsed: [AGENT_NAMES.router],
      confidence: null,
      contradictions: [],
      proposedTicket: null,
      ...finalizeRun(events, Math.round(performance.now() - runStart)),
    };
  }

  if (plan.intent === 'ticket_request') {
    const draft = options.ticketDraft ?? ticketAgent(question, emitStep);
    const answer = draft
      ? 'I have drafted the support ticket below. Please review the details, edit if needed, and click Approve to submit it — nothing is created until you confirm.'
      : 'I could not determine the ticket details. Please describe what the ticket should cover.';
    await streamAnswer(answer, (e) => emitDelta(e.type === 'delta' ? e.text : ''));
    return {
      answer,
      citations: [],
      agentsUsed: [AGENT_NAMES.router, AGENT_NAMES.ticket],
      confidence: null,
      contradictions: [],
      proposedTicket: draft,
      ...finalizeRun(events, Math.round(performance.now() - runStart)),
    };
  }

  // retrieval branch
  const results = plan.useRetrieval ? await retrievalAgent(effectiveQuestion, options.profile, emitStep) : [];

  // summarize branch
  if (plan.intent === 'summarize' && results.length) {
    const { answer: sumAnswer, citations: sumCitations } = summarizeAgent(results, emitStep);
    await streamAnswer(sumAnswer, (e) => emitDelta(e.type === 'delta' ? e.text : ''));
    const verificationSum = verifierAgent(sumAnswer, sumCitations, emitStep);
    return {
      answer: sumAnswer,
      citations: sumCitations,
      agentsUsed: [AGENT_NAMES.router, AGENT_NAMES.retrieval, AGENT_NAMES.summarize, AGENT_NAMES.verifier],
      confidence: verificationSum.confidence,
      contradictions: [],
      proposedTicket: null,
      ...finalizeRun(events, Math.round(performance.now() - runStart)),
    };
  }

  // compare branch
  if (plan.intent === 'compare' && results.length) {
    const comparison = compareAgent(effectiveQuestion, results, emitStep);
    if (comparison) {
      await streamAnswer(comparison.answer, (e) => emitDelta(e.type === 'delta' ? e.text : ''));
      const verificationCmp = verifierAgent(comparison.answer, comparison.citations, emitStep);
      return {
        answer: comparison.answer,
        citations: comparison.citations,
        agentsUsed: [AGENT_NAMES.router, AGENT_NAMES.retrieval, AGENT_NAMES.compare, AGENT_NAMES.verifier],
        confidence: verificationCmp.confidence,
        contradictions: contradictionAgent(comparison.citations, emitStep),
        proposedTicket: null,
        ...finalizeRun(events, Math.round(performance.now() - runStart)),
      };
    }
    // fall through to document_qa if comparison is not possible
  }

  const { answer: baseAnswer, citations } = qaAgent(effectiveQuestion, results);

  let finalAnswer = baseAnswer;
  const agentsUsed: string[] = [AGENT_NAMES.router, AGENT_NAMES.retrieval, AGENT_NAMES.qa];

  // calculation branch — computation over figures found in retrieved documents
  const calcResult = calcAgent(effectiveQuestion, results, emitStep);
  if (calcResult) {
    finalAnswer = `${calcResult}\n\n${baseAnswer}`;
    agentsUsed.push(AGENT_NAMES.calc);
  }

  // sql branch
  const sqlResult = await sqlAgent(question, options.profile, emitStep);
  if (sqlResult) {
    finalAnswer = `${sqlResult.summary}\n\n${baseAnswer}`;
    agentsUsed.push(AGENT_NAMES.sql);
  }

  // verification branch
  const verification = verifierAgent(finalAnswer, citations, emitStep);
  agentsUsed.push(AGENT_NAMES.verifier);

  // grounding guard: refuse to answer when the sources are too weak to support a claim
  if (citations.length === 0 || (verification.confidence !== null && verification.confidence < 0.2)) {
    const refusal = citations.length === 0
      ? 'I could not find information answering this in the documents you have access to, so I will not guess. Try uploading the relevant document, rephrasing the question, or asking about a different topic.'
      : 'The sources I found do not contain a clear answer to this question, and I will not make one up. You can try rephrasing, or check the low-confidence sources below yourself.';
    await streamAnswer(refusal, (e) => emitDelta(e.type === 'delta' ? e.text : ''));
    return {
      answer: refusal,
      citations,
      agentsUsed,
      confidence: verification.confidence,
      contradictions: [],
      proposedTicket: null,
      ...finalizeRun(events, Math.round(performance.now() - runStart)),
    };
  }

  // contradiction branch
  const contradictions = contradictionAgent(citations, emitStep);
  if (contradictions.length) agentsUsed.push(AGENT_NAMES.contradiction);

  if (verification.notes.length) {
    finalAnswer = `${finalAnswer}\n\nNote: ${verification.notes.join(' ')}`;
  }

  // stream the composed answer token-by-token
  await streamAnswer(finalAnswer, (e) => emitDelta(e.type === 'delta' ? e.text : ''));

  return {
    answer: finalAnswer,
    citations,
    agentsUsed,
    confidence: verification.confidence,
    contradictions,
    proposedTicket: null,
    ...finalizeRun(events, Math.round(performance.now() - runStart)),
  };
}
