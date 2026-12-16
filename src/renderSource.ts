import { stripLabels } from './labels';
import {
  stripDescriptionLines,
  computeCompositeBlocks,
  computeCompositeChildren,
  computeEdges,
} from './states';

// Builds the source actually sent to the renderer from the user's source.
// The user's file is never modified here; both hiding modes preserve the
// line count, so line numbers stay identical to the original.
export function buildRenderSource(
  text: string,
  opts: { showLabels: boolean; showComments: boolean }
): string {
  let out = text;
  if (!opts.showComments) {
    out = stripDescriptionLines(out);
  }
  if (!opts.showLabels) {
    out = stripLabels(out);
  }
  return out;
}

// Collapses composite states for display: the inside of a collapsed
// composite's block is blanked, and transitions outside the block
// that referenced one of its inner states are re-pointed at the
// composite itself. Transitions written inside the block (even ones
// pointing out of it) are dropped with the rest of the block's
// content. The line count never changes, so line numbers still
// match the original file. View-only; the file is never touched.
export function collapseComposites(
  text: string,
  collapsed: ReadonlySet<string>
): string {
  if (!collapsed.size) {
    return text;
  }
  const lines = text.split(/\r\n|\r|\n/);
  const blocks = computeCompositeBlocks(text).filter((b) =>
    collapsed.has(b.name)
  );
  if (!blocks.length) {
    return text;
  }
  const children = computeCompositeChildren(text);
  // Short name of every descendant -> the collapsed composite that
  // stands in for it. Outermost collapsed ancestor wins.
  const remap = new Map<string, string>();
  const addDescendants = (root: string, into: string) => {
    for (const child of children[root] || []) {
      if (!remap.has(child)) {
        remap.set(child, into);
      }
      addDescendants(child, into);
    }
  };
  for (const b of blocks) {
    addDescendants(b.name, b.name);
  }
  const insideCollapsed = (line: number) =>
    blocks.some((b) => line > b.startLine && line < b.endLine);
  const blank = new Set<number>();
  for (const b of blocks) {
    for (let i = b.startLine + 1; i < b.endLine; i++) {
      blank.add(i);
    }
  }
  // Re-point or drop transitions written outside the blocks.
  const mapToken = (tok: string): string => {
    if (tok === '[*]') {
      return tok;
    }
    const dot = tok.indexOf('.');
    if (dot > 0) {
      const head = tok.slice(0, dot);
      return collapsed.has(head) ? head : tok;
    }
    return remap.get(tok) ?? tok;
  };
  for (const e of computeEdges(text)) {
    if (insideCollapsed(e.line) || (!e.from && !e.to)) {
      continue;
    }
    const fromHit = e.from ? remap.has(e.from) : false;
    const toHit = e.to ? remap.has(e.to) : false;
    // Qualified endpoints (Running.Fast) are not in the short-name
    // remap; detect them from the raw line instead.
    const line = lines[e.line];
    const m = line.match(
      /^(\s*)(\S+)(\s+)(\S*?(?:->|-->))(\s+)(\S+)(.*)$/
    );
    if (!m) {
      continue;
    }
    const qualifiedHit = (tok: string) => {
      const dot = tok.indexOf('.');
      return dot > 0 && collapsed.has(tok.slice(0, dot));
    };
    if (!fromHit && !toHit && !qualifiedHit(m[2]) && !qualifiedHit(m[6])) {
      continue;
    }
    const nf = mapToken(m[2]);
    const nt = mapToken(m[6]);
    if (nf === nt) {
      blank.add(e.line);
    } else {
      lines[e.line] = `${m[1]}${nf}${m[3]}${m[4]}${m[5]}${nt}${m[7]}`;
    }
  }
  // Qualified declarations / descriptions of inner states written
  // outside the block would re-create the state; blank them.
  lines.forEach((line, i) => {
    if (blank.has(i) || insideCollapsed(i)) {
      return;
    }
    const q = line.match(/^\s*(?:state\s+)?([A-Za-z_][\w]*)\.[\w.]+\b/);
    if (q && collapsed.has(q[1])) {
      blank.add(i);
    }
  });
  for (const i of blank) {
    lines[i] = '';
  }
  // A collapsed composite renders with an empty description area;
  // put a short marker there ("▸ sub-states" — the webview makes
  // it clickable to expand again). The marker reuses the block's
  // first blanked line (still inside the block: PlantUML attaches
  // the description to the composite by name). A composite that
  // already has a description gets the marker appended to its
  // last description line instead. Blocks nested inside another
  // collapsed block get no marker (not rendered).
  const nestedInCollapsed = (b: { startLine: number }) =>
    blocks.some(
      (o) => o !== b && b.startLine > o.startLine && b.startLine < o.endLine
    );
  for (const b of blocks) {
    if (nestedInCollapsed(b)) {
      continue;
    }
    if (!(children[b.name] || []).length) {
      continue;
    }
    const marker = '▸ sub-states';
    let descLine = -1;
    lines.forEach((line, i) => {
      if (insideCollapsed(i)) {
        return;
      }
      const d = line.match(/^\s*([A-Za-z_][\w.]*)\s*:\s*\S/);
      if (d && d[1].split('.').pop() === b.name && !line.includes('->')) {
        descLine = i;
      }
    });
    if (descLine >= 0) {
      lines[descLine] = `${lines[descLine]}  ${marker}`;
    } else if (b.endLine > b.startLine + 1) {
      lines[b.startLine + 1] = `  ${b.name} : ${marker}`;
    }
  }
  return lines.join('\n');
}

// Decides whether `hide empty description` should be inserted into the
// user's own source (the user prefers it in the code, not as a view option).
// Returns the line index after which to insert, or null when it is already
// present or there is no @startuml line.
export function hideEmptyInsertionLine(text: string): number | null {
  const lines = text.split(/\r\n|\r|\n/);
  const present = lines.some((l) => /^\s*hide\s+empty\s+descriptions?\s*$/i.test(l));
  if (present) {
    return null;
  }
  const idx = lines.findIndex((l) => /^\s*@startuml\b/.test(l));
  return idx >= 0 ? idx : null;
}

// Blank the given source lines in the render copy (line count
// preserved): the diagram is laid out as if those transitions
// were commented out, without touching the file.
export function blankLines(text: string, lines: Set<number>): string {
  if (!lines.size) {
    return text;
  }
  return text
    .split(/\r\n|\r|\n/)
    .map((l, i) => (lines.has(i) ? '' : l))
    .join('\n');
}
