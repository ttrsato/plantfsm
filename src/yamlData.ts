// Extra data co-located in the same .puml file, in a @startyaml block:
//
//   @startyaml
//   flags:
//     - motor
//     - alarm
//   states:
//     Idle:
//       motor: 0
//     Running:
//       motor: "a & b"
//   @endyaml
//
// Flag values are free-form strings (logic expressions included), so the
// parser below is a deliberately small YAML subset: indentation-based
// nested maps, "- item" lists, and scalar values (optionally quoted).
// Anything outside the subset yields a parse error string instead of
// throwing; the diagram itself always renders.

export interface YamlBlock {
  startLine: number; // 0-based line of @startyaml
  endLine: number; // 0-based line of @endyaml
  body: string;
}

export interface FlagsData {
  flags: string[];
  // Extra attributes per flag (anything besides a scalar `default:` —
  // e.g. width / desc scalars, nested maps, lists), kept in source
  // order as parse trees so matrix operations can rewrite the flags
  // section without dropping them.
  flagAttrs: Record<string, [string, Node][]>;
  defaults: Record<string, string>;
  states: Record<string, Record<string, string>>;
  error?: string;
}

export function extractYamlBlock(text: string): YamlBlock | null {
  const lines = text.split(/\r\n|\r|\n/);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (start < 0 && t === '@startyaml') {
      start = i;
    } else if (start >= 0 && t === '@endyaml') {
      return { startLine: start, endLine: i, body: lines.slice(start + 1, i).join('\n') };
    }
  }
  return null;
}

// Replace the yaml block's lines with empty lines (line count preserved,
// so PlantUML source-line mapping against the original file stays exact).
export function blankYamlBlock(text: string): string {
  const block = extractYamlBlock(text);
  if (!block) {
    return text;
  }
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = block.startLine; i <= block.endLine; i++) {
    lines[i] = '';
  }
  return lines.join('\n');
}

type Node = string | Node[] | { [key: string]: Node };

// Values are written double-quoted when a plain YAML scalar would be
// ambiguous for real YAML readers: values containing a space, and
// values starting with a YAML indicator character (e.g. Verilog's
// unsized literals 'b1010 / 'hFF, or a leading ! & * #). Already-quoted
// values are left as they are.
const YAML_INDICATOR_START = /^[\'"!&*#\[\]{},|>%@`]/;
function quoteValue(v: string): string {
  if (v.startsWith('"') && v.endsWith('"')) {
    return v;
  }
  if (v.includes(' ') || YAML_INDICATOR_START.test(v) || v.startsWith('- ')) {
    return '"' + v + '"';
  }
  return v;
}

function parseScalar(raw: string): string {
  const v = raw.trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    return v.slice(1, -1);
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    return v.slice(1, -1);
  }
  return v;
}

// Minimal indentation parser. Returns the root node or throws Error.
function parseSubset(body: string): Node {
  interface Frame {
    indent: number;
    container: { [key: string]: Node } | Node[];
  }
  const root: { [key: string]: Node } = {};
  const stack: Frame[] = [{ indent: -1, container: root }];
  const lines = body.split('\n');
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const indent = raw.length - raw.trimStart().length;
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const top = stack[stack.length - 1].container;
    if (trimmed.startsWith('- ')) {
      if (!Array.isArray(top)) {
        throw new Error(`line ${n + 1}: list item outside a list`);
      }
      top.push(parseScalar(trimmed.slice(2)));
      continue;
    }
    const colon = trimmed.indexOf(':');
    if (colon < 0) {
      throw new Error(`line ${n + 1}: expected "key:" or "key: value"`);
    }
    if (Array.isArray(top)) {
      throw new Error(`line ${n + 1}: mapping entry inside a list`);
    }
    const key = parseScalar(trimmed.slice(0, colon));
    const rest = trimmed.slice(colon + 1).trim();
    if (rest) {
      top[key] = parseScalar(rest);
    } else {
      // Container: decide list vs map from the next content line.
      let isList = false;
      for (let m = n + 1; m < lines.length; m++) {
        const nt = lines[m].trim();
        if (!nt || nt.startsWith('#')) {
          continue;
        }
        isList = nt.startsWith('- ');
        break;
      }
      const child: Node = isList ? [] : {};
      top[key] = child;
      stack.push({ indent, container: child as Frame['container'] });
    }
  }
  return root;
}

export function parseFlagsData(body: string): FlagsData {
  let root: Node;
  try {
    root = parseSubset(body);
  } catch (e) {
    return { flags: [], flagAttrs: {}, defaults: {}, states: {}, error: String(e instanceof Error ? e.message : e) };
  }
  if (typeof root !== 'object' || Array.isArray(root)) {
    return { flags: [], flagAttrs: {}, defaults: {}, states: {}, error: 'root must be a mapping' };
  }
  const out: FlagsData = { flags: [], flagAttrs: {}, defaults: {}, states: {} };
  const flagsNode = (root as Record<string, Node>)['flags'];
  if (Array.isArray(flagsNode)) {
    out.flags = flagsNode.map((v) => String(v));
  } else if (flagsNode && typeof flagsNode === 'object') {
    // Map form: each flag may carry a `default:` (initial) value.
    out.flags = Object.keys(flagsNode);
    for (const [name, spec] of Object.entries(flagsNode as Record<string, Node>)) {
      if (spec && typeof spec === 'object' && !Array.isArray(spec)) {
        const pairs: [string, Node][] = [];
        for (const [k, v] of Object.entries(spec as Record<string, Node>)) {
          if (k === 'default' && typeof v === 'string') {
            out.defaults[name] = v;
          } else {
            // Scalars, nested maps and lists are all kept as parse
            // trees so a section rewrite preserves them verbatim.
            pairs.push([k, v]);
          }
        }
        if (pairs.length) {
          out.flagAttrs[name] = pairs;
        }
      }
    }
  }
  const statesNode = (root as Record<string, Node>)['states'];
  if (statesNode && typeof statesNode === 'object' && !Array.isArray(statesNode)) {
    for (const [state, vals] of Object.entries(statesNode as Record<string, Node>)) {
      const rec: Record<string, string> = {};
      if (vals && typeof vals === 'object' && !Array.isArray(vals)) {
        for (const [k, v] of Object.entries(vals as Record<string, Node>)) {
          if (typeof v === 'string') {
            rec[k] = v;
          }
        }
      }
      out.states[state] = rec;
    }
  }
  return out;
}

// ---- Write-back planning (matrix editing) -------------------------------
// Edits are line-range replacements against the ORIGINAL document text:
// replace lines [startLine, endLine) with newLines. Applying them from
// bottom to top keeps every line number valid.

export interface RangeEdit {
  startLine: number;
  endLine: number;
  newLines: string[];
}

interface FlagItem {
  name: string;
  line: number;
  endLine: number; // first line after this item's block
  indent: string;
}
interface StateItem {
  name: string;
  line: number;
  endLine: number;
  indent: string;
  entries: { key: string; line: number; indent: string }[];
}
interface YamlStructure {
  block: YamlBlock;
  flagsKeyLine: number;
  flagsEndLine: number; // first line after the flags section
  flagItems: FlagItem[];
  statesKeyLine: number;
  stateItems: StateItem[];
  stateIndent: string;
  entryIndent: string;
}

function indentOf(line: string): string {
  const m = line.match(/^\s*/);
  return m ? m[0] : '';
}

function analyzeYaml(lines: string[]): YamlStructure | null {
  const text = lines.join('\n');
  const block = extractYamlBlock(text);
  if (!block) {
    return null;
  }
  const st: YamlStructure = {
    block,
    flagsKeyLine: -1,
    flagsEndLine: -1,
    flagItems: [],
    statesKeyLine: -1,
    stateItems: [],
    stateIndent: '  ',
    entryIndent: '    ',
  };
  let section: 'flags' | 'states' | null = null;
  let curState: StateItem | null = null;
  let curFlag: FlagItem | null = null;
  for (let i = block.startLine + 1; i < block.endLine; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const indent = indentOf(raw);
    if (indent.length === 0) {
      if (section === 'flags' && st.flagsEndLine < 0) {
        st.flagsEndLine = i;
      }
      const m = trimmed.match(/^([^:]+):\s*(.*)$/);
      section = m && m[1].trim() === 'flags' ? 'flags' : m && m[1].trim() === 'states' ? 'states' : null;
      if (section === 'flags') {
        st.flagsKeyLine = i;
      } else if (section === 'states') {
        st.statesKeyLine = i;
      }
      curState = null;
      curFlag = null;
      continue;
    }
    if (section === 'flags') {
      const li = trimmed.match(/^-\s+(.*)$/);
      if (li) {
        curFlag = { name: parseScalar(li[1]), line: i, endLine: i + 1, indent };
        st.flagItems.push(curFlag);
        continue;
      }
      const km = trimmed.match(/^([^:]+):\s*(.*)$/);
      if (km && curFlag && indent.length > curFlag.indent.length) {
        curFlag.endLine = i + 1; // child of the current map-form flag
        continue;
      }
      if (km) {
        curFlag = { name: parseScalar(km[1]), line: i, endLine: i + 1, indent };
        st.flagItems.push(curFlag);
      }
      continue;
    }
    if (section === 'states') {
      const km = trimmed.match(/^([^:]+):\s*(.*)$/);
      if (!km) {
        continue;
      }
      if (!curState || indent.length <= curState.indent.length) {
        curState = {
          name: parseScalar(km[1]),
          line: i,
          endLine: i + 1,
          indent,
          entries: [],
        };
        st.stateItems.push(curState);
        if (st.stateItems.length === 1) {
          st.stateIndent = indent;
        }
      } else {
        curState.entries.push({ key: parseScalar(km[1]), line: i, indent });
        curState.endLine = i + 1;
        if (curState.entries.length === 1) {
          st.entryIndent = indent;
        }
      }
    }
  }
  if (st.flagsKeyLine >= 0 && st.flagsEndLine < 0) {
    st.flagsEndLine = block.endLine;
  }
  return st;
}

function validFlagName(name: string): boolean {
  return !!name && !name.includes(':') && !name.startsWith('-') && !name.includes('\n');
}

export function planFlagValueEdit(
  text: string,
  state: string,
  flag: string,
  value: string
): RangeEdit[] {
  if (!state || !validFlagName(flag) || value.includes('\n')) {
    return [];
  }
  const lines = text.split(/\r\n|\r|\n/);
  const st = analyzeYaml(lines);
  if (!st) {
    return [];
  }
  const v = value.trim();
  if (st.statesKeyLine < 0) {
    if (!v) {
      return [];
    }
    return [
      {
        startLine: st.block.endLine,
        endLine: st.block.endLine,
        newLines: ['states:', `${st.stateIndent}${state}:`, `${st.entryIndent}${flag}: ${quoteValue(v)}`],
      },
    ];
  }
  const item = st.stateItems.find((s) => s.name === state);
  if (!item) {
    if (!v) {
      return [];
    }
    const at = st.stateItems.length
      ? st.stateItems[st.stateItems.length - 1].endLine
      : st.statesKeyLine + 1;
    return [
      {
        startLine: at,
        endLine: at,
        newLines: [`${st.stateIndent}${state}:`, `${st.entryIndent}${flag}: ${quoteValue(v)}`],
      },
    ];
  }
  const entry = item.entries.find((e) => e.key === flag);
  if (entry) {
    if (!v) {
      return [{ startLine: entry.line, endLine: entry.line + 1, newLines: [] }];
    }
    return [
      {
        startLine: entry.line,
        endLine: entry.line + 1,
        newLines: [`${entry.indent}${flag}: ${quoteValue(v)}`],
      },
    ];
  }
  if (!v) {
    return [];
  }
  return [
    {
      startLine: item.line + 1,
      endLine: item.line + 1,
      newLines: [`${st.entryIndent}${flag}: ${quoteValue(v)}`],
    },
  ];
}

// Emit one attribute (key + value) as YAML lines at the given indent.
// Values are parse trees: a scalar is written inline, a nested map or
// list becomes an indented block, mirroring what parseSubset reads.
function emitAttrLines(key: string, value: Node, indent: string): string[] {
  if (typeof value === 'string') {
    return [`${indent}${key}: ${quoteValue(value)}`];
  }
  const lines = [`${indent}${key}:`];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string') {
        lines.push(`${indent}  - ${quoteValue(item)}`);
      } else {
        // parseSubset never nests inside a list (a mapping entry in a
        // list is a parse error), so this only fires for hand-built
        // trees; emit the block under the item marker to stay lossless.
        lines.push(`${indent}  -`);
        if (Array.isArray(item)) {
          for (const v of item) {
            if (typeof v === 'string') {
              lines.push(`${indent}    - ${quoteValue(v)}`);
            }
          }
        } else {
          for (const [k, v] of Object.entries(item)) {
            lines.push(...emitAttrLines(k, v, indent + '    '));
          }
        }
      }
    }
  } else {
    for (const [k, v] of Object.entries(value)) {
      lines.push(...emitAttrLines(k, v, indent + '  '));
    }
  }
  return lines;
}

// Regenerate the whole flags section in map form from parsed data.
// Matrix operations normalize the section to this canonical shape:
//
//   flags:
//     motor:
//       default: 0
//     alarm:
function planFlagsSection(
  text: string,
  flags: string[],
  defaults: Record<string, string>,
  flagAttrs: Record<string, [string, Node][]> = {}
): RangeEdit[] {
  const lines = text.split(/\r\n|\r|\n/);
  const st = analyzeYaml(lines);
  if (!st) {
    return [];
  }
  const itemIndent = st.flagItems.length ? st.flagItems[0].indent : '  ';
  const childIndent = itemIndent + '  ';
  const newLines: string[] = [];
  for (const f of flags) {
    newLines.push(`${itemIndent}${f}:`);
    if (defaults[f] !== undefined) {
      newLines.push(`${childIndent}default: ${quoteValue(defaults[f])}`);
    }
    for (const [k, v] of flagAttrs[f] ?? []) {
      newLines.push(...emitAttrLines(k, v, childIndent));
    }
  }
  if (st.flagsKeyLine < 0) {
    return [
      {
        startLine: st.block.endLine,
        endLine: st.block.endLine,
        newLines: ['flags:', ...newLines],
      },
    ];
  }
  return [
    { startLine: st.flagsKeyLine + 1, endLine: st.flagsEndLine, newLines },
  ];
}

function currentFlagsData(text: string): FlagsData | null {
  const block = extractYamlBlock(text);
  return block ? parseFlagsData(block.body) : null;
}

export function planRenameFlag(text: string, from: string, to: string): RangeEdit[] {
  const target = to.trim();
  if (!validFlagName(target) || target === from) {
    return [];
  }
  const data = currentFlagsData(text);
  if (!data || data.flags.includes(target) || !data.flags.includes(from)) {
    return [];
  }
  const flags = data.flags.map((f) => (f === from ? target : f));
  const defaults: Record<string, string> = {};
  for (const [k, v] of Object.entries(data.defaults)) {
    defaults[k === from ? target : k] = v;
  }
  const flagAttrs: Record<string, [string, Node][]> = {};
  for (const [k, v] of Object.entries(data.flagAttrs)) {
    flagAttrs[k === from ? target : k] = v;
  }
  const edits = planFlagsSection(text, flags, defaults, flagAttrs);
  const lines = text.split(/\r\n|\r|\n/);
  const st = analyzeYaml(lines);
  if (st) {
    for (const s of st.stateItems) {
      for (const e of s.entries) {
        if (e.key === from) {
          const orig = lines[e.line];
          const colon = orig.indexOf(':');
          edits.push({
            startLine: e.line,
            endLine: e.line + 1,
            newLines: [`${e.indent}${target}${orig.slice(colon)}`],
          });
        }
      }
    }
  }
  return edits;
}

// A newly inserted signal starts with default 0, so every state shows a
// concrete value right away; per-state values override it in the matrix.
export function planInsertFlag(
  text: string,
  after: string | null,
  name: string
): RangeEdit[] {
  const target = name.trim();
  if (!validFlagName(target)) {
    return [];
  }
  const data = currentFlagsData(text);
  if (!data || data.flags.includes(target)) {
    return [];
  }
  const flags = [...data.flags];
  const idx = after ? flags.indexOf(after) : flags.length - 1;
  flags.splice(idx + 1, 0, target);
  const defaults = { ...data.defaults, [target]: '0' };
  return planFlagsSection(text, flags, defaults, data.flagAttrs);
}

export function planDeleteFlag(text: string, flag: string): RangeEdit[] {
  const data = currentFlagsData(text);
  if (!data || !data.flags.includes(flag)) {
    return [];
  }
  const flags = data.flags.filter((f) => f !== flag);
  const defaults = { ...data.defaults };
  delete defaults[flag];
  const edits = planFlagsSection(text, flags, defaults, data.flagAttrs);
  const lines = text.split(/\r\n|\r|\n/);
  const st = analyzeYaml(lines);
  if (st) {
    for (const s of st.stateItems) {
      for (const e of s.entries) {
        if (e.key === flag) {
          edits.push({ startLine: e.line, endLine: e.line + 1, newLines: [] });
        }
      }
    }
  }
  return edits;
}

export function planDefaultValueEdit(
  text: string,
  flag: string,
  value: string
): RangeEdit[] {
  if (value.includes('\n')) {
    return [];
  }
  const data = currentFlagsData(text);
  if (!data || !data.flags.includes(flag)) {
    return [];
  }
  const defaults = { ...data.defaults };
  const v = value.trim();
  if (v) {
    defaults[flag] = v;
  } else {
    delete defaults[flag];
  }
  return planFlagsSection(text, data.flags, defaults, data.flagAttrs);
}
