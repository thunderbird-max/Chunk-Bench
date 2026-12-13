const MAX_FILE_BYTES = 10 * 1024 * 1024;
const PDFJS_CDN_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

function getExtension(filename) {
  const idx = filename.lastIndexOf('.');
  return idx === -1 ? '' : filename.slice(idx).toLowerCase();
}

async function extractPdfText(file) {
  let pdfjsLib;
  try {
    pdfjsLib = await import(PDFJS_CDN_URL);
  } catch {
    throw new Error(
      'Unable to load the PDF parser from CDN. Check your network connection or paste text directly.'
    );
  }

  if (pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  }

  let pdf;
  try {
    const buffer = await file.arrayBuffer();
    const task = pdfjsLib.getDocument({ data: buffer });
    pdf = await task.promise;
  } catch {
    throw new Error('Failed to parse PDF. The file may be corrupted or password-protected.');
  }

  const pages = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    let pageText = '';
    for (const item of content.items) {
      if ('str' in item) {
        pageText += item.str;
        pageText += item.hasEOL ? '\n' : ' ';
      }
    }
    const cleaned = pageText.replace(/[ \t]+\n/g, '\n').trim();
    if (cleaned) {
      pages.push(cleaned);
    }
  }

  const text = pages.join('\n\n');
  if (!text) {
    throw new Error('No extractable text found in PDF (scanned image PDFs are not supported).');
  }

  return text;
}

/**
 * Reads a local .txt, .md, or .pdf File object entirely in the browser.
 * @param {File} file
 * @returns {Promise<{ filename: string, text: string, size: number }>}
 */
export async function parseLocalFile(file) {
  if (!file) {
    throw new Error('No file provided.');
  }

  if (file.size > MAX_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`File exceeds 10 MB limit (${sizeMb} MB).`);
  }

  const ext = getExtension(file.name || '');

  if (ext === '.txt' || ext === '.md' || ext === '.markdown' || file.type === 'text/plain' || file.type === 'text/markdown') {
    const text = await file.text();
    return { filename: file.name, text, size: file.size };
  }

  if (ext === '.pdf' || file.type === 'application/pdf') {
    const text = await extractPdfText(file);
    return { filename: file.name, text, size: file.size };
  }

  throw new Error('Unsupported file type. Please select a .txt, .md, or .pdf file.');
}
