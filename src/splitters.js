const RECURSIVE_SEPARATORS = ['\n\n', '\n', '. ', ' '];
const HEADING_LINE_RE = /^(#{1,3})\s+(.+?)\s*$/;
const SENTENCE_BOUNDARY_RE = /[.!?]+(?=\s|$)|\n+/g;

/**
 * Estimates token count using a fast 4-characters-per-token heuristic.
 * @param {string} text
 * @returns {number}
 */
export function estimateTokens(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return 0;
  }
  return Math.ceil(text.length / 4);
}

function clampConfig({ engine, unit, chunkSize, overlap }) {
  const normalizedEngine =
    engine === 'fixed' || engine === 'recursive' || engine === 'sentence' || engine === 'heading'
      ? engine
      : 'recursive';
  const normalizedUnit = unit === 'chars' ? 'chars' : 'tokens';

  const parsedSize = Number(chunkSize);
  const safeSize = Number.isFinite(parsedSize) && parsedSize >= 1 ? Math.floor(parsedSize) : 256;

  const parsedOverlap = Number(overlap);
  const safeOverlap =
    Number.isFinite(parsedOverlap) && parsedOverlap >= 0
      ? Math.min(Math.floor(parsedOverlap), safeSize - 1)
      : 0;

  const factor = normalizedUnit === 'tokens' ? 4 : 1;
  const maxChars = Math.max(1, safeSize * factor);
  const overlapCharsBudget = Math.min(safeOverlap * factor, maxChars - 1);

  return {
    engine: normalizedEngine,
    unit: normalizedUnit,
    maxChars,
    overlapCharsBudget,
  };
}

function sliceRange(start, end, step) {
  const spans = [];
  for (let pos = start; pos < end; pos += step) {
    spans.push({ start: pos, end: Math.min(end, pos + step) });
  }
  return spans;
}

function recursiveSpans(text, start, end, separators, maxChars) {
  if (end - start <= maxChars) {
    return start < end ? [{ start, end }] : [];
  }

  if (separators.length === 0) {
    return sliceRange(start, end, maxChars);
  }

  const sep = separators[0];
  const nextSeps = separators.slice(1);
  const parts = [];
  let cursor = start;

  while (cursor < end) {
    const idx = text.indexOf(sep, cursor);
    if (idx === -1 || idx >= end) {
      parts.push({ start: cursor, end });
      break;
    }
    const segEnd = Math.min(end, idx + sep.length);
    parts.push({ start: cursor, end: segEnd });
    cursor = segEnd;
  }

  if (parts.length <= 1) {
    return recursiveSpans(text, start, end, nextSeps, maxChars);
  }

  const atomic = [];
  for (const part of parts) {
    if (part.end - part.start > maxChars) {
      atomic.push(...recursiveSpans(text, part.start, part.end, nextSeps, maxChars));
    } else if (part.end > part.start) {
      atomic.push(part);
    }
  }
  return atomic;
}

function packSpans(text, spans, maxChars, overlapCharsBudget) {
  if (spans.length === 0) return [];

  const chunks = [];
  let i = 0;
  let prevEnd = 0;

  while (i < spans.length) {
    const chunkStartIdx = i;
    const cStart = spans[i].start;
    let cEnd = spans[i].end;
    i += 1;

    while (i < spans.length && spans[i].end - cStart <= maxChars) {
      cEnd = spans[i].end;
      i += 1;
    }

    const overlapChars = prevEnd > cStart ? prevEnd - cStart : 0;
    chunks.push({
      text: text.slice(cStart, cEnd),
      startOffset: cStart,
      endOffset: cEnd,
      overlapChars,
    });

    if (i >= spans.length) {
      break;
    }

    prevEnd = cEnd;

    if (overlapCharsBudget > 0) {
      const targetStart = cEnd - overlapCharsBudget;
      for (let j = chunkStartIdx + 1; j < i; j += 1) {
        if (spans[j].start >= targetStart) {
          i = j;
          break;
        }
      }
    }
  }

  return chunks;
}

function splitFixed(text, maxChars, overlapCharsBudget) {
  const chunks = [];
  let start = 0;
  let prevEnd = 0;

  while (start < text.length) {
    const end = Math.min(text.length, start + maxChars);
    const overlapChars = start === 0 ? 0 : Math.max(0, prevEnd - start);

    chunks.push({
      text: text.slice(start, end),
      startOffset: start,
      endOffset: end,
      overlapChars,
    });

    if (end >= text.length) {
      break;
    }

    prevEnd = end;
    let nextStart = end - overlapCharsBudget;
    if (nextStart <= start) {
      nextStart = start + 1;
    }
    start = nextStart;
  }

  return chunks;
}

function splitSentence(text, maxChars, overlapCharsBudget) {
  const rawSpans = [];
  let cursor = 0;
  SENTENCE_BOUNDARY_RE.lastIndex = 0;

  let match;
  while ((match = SENTENCE_BOUNDARY_RE.exec(text)) !== null) {
    const end = match.index + match[0].length;
    if (end > cursor) {
      rawSpans.push({ start: cursor, end });
      cursor = end;
    }
  }

  if (cursor < text.length) {
    rawSpans.push({ start: cursor, end: text.length });
  }

  const atomic = [];
  for (const span of rawSpans) {
    if (span.end - span.start > maxChars) {
      atomic.push(...recursiveSpans(text, span.start, span.end, [' '], maxChars));
    } else {
      atomic.push(span);
    }
  }

  return packSpans(text, atomic, maxChars, overlapCharsBudget);
}

function splitHeading(text, maxChars, overlapCharsBudget) {
  const sections = [];
  const stack = ['', '', ''];
  let activePrefix = '';
  let bodyStart = 0;
  let cursor = 0;

  while (cursor < text.length) {
    const nlIdx = text.indexOf('\n', cursor);
    const lineEnd = nlIdx === -1 ? text.length : nlIdx + 1;
    const rawLine = text.slice(cursor, nlIdx === -1 ? text.length : nlIdx);
    const headingMatch = HEADING_LINE_RE.exec(rawLine);

    if (headingMatch) {
      if (cursor > bodyStart) {
        sections.push({ prefix: activePrefix, start: bodyStart, end: cursor });
      }
      const level = headingMatch[1].length;
      stack[level - 1] = rawLine.trim();
      for (let l = level; l < 3; l += 1) {
        stack[l] = '';
      }
      activePrefix = stack.filter(Boolean).join('\n');
      bodyStart = lineEnd;
    }

    cursor = lineEnd;
  }

  if (bodyStart < text.length) {
    sections.push({ prefix: activePrefix, start: bodyStart, end: text.length });
  } else if (sections.length === 0 && activePrefix) {
    sections.push({ prefix: '', start: 0, end: text.length });
  }

  const chunks = [];
  for (const section of sections) {
    let start = section.start;
    while (start < section.end && (text[start] === '\n' || text[start] === '\r')) {
      start += 1;
    }
    if (start >= section.end) {
      continue;
    }

    const prefix = section.prefix ? `${section.prefix}\n\n` : '';
    const bodyBudget = Math.max(1, maxChars - prefix.length);
    const childOverlap = Math.min(overlapCharsBudget, Math.max(0, bodyBudget - 1));
    const spans = recursiveSpans(text, start, section.end, RECURSIVE_SEPARATORS, bodyBudget);
    const packed = packSpans(text, spans, bodyBudget, childOverlap);

    for (const item of packed) {
      chunks.push({
        text: prefix + item.text,
        startOffset: item.startOffset,
        endOffset: item.endOffset,
        overlapChars: item.overlapChars,
      });
    }
  }

  return chunks;
}

/**
 * Splits a document into structured chunks using the selected engine and unit budget.
 * @param {string} text
 * @param {{ engine?: string, unit?: string, chunkSize?: number, overlap?: number }} [options]
 */
export function splitDocument(text, options = {}) {
  if (typeof text !== 'string' || text.length === 0) {
    return [];
  }

  const { engine, maxChars, overlapCharsBudget } = clampConfig(options);

  let rawChunks;
  if (engine === 'fixed') {
    rawChunks = splitFixed(text, maxChars, overlapCharsBudget);
  } else if (engine === 'sentence') {
    rawChunks = splitSentence(text, maxChars, overlapCharsBudget);
  } else if (engine === 'heading') {
    rawChunks = splitHeading(text, maxChars, overlapCharsBudget);
  } else {
    const spans = recursiveSpans(text, 0, text.length, RECURSIVE_SEPARATORS, maxChars);
    rawChunks = packSpans(text, spans, maxChars, overlapCharsBudget);
  }

  return rawChunks.map((chunk, index) => {
    const charCount = chunk.text.length;
    const overlapChars = Math.max(0, chunk.overlapChars || 0);
    return {
      id: `chunk-${String(index + 1).padStart(2, '0')}`,
      index,
      text: chunk.text,
      estimatedTokens: estimateTokens(chunk.text),
      charCount,
      startOffset: chunk.startOffset,
      endOffset: chunk.endOffset,
      overlapChars,
      overlapTokens: overlapChars > 0 ? Math.ceil(overlapChars / 4) : 0,
    };
  });
}

/**
 * Computes summary telemetry metrics for a list of chunks against the source document.
 * @param {Array} chunks
 * @param {string} sourceText
 * @param {'tokens'|'chars'} [unit]
 */
export function computeTelemetry(chunks, sourceText = '', unit = 'tokens') {
  const list = Array.isArray(chunks) ? chunks : [];
  const totalChunks = list.length;
  const sourceChars = typeof sourceText === 'string' ? sourceText.length : 0;
  const sourceTokens = estimateTokens(typeof sourceText === 'string' ? sourceText : '');

  if (totalChunks === 0) {
    return {
      totalChunks: 0,
      totalTokens: 0,
      totalChars: 0,
      sourceChars,
      sourceTokens,
      avgTokensPerChunk: 0,
      avgCharsPerChunk: 0,
      avgUnitPerChunk: 0,
      minChunkSize: 0,
      maxChunkSize: 0,
      totalOverlapChars: 0,
      totalOverlapTokens: 0,
      overlapRatio: 0,
    };
  }

  let totalTokens = 0;
  let totalChars = 0;
  let totalOverlapChars = 0;
  let totalOverlapTokens = 0;
  let minChunkSize = Infinity;
  let maxChunkSize = 0;

  for (const chunk of list) {
    const tokens = chunk.estimatedTokens ?? estimateTokens(chunk.text || '');
    const chars = chunk.charCount ?? (chunk.text ? chunk.text.length : 0);
    const metric = unit === 'chars' ? chars : tokens;

    totalTokens += tokens;
    totalChars += chars;
    totalOverlapChars += chunk.overlapChars || 0;
    totalOverlapTokens += chunk.overlapTokens || 0;
    if (metric < minChunkSize) minChunkSize = metric;
    if (metric > maxChunkSize) maxChunkSize = metric;
  }

  const avgTokensPerChunk = Math.round(totalTokens / totalChunks);
  const avgCharsPerChunk = Math.round(totalChars / totalChunks);
  const avgUnitPerChunk = unit === 'chars' ? avgCharsPerChunk : avgTokensPerChunk;
  const overlapRatio =
    totalChars > 0 ? Number(((totalOverlapChars / totalChars) * 100).toFixed(1)) : 0;

  return {
    totalChunks,
    totalTokens,
    totalChars,
    sourceChars,
    sourceTokens,
    avgTokensPerChunk,
    avgCharsPerChunk,
    avgUnitPerChunk,
    minChunkSize: minChunkSize === Infinity ? 0 : minChunkSize,
    maxChunkSize,
    totalOverlapChars,
    totalOverlapTokens,
    overlapRatio,
  };
}
