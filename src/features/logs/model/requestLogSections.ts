export interface RequestLogSection {
  title: string;
  body: string;
  /** Pretty-printed JSON when the body (or its trailing JSON part) parses. */
  json?: string;
}

const HEADER = /^=== (.+?) ===\s*$/;

function prettyJson(body: string): string | undefined {
  const trimmed = body.trim();
  const start = trimmed.search(/[[{]/);
  if (start < 0) return undefined;
  try {
    return JSON.stringify(JSON.parse(trimmed.slice(start)), null, 2);
  } catch {
    return undefined;
  }
}

/** Splits a request log file into its `=== TITLE ===` sections, in file order. */
export function parseRequestLogSections(text: string): RequestLogSection[] {
  const sections: RequestLogSection[] = [];
  let current: { title: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    const body = current.lines.join('\n').trim();
    sections.push({ title: current.title, body, json: prettyJson(body) });
  };
  for (const line of text.split('\n')) {
    const match = HEADER.exec(line);
    if (match) {
      flush();
      current = { title: match[1], lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      current = { title: 'LOG', lines: [line] };
    }
  }
  flush();
  return sections;
}
