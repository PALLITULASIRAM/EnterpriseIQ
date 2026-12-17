import type { Citation } from './types';

export interface ConfidenceBreakdown {
  retrieval: number;
  coverage: number;
  consistency: number;
  confidence: number;
  band: 'High' | 'Medium' | 'Low';
}

function terms(s: string): string[] {
  return s.toLowerCase().match(/[a-z0-9]+/g) || [];
}

/** Sentences inside a passage that directly relate to the question (the supporting evidence). */
export function evidenceFor(content: string, question: string): string[] {
  const q = question.toLowerCase();
  const qTerms = new Set(terms(question));
  const sentences = content.match(/[^.!?]+[.!?]+/g) || [content];
  const hits = sentences.filter((s) => {
    const overlap = terms(s).filter((t) => qTerms.has(t)).length;
    return overlap >= 2 || (qTerms.size <= 2 && overlap >= 1);
  });
  return (hits.length ? hits : sentences.slice(0, 1)).map((s) => s.trim());
}

function wordOverlap(a: string, b: string): number {
  const bTerms = new Set(terms(b));
  const aTerms = terms(a).filter((t) => t.length > 3);
  return aTerms.length ? aTerms.filter((t) => bTerms.has(t)).length / aTerms.length : 0;
}

/**
 * Estimated answer confidence — a proxy based on retrieval strength, evidence
 * coverage and answer/source consistency. This is NOT guaranteed accuracy.
 * Shared by the verification agent (pipeline) and the chat UI (history rows),
 * so the number is always computed the same way.
 */
export function estimateConfidence(answer: string, citations: Citation[]): ConfidenceBreakdown | null {
  if (!citations.length) return null;

  // 1. retrieval similarity: mean normalised hybrid-search score of cited sources
  const retrieval = citations.reduce((s, c) => s + c.score, 0) / citations.length;

  // 2. evidence coverage: share of substantive answer sentences grounded in a cited source
  const citedText = citations.map((c) => `${c.snippet} ${c.chunkContent ?? ''}`).join(' ').toLowerCase();
  const sentences = answer
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 25 && !/^\[\d+\]$/.test(s));
  const grounded = sentences.filter((s) => {
    const sTerms = terms(s).filter((t) => t.length > 3);
    return sTerms.length > 0 && sTerms.some((t) => citedText.includes(t));
  });
  const coverage = sentences.length ? grounded.length / sentences.length : 0;

  // 3. answer/source consistency: best per-citation lexical agreement with the answer
  const consistency = citations.reduce((s, c) => s + wordOverlap(answer, c.snippet), 0) / citations.length;

  const confidence = Math.min(0.99, Math.max(0.05, 0.4 * retrieval + 0.35 * coverage + 0.25 * consistency));
  const band: ConfidenceBreakdown['band'] = confidence >= 0.6 ? 'High' : confidence >= 0.35 ? 'Medium' : 'Low';

  return {
    retrieval: Math.min(1, retrieval),
    coverage,
    consistency,
    confidence: Number(confidence.toFixed(2)),
    band,
  };
}
