"use strict";
// Pure helpers for attribute editing (no vscode import, unit-testable).
// Transition attributes are the PlantUML label parts: event [guard] / action.
// State attributes are the name plus entry/exit/do description lines:
//   Idle : entry / motor off
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseTransitionLabel = parseTransitionLabel;
exports.parsePriority = parsePriority;
exports.normalizePriority = normalizePriority;
exports.composeWithPriority = composeWithPriority;
exports.composeTransitionLabel = composeTransitionLabel;
exports.rewriteTransitionLineRaw = rewriteTransitionLineRaw;
exports.rewriteTransitionLine = rewriteTransitionLine;
exports.findDescriptionLines = findDescriptionLines;
exports.extractStateDescription = extractStateDescription;
exports.planStateDescriptionEdits = planStateDescriptionEdits;
exports.arrowDirectionOf = arrowDirectionOf;
exports.parseArrowStyle = parseArrowStyle;
exports.rewriteArrowStyle = rewriteArrowStyle;
exports.findStateDeclaration = findStateDeclaration;
exports.parseStateStyle = parseStateStyle;
exports.composeStateStyleSuffix = composeStateStyleSuffix;
exports.planStateStyleEdit = planStateStyleEdit;
exports.planRenameEdits = planRenameEdits;
exports.shortNameOf = shortNameOf;
function parseTransitionLabel(label) {
    let rest = (label || '').trim();
    let action = '';
    let guard = '';
    const slash = rest.indexOf('/');
    if (slash >= 0) {
        action = rest.slice(slash + 1).trim();
        rest = rest.slice(0, slash).trim();
    }
    const open = rest.indexOf('[');
    const close = rest.lastIndexOf(']');
    if (open >= 0 && close > open) {
        guard = rest.slice(open + 1, close).trim();
        rest = (rest.slice(0, open) + ' ' + rest.slice(close + 1)).trim();
    }
    return { event: rest, guard, action };
}
// Transition priority convention: a label starting with "N. "
// (N = a number) carries priority N; "OTHERS. " means "otherwise".
// The priority is edited in its own form field and written back
// as the label prefix; empty means no prefix. A dot not followed
// by a space (e.g. "1.5V") is not a priority.
function parsePriority(label) {
    const m = (label || '').match(/^\s*(\d+|OTHERS)\.(?:\s+([\s\S]*))?$/);
    if (!m) {
        return { priority: '', rest: label || '' };
    }
    return { priority: m[1], rest: m[2] ?? '' };
}
function normalizePriority(value) {
    const v = (value || '').trim();
    if (/^\d+$/.test(v)) {
        return v;
    }
    if (/^others$/i.test(v)) {
        return 'OTHERS';
    }
    return '';
}
function composeWithPriority(priority, label) {
    const p = normalizePriority(priority);
    const l = (label || '').trim();
    if (!p) {
        return l;
    }
    return l ? `${p}. ${l}` : `${p}.`;
}
function composeTransitionLabel(p) {
    const parts = [];
    if (p.event.trim()) {
        parts.push(p.event.trim());
    }
    if (p.guard.trim()) {
        parts.push(`[${p.guard.trim()}]`);
    }
    let out = parts.join(' ');
    if (p.action.trim()) {
        out = out ? `${out} / ${p.action.trim()}` : `/ ${p.action.trim()}`;
    }
    return out;
}
function findLabelColon(line) {
    const m = line.match(/-\[[^\]]*\][a-z]*-+>|--?[a-z]*-*>/);
    if (!m || m.index === undefined) {
        return -1;
    }
    return line.indexOf(':', m.index + m[0].length);
}
function rewriteTransitionLineRaw(line, rawLabel, arrowStyle) {
    const withArrow = arrowStyle ? rewriteArrowStyle(line, arrowStyle) : line;
    const label = (rawLabel || '').trim();
    const colon = findLabelColon(withArrow);
    if (colon >= 0) {
        const head = withArrow.slice(0, colon).trimEnd();
        return label ? `${head} : ${label}` : head;
    }
    return label ? `${withArrow.trimEnd()} : ${label}` : withArrow;
}
function rewriteTransitionLine(line, p, arrowStyle, priority) {
    const withArrow = arrowStyle ? rewriteArrowStyle(line, arrowStyle) : line;
    const label = composeWithPriority(priority ?? '', composeTransitionLabel(p));
    const colon = findLabelColon(withArrow);
    if (colon >= 0) {
        const head = withArrow.slice(0, colon).trimEnd();
        return label ? `${head} : ${label}` : head;
    }
    return label ? `${withArrow.trimEnd()} : ${label}` : withArrow;
}
// State comment = the state's PlantUML description lines, free-form.
//   Idle : entry / motor off
//   Idle : メモ書き
// The form edits them as one multi-line text; no structure is imposed.
function descriptionLineRegex(shortName) {
    const esc = shortName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^\\s*(?:[\\w.]+\\.)?${esc}\\s*:\\s?(.*)$`);
}
function findDescriptionLines(lines, shortName) {
    const re = descriptionLineRegex(shortName);
    const out = [];
    lines.forEach((line, i) => {
        // A line with an arrow before the colon is a transition, not a description.
        const arrow = line.search(/-\[[^\]]*\][a-z]*-+>|--?[a-z]*-*>/);
        const colon = line.indexOf(':');
        if (arrow >= 0 && colon > arrow) {
            return;
        }
        if (re.test(line)) {
            out.push(i);
        }
    });
    return out;
}
function extractStateDescription(lines, shortName) {
    const re = descriptionLineRegex(shortName);
    return findDescriptionLines(lines, shortName)
        .map((i) => (lines[i].match(re)?.[1] ?? '').trimEnd())
        .join('\n');
}
function planStateDescriptionEdits(lines, shortName, sourceLine, comment) {
    const existing = findDescriptionLines(lines, shortName);
    const rawLines = comment.replace(/\r\n/g, '\n').split('\n');
    while (rawLines.length && rawLines[rawLines.length - 1].trim() === '') {
        rawLines.pop();
    }
    const texts = rawLines.map((l) => l.trim() === '' ? `${shortName} :` : `${shortName} : ${l.trimEnd()}`);
    const ops = [];
    const shared = Math.min(existing.length, texts.length);
    for (let i = 0; i < shared; i++) {
        if (lines[existing[i]] !== texts[i]) {
            ops.push({ kind: 'replace', line: existing[i], text: texts[i] });
        }
    }
    for (let i = shared; i < existing.length; i++) {
        ops.push({ kind: 'delete', line: existing[i] });
    }
    if (texts.length > existing.length) {
        const extra = texts.slice(existing.length);
        const anchor = existing.length ? existing[existing.length - 1] : sourceLine;
        ops.push({ kind: 'insertAfter', line: anchor, text: extra.join('\n') });
    }
    return ops;
}
const ARROW_RE = /-\[[^\]]*\][a-z]*-+>|--?[a-z]*-*>/;
const DIRECTIONS = {
    up: 'up',
    down: 'down',
    left: 'left',
    right: 'right',
    u: 'up',
    d: 'down',
    l: 'left',
    r: 'right',
};
function arrowDirectionOf(token) {
    const m = token.match(/^-\[[^\]]*\]([a-z]*)-+>$/) ||
        token.match(/^--?([a-z]*)-*>$/);
    return m ? DIRECTIONS[m[1]] || '' : '';
}
function parseArrowStyle(line) {
    const out = { color: '', lineStyle: '', thickness: '', direction: '', length: 2 };
    const arrow = line.match(ARROW_RE);
    if (arrow) {
        out.direction = arrowDirectionOf(arrow[0]);
        out.length = (arrow[0].match(/-/g) || []).length;
    }
    const start = line.indexOf('-[');
    if (start < 0) {
        return out;
    }
    const end = line.indexOf(']', start);
    if (end < 0) {
        return out;
    }
    for (const raw of line.slice(start + 2, end).split(',')) {
        const tok = raw.trim();
        if (!tok) {
            continue;
        }
        if (tok.startsWith('#')) {
            out.color = tok.slice(1);
        }
        else if (tok === 'dashed' || tok === 'dotted' || tok === 'bold') {
            out.lineStyle = tok;
        }
        else if (tok.startsWith('thickness=')) {
            out.thickness = tok.slice('thickness='.length);
        }
    }
    return out;
}
function rewriteArrowStyle(line, style) {
    const m = line.match(ARROW_RE);
    if (!m || m.index === undefined) {
        return line;
    }
    const token = m[0];
    const direction = style.direction !== undefined
        ? DIRECTIONS[style.direction.trim()] || ''
        : arrowDirectionOf(token);
    const parts = [];
    if (style.color.trim()) {
        const c = style.color.trim();
        parts.push(c.startsWith('#') ? c : `#${c}`);
    }
    if (style.lineStyle.trim()) {
        parts.push(style.lineStyle.trim());
    }
    if (style.thickness.trim()) {
        parts.push(`thickness=${style.thickness.trim()}`);
    }
    const len = Math.max(2, Math.min(8, style.length ?? (token.match(/-/g) || []).length));
    const tail = '-'.repeat(len - 1) + '>';
    const arrow = parts.length
        ? `-[${parts.join(',')}]${direction}${tail}`
        : direction
            ? `-${direction}${tail}`
            : '-'.repeat(len) + '>';
    return line.slice(0, m.index) + arrow + line.slice(m.index + token.length);
}
function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function findStateDeclaration(lines, shortName) {
    const re = new RegExp(`^\\s*state\\s+(?:"[^"]*"\\s+as\\s+)?${escapeRe(shortName)}\\b`);
    for (let i = 0; i < lines.length; i++) {
        if (re.test(lines[i])) {
            return i;
        }
    }
    return -1;
}
function parseStateStyle(declLine) {
    const out = { bg: '', lineColor: '', lineStyle: '' };
    let rest = declLine;
    const bracket = rest.match(/##\[([^\]]*)\]([A-Za-z0-9#]+)?/);
    if (bracket) {
        if (/bold|dashed|dotted/.test(bracket[1])) {
            out.lineStyle = bracket[1].match(/bold|dashed|dotted/)[0];
        }
        if (bracket[2]) {
            out.lineColor = bracket[2].replace(/^#/, '');
        }
        rest = rest.replace(bracket[0], ' ');
    }
    else {
        const plain = rest.match(/##([A-Za-z0-9#]+)/);
        if (plain) {
            out.lineColor = plain[1].replace(/^#/, '');
            rest = rest.replace(plain[0], ' ');
        }
    }
    const semiColor = rest.match(/;line:([A-Za-z0-9#]+)/);
    if (semiColor && !out.lineColor) {
        out.lineColor = semiColor[1].replace(/^#/, '');
    }
    const semiStyle = rest.match(/;line\.(bold|dashed|dotted)/);
    if (semiStyle && !out.lineStyle) {
        out.lineStyle = semiStyle[1];
    }
    rest = rest.replace(/;line:[A-Za-z0-9#]+/g, ' ').replace(/;line\.(bold|dashed|dotted)/g, ' ');
    const bg = rest.match(/#([A-Za-z0-9]+)/);
    if (bg) {
        out.bg = bg[1];
    }
    return out;
}
function composeStateStyleSuffix(style) {
    let out = '';
    if (style.bg.trim()) {
        out += ` #${style.bg.trim().replace(/^#/, '')}`;
    }
    if (style.lineColor.trim() || style.lineStyle.trim()) {
        out += ' ##';
        if (style.lineStyle.trim()) {
            out += `[${style.lineStyle.trim()}]`;
        }
        if (style.lineColor.trim()) {
            out += style.lineColor.trim().replace(/^#/, '');
        }
    }
    return out;
}
function planStateStyleEdit(lines, shortName, sourceLine, style) {
    const suffix = composeStateStyleSuffix(style);
    const decl = findStateDeclaration(lines, shortName);
    if (decl >= 0) {
        const line = lines[decl];
        let cut = line.length;
        for (const marker of [' #', ' ##', ';line']) {
            const idx = line.indexOf(marker);
            if (idx >= 0 && idx < cut) {
                cut = idx;
            }
        }
        const braceIdx = line.indexOf('{');
        let head = line.slice(0, cut).trimEnd();
        let tail = '';
        if (braceIdx >= 0) {
            if (braceIdx < cut) {
                head = line.slice(0, braceIdx).trimEnd();
            }
            tail = ' {';
        }
        const text = head + suffix + tail;
        return text === line ? [] : [{ kind: 'replace', line: decl, text }];
    }
    if (!suffix) {
        return [];
    }
    const indentMatch = lines[sourceLine]?.match(/^\s*/);
    const indent = indentMatch ? indentMatch[0] : '';
    return [
        {
            kind: 'insertBefore',
            line: sourceLine,
            text: `${indent}state ${shortName}${suffix}`,
        },
    ];
}
function planRenameEdits(lines, oldShort, newShort) {
    if (!oldShort || oldShort === newShort) {
        return [];
    }
    const esc = oldShort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${esc}\\b`, 'g');
    const ops = [];
    lines.forEach((line, i) => {
        if (line.trimStart().startsWith("'")) {
            return;
        }
        const replaced = line.replace(re, newShort);
        if (replaced !== line) {
            ops.push({ kind: 'replace', line: i, text: replaced });
        }
    });
    return ops;
}
function shortNameOf(qualifiedName) {
    const parts = qualifiedName.split('.');
    return parts[parts.length - 1];
}
//# sourceMappingURL=edits.js.map