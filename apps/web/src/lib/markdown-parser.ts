// Pure, zero-dependency, XSS-hardened Markdown AST parser.
// Strictly disallows raw HTML injection, script/event attributes, and unsafe URL schemes.

export type SafeInlineNode =
  | { type: "text"; value: string }
  | { type: "strong"; children: SafeInlineNode[] }
  | { type: "em"; children: SafeInlineNode[] }
  | { type: "code"; value: string }
  | { type: "link"; label: string; href: string };

export type SafeOrderedItem = {
  children: SafeInlineNode[];
  subItems?: SafeInlineNode[][];
};

export type SafeBlockNode =
  | { type: "heading"; level: 1 | 2 | 3 | 4; children: SafeInlineNode[] }
  | { type: "paragraph"; children: SafeInlineNode[] }
  | { type: "ul"; items: SafeInlineNode[][] }
  | { type: "ol"; start: number; items: SafeOrderedItem[] };

const ALLOWED_SCHEMES = new Set(["http:", "https:"]);

// Allow only http(s) URLs and single-slash same-origin relative paths.
// Reject javascript:, vbscript:, data:, file:, protocol-relative //, and control characters.
export function sanitizeMarkdownUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  // Remove internal whitespace before scheme check to block obfuscated "java\tscript:".
  const compact = trimmed.replace(/\s+/g, "");
  if (compact.startsWith("//") || compact.startsWith("\\")) return null;
  if (compact.startsWith("/")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (ALLOWED_SCHEMES.has(parsed.protocol)) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseInlineMarkdown(input: string): SafeInlineNode[] {
  const nodes: SafeInlineNode[] = [];
  let cursor = 0;

  const pushText = (text: string) => {
    if (!text) return;
    const prev = nodes[nodes.length - 1];
    if (prev && prev.type === "text") prev.value += text;
    else nodes.push({ type: "text", value: text });
  };

  while (cursor < input.length) {
    // Inline code: `...`
    if (input[cursor] === "`") {
      const end = input.indexOf("`", cursor + 1);
      if (end > cursor + 1) {
        nodes.push({ type: "code", value: input.slice(cursor + 1, end) });
        cursor = end + 1;
        continue;
      }
    }

    // Safe link: [label](url)
    if (input[cursor] === "[") {
      const closeBracket = input.indexOf("]", cursor + 1);
      if (closeBracket > cursor + 1 && input[closeBracket + 1] === "(") {
        const closeParen = input.indexOf(")", closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = input.slice(cursor + 1, closeBracket);
          const rawUrl = input.slice(closeBracket + 2, closeParen);
          const safeHref = sanitizeMarkdownUrl(rawUrl);
          if (safeHref) {
            nodes.push({ type: "link", label, href: safeHref });
          } else {
            // Render rejected/unsafe links as harmless plain label text only.
            pushText(label);
          }
          cursor = closeParen + 1;
          continue;
        }
      }
    }

    // Bold: **...**
    if (input.startsWith("**", cursor)) {
      const end = input.indexOf("**", cursor + 2);
      if (end > cursor + 2) {
        nodes.push({ type: "strong", children: parseInlineMarkdown(input.slice(cursor + 2, end)) });
        cursor = end + 2;
        continue;
      }
    }

    // Italic: *...* or _..._
    const ch = input[cursor];
    if (ch === "*" || ch === "_") {
      const prevChar = cursor > 0 ? input[cursor - 1] : " ";
      const nextChar = input[cursor + 1] ?? " ";
      const validOpen =
        (ch === "*" || !/[a-zA-Z0-9]/.test(prevChar ?? "")) && nextChar !== " " && nextChar !== ch;
      if (validOpen) {
        const end = input.indexOf(ch, cursor + 1);
        if (end > cursor + 1) {
          const inner = input.slice(cursor + 1, end);
          const afterChar = input[end + 1] ?? " ";
          const validClose = !inner.endsWith(" ") && (ch === "*" || !/[a-zA-Z0-9]/.test(afterChar));
          if (validClose) {
            nodes.push({ type: "em", children: parseInlineMarkdown(inner) });
            cursor = end + 1;
            continue;
          }
        }
      }
    }

    pushText(input[cursor] ?? "");
    cursor += 1;
  }

  return nodes;
}

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const UL_RE = /^\s*[-*]\s+(.+)$/;
const OL_RE = /^\s*(\d+)[.)]\s+(.+)$/;

export function parseSafeMarkdown(source: string): SafeBlockNode[] {
  const normalized = source.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const blocks: SafeBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const heading = HEADING_RE.exec(trimmed);
    if (heading) {
      const level = Math.min(Math.max(heading[1]!.length, 1), 4) as 1 | 2 | 3 | 4;
      blocks.push({ type: "heading", level, children: parseInlineMarkdown(heading[2]!.trim()) });
      i += 1;
      continue;
    }

    if (UL_RE.test(rawLine)) {
      const items: SafeInlineNode[][] = [];
      while (i < lines.length) {
        const m = UL_RE.exec(lines[i] ?? "");
        if (!m) break;
        items.push(parseInlineMarkdown(m[1]!.trim()));
        i += 1;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    const firstOl = OL_RE.exec(rawLine);
    if (firstOl) {
      const start = Math.max(1, Number.parseInt(firstOl[1]!, 10) || 1);
      const items: SafeOrderedItem[] = [];
      while (i < lines.length) {
        const line = lines[i] ?? "";
        const m = OL_RE.exec(line);
        if (m) {
          const item: SafeOrderedItem = { children: parseInlineMarkdown(m[2]!.trim()) };
          i += 1;
          // Consume immediately following bullet sub-items (including indented bullets)
          // so "1. ... - detail ... 2. ..." stays one continuous ordered list.
          const subItems: SafeInlineNode[][] = [];
          while (i < lines.length) {
            const nextLine = lines[i] ?? "";
            const subMatch = UL_RE.exec(nextLine);
            if (subMatch) {
              subItems.push(parseInlineMarkdown(subMatch[1]!.trim()));
              i += 1;
              continue;
            }
            if (!nextLine.trim()) {
              // Peek past blank lines: stay in the same <ol> if another numbered item
              // or indented bullet follows directly.
              let peek = i + 1;
              while (peek < lines.length && !(lines[peek] ?? "").trim()) peek += 1;
              const peekLine = lines[peek] ?? "";
              if (peek < lines.length && OL_RE.test(peekLine)) {
                i = peek;
                break;
              }
              if (peek < lines.length && /^\s+[-*]\s+/.test(peekLine)) {
                i = peek;
                continue;
              }
            }
            break;
          }
          if (subItems.length > 0) item.subItems = subItems;
          items.push(item);
          continue;
        }
        break;
      }
      blocks.push({ type: "ol", start, items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const current = lines[i] ?? "";
      if (
        !current.trim() ||
        HEADING_RE.test(current.trim()) ||
        UL_RE.test(current) ||
        OL_RE.test(current)
      ) {
        break;
      }
      paraLines.push(current.trim());
      i += 1;
    }
    blocks.push({ type: "paragraph", children: parseInlineMarkdown(paraLines.join("\n")) });
  }

  return blocks;
}
