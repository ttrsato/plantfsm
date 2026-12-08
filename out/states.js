"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripDescriptionLines = stripDescriptionLines;
exports.computeCompositeStates = computeCompositeStates;
exports.computeEdges = computeEdges;
exports.computeCompositeBlocks = computeCompositeBlocks;
exports.computeCompositeChildren = computeCompositeChildren;
exports.computeStateLines = computeStateLines;
const NON_STATE_PREFIX = new Set([
    'note', 'state', 'skinparam', 'title', 'legend', 'header', 'footer',
    'caption', 'hide', 'show', 'scale', 'sprite', 'style', 'left', 'right',
    'top', 'bottom', 'center',
]);
// For the "hide comments" view: turns every state description line into a
// PlantUML comment (prefix '), keeping the line count identical so the
// SVG data-source-line mapping stays valid against the original source.
function stripDescriptionLines(text) {
    const names = new Set(Object.keys(computeStateLines(text)));
    const lines = text.split(/\r\n|\r|\n/);
    return lines
        .map((line) => {
        const m = line.match(/^\s*([A-Za-z_][\w.]*)\s*:/);
        if (!m) {
            return line;
        }
        const short = m[1].split('.').pop();
        if (NON_STATE_PREFIX.has(m[1]) || !names.has(short)) {
            return line;
        }
        const arrow = line.match(ARROW_RE);
        const colon = line.indexOf(':');
        if (arrow && arrow.index !== undefined && arrow.index < colon) {
            return line;
        }
        return "'" + line;
    })
        .join('\n');
}
// Maps each state (short name or display name) to the source line the
// preview should treat as its home line. Needed because with
// `hide empty description`, PlantUML emits no <g class="entity"> group
// for description-less states, so the webview must locate them by name.
// Precedence mirrors PlantUML's data-source-line: declaration first,
// then description line, then first appearance in a transition.
const ARROW_RE = /-\[[^\]]*\][a-z]*-+>|--?[a-z]*-*>/;
// PlantUML comment lines (first non-space char is ') never
// contribute states, edges or braces to the scans below.
const COMMENT_RE = /^\s*'/;
const SKIP = new Set(['[*]', '[H]', '[H*]']);
function cleanToken(tok) {
    return tok
        .replace(/##\[[^\]]*\]/g, '')
        .replace(/##[A-Za-z0-9#]+/g, '')
        .replace(/#[A-Za-z0-9]+/g, '')
        .replace(/<<[^>]*>>/g, '')
        .trim();
}
function endpointName(segment, fromStart) {
    const tokens = segment.split(/\s+/).map(cleanToken).filter(Boolean);
    if (!tokens.length) {
        return null;
    }
    const tok = fromStart ? tokens[0] : tokens[tokens.length - 1];
    if (SKIP.has(tok)) {
        return null;
    }
    if (/^[A-Za-z_][\w.]*$/.test(tok)) {
        const parts = tok.split('.');
        return parts[parts.length - 1];
    }
    return null;
}
// Names of composite states: states whose { } block mentions another
// state (a declaration, a description line, or a transition endpoint
// inside the block). Composites carry no flag values of their own —
// only leaf states do — so the viewer needs this set to leave parent
// rows out of the flags matrix and flag tooltips.
function computeCompositeStates(text) {
    const lines = text.split(/\r\n|\r|\n/);
    const composites = new Set();
    // Stack of open blocks; an entry is the state that opened the block,
    // or null for a non-state block (skinparam, style, ...). A state is
    // composite when another state is mentioned while it is the
    // innermost open state block.
    const stack = [];
    const mention = (name) => {
        if (!name) {
            return;
        }
        for (let i = stack.length - 1; i >= 0; i--) {
            const owner = stack[i];
            if (owner) {
                if (owner !== name) {
                    composites.add(owner);
                }
                break;
            }
        }
    };
    lines.forEach((line) => {
        if (COMMENT_RE.test(line)) {
            return;
        }
        const decl = line.match(/^\s*state\s+(?:"([^"]*)"\s+as\s+)?([A-Za-z_][\w]*)/);
        if (decl) {
            mention(decl[2]);
            if (decl[1]) {
                mention(decl[1]);
            }
        }
        else if (!ARROW_RE.test(line)) {
            const desc = line.match(/^\s*([A-Za-z_][\w.]*)\s*:/);
            if (desc) {
                mention(desc[1].split('.').pop());
            }
        }
        const m = line.match(ARROW_RE);
        if (m && m.index !== undefined) {
            mention(endpointName(line.slice(0, m.index), false));
            const rest = line.slice(m.index + m[0].length);
            const colon = rest.indexOf(':');
            mention(endpointName(colon >= 0 ? rest.slice(0, colon) : rest, true));
        }
        // Update the stack after mentions, so a block's opener does not
        // count as its own content.
        const opens = (line.match(/\{/g) || []).length;
        const closes = (line.match(/\}/g) || []).length;
        if (opens > closes) {
            for (let k = 0; k < opens - closes; k++) {
                stack.push(decl && k === 0 ? decl[2] : null);
            }
        }
        else if (closes > opens) {
            for (let k = 0; k < closes - opens; k++) {
                stack.pop();
            }
        }
    });
    return [...composites];
}
function edgeEndpoint(segment, fromStart, isFrom) {
    const tokens = segment.split(/\s+/).map(cleanToken).filter(Boolean);
    if (!tokens.length) {
        return null;
    }
    const tok = fromStart ? tokens[0] : tokens[tokens.length - 1];
    if (tok === '[*]') {
        // The start pseudo-state on the left, the end one on the right;
        // names match the SVG groups' data-qualified-name.
        return isFrom ? '.start.' : '.end.';
    }
    if (SKIP.has(tok)) {
        return null;
    }
    if (/^[A-Za-z_][\w.]*$/.test(tok)) {
        const parts = tok.split('.');
        return parts[parts.length - 1];
    }
    return null;
}
// All transitions as (source line, from, to) with short state names.
// The webview needs the graph itself for the focus view: the SVG
// link groups only carry opaque entity ids, not state names, but
// they do carry data-source-line, so edges keyed by line can be
// matched back to the drawn arcs.
function computeEdges(text) {
    const lines = text.split(/\r\n|\r|\n/);
    const out = [];
    lines.forEach((line, i) => {
        if (COMMENT_RE.test(line)) {
            return;
        }
        const m = line.match(ARROW_RE);
        if (!m || m.index === undefined) {
            return;
        }
        const rest = line.slice(m.index + m[0].length);
        const colon = rest.indexOf(':');
        out.push({
            line: i,
            from: edgeEndpoint(line.slice(0, m.index), false, true),
            to: edgeEndpoint(colon >= 0 ? rest.slice(0, colon) : rest, true, false),
        });
    });
    return out;
}
// Line ranges of composite state blocks: the `state X {` line and
// its matching `}` line (0-based). Same brace tracking as
// computeCompositeStates; non-state blocks are tracked as
// anonymous frames so nesting stays balanced.
function computeCompositeBlocks(text) {
    const lines = text.split(/\r\n|\r|\n/);
    const blocks = [];
    const stack = [];
    lines.forEach((line, idx) => {
        if (COMMENT_RE.test(line)) {
            return;
        }
        const decl = line.match(/^\s*state\s+(?:"([^"]*)"\s+as\s+)?([A-Za-z_][\w]*)/);
        const opens = (line.match(/\{/g) || []).length;
        const closes = (line.match(/\}/g) || []).length;
        if (opens > closes) {
            for (let k = 0; k < opens - closes; k++) {
                stack.push({
                    name: decl && k === 0 ? decl[2] : null,
                    startLine: idx,
                });
            }
        }
        else if (closes > opens) {
            for (let k = 0; k < closes - opens; k++) {
                const frame = stack.pop();
                if (frame && frame.name) {
                    blocks.push({
                        name: frame.name,
                        startLine: frame.startLine,
                        endLine: idx,
                    });
                }
            }
        }
    });
    return blocks;
}
// Direct children of each composite state (short names, in source
// order). Same brace-block pass as computeCompositeStates, but it
// records which states were mentioned inside which parent. The
// webview uses it to expand composite endpoints for path tracing.
//
// A transition written inside a block can point OUT of it
// (`B --> Done` inside `state Active { ... }`): the target is not
// a child. Names that are declared, described or referenced at
// the top level anywhere in the file are therefore collected
// first and never counted as children.
function computeCompositeChildren(text) {
    const lines = text.split(/\r\n|\r|\n/);
    const scanLine = (line, stack, visit, visitQualified) => {
        const decl = line.match(/^\s*state\s+(?:"([^"]*)"\s+as\s+)?([A-Za-z_][\w]*)/);
        if (decl) {
            visit(decl[2], stack.length);
            if (decl[1]) {
                visit(decl[1], stack.length);
            }
        }
        else if (!ARROW_RE.test(line)) {
            const desc = line.match(/^\s*([A-Za-z_][\w.]*)\s*:/);
            if (desc) {
                if (desc[1].includes('.')) {
                    const parts = desc[1].split('.');
                    visitQualified(parts[0], parts[parts.length - 1]);
                }
                else {
                    visit(desc[1], stack.length);
                }
            }
        }
        const m = line.match(ARROW_RE);
        if (m && m.index !== undefined) {
            // A qualified endpoint (Running.Fast) proves the child
            // relationship instead of marking the short name top-level.
            const rawToken = (segment, fromStart) => {
                const tokens = segment.split(/\s+/).filter(Boolean);
                if (!tokens.length) {
                    return null;
                }
                const tok = fromStart ? tokens[0] : tokens[tokens.length - 1];
                return tok.replace(/^["']|["']$/g, '');
            };
            const visitEndpoint = (segment, fromStart) => {
                const raw = rawToken(segment, fromStart);
                if (raw && raw.includes('.')) {
                    const parts = raw.split('.');
                    visitQualified(parts[0], parts[parts.length - 1]);
                }
                else {
                    visit(endpointName(segment, fromStart), stack.length);
                }
            };
            visitEndpoint(line.slice(0, m.index), false);
            const rest = line.slice(m.index + m[0].length);
            const colon = rest.indexOf(':');
            visitEndpoint(colon >= 0 ? rest.slice(0, colon) : rest, true);
        }
        const opens = (line.match(/\{/g) || []).length;
        const closes = (line.match(/\}/g) || []).length;
        if (opens > closes) {
            for (let k = 0; k < opens - closes; k++) {
                stack.push(decl && k === 0 ? decl[2] : null);
            }
        }
        else if (closes > opens) {
            for (let k = 0; k < closes - opens; k++) {
                stack.pop();
            }
        }
    };
    // Pass 1: names that live at the top level.
    const topLevel = new Set();
    {
        const stack = [];
        lines.forEach((line) => {
            if (COMMENT_RE.test(line)) {
                return;
            }
            scanLine(line, stack, (name, depth) => {
                if (name && depth === 0) {
                    topLevel.add(name);
                }
            }, () => { });
        });
    }
    const children = {};
    const stack = [];
    const mention = (name) => {
        if (!name || topLevel.has(name)) {
            return;
        }
        for (let i = stack.length - 1; i >= 0; i--) {
            const owner = stack[i];
            if (owner) {
                if (owner !== name) {
                    const list = (children[owner] = children[owner] || []);
                    if (!list.includes(name)) {
                        list.push(name);
                    }
                }
                break;
            }
        }
    };
    const addChild = (parent, child) => {
        if (!child || parent === child) {
            return;
        }
        const list = (children[parent] = children[parent] || []);
        if (!list.includes(child)) {
            list.push(child);
        }
    };
    lines.forEach((line) => {
        if (COMMENT_RE.test(line)) {
            return;
        }
        scanLine(line, stack, (name) => mention(name), (head, child) => addChild(head, child));
    });
    return children;
}
function computeStateLines(text) {
    const lines = text.split(/\r\n|\r|\n/);
    const out = {};
    const record = (name, line) => {
        if (name && !(name in out)) {
            out[name] = line;
        }
    };
    // Pass 1: declarations and description lines.
    lines.forEach((line, i) => {
        if (COMMENT_RE.test(line)) {
            return;
        }
        const decl = line.match(/^\s*state\s+(?:"([^"]*)"\s+as\s+)?([A-Za-z_][\w]*)/);
        if (decl) {
            record(decl[2], i);
            if (decl[1]) {
                record(decl[1], i);
            }
            return;
        }
        if (!ARROW_RE.test(line)) {
            const desc = line.match(/^\s*([A-Za-z_][\w.]*)\s*:/);
            if (desc) {
                const parts = desc[1].split('.');
                record(parts[parts.length - 1], i);
            }
        }
    });
    // Pass 2: transition endpoints (first appearance).
    lines.forEach((line, i) => {
        if (COMMENT_RE.test(line)) {
            return;
        }
        const m = line.match(ARROW_RE);
        if (!m || m.index === undefined) {
            return;
        }
        record(endpointName(line.slice(0, m.index), false), i);
        const rest = line.slice(m.index + m[0].length);
        const colon = rest.indexOf(':');
        record(endpointName(colon >= 0 ? rest.slice(0, colon) : rest, true), i);
    });
    return out;
}
//# sourceMappingURL=states.js.map