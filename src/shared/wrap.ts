export type MeasureText = (text: string) => number;

/** CJK / full-width / emoji-like code points that can break between characters. */
function isBreakableWide(ch: string): boolean {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return false;
  return (
    (cp >= 0x2e80 && cp <= 0x9fff) || // CJK radicals, kana, CJK unified ideographs
    (cp >= 0xac00 && cp <= 0xd7af) || // Hangul syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK compatibility forms
    (cp >= 0xff00 && cp <= 0xffef) || // Full-width forms
    (cp >= 0x1f300 && cp <= 0x1faff) || // Emoji / pictographs
    (cp >= 0x20000 && cp <= 0x3ffff)
  );
}

function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t';
}

function stripTrailingWhitespace(line: string): string {
  return line.replace(/[ \t]+$/, '');
}

/** Split a paragraph into wrap tokens: words, single CJK chars, single spaces. */
function tokenizeParagraph(paragraph: string): string[] {
  const tokens: string[] = [];
  let buffer = '';
  const flush = (): void => {
    if (buffer.length > 0) {
      tokens.push(buffer);
      buffer = '';
    }
  };
  for (const ch of Array.from(paragraph)) {
    if (isWhitespace(ch)) {
      flush();
      tokens.push(ch);
    } else if (isBreakableWide(ch)) {
      flush();
      tokens.push(ch);
    } else {
      buffer += ch;
    }
  }
  flush();
  return tokens;
}

function wrapParagraph(paragraph: string, maxWidth: number, measure: MeasureText): string[] {
  if (paragraph.length === 0) return [''];

  const lines: string[] = [];
  let current = '';

  const pushLine = (): void => {
    lines.push(stripTrailingWhitespace(current));
    current = '';
  };

  for (const token of tokenizeParagraph(paragraph)) {
    if (isWhitespace(token)) {
      if (current.length === 0) continue;
      if (measure(current + token) <= maxWidth) {
        current += token;
      } else {
        pushLine();
      }
      continue;
    }

    const candidate = current + token;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current.length > 0) pushLine();

    if (measure(token) <= maxWidth) {
      current = token;
      continue;
    }

    // Single word wider than the line: hard-break it by code point.
    for (const ch of Array.from(token)) {
      const next = current + ch;
      if (current.length > 0 && measure(next) > maxWidth) {
        pushLine();
        current = ch;
      } else {
        current = next;
      }
    }
  }

  lines.push(stripTrailingWhitespace(current));
  return lines;
}

/**
 * Wrap text into visual lines. Explicit newlines start new paragraphs (empty
 * paragraphs become empty visual lines so vertical rhythm is preserved).
 * `measure` returns the pixel width of a candidate string in the active font.
 */
export function wrapText(text: string, maxWidth: number, measure: MeasureText): string[] {
  const normalized = text.replace(/\r\n?/g, '\n');
  const width = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : Number.MAX_SAFE_INTEGER;
  const paragraphs = normalized.split('\n');
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    lines.push(...wrapParagraph(paragraph, width, measure));
  }
  return lines.length > 0 ? lines : [''];
}
