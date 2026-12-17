const DIM = 384;
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have', 'he', 'her', 'his',
  'how', 'i', 'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'were',
  'what', 'when', 'where', 'which', 'who', 'will', 'with', 'you', 'your', 'we', 'our', 'us', 'their',
  'them', 'they', 'there', 'can', 'could', 'should', 'would', 'do', 'does', 'did', 'not', 'but', 'if',
]);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function hash(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministic hashed-TF embedding (dim 384).
 * Captures bag-of-words semantics so semantically similar term mixes land close together.
 * No network calls — works fully offline.
 */
export function embed(text: string): number[] {
  const vec = new Array(DIM).fill(0);
  const tokens = tokenize(text);
  if (!tokens.length) return vec;

  const counts = new Map<string, number>();
  for (const tok of tokens) counts.set(tok, (counts.get(tok) || 0) + 1);

  for (const [tok, count] of counts) {
    const tf = 1 + Math.log(count);
    const h = hash(tok);
    const idx = h % DIM;
    const sign = (hash(tok + '#s') & 1) === 0 ? 1 : -1;
    vec[idx] += sign * tf;
    // second projection for better separation
    const idx2 = hash(tok + '#2') % DIM;
    vec[idx2] += tf * 0.5;
  }

  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
  return norm > 0 ? vec.map((v) => v / norm) : vec;
}

export interface Chunk {
  index: number;
  content: string;
  pageNumber: number;
}

const CHUNK_SIZE = 900;
const OVERLAP = 150;

/** Split page text into overlapping sentence-aware chunks. */
export function chunkPages(pages: { pageNumber: number; text: string }[]): Chunk[] {
  const chunks: Chunk[] = [];
  let index = 0;

  for (const page of pages) {
    const sentences = page.text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [page.text];
    let current = '';

    const flush = (pageNumber: number) => {
      const text = current.trim();
      if (text.length > 0) chunks.push({ index: index++, content: text, pageNumber });
      current = '';
    };

    for (const sentence of sentences) {
      if (current.length + sentence.length > CHUNK_SIZE && current) {
        flush(page.pageNumber);
        const tail = current.slice(-OVERLAP);
        const lastSpace = tail.lastIndexOf(' ');
        current = (lastSpace > 0 ? tail.slice(lastSpace + 1) : tail) + ' ' + sentence;
      } else {
        current += (current ? ' ' : '') + sentence;
      }
    }
    flush(page.pageNumber);
  }

  return chunks;
}
