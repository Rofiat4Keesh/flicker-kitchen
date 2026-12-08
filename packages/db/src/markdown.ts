/**
 * A deliberately small text format for policy pages, parsed into plain data (never HTML), so the
 * Storefront and Admin Portal render it as React elements and no markup from the database is ever injected.
 *
 *   ## Heading        ### Sub-heading
 *   - list item       1. numbered item
 *   **bold**          [link text](/policies/privacy)   (only /, https://, mailto: and tel: links)
 *   | Head | Head |    a table: header row, a | --- | --- | separator row, then one row per line
 *   A blank line separates paragraphs.
 */
export type Inline = { type: 'text'; text: string } | { type: 'bold'; text: string } | { type: 'link'; text: string; href: string };
export type Block =
  | { type: 'heading'; level: 2 | 3; text: string; id: string }
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] };

export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?!\/)/.test(h) || /^#[\w-]+$/.test(h)) return h;
  if (/^(https:\/\/|mailto:|tel:)/i.test(h) && !/[\s<>"']/.test(h)) return h;
  return null;
}

export function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section';
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ type: 'bold', text: m[1] });
    else {
      const href = safeHref(m[3]);
      out.push(href ? { type: 'link', text: m[2], href } : { type: 'text', text: m[2] });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

const TABLE_ROW = /^\|.*\|$/;
const TABLE_SEPARATOR = /^\|(\s*:?-{3,}:?\s*\|)+$/;
const cells = (line: string) => line.slice(1, -1).split('|').map((c) => c.trim());

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const used = new Map<string, number>();
  let para: string[] = [];
  let list: { ordered: boolean; items: Inline[][] } | null = null;
  const flushPara = () => { if (para.length) blocks.push({ type: 'paragraph', content: parseInline(para.join(' ')) }); para = []; };
  const flushList = () => { if (list) blocks.push({ type: 'list', ...list }); list = null; };

  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // Table: a header row followed by a separator row; rows continue while lines look like rows.
    if (TABLE_ROW.test(line) && TABLE_SEPARATOR.test((lines[i + 1] ?? '').trim().replace(/\s+/g, ' '))) {
      flushPara(); flushList();
      const head = cells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i].trim())) {
        const r = cells(lines[i].trim());
        rows.push(head.map((_, c) => parseInline(r[c] ?? '')));
        i++;
      }
      i--;
      blocks.push({ type: 'table', head: head.map(parseInline), rows });
      continue;
    }
    const heading = /^(#{2,3})\s+(.+)$/.exec(line);
    const bullet = /^[-*]\s+(.+)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (!line) { flushPara(); flushList(); continue; }
    if (heading) {
      flushPara(); flushList();
      const text = heading[2].trim();
      const base = slugify(text);
      const n = used.get(base) ?? 0;
      used.set(base, n + 1);
      blocks.push({ type: 'heading', level: heading[1].length as 2 | 3, text, id: n ? `${base}-${n + 1}` : base });
      continue;
    }
    if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push(parseInline((bullet ?? numbered)![1]));
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara(); flushList();
  return blocks;
}
