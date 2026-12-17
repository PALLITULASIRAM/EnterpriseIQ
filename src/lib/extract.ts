import * as pdfjs from 'pdfjs-dist';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedDoc {
  text: string;
  pages: ExtractedPage[];
  pageCount: number;
}

function splitIntoPages(text: string, targetChars = 3000): ExtractedPage[] {
  const pages: ExtractedPage[] = [];
  let page = 1;
  let buffer = '';

  for (const paragraph of text.split(/\n{2,}/)) {
    buffer += (buffer ? '\n\n' : '') + paragraph.trim();
    if (buffer.length >= targetChars) {
      pages.push({ pageNumber: page++, text: buffer });
      buffer = '';
    }
  }
  if (buffer.trim()) pages.push({ pageNumber: page, text: buffer });
  return pages.length ? pages : [{ pageNumber: 1, text }];
}

export async function extractFromFile(file: File): Promise<ExtractedDoc> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.pdf')) return extractPdf(file);
  if (name.endsWith('.docx') || name.endsWith('.doc')) return extractDocx(file);
  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')) return extractSheet(file);
  if (file.type.startsWith('text/') || name.endsWith('.txt') || name.endsWith('.md')) {
    const text = await file.text();
    const pages = splitIntoPages(text);
    return { text, pages, pageCount: pages.length };
  }
  throw new Error(`Unsupported file type: ${file.name}. Supported: PDF, DOCX, TXT, CSV, XLSX.`);
}

async function extractPdf(file: File): Promise<ExtractedDoc> {
  const data = new Uint8Array(await file.arrayBuffer());
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const pdf = await pdfjs.getDocument({ data }).promise;
  const pages: ExtractedPage[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) pages.push({ pageNumber: i, text });
  }

  const text = pages.map((p) => p.text).join('\n\n');
  return { text, pages, pageCount: pdf.numPages };
}

async function extractDocx(file: File): Promise<ExtractedDoc> {
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const pages = splitIntoPages(result.value);
  return { text: result.value, pages, pageCount: pages.length };
}

async function extractSheet(file: File): Promise<ExtractedDoc> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array' });
  let text = '';

  for (const sheetName of workbook.SheetNames) {
    const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
    text += `\n\n[Sheet: ${sheetName}]\n${csv}`;
  }

  const pages = splitIntoPages(text.trim());
  return { text: text.trim(), pages, pageCount: pages.length };
}
