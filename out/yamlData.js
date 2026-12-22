"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SECTION_PATHS = void 0;
exports.parseSectionPath = parseSectionPath;
exports.parseSectionDirective = parseSectionDirective;
exports.extractYamlBlock = extractYamlBlock;
exports.blankYamlBlock = blankYamlBlock;
exports.parseFlagsData = parseFlagsData;
exports.planFlagValueEdit = planFlagValueEdit;
exports.planRenameFlag = planRenameFlag;
exports.planInsertFlag = planInsertFlag;
exports.planDeleteFlag = planDeleteFlag;
exports.planDefaultValueEdit = planDefaultValueEdit;
exports.parseAliases = parseAliases;
exports.parseAliasFile = parseAliasFile;
exports.planAliasEdit = planAliasEdit;
exports.DEFAULT_SECTION_PATHS = {
    flags: ['flags'],
    states: ['states'],
};
function parseSectionPath(value, fallback) {
    const parts = (value ?? '')
        .split('.')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
    return parts.length ? parts : [...fallback];
}
// A file can override the section paths for itself with a comment
// directive, so only specially-marked files deviate from the
// settings/defaults:
//   ' plantfsm: flags=OUT.SIGDEF states=OUT.SIGS
// Either key may appear alone. The first directive line wins.
function parseSectionDirective(text) {
    for (const line of text.split(/\r?\n/)) {
        const m = /^\s*'\s*plantfsm:\s*(.*)$/.exec(line);
        if (!m) {
            continue;
        }
        const out = {};
        for (const pair of m[1].split(/\s+/)) {
            const kv = /^(flags|states)=(\S+)$/.exec(pair);
            if (kv) {
                out[kv[1]] = kv[2];
            }
        }
        return out.flags || out.states ? out : undefined;
    }
    return undefined;
}
function extractYamlBlock(text) {
    const lines = text.split(/\r\n|\r|\n/);
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        if (start < 0 && t === '@startyaml') {
            start = i;
        }
        else if (start >= 0 && t === '@endyaml') {
            return { startLine: start, endLine: i, body: lines.slice(start + 1, i).join('\n') };
        }
    }
    return null;
}
// Replace the yaml block's lines with empty lines (line count preserved,
// so PlantUML source-line mapping against the original file stays exact).
function blankYamlBlock(text) {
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
// Values are written double-quoted when a plain YAML scalar would be
// ambiguous for real YAML readers: values containing a space, and
// values starting with a YAML indicator character (e.g. Verilog's
// unsized literals 'b1010 / 'hFF, or a leading ! & * #). Already-quoted
// values are left as they are.
const YAML_INDICATOR_START = /^[\'"!&*#\[\]{},|>%@`]/;
function quoteValue(v) {
    if (v.startsWith('"') && v.endsWith('"')) {
        return v;
    }
    if (v.includes(' ') || YAML_INDICATOR_START.test(v) || v.startsWith('- ')) {
        return '"' + v + '"';
    }
    return v;
}
function parseScalar(raw) {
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
function parseSubset(body) {
    const root = {};
    const stack = [{ indent: -1, container: root }];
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
        }
        else {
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
            const child = isList ? [] : {};
            top[key] = child;
            stack.push({ indent, container: child });
        }
    }
    return root;
}
function parseFlagsData(body, paths = exports.DEFAULT_SECTION_PATHS) {
    let root;
    try {
        root = parseSubset(body);
    }
    catch (e) {
        return { flags: [], flagAttrs: {}, defaults: {}, states: {}, error: String(e instanceof Error ? e.message : e) };
    }
    if (typeof root !== 'object' || Array.isArray(root)) {
        return { flags: [], flagAttrs: {}, defaults: {}, states: {}, error: 'root must be a mapping' };
    }
    const out = { flags: [], flagAttrs: {}, defaults: {}, states: {} };
    const nav = (path) => {
        let node = root;
        for (const key of path) {
            if (!node || typeof node !== 'object' || Array.isArray(node)) {
                return undefined;
            }
            node = node[key];
        }
        return node;
    };
    const flagsNode = nav(paths.flags);
    if (Array.isArray(flagsNode)) {
        out.flags = flagsNode.map((v) => String(v));
    }
    else if (flagsNode && typeof flagsNode === 'object') {
        // Map form: each flag may carry a `default:` (initial) value.
        out.flags = Object.keys(flagsNode);
        for (const [name, spec] of Object.entries(flagsNode)) {
            if (spec && typeof spec === 'object' && !Array.isArray(spec)) {
                const pairs = [];
                for (const [k, v] of Object.entries(spec)) {
                    if (k === 'default' && typeof v === 'string') {
                        out.defaults[name] = v;
                    }
                    else {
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
    const statesNode = nav(paths.states);
    if (statesNode && typeof statesNode === 'object' && !Array.isArray(statesNode)) {
        for (const [state, vals] of Object.entries(statesNode)) {
            const rec = {};
            if (vals && typeof vals === 'object' && !Array.isArray(vals)) {
                for (const [k, v] of Object.entries(vals)) {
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
function indentOf(line) {
    const m = line.match(/^\s*/);
    return m ? m[0] : '';
}
// Locates the flags / states sections wherever the configured key
// paths put them. A key-path stack is tracked by indentation, so
// sections may sit at the root (flags:) or nested (OUT.SIGDEF:).
// Item parsing inside a section is indent-relative, as before.
function analyzeYaml(lines, paths = exports.DEFAULT_SECTION_PATHS) {
    const text = lines.join('\n');
    const block = extractYamlBlock(text);
    if (!block) {
        return null;
    }
    const st = {
        block,
        flagsKeyLine: -1,
        flagsKeyIndent: '',
        flagsEndLine: -1,
        flagItems: [],
        statesKeyLine: -1,
        statesKeyIndent: '',
        stateItems: [],
        stateIndent: '  ',
        entryIndent: '    ',
    };
    const eqPath = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const stack = [];
    let section = null;
    let sectionIndent = -1;
    let curState = null;
    let curFlag = null;
    for (let i = block.startLine + 1; i < block.endLine; i++) {
        const raw = lines[i];
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('#')) {
            continue;
        }
        const indent = indentOf(raw);
        const ind = indent.length;
        while (stack.length && stack[stack.length - 1].indent >= ind) {
            stack.pop();
        }
        if (section && ind <= sectionIndent) {
            if (section === 'flags' && st.flagsEndLine < 0) {
                st.flagsEndLine = i;
            }
            section = null;
            curState = null;
            curFlag = null;
        }
        const li = trimmed.match(/^-\s+(.*)$/);
        const km = li ? null : trimmed.match(/^([^:]+):\s*(.*)$/);
        if (km && section === null) {
            const key = parseScalar(km[1].trim());
            const fullPath = [...stack.map((s) => s.key), key];
            if (eqPath(fullPath, paths.flags)) {
                section = 'flags';
                sectionIndent = ind;
                st.flagsKeyLine = i;
                st.flagsKeyIndent = indent;
            }
            else if (eqPath(fullPath, paths.states)) {
                section = 'states';
                sectionIndent = ind;
                st.statesKeyLine = i;
                st.statesKeyIndent = indent;
                st.stateIndent = indent + '  ';
                st.entryIndent = indent + '    ';
            }
            if (section) {
                if (km[2] === '') {
                    stack.push({ indent: ind, key });
                }
                continue;
            }
        }
        if (km && km[2] === '') {
            stack.push({ indent: ind, key: parseScalar(km[1].trim()) });
        }
        if (section === 'flags') {
            if (li) {
                curFlag = { name: parseScalar(li[1]), line: i, endLine: i + 1, indent };
                st.flagItems.push(curFlag);
                continue;
            }
            if (km && curFlag && ind > curFlag.indent.length) {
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
            if (!km) {
                continue;
            }
            if (!curState || ind <= curState.indent.length) {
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
            }
            else {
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
// Finds a key path's parent (all but the last segment) as a block
// opener line, for creating a missing section in the right place.
// Returns where content may be inserted (the end of the parent
// block) and the parent's indent, or null when the parent path
// does not exist.
function findPathParent(lines, block, parentPath) {
    if (!parentPath.length) {
        return { endLine: block.endLine, indent: '' };
    }
    const stack = [];
    const eqPath = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    let found = null;
    for (let i = block.startLine + 1; i < block.endLine; i++) {
        const raw = lines[i];
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('#')) {
            continue;
        }
        const ind = indentOf(raw).length;
        while (stack.length && stack[stack.length - 1].indent >= ind) {
            stack.pop();
        }
        const km = trimmed.match(/^([^:]+):\s*(.*)$/);
        if (km && km[2] === '') {
            const key = parseScalar(km[1].trim());
            const fullPath = [...stack.map((s) => s.key), key];
            if (eqPath(fullPath, parentPath)) {
                found = { indent: ind, line: i };
            }
            stack.push({ indent: ind, key });
        }
    }
    if (!found) {
        return null;
    }
    let endLine = block.endLine;
    for (let i = found.line + 1; i < block.endLine; i++) {
        const raw = lines[i];
        if (!raw.trim() || raw.trim().startsWith('#')) {
            continue;
        }
        if (indentOf(raw).length <= found.indent) {
            endLine = i;
            break;
        }
    }
    return { endLine, indent: indentOf(lines[found.line]) };
}
// Builds the edit that creates a missing section (with any missing
// ancestor keys) at the configured path. `content` receives the
// item indent and returns the section's content lines.
function planCreateSection(lines, st, path, content) {
    const parentPath = path.slice(0, -1);
    const key = path[path.length - 1];
    const parent = findPathParent(lines, st.block, parentPath);
    if (parent) {
        const keyIndent = parentPath.length ? parent.indent + '  ' : '';
        return [
            {
                startLine: parent.endLine,
                endLine: parent.endLine,
                newLines: [`${keyIndent}${key}:`, ...content(keyIndent + '  ')],
            },
        ];
    }
    const chain = [];
    for (let d = 0; d < path.length; d++) {
        chain.push(`${'  '.repeat(d)}${path[d]}:`);
    }
    return [
        {
            startLine: st.block.endLine,
            endLine: st.block.endLine,
            newLines: [...chain, ...content('  '.repeat(path.length))],
        },
    ];
}
function validFlagName(name) {
    return !!name && !name.includes(':') && !name.startsWith('-') && !name.includes('\n');
}
function planFlagValueEdit(text, state, flag, value, paths = exports.DEFAULT_SECTION_PATHS) {
    if (!state || !validFlagName(flag) || value.includes('\n')) {
        return [];
    }
    const lines = text.split(/\r\n|\r|\n/);
    const st = analyzeYaml(lines, paths);
    if (!st) {
        return [];
    }
    const v = value.trim();
    if (st.statesKeyLine < 0) {
        if (!v) {
            return [];
        }
        return planCreateSection(lines, st, paths.states, (itemIndent) => [
            `${itemIndent}${state}:`,
            `${itemIndent}  ${flag}: ${quoteValue(v)}`,
        ]);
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
function emitAttrLines(key, value, indent) {
    if (typeof value === 'string') {
        return [`${indent}${key}: ${quoteValue(value)}`];
    }
    const lines = [`${indent}${key}:`];
    if (Array.isArray(value)) {
        for (const item of value) {
            if (typeof item === 'string') {
                lines.push(`${indent}  - ${quoteValue(item)}`);
            }
            else {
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
                }
                else {
                    for (const [k, v] of Object.entries(item)) {
                        lines.push(...emitAttrLines(k, v, indent + '    '));
                    }
                }
            }
        }
    }
    else {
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
function planFlagsSection(text, flags, defaults, flagAttrs = {}, paths = exports.DEFAULT_SECTION_PATHS) {
    const lines = text.split(/\r\n|\r|\n/);
    const st = analyzeYaml(lines, paths);
    if (!st) {
        return [];
    }
    const build = (itemIndent) => {
        const childIndent = itemIndent + '  ';
        const out = [];
        for (const f of flags) {
            out.push(`${itemIndent}${f}:`);
            if (defaults[f] !== undefined) {
                out.push(`${childIndent}default: ${quoteValue(defaults[f])}`);
            }
            for (const [k, v] of flagAttrs[f] ?? []) {
                out.push(...emitAttrLines(k, v, childIndent));
            }
        }
        return out;
    };
    if (st.flagsKeyLine < 0) {
        return planCreateSection(lines, st, paths.flags, build);
    }
    const itemIndent = st.flagItems.length
        ? st.flagItems[0].indent
        : st.flagsKeyIndent + '  ';
    return [
        {
            startLine: st.flagsKeyLine + 1,
            endLine: st.flagsEndLine,
            newLines: build(itemIndent),
        },
    ];
}
function currentFlagsData(text, paths = exports.DEFAULT_SECTION_PATHS) {
    const block = extractYamlBlock(text);
    return block ? parseFlagsData(block.body, paths) : null;
}
function planRenameFlag(text, from, to, paths = exports.DEFAULT_SECTION_PATHS) {
    const target = to.trim();
    if (!validFlagName(target) || target === from) {
        return [];
    }
    const data = currentFlagsData(text, paths);
    if (!data || data.flags.includes(target) || !data.flags.includes(from)) {
        return [];
    }
    const flags = data.flags.map((f) => (f === from ? target : f));
    const defaults = {};
    for (const [k, v] of Object.entries(data.defaults)) {
        defaults[k === from ? target : k] = v;
    }
    const flagAttrs = {};
    for (const [k, v] of Object.entries(data.flagAttrs)) {
        flagAttrs[k === from ? target : k] = v;
    }
    const edits = planFlagsSection(text, flags, defaults, flagAttrs, paths);
    const lines = text.split(/\r\n|\r|\n/);
    const st = analyzeYaml(lines, paths);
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
function planInsertFlag(text, after, name, paths = exports.DEFAULT_SECTION_PATHS, defaultValue = '0') {
    const target = name.trim();
    if (!validFlagName(target)) {
        return [];
    }
    const data = currentFlagsData(text, paths);
    if (!data) {
        // No @startyaml block yet: create one holding just this flag.
        const section = ['@startyaml'];
        paths.flags.forEach((key, i) => {
            section.push('  '.repeat(i) + key + ':');
        });
        const indent = '  '.repeat(paths.flags.length);
        section.push(`${indent}${target}:`);
        section.push(`${indent}  default: ${quoteValue(defaultValue)}`);
        section.push('@endyaml');
        const lines = text.split(/\r\n|\r|\n/);
        if (lines[lines.length - 1] === '') {
            return [
                {
                    startLine: lines.length - 1,
                    endLine: lines.length - 1,
                    newLines: ['', ...section],
                },
            ];
        }
        return [
            {
                startLine: lines.length - 1,
                endLine: lines.length,
                newLines: [lines[lines.length - 1], '', ...section],
            },
        ];
    }
    if (data.flags.includes(target)) {
        return [];
    }
    const flags = [...data.flags];
    const idx = after ? flags.indexOf(after) : flags.length - 1;
    flags.splice(idx + 1, 0, target);
    const defaults = { ...data.defaults, [target]: defaultValue };
    return planFlagsSection(text, flags, defaults, data.flagAttrs, paths);
}
function planDeleteFlag(text, flag, paths = exports.DEFAULT_SECTION_PATHS) {
    const data = currentFlagsData(text, paths);
    if (!data || !data.flags.includes(flag)) {
        return [];
    }
    const flags = data.flags.filter((f) => f !== flag);
    const defaults = { ...data.defaults };
    delete defaults[flag];
    const edits = planFlagsSection(text, flags, defaults, data.flagAttrs, paths);
    const lines = text.split(/\r\n|\r|\n/);
    const st = analyzeYaml(lines, paths);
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
function planDefaultValueEdit(text, flag, value, paths = exports.DEFAULT_SECTION_PATHS) {
    if (value.includes('\n')) {
        return [];
    }
    const data = currentFlagsData(text, paths);
    if (!data || !data.flags.includes(flag)) {
        return [];
    }
    const defaults = { ...data.defaults };
    const v = value.trim();
    if (v) {
        defaults[flag] = v;
    }
    else {
        delete defaults[flag];
    }
    return planFlagsSection(text, data.flags, defaults, data.flagAttrs, paths);
}
function stringEntries(node) {
    const out = {};
    if (node && typeof node === 'object' && !Array.isArray(node)) {
        for (const [k, v] of Object.entries(node)) {
            if (typeof v === 'string') {
                out[k] = v;
            }
        }
    }
    return out;
}
function parseAliases(body) {
    try {
        const root = parseSubset(body);
        if (typeof root !== 'object' || Array.isArray(root)) {
            return { aliases: {} };
        }
        const entries = stringEntries(root['aliases']);
        const file = entries['FILE'];
        delete entries['FILE'];
        return { aliases: entries, file };
    }
    catch {
        return { aliases: {} };
    }
}
function parseAliasFile(text) {
    try {
        const root = parseSubset(text);
        if (typeof root !== 'object' || Array.isArray(root)) {
            return {};
        }
        return stringEntries(root);
    }
    catch {
        return {};
    }
}
// Plan writing one alias definition into the inline `aliases:`
// section. Empty definition deletes the inline entry (a FILE
// definition, if any, then shows through again). Creates the
// section — or the whole @startyaml block — when missing.
function planAliasEdit(text, name, definition) {
    const def = definition.trim();
    const lines = text.split(/\r\n|\r|\n/);
    const keyText = /^[A-Za-z0-9_.-]+$/.test(name) ? name : `"${name}"`;
    const entryLine = (indent) => `${indent}${keyText}: "${def}"`;
    const block = extractYamlBlock(text);
    if (!block) {
        if (!def) {
            return [];
        }
        const section = ['', '@startyaml', 'aliases:', entryLine('  '), '@endyaml'];
        if (lines[lines.length - 1] === '') {
            return [
                {
                    startLine: lines.length - 1,
                    endLine: lines.length - 1,
                    newLines: section.slice(1),
                },
            ];
        }
        return [
            {
                startLine: lines.length - 1,
                endLine: lines.length,
                newLines: [lines[lines.length - 1], ...section],
            },
        ];
    }
    // Find the root-level aliases: section inside the block.
    let sectionLine = -1;
    for (let i = block.startLine + 1; i < block.endLine; i++) {
        if (/^aliases\s*:\s*(#.*)?$/.test(lines[i])) {
            sectionLine = i;
            break;
        }
    }
    if (sectionLine < 0) {
        if (!def) {
            return [];
        }
        return [
            {
                startLine: block.endLine,
                endLine: block.endLine,
                newLines: ['aliases:', entryLine('  ')],
            },
        ];
    }
    // Entries: indented lines until the next root-level key.
    let lastEntry = sectionLine;
    let entryIndent = '  ';
    for (let i = sectionLine + 1; i < block.endLine; i++) {
        const raw = lines[i];
        if (!raw.trim() || raw.trimStart().startsWith('#')) {
            continue;
        }
        const indent = raw.length - raw.trimStart().length;
        if (indent === 0) {
            break;
        }
        lastEntry = i;
        const m = /^(\s+)("[^"]*"|'[^']*'|[^:\s][^:]*?)\s*:/.exec(raw);
        if (m) {
            entryIndent = m[1];
            const key = m[2].replace(/^["']|["']$/g, '');
            if (key === name) {
                return def
                    ? [{ startLine: i, endLine: i + 1, newLines: [entryLine(m[1])] }]
                    : [{ startLine: i, endLine: i + 1, newLines: [] }];
            }
        }
    }
    if (!def) {
        return [];
    }
    return [
        {
            startLine: lastEntry + 1,
            endLine: lastEntry + 1,
            newLines: [entryLine(entryIndent)],
        },
    ];
}
//# sourceMappingURL=yamlData.js.map