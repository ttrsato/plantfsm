// Webview side: render PlantUML source with @plantuml/core and wire
// click / right-click on SVG states and links back to source lines.
// Transition labels can be hidden for an uncluttered overview; while hidden,
// hovering an arc shows its label (event [condition] / action) in a tooltip.
const vscode = acquireVsCodeApi();

// Localized UI strings, sent by the extension (vscode.l10n). Keys are the
// English source strings; a missing key falls back to the key itself.
// The strings added most recently also carry an embedded Japanese
// fallback: if the extension host is older than this script, its
// string table predates those keys and the UI would fall back to
// English even in a Japanese VSCode.
const JA_FALLBACK = {
  'Left-click a state or arc to jump to its line. Right-click to edit its attributes (written back to the code). Ctrl+click a state to focus on it. Shift+click an arc to hide it temporarily; Shift+click a state hides its incoming transitions, Ctrl+Shift+click hides its outgoing ones. Alt+click a composite state to collapse or expand its sub-states. Shift+drag (or right-drag) zooms to a rectangle.':
    '状態やアークを左クリックで該当行へジャンプ、右クリックで属性編集（コードに反映されます）。状態を Ctrl+クリックでフォーカス表示。Shift+クリックでアークを一時的に隠す（状態なら入力遷移を全部、Ctrl+Shift+クリックなら出力遷移を全部）。Alt+クリックで複合状態を折り畳み／展開。Shift+ドラッグ（または右ドラッグ）で矩形範囲を拡大',
  'Labels hidden (overview). Hover an arc to see its condition. Left-click jumps, right-click edits attributes.':
    'ラベル非表示（全体表示）。アークにマウスを乗せると条件が出ます。左クリックでジャンプ、右クリックで属性編集',
  'Outgoing transitions': '出ていく遷移',
  Condition: '条件',
  'No outgoing transitions': '出ていく遷移はありません',
  'Show usage': '使い方を表示',
  'Click to expand': 'クリックで展開',
  'Collapse sub-states': 'サブステートを折り畳む',
  'Expand sub-states': 'サブステートを展開',
  'Priority (number or OTHERS; empty = none)': '優先順位（数値または OTHERS、空欄＝なし）',
  'Move up (renumber priorities)': '上へ（優先順位を振り直す）',
  'Move down (renumber priorities)': '下へ（優先順位を振り直す）',
  'Restore hidden transitions': '隠した遷移を戻す',
  'Incoming transitions': '入ってくる遷移',
  'No incoming transitions': '入ってくる遷移はありません',
  'Show incoming': '入力側を表示',
  'Show outgoing': '出力側を表示',
  'Next transitions': 'Next への遷移',
  'Prev transitions': 'Prev からの遷移',
  'Show next': 'Next を表示',
  'Show prev': 'Prev を表示',
  'No next transitions': 'Next への遷移はありません',
  'No prev transitions': 'Prev からの遷移はありません',
  'Prev (inner)': 'Prev（内側）',
  'Next (inner)': 'Next（内側）',
  'Double-click to focus this state': 'ダブルクリックでこのステートにフォーカス',
  'Zoom to focused area': 'フォーカス範囲に拡大表示',
  'Expand aliases': 'エイリアスを展開',
  'Split: side': '分割: 左右',
  'Split: bottom': '分割: 上下',
  Thickness: '太さ',
  Direction: '向き',
  Length: '長さ',
  'Alias definition (empty = no alias)': 'エイリアス定義（空欄＝定義なし）',
  State: '状態',
  'Action definitions': 'アクション定義',
  Attribute: '属性',
  Transition: '遷移',
  'New state': '新しい状態',
  'Add transition': '遷移を追加',
  'Next state': '次の状態',
  Add: '追加',
  'Flag name': 'フラグ名',
  'Default value': '初期値',
  'Label details': 'ラベル詳細',
  Priority: '優先順位',
  Label: 'ラベル',
  Event: 'イベント',
  Action: 'アクション',
  Alias: 'エイリアス',
  'Label definition': 'ラベル定義',
  'Save diagram': 'ダイヤグラムを保存',
};
const IS_JA =
  typeof navigator !== 'undefined' &&
  (navigator.language || '').toLowerCase().startsWith('ja');
let STR = {};
function s(key) {
  if (STR[key]) {
    return STR[key];
  }
  if (IS_JA && JA_FALLBACK[key]) {
    return JA_FALLBACK[key];
  }
  return key;
}
const statusEl = document.getElementById('status');
const outEl = document.getElementById('out');
const tooltipEl = document.getElementById('tooltip');
const toggleBtn = document.getElementById('toggleLabels');
const toggleCommentsBtn = document.getElementById('toggleComments');
const zoomInBtn = document.getElementById('zoomIn');
const zoomOutBtn = document.getElementById('zoomOut');
const zoomFitBtn = document.getElementById('zoomFit');
const zoomLabelEl = document.getElementById('zoomLabel');
const toggleFlagsBtn = document.getElementById('toggleFlags');

// Toolbar buttons carry icons; the text lives in the tooltip.
const ICON = (body) =>
  '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
  'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ' +
  'aria-hidden="true">' + body + '</svg>';
const ICONS = {
  labels: ICON(
    '<path d="M2.5 2.5h5l6 6-5 5-6-6z"/>' +
      '<circle cx="5.5" cy="5.5" r="1.1" fill="currentColor" stroke="none"/>'
  ),
  comments: ICON(
    '<path d="M2.5 3h11v7.5H8l-3.5 3v-3h-2z"/><path d="M5 6h6M5 8.5h4"/>'
  ),
  flags: ICON(
    '<path d="M4 14V2.5"/>' +
      '<path d="M4 3c2.5-1.2 4.5 1 8 0v5c-3.5 1-5.5-1.2-8 0"/>'
  ),
  save: ICON(
    '<path d="M2.5 2.5h9L13.5 4.5v9h-11z"/>' +
      '<path d="M4.5 2.5v4h6v-4"/>' +
      '<path d="M4.5 13.5v-5h7v5"/>'
  ),
  eye: ICON(
    '<path d="M1.5 8S4 4 8 4s6.5 4 6.5 4-2.5 4-6.5 4S1.5 8 1.5 8z"/>' +
      '<circle cx="8" cy="8" r="2"/>'
  ),
  splitSide: ICON(
    '<rect x="2" y="3" width="12" height="10" rx="1"/>' +
      '<rect x="9.5" y="3" width="4.5" height="10" fill="currentColor" stroke="none" opacity="0.45"/>' +
      '<path d="M9.5 3v10"/>'
  ),
  expand: ICON(
    '<path d="M6 2.5H2.5V6M10 2.5h3.5V6M13.5 10v3.5H10M2.5 10v3.5H6"/>'
  ),
  splitBottom: ICON(
    '<rect x="2" y="3" width="12" height="10" rx="1"/>' +
      '<rect x="2" y="9" width="12" height="4" fill="currentColor" stroke="none" opacity="0.45"/>' +
      '<path d="M2 9h12"/>'
  ),
};
function setBtnIcon(btn, icon, title) {
  if (!btn) {
    return;
  }
  btn.innerHTML = ICONS[icon];
  btn.title = title;
  btn.setAttribute('aria-label', title);
}
const saveBtn = document.createElement('button');
saveBtn.id = 'saveDiagram';
saveBtn.type = 'button';
setBtnIcon(saveBtn, 'save', s('Save diagram'));
{
  const toolbarEl = document.getElementById('toolbar');
  if (toolbarEl) {
    toolbarEl.insertBefore(saveBtn, toolbarEl.firstChild);
  }
}
let saveMenu = null;
function closeSaveMenu() {
  if (saveMenu) {
    saveMenu.remove();
    saveMenu = null;
    document.removeEventListener('mousedown', saveMenuOutside, true);
  }
}
function saveMenuOutside(ev) {
  if (saveMenu && !saveMenu.contains(ev.target) && ev.target !== saveBtn) {
    closeSaveMenu();
  }
}
function diagramSvgText() {
  const svg = outEl.querySelector('svg');
  if (!svg) {
    return null;
  }
  // Export without selection/highlight: restore the original
  // styles, clone, then put the emphasis back on screen.
  clearValueHighlight();
  const clone = svg.cloneNode(true);
  restoreEmphasis();
  clone.querySelectorAll('path.hit').forEach((el) => el.remove());
  clone.removeAttribute('style');
  const vb = (clone.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    clone.setAttribute('width', String(Math.round(vb[2])));
    clone.setAttribute('height', String(Math.round(vb[3])));
  }
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  // White background: a transparent SVG previews as black
  // in VSCode's dark image viewer.
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    const bg = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'rect'
    );
    bg.setAttribute('x', String(vb[0]));
    bg.setAttribute('y', String(vb[1]));
    bg.setAttribute('width', String(vb[2]));
    bg.setAttribute('height', String(vb[3]));
    bg.setAttribute('fill', '#ffffff');
    clone.insertBefore(bg, clone.firstChild);
  }
  return {
    text: new XMLSerializer().serializeToString(clone),
    width: vb[2] || 800,
    height: vb[3] || 600,
  };
}
function exportDiagram(format) {
  const info = diagramSvgText();
  if (!info) {
    return;
  }
  if (format === 'svg') {
    vscode.postMessage({ type: 'saveDiagram', format, data: info.text });
    return;
  }
  const scale = Math.min(2, 8000 / Math.max(info.width, info.height));
  const img = new Image();
  // data: URL, not blob: — the webview CSP allows img-src data:.
  const url =
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(info.text);
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(info.width * scale);
    canvas.height = Math.round(info.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    vscode.postMessage({
      type: 'saveDiagram',
      format,
      data: canvas.toDataURL('image/png').split(',')[1],
    });
  };
  img.src = url;
}
saveBtn.addEventListener('click', () => {
  if (saveMenu) {
    closeSaveMenu();
    return;
  }
  saveMenu = document.createElement('div');
  saveMenu.id = 'saveMenu';
  const r = saveBtn.getBoundingClientRect();
  saveMenu.style.cssText =
    'position:fixed;z-index:60;min-width:90px;padding:4px;' +
    'background:var(--vscode-menu-background,#252526);' +
    'color:var(--vscode-menu-foreground,#ccc);' +
    'border:1px solid var(--vscode-menu-border,#454545);' +
    `left:${r.left}px;top:${r.bottom + 2}px;`;
  ['PNG', 'SVG'].forEach((fmt) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = fmt;
    item.style.cssText =
      'display:block;width:100%;text-align:left;background:none;' +
      'border:none;color:inherit;font:inherit;padding:4px 8px;cursor:pointer;';
    item.addEventListener('click', () => {
      closeSaveMenu();
      exportDiagram(fmt.toLowerCase());
    });
    saveMenu.appendChild(item);
  });
  document.body.appendChild(saveMenu);
  document.addEventListener('mousedown', saveMenuOutside, true);
});
setBtnIcon(toggleBtn, 'labels', s('Hide transition labels'));
setBtnIcon(toggleCommentsBtn, 'comments', s('Hide state comments'));
setBtnIcon(toggleFlagsBtn, 'flags', s('Flags'));
let helpBtn = document.getElementById('help');
if (!helpBtn) {
  // Same self-healing as the focus panel: if the page HTML
  // predates the help button, add it to the toolbar here.
  const toolbarEl = document.getElementById('toolbar');
  if (toolbarEl) {
    helpBtn = document.createElement('button');
    helpBtn.id = 'help';
    helpBtn.textContent = '?';
    toolbarEl.appendChild(helpBtn);
  }
}
// Restore button for temporarily hidden transitions; shown in
// the toolbar only while something is hidden.
let restoreHiddenBtn = null;
{
  const toolbarEl = document.getElementById('toolbar');
  if (toolbarEl) {
    restoreHiddenBtn = document.createElement('button');
    restoreHiddenBtn.id = 'restoreHidden';
    restoreHiddenBtn.style.display = 'none';
    restoreHiddenBtn.addEventListener('click', () => {
      hiddenLines.clear();
      syncHidden();
    });
    toolbarEl.appendChild(restoreHiddenBtn);
  }
}
const flagsPanelEl = document.getElementById('flagsPanel');
let focusPanelEl = document.getElementById('focusPanel');
if (!focusPanelEl) {
  // The page HTML comes from the extension host while this script
  // ships separately; if the HTML predates the focus panel,
  // create the element (and its styles) here so the feature
  // still works.
  const style = document.createElement('style');
  style.textContent =
    '#focusPanel{position:sticky;top:0;z-index:5;background:var(--vscode-editor-background);border:1px solid var(--vscode-editorWidget-border,#454545);border-radius:4px;padding:6px 8px;margin:6px 2px;overflow-x:auto}' +
    '#focusPanel .fpTitle{font-size:12px;font-weight:bold;margin:2px 0 4px}' +
    '#focusPanel table{border-collapse:collapse;font-size:12px}' +
    '#focusPanel th,#focusPanel td{border:1px solid var(--vscode-editorWidget-border,#454545);padding:3px 8px;text-align:left}' +
    '#focusPanel th{background:var(--vscode-editorWidget-background,#252526)}' +
    '#focusPanel td.cond{white-space:pre-line}' +
    '#focusPanel tbody tr{cursor:pointer}' +
    '#focusPanel tbody tr.sel{background:rgba(255,170,0,0.28)}' +
    '#focusPanel .none{font-size:12px;color:var(--vscode-descriptionForeground,#8b8b8b)}';
  document.head.appendChild(style);
  focusPanelEl = document.createElement('div');
  focusPanelEl.id = 'focusPanel';
  focusPanelEl.style.display = 'none';
  outEl.parentNode.insertBefore(focusPanelEl, outEl);
}

// Diagram text is not selectable (clicks are for navigation).
{
  const style = document.createElement('style');
  style.textContent =
    '#out{user-select:none;-webkit-user-select:none}' +
    '#toolbar button svg{width:16px;height:16px;vertical-align:-3px}' +
    '#toolbar{display:flex;align-items:center;gap:6px}' +
    '#toolbar #help{margin-left:auto}' +
    '#toolbar.splitOn #layoutToggle{margin-left:auto}' +
    '#toolbar.splitOn #help{margin-left:0}' +
    '#focusPanel .fpTitle button svg{width:14px;height:14px;vertical-align:-2px}';
  document.head.appendChild(style);
}

// ---- Split layout ----------------------------------------------------------
// The diagram and the tables (flags matrix / focus panel) live in
// separate panes with independent scrolling, so a big table never
// covers the diagram and scrolling one never hides the other.
// The side pane appears only while a table is shown; the divider
// drags to resize it.
let diagramPaneEl = document.getElementById('diagramPane');
let sidePaneEl = document.getElementById('sidePane');
let splitterEl = document.getElementById('splitter');
if (!diagramPaneEl || !sidePaneEl) {
  // Old host HTML without the split layout: build it here.
  const style = document.createElement('style');
  style.textContent =
    'html,body{height:100%}' +
    'body{display:flex;flex-direction:column;margin:0;padding:0 6px;box-sizing:border-box}' +
    '#layout{flex:1;display:flex;min-height:0}' +
    '#diagramPane{flex:1;overflow:auto;min-width:0}' +
    '#splitter{flex:none;width:5px;cursor:col-resize}' +
    '#splitter:hover{background:var(--vscode-focusBorder,#007fd4)}' +
    '#sidePane{flex:none;width:380px;overflow:auto;min-width:0}';
  document.head.appendChild(style);
  const layout = document.createElement('div');
  layout.id = 'layout';
  diagramPaneEl = document.createElement('div');
  diagramPaneEl.id = 'diagramPane';
  splitterEl = document.createElement('div');
  splitterEl.id = 'splitter';
  splitterEl.style.display = 'none';
  sidePaneEl = document.createElement('div');
  sidePaneEl.id = 'sidePane';
  sidePaneEl.style.display = 'none';
  outEl.parentNode.insertBefore(layout, outEl);
  layout.appendChild(diagramPaneEl);
  layout.appendChild(splitterEl);
  layout.appendChild(sidePaneEl);
  diagramPaneEl.appendChild(outEl);
  if (focusPanelEl) {
    sidePaneEl.appendChild(focusPanelEl);
  }
  if (flagsPanelEl) {
    sidePaneEl.appendChild(flagsPanelEl);
  }
}
function updateSidePane() {
  if (!sidePaneEl) {
    return;
  }
  const show =
    (focusPanelEl && focusPanelEl.style.display !== 'none') ||
    (flagsPanelEl && flagsPanelEl.style.display !== 'none');
  const was = sidePaneEl.style.display !== 'none';
  sidePaneEl.style.display = show ? '' : 'none';
  if (layoutToggleBtn) {
    layoutToggleBtn.style.display = show ? '' : 'none';
  }
  const toolbarEl2 = document.getElementById('toolbar');
  if (toolbarEl2) {
    toolbarEl2.classList.toggle('splitOn', !!show);
  }
  if (splitterEl) {
    splitterEl.style.display = show ? '' : 'none';
  }
  if (show !== was && zoomMode === 'fit') {
    applyZoom();
  }
}
// Split direction: 'row' = tables on the right, 'column' =
// tables below. Persisted as a preference.
let layoutDir = 'row';
let sideW = 380;
let sideH = 300;
let layoutToggleBtn = null;
function applyLayoutDir() {
  const layoutEl = document.getElementById('layout');
  if (!layoutEl || !sidePaneEl) {
    return;
  }
  const col = layoutDir === 'column';
  layoutEl.style.flexDirection = col ? 'column' : 'row';
  if (splitterEl) {
    splitterEl.style.width = col ? 'auto' : '5px';
    splitterEl.style.height = col ? '5px' : 'auto';
    splitterEl.style.cursor = col ? 'row-resize' : 'col-resize';
  }
  sidePaneEl.style.width = col ? 'auto' : sideW + 'px';
  sidePaneEl.style.height = col ? sideH + 'px' : 'auto';
  if (layoutToggleBtn) {
    setBtnIcon(
      layoutToggleBtn,
      col ? 'splitBottom' : 'splitSide',
      s(col ? 'Split: bottom' : 'Split: side')
    );
  }
  if (zoomMode === 'fit') {
    applyZoom();
  }
}
{
  const toolbarEl = document.getElementById('toolbar');
  if (toolbarEl) {
    layoutToggleBtn = document.createElement('button');
    layoutToggleBtn.id = 'layoutToggle';
    layoutToggleBtn.style.display = 'none';
    setBtnIcon(layoutToggleBtn, 'splitSide', s('Split: side'));
    layoutToggleBtn.addEventListener('click', () => {
      layoutDir = layoutDir === 'column' ? 'row' : 'column';
      applyLayoutDir();
      vscode.postMessage({ type: 'setPref', key: 'layoutDir', value: layoutDir });
    });
    toolbarEl.appendChild(layoutToggleBtn);
  }
}
// Help sits at the right end, after every other toolbar button.
if (helpBtn && helpBtn.parentElement) {
  helpBtn.parentElement.appendChild(helpBtn);
}
if (splitterEl) {
  splitterEl.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
    const col = layoutDir === 'column';
    const start = col ? ev.clientY : ev.clientX;
    const startSize = col
      ? sidePaneEl.getBoundingClientRect().height
      : sidePaneEl.getBoundingClientRect().width;
    const move = (e2) => {
      const delta = (col ? e2.clientY : e2.clientX) - start;
      const limit = col ? window.innerHeight : window.innerWidth;
      const size = Math.min(
        Math.max(200, limit - 200),
        Math.max(140, startSize - delta)
      );
      if (col) {
        sideH = size;
        sidePaneEl.style.height = size + 'px';
      } else {
        sideW = size;
        sidePaneEl.style.width = size + 'px';
      }
      if (zoomMode === 'fit') {
        applyZoom();
      }
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  });
}

// ---- Flags (@startyaml data) -------------------------------------------
let currentFlags = null;
// Transition-condition aliases from the @startyaml `aliases:`
// section (plus its optional FILE): hovering an arc shows the
// condition with label occurrences replaced by definitions.
let currentAliases = {};
let aliasRegex = null;
function setAliases(map) {
  currentAliases = map || {};
  const labels = Object.keys(currentAliases)
    .filter((k) => k.length)
    .sort((a, b) => b.length - a.length);
  aliasRegex = labels.length
    ? new RegExp(
        labels.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
        'g'
      )
    : null;
}
let aliasExpandInTable = false;
function expandAliases(text) {
  if (!aliasRegex || !text) {
    return text;
  }
  return text.replace(aliasRegex, (m) =>
    currentAliases[m].replace(/\\n/g, '\n').replace(/ {2,}/g, ' ')
  );
}
let flagsPanelVisible = false;
// Composite (parent) states carry no flag values of their own; only
// leaf states do. Names are short names, as in currentStates.
let currentComposites = new Set();
// Composite states currently collapsed (Alt+click toggles).
let currentCollapsed = new Set();
// Transition graph from the source ({line, from, to}, short names),
// used by the focus view.
let currentEdges = [];
// Direct children of each composite state (short names).
let currentCompositeChildren = {};
// State currently focused via Ctrl+click (short name), or null.
let focusTarget = null;
// Source line of the arc highlighted from the focus panel
// (clicking a row), or null.
let focusArcLine = null;

function isCompositeState(name) {
  if (!name) {
    return false;
  }
  return (
    currentComposites.has(name) ||
    currentComposites.has(name.split('.').pop())
  );
}

function escapeHtml(x) {
  return String(x).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function flagsRecordFor(name) {
  if (!currentFlags || !currentFlags.states) {
    return null;
  }
  if (currentFlags.states[name]) {
    return currentFlags.states[name];
  }
  const hit = Object.entries(currentFlags.states).find(([k]) =>
    k.endsWith('.' + name)
  );
  return hit ? hit[1] : null;
}

function flagsTextFor(name) {
  if (!currentFlags || isCompositeState(name)) {
    return '';
  }
  const rec = flagsRecordFor(name) || {};
  const defaults = currentFlags.defaults || {};
  const lines = [];
  (currentFlags.flags || []).forEach((f) => {
    if (rec[f] !== undefined) {
      lines.push(`${f}: ${rec[f]}`);
    } else if (defaults[f] !== undefined) {
      lines.push(`${f}: ${defaults[f]}`);
    }
  });
  Object.entries(rec).forEach(([k, v]) => {
    if (!(currentFlags.flags || []).includes(k)) {
      lines.push(`${k}: ${v}`);
    }
  });
  return lines.join('\n');
}

// Tooltip for a state: its comment (while comments are hidden) plus its
// flag values (whenever @startyaml data exists for it).
function stateTooltipText(name) {
  const parts = [];
  if (!commentsVisible && currentComments[name]) {
    parts.push(currentComments[name]);
  }
  const f = flagsTextFor(name);
  if (f) {
    parts.push(f);
  }
  return parts.join('\n');
}

// While a state is hovered in the diagram (its flags tooltip is
// up), spotlight its row in the flags matrix too, when the panel
// is open. The style is injected here so it works even when the
// host page predates the rule.
let matrixRowEl = null;
if (flagsPanelEl) {
  const st = document.createElement('style');
  st.textContent =
    '#flagsPanel tr.rowhl > th, #flagsPanel tr.rowhl > td ' +
    '{ background: rgba(232, 163, 61, 0.28) !important; }';
  document.head.appendChild(st);
}
function matrixRowHighlight(name, on) {
  if (!flagsPanelEl) {
    return;
  }
  if (on) {
    if (flagsPanelEl.style.display === 'none') {
      return;
    }
    const row = flagsPanelEl.querySelector(
      'tr[data-state="' + CSS.escape(name) + '"]'
    );
    if (matrixRowEl && matrixRowEl !== row) {
      matrixRowEl.classList.remove('rowhl');
    }
    matrixRowEl = row;
    if (row) {
      row.classList.add('rowhl');
    }
  } else if (
    matrixRowEl &&
    matrixRowEl.getAttribute('data-state') === name
  ) {
    matrixRowEl.classList.remove('rowhl');
    matrixRowEl = null;
  }
}

function renderFlagsPanel() {
  renderFlagsPanelBody();
  updateSidePane();
}
function renderFlagsPanelBody() {
  if (!flagsPanelEl) {
    return;
  }
  if (!flagsPanelVisible) {
    flagsPanelEl.style.display = 'none';
    return;
  }
  if (!currentFlags || !(currentFlags.flags || []).length) {
    if (currentFlags && currentFlags.error) {
      flagsPanelEl.innerHTML =
        '<div class="err">@startyaml: ' + escapeHtml(currentFlags.error) + '</div>';
      flagsPanelEl.style.display = 'block';
      return;
    }
    // No flags yet: name + default value + Add creates the table.
    flagsPanelEl.innerHTML = '';
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;';
    const nameInput = document.createElement('input');
    nameInput.id = 'newFlagName';
    nameInput.type = 'text';
    nameInput.placeholder = s('Flag name');
    nameInput.style.cssText = 'flex:1 1 120px;min-width:80px;font:inherit;';
    const defInput = document.createElement('input');
    defInput.id = 'newFlagDefault';
    defInput.type = 'text';
    defInput.placeholder = s('Default value');
    defInput.value = '0';
    defInput.style.cssText = 'flex:0 1 90px;min-width:60px;font:inherit;';
    const addBtn = document.createElement('button');
    addBtn.textContent = s('Add');
    addBtn.style.cssText =
      'padding:1px 10px;font-size:12px;cursor:pointer;' +
      'background:transparent;color:inherit;' +
      'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;';
    const doAdd = () => {
      const name = nameInput.value.trim();
      if (!name) {
        nameInput.focus();
        return;
      }
      vscode.postMessage({
        type: 'insertFlag',
        name,
        default: defInput.value.trim() || '0',
      });
    };
    addBtn.addEventListener('click', doAdd);
    [nameInput, defInput].forEach((el) =>
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && !ev.isComposing) {
          doAdd();
        }
      })
    );
    row.appendChild(nameInput);
    row.appendChild(defInput);
    row.appendChild(addBtn);
    flagsPanelEl.appendChild(row);
    flagsPanelEl.style.display = 'block';
    return;
  }
  if (currentFlags.error) {
    flagsPanelEl.innerHTML =
      '<div class="err">@startyaml: ' + escapeHtml(currentFlags.error) + '</div>';
    flagsPanelEl.style.display = 'block';
    return;
  }
  const flags = currentFlags.flags || [];
  const names = Object.keys(currentStates).sort(
    (a, b) => currentStates[a] - currentStates[b]
  );
  Object.keys(currentFlags.states || {}).forEach((k) => {
    if (!names.includes(k)) {
      names.push(k);
    }
  });
  const defaults = currentFlags.defaults || {};
  let html = '<table><tr><th></th>';
  flags.forEach((f) => {
    html +=
      '<th class="flagHead" data-flag="' + escapeHtml(f) + '">' + escapeHtml(f) + '</th>';
  });
  html += '</tr>';
  html += '<tr class="defRow"><th>' + escapeHtml(s('default')) + '</th>';
  flags.forEach((f) => {
    html +=
      '<td class="defCell" data-flag="' + escapeHtml(f) + '">' +
      (defaults[f] !== undefined ? escapeHtml(defaults[f]) : '&ndash;') +
      '</td>';
  });
  html += '</tr>';
  names.forEach((n) => {
    const rec = flagsRecordFor(n) || {};
    html += '<tr data-state="' + escapeHtml(n) + '"><th>' + escapeHtml(n) + '</th>';
    if (isCompositeState(n)) {
      // Parent states have no settings: blank, non-editable cells.
      flags.forEach(() => {
        html += '<td class="parentCell"></td>';
      });
      html += '</tr>';
      return;
    }
    flags.forEach((f) => {
      let content;
      let cls = 'flagCell';
      if (rec[f] !== undefined) {
        content = escapeHtml(rec[f]);
      } else if (defaults[f] !== undefined) {
        content = escapeHtml(defaults[f]);
        cls += ' def';
      } else {
        content = '&ndash;';
      }
      html +=
        '<td class="' + cls + '" data-state="' + escapeHtml(n) +
        '" data-flag="' + escapeHtml(f) + '">' + content + '</td>';
    });
    html += '</tr>';
  });
  html += '</table>';
  flagsPanelEl.innerHTML = html;
  flagsPanelEl.style.display = 'block';
  if (pendingFlagRename) {
    const th = flagsPanelEl.querySelector(
      'th.flagHead[data-flag="' + pendingFlagRename + '"]'
    );
    pendingFlagRename = null;
    if (th) {
      startFlagRename(th);
    }
  }
}

// ---- Matrix editing ------------------------------------------------------
// Cell click edits the value (written back into the @startyaml block);
// flag header click renames the flag; header right-click inserts a new
// flag (signal) right after it and opens its name editor.
let pendingFlagRename = null;

function finishWithInput(input, commit, value) {
  if (input.dataset.done) {
    return;
  }
  input.dataset.done = '1';
  if (commit) {
    commit(value !== undefined ? value : input.value);
  } else {
    renderFlagsPanel();
  }
}

function startCellEdit(td) {
  if (td.querySelector('input')) {
    return;
  }
  const state = td.dataset.state;
  const flag = td.dataset.flag;
  const rec = flagsRecordFor(state) || {};
  const explicit = rec[flag] !== undefined ? rec[flag] : '';
  const def = (currentFlags.defaults || {})[flag];
  td.innerHTML = '';
  const input = document.createElement('input');
  input.value = explicit;
  if (def !== undefined) {
    input.placeholder = def;
  }
  td.appendChild(input);
  input.focus();
  input.select();
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      finishWithInput(input, (v) =>
        vscode.postMessage({ type: 'setFlagValue', state, flag, value: v })
      );
    } else if (ev.key === 'Escape') {
      finishWithInput(input, null);
    }
    ev.stopPropagation();
  });
  input.addEventListener('blur', () => {
    finishWithInput(input, (v) =>
      vscode.postMessage({ type: 'setFlagValue', state, flag, value: v })
    );
  });
}

function startDefaultEdit(td) {
  if (td.querySelector('input')) {
    return;
  }
  const flag = td.dataset.flag;
  const cur = (currentFlags.defaults || {})[flag];
  td.innerHTML = '';
  const input = document.createElement('input');
  input.value = cur !== undefined ? cur : '';
  td.appendChild(input);
  input.focus();
  input.select();
  const commit = (v) =>
    vscode.postMessage({ type: 'setFlagDefault', flag, value: v });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      finishWithInput(input, commit);
    } else if (ev.key === 'Escape') {
      finishWithInput(input, null);
    }
    ev.stopPropagation();
  });
  input.addEventListener('blur', () => finishWithInput(input, commit));
}

// Right-click menu on a flag header: Insert / Delete / Cancel.
let flagMenuEl = null;
let flagMenuTarget = null;
function closeFlagMenu() {
  if (flagMenuEl) {
    flagMenuEl.style.display = 'none';
  }
  flagMenuTarget = null;
}
function openFlagMenu(flag, x, y) {
  if (!flagMenuEl) {
    flagMenuEl = document.createElement('div');
    flagMenuEl.id = 'flagMenu';
    flagMenuEl.style.cssText =
      'position:fixed;z-index:60;display:none;background:var(--vscode-menu-background,#252526);' +
      'border:1px solid var(--vscode-menu-border,#454545);padding:4px;min-width:110px;' +
      'box-shadow:0 2px 8px rgba(0,0,0,0.4);';
    const mk = (label, action) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText =
        'display:block;width:100%;text-align:left;background:transparent;border:none;' +
        'color:var(--vscode-menu-foreground,#cccccc);font:inherit;padding:4px 10px;cursor:pointer;';
      b.addEventListener('mouseenter', () => {
        b.style.background = 'var(--vscode-menu-selectionBackground,#04395e)';
      });
      b.addEventListener('mouseleave', () => {
        b.style.background = 'transparent';
      });
      b.addEventListener('click', () => {
        const target = flagMenuTarget;
        closeFlagMenu();
        if (target) {
          action(target);
        }
      });
      flagMenuEl.appendChild(b);
      return b;
    };
    mk(s('Insert'), (target) => {
      const existing = currentFlags.flags || [];
      let name = 'new_signal';
      let i = 2;
      while (existing.includes(name)) {
        name = 'new_signal_' + i;
        i++;
      }
      pendingFlagRename = name;
      vscode.postMessage({ type: 'insertFlag', after: target, name });
    });
    mk(s('Delete'), (target) => {
      vscode.postMessage({ type: 'deleteFlag', flag: target });
    });
    mk(s('Cancel'), () => {});
    document.body.appendChild(flagMenuEl);
    document.addEventListener('mousedown', (ev) => {
      if (flagMenuEl && !flagMenuEl.contains(ev.target)) {
        closeFlagMenu();
      }
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        closeFlagMenu();
      }
    });
  }
  flagMenuTarget = flag;
  flagMenuEl.style.left = x + 'px';
  flagMenuEl.style.top = y + 'px';
  flagMenuEl.style.display = 'block';
}

function startFlagRename(th) {
  if (th.querySelector('input')) {
    return;
  }
  const from = th.dataset.flag;
  th.innerHTML = '';
  const input = document.createElement('input');
  input.value = from;
  th.appendChild(input);
  input.focus();
  input.select();
  const commit = (v) => {
    const to = (v || '').trim();
    if (to && to !== from && !(currentFlags.flags || []).includes(to)) {
      vscode.postMessage({ type: 'renameFlag', from, to });
    } else {
      renderFlagsPanel();
    }
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      finishWithInput(input, commit);
    } else if (ev.key === 'Escape') {
      finishWithInput(input, null);
    }
    ev.stopPropagation();
  });
  input.addEventListener('blur', () => finishWithInput(input, commit));
}

if (flagsPanelEl) {
  flagsPanelEl.addEventListener('click', (ev) => {
    if (ev.target.closest('input')) {
      return;
    }
    clearValueHighlight();
    const dc = ev.target.closest('td.defCell');
    if (dc) {
      startDefaultEdit(dc);
      return;
    }
    const td = ev.target.closest('td.flagCell');
    if (td) {
      startCellEdit(td);
      return;
    }
    const th = ev.target.closest('th.flagHead');
    if (th) {
      startFlagRename(th);
    }
  });
  flagsPanelEl.addEventListener('contextmenu', (ev) => {
    const th = ev.target.closest('th.flagHead');
    if (!th) {
      return;
    }
    ev.preventDefault();
    openFlagMenu(th.dataset.flag, ev.clientX, ev.clientY);
  });
}

// ---- Matrix hover: spotlight states sharing a flag value -----------------
// Hovering a matrix cell spotlights every state whose effective value
// for that flag equals the hovered cell's value. The value is only an
// exact-match key, so expressions and Verilog literals group exactly
// like 1/0 do (no meaning is parsed; "a & b" and "b & a" stay in
// different groups). Matching states get an amber outline, the rest
// of the diagram dims, and the matching matrix cells tint as well.
// Nothing is written to the file; leaving the panel restores all.
let valueHiKey = null;
const valueHiSaved = new Map();

// The red hover highlight writes rect styles directly, outside the
// save/restore map above. If a state is hover-red at the moment an
// emphasis (focus / spotlight) starts, saveInlineStyle would
// capture the red as the "original" style and clearing the
// emphasis would resurrect the red frame. So every hover wiring
// registers its clear function here, emphasis application clears
// all hovers first, and hover handlers skip emphasis-owned rects.
const hoverClearers = [];

function clearAllHovers() {
  hoverClearers.forEach((fn) => fn());
}

function saveInlineStyle(el) {
  if (!valueHiSaved.has(el)) {
    valueHiSaved.set(el, {
      stroke: el.style.stroke,
      strokeWidth: el.style.strokeWidth,
      fill: el.style.fill,
      opacity: el.style.opacity,
    });
  }
}

function clearValueHighlight() {
  valueHiSaved.forEach((orig, el) => {
    el.style.stroke = orig.stroke;
    el.style.strokeWidth = orig.strokeWidth;
    el.style.fill = orig.fill;
    el.style.opacity = orig.opacity;
  });
  valueHiSaved.clear();
  valueHiKey = null;
  if (flagsPanelEl) {
    flagsPanelEl
      .querySelectorAll('td.vhl')
      .forEach((td) => td.classList.remove('vhl'));
  }
}

function effectiveFlagValue(stateName, flag) {
  const rec = flagsRecordFor(stateName) || {};
  if (rec[flag] !== undefined) {
    return rec[flag];
  }
  const defaults = (currentFlags && currentFlags.defaults) || {};
  return defaults[flag];
}

function applyValueHighlight(flag, target) {
  clearAllHovers();
  const names = Object.keys(currentStates).sort(
    (a, b) => currentStates[a] - currentStates[b]
  );
  Object.keys((currentFlags && currentFlags.states) || {}).forEach((k) => {
    if (!names.includes(k)) {
      names.push(k);
    }
  });
  const matched = new Set(
    names.filter(
      (n) => !isCompositeState(n) && effectiveFlagValue(n, flag) === target
    )
  );
  if (!matched.size) {
    return;
  }
  const shortOf = (q) => q.split('.').pop();
  const matchedShorts = new Set([...matched].map(shortOf));
  const paintRect = (r) => {
    saveInlineStyle(r);
    r.style.stroke = '#e8a33d';
    r.style.strokeWidth = '3';
    r.style.fill = 'rgba(255, 170, 0, 0.22)';
  };
  const dim = (el) => {
    saveInlineStyle(el);
    el.style.opacity = '0.3';
  };
  const groups = [...outEl.querySelectorAll('g.entity, g.cluster')];
  const loose = [...outEl.querySelectorAll('[data-loose-state]')];
  const groupHit = (g) => {
    const q = g.getAttribute('data-qualified-name') || '';
    return matched.has(q) || matchedShorts.has(shortOf(q));
  };
  const looseHit = (el) => {
    const a = el.getAttribute('data-loose-state') || '';
    return matched.has(a) || matchedShorts.has(a);
  };
  const matchedGroups = groups.filter(groupHit);
  const matchedLoose = loose.filter(looseHit);
  const containsMatched = (g) =>
    matchedGroups.some((m) => m !== g && g.contains(m)) ||
    matchedLoose.some((el) => g.contains(el));
  const insideMatched = (el) =>
    matchedGroups.some((m) => m === el || m.contains(el));
  const dimmedGroups = new Set();
  groups.forEach((g) => {
    if (matchedGroups.includes(g)) {
      [...g.children].forEach((r) => {
        if (r.tagName === 'rect' && !r.hasAttribute('data-loose-state')) {
          paintRect(r);
        }
      });
    } else if (!containsMatched(g) && !insideMatched(g)) {
      dim(g);
      dimmedGroups.add(g);
    }
  });
  loose.forEach((el) => {
    if (matchedLoose.includes(el)) {
      if (el.tagName === 'rect') {
        paintRect(el);
      }
    } else if (insideMatched(el)) {
      // Part of a matched composite's content: leave as is.
    } else {
      const owner = el.closest('g.entity, g.cluster');
      if (!owner || !dimmedGroups.has(owner)) {
        dim(el);
      }
    }
  });
  outEl
    .querySelectorAll('g.link, g.start_entity, g.end_entity')
    .forEach((g) => {
      if (!insideMatched(g)) {
        dim(g);
      }
    });
  flagsPanelEl.querySelectorAll('td.flagCell, td.defCell').forEach((td) => {
    if (td.dataset.flag !== flag) {
      return;
    }
    const v = td.classList.contains('defCell')
      ? ((currentFlags && currentFlags.defaults) || {})[flag]
      : effectiveFlagValue(td.dataset.state, flag);
    if (v === target) {
      td.classList.add('vhl');
    }
  });
}

// ---- Focus view (Ctrl+click a state) -------------------------------------
// Ctrl+clicking a state focuses it: the state, its direct neighbours
// and the transitions between them stay fully visible and everything
// else dims. For a composite, its inner states and internal
// transitions count as part of it. Ctrl+clicking another state moves
// the focus; Ctrl+clicking the focused state again, clicking
// anything other than the focused state (another state, its
// parent, an arc, empty canvas), or Esc clears it. Styles go
// through the same save/restore map as
// the value spotlight, so the two compose: the spotlight paints
// over the focus while hovering the matrix, and leaving the panel
// brings the focus back. View-only; the file is never touched.
// On macOS a Ctrl+click is delivered as a contextmenu event rather
// than a click (and a click on the other platforms), so both event
// handlers route Ctrl+clicks to toggleFocus.
function applyFocusStyles() {
  if (!focusTarget) {
    return;
  }
  clearAllHovers();
  const target = focusTarget;
  const shortOf = (q) =>
    q && q.startsWith('.') ? q : (q || '').split('.').pop();
  const paintRect = (r) => {
    saveInlineStyle(r);
    r.style.stroke = '#e8a33d';
    r.style.strokeWidth = '3';
    r.style.fill = 'rgba(255, 170, 0, 0.22)';
  };
  const dim = (el) => {
    saveInlineStyle(el);
    el.style.opacity = '0.3';
  };
  const groups = [...outEl.querySelectorAll('g.entity, g.cluster')];
  const loose = [...outEl.querySelectorAll('[data-loose-state]')];
  // The target plus, for a composite, everything drawn inside it.
  const inner = new Set([target]);
  const targetGroup = groups.find(
    (g) => shortOf(g.getAttribute('data-qualified-name') || '') === target
  );
  if (targetGroup) {
    groups.forEach((g) => {
      if (g !== targetGroup && targetGroup.contains(g)) {
        inner.add(shortOf(g.getAttribute('data-qualified-name') || ''));
      }
    });
    loose.forEach((el) => {
      if (targetGroup.contains(el)) {
        inner.add(el.getAttribute('data-loose-state'));
      }
    });
  }
  // Neighbours via transitions touching the target (or its inside);
  // kept transitions are matched to drawn arcs by source line.
  const keep = new Set(inner);
  const keepLines = new Set();
  (currentEdges || []).forEach((e) => {
    const fromIn = e.from !== null && inner.has(e.from);
    const toIn = e.to !== null && inner.has(e.to);
    if (fromIn || toIn) {
      keepLines.add(e.line);
      if (e.from) {
        keep.add(e.from);
      }
      if (e.to) {
        keep.add(e.to);
      }
    }
  });
  const groupHit = (g) =>
    keep.has(shortOf(g.getAttribute('data-qualified-name') || ''));
  const looseHit = (el) => keep.has(el.getAttribute('data-loose-state') || '');
  const keptGroups = groups.filter(groupHit);
  const keptLoose = loose.filter(looseHit);
  const containsKept = (g) =>
    keptGroups.some((m) => m !== g && g.contains(m)) ||
    keptLoose.some((el) => g.contains(el));
  const insideKept = (el) =>
    keptGroups.some((m) => m === el || m.contains(el));
  const dimmedGroups = new Set();
  groups.forEach((g) => {
    if (keptGroups.includes(g)) {
      if (shortOf(g.getAttribute('data-qualified-name') || '') === target) {
        [...g.children].forEach((r) => {
          if (r.tagName === 'rect' && !r.hasAttribute('data-loose-state')) {
            paintRect(r);
          }
        });
      }
    } else if (!containsKept(g) && !insideKept(g)) {
      dim(g);
      dimmedGroups.add(g);
    }
  });
  loose.forEach((el) => {
    if (keptLoose.includes(el)) {
      if (
        el.tagName === 'rect' &&
        el.getAttribute('data-loose-state') === target
      ) {
        paintRect(el);
      }
    } else if (insideKept(el)) {
      // Inside a kept composite: leave as is.
    } else {
      const owner = el.closest('g.entity, g.cluster');
      if (!owner || !dimmedGroups.has(owner)) {
        dim(el);
      }
    }
  });
  outEl.querySelectorAll('g.link').forEach((l) => {
    if (!keepLines.has(Number(l.getAttribute('data-source-line')))) {
      dim(l);
    }
  });
  outEl.querySelectorAll('g.start_entity, g.end_entity').forEach((g) => {
    if (!keep.has(g.getAttribute('data-qualified-name') || '')) {
      dim(g);
    }
  });
}

function restoreEmphasis() {
  clearValueHighlight();
  if (focusTarget) {
    applyFocusStyles();
  }
  paintFocusArc();
  paintEditorArc();
}

// The source line the text-editor cursor is on (sent by the
// extension): its transition arc — or the state defined on that
// line — is painted red, so source and diagram stay in sync
// while reading/editing the .puml text.
let editorArcLine = null;
function paintEditorArc() {
  if (editorArcLine == null || editorArcLine < 0) {
    return;
  }
  const link = [...outEl.querySelectorAll('g.link')].find(
    (l) => Number(l.getAttribute('data-source-line')) === editorArcLine
  );
  if (link) {
    link.querySelectorAll('path').forEach((p) => {
      if (p.classList.contains('hit')) {
        return;
      }
      saveInlineStyle(p);
      p.style.stroke = '#e51400';
      p.style.strokeWidth = '3.5';
    });
    link.querySelectorAll('polygon').forEach((p) => {
      saveInlineStyle(p);
      p.style.stroke = '#e51400';
      p.style.fill = '#e51400';
    });
    return;
  }
  const g = [...outEl.querySelectorAll('g.entity, g.cluster')].find(
    (el) => Number(el.getAttribute('data-source-line')) === editorArcLine
  );
  if (g) {
    [...g.children].forEach((r) => {
      if (r.tagName !== 'rect' || r.hasAttribute('data-loose-state')) {
        return;
      }
      saveInlineStyle(r);
      r.style.stroke = '#e51400';
      r.style.strokeWidth = '2.5';
    });
    return;
  }
  const looseName = Object.keys(currentStates).find(
    (n) => currentStates[n] === editorArcLine
  );
  if (looseName) {
    const rect = outEl.querySelector(
      'rect[data-loose-state="' + CSS.escape(looseName) + '"]'
    );
    if (rect) {
      saveInlineStyle(rect);
      rect.style.stroke = '#e51400';
      rect.style.strokeWidth = '2.5';
    }
  }
}

// Paints the arc chosen in the focus panel (row click) red, on
// top of whatever emphasis is active. Styles go through the
// shared save/restore map, so clearing restores the arc too.
function paintFocusArc() {
  if (focusArcLine == null || !focusTarget) {
    return;
  }
  const link = [...outEl.querySelectorAll('g.link')].find(
    (l) => Number(l.getAttribute('data-source-line')) === focusArcLine
  );
  if (!link) {
    return;
  }
  link.querySelectorAll('path').forEach((p) => {
    if (p.classList.contains('hit')) {
      return;
    }
    saveInlineStyle(p);
    p.style.stroke = '#e51400';
    p.style.strokeWidth = '3.5';
  });
  link.querySelectorAll('polygon').forEach((p) => {
    saveInlineStyle(p);
    p.style.stroke = '#e51400';
    p.style.fill = '#e51400';
  });
}

// While the focus view is up, a table under the status line lists
// the focused state's outgoing transitions (To + condition). For a
// composite, transitions from inner states that leave the
// composite count too, and those rows gain a From column. Clicking
// a row jumps to that transition's source line.
// Priority prefix of a transition label: "1", "OTHERS", or ''.
function priorityOf(label) {
  const m = (label || '').match(/^\s*(\d+|OTHERS)\.(?:\s+[\s\S]*)?$/);
  return m ? m[1] : '';
}

// Reordering rows in the focus panel renumbers the priorities
// 1, 2, 3... in the new order (OTHERS stays OTHERS, pinned last)
// and writes them back to the source. The focus survives the
// resulting re-render so the panel stays open.
let renumberPending = false;
let pendingRefocus = null;
function postRenumber(ordered) {
  let n = 0;
  const edits = ordered.map((e) => ({
    line: e.line,
    priority: e.priority === 'OTHERS' ? 'OTHERS' : String(++n),
  }));
  if (edits.every((ed, i) => ed.priority === ordered[i].priority)) {
    return;
  }
  renumberPending = true;
  pendingRefocus = focusTarget;
  vscode.postMessage({ type: 'renumberPriorities', edits });
  renderFocusPanel();
}

// Focus panel direction: 'out' lists transitions leaving the
// focused state, 'in' those entering it. The header button
// toggles; the choice sticks while the panel is used.
let focusDir = 'out';
function renderFocusPanel() {
  if (!focusPanelEl) {
    return;
  }
  if (!focusTarget) {
    focusPanelEl.style.display = 'none';
    focusPanelEl.textContent = '';
    updateSidePane();
    return;
  }
  const inner = currentCompositeChildren[focusTarget]
    ? descendantsOf(focusTarget)
    : new Set();
  const rows = (currentEdges || [])
    .filter((e) => {
      if (!e.from || !e.to) {
        return false;
      }
      if (focusDir === 'out') {
        if (e.from === focusTarget) {
          return true;
        }
        // An inner state's transition that leaves the composite.
        return (
          inner.has(e.from) && e.to !== focusTarget && !inner.has(e.to)
        );
      }
      if (e.to === focusTarget) {
        return true;
      }
      // An outside transition that enters an inner state.
      return (
        inner.has(e.to) && e.from !== focusTarget && !inner.has(e.from)
      );
    })
    .map((e) => ({ ...e, priority: priorityOf(currentLabels[e.line]) }));
  // Priority order: numbers ascending, then unnumbered (source
  // order), then OTHERS last.
  const rank = (e) =>
    e.priority === 'OTHERS'
      ? [2, 0]
      : e.priority
        ? [0, Number(e.priority)]
        : [1, 0];
  if (focusDir === 'out') {
    rows.sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      return ra[0] - rb[0] || ra[1] - rb[1];
    });
  }
  // The far-end column is always shown; the near-end column
  // appears when a row's actual endpoint is an inner state.
  const showFrom =
    focusDir === 'in' || rows.some((e) => e.from !== focusTarget);
  const showTo =
    focusDir === 'out' || rows.some((e) => e.to !== focusTarget);
  const disp = (n) => (n === '.start.' || n === '.end.' ? '[*]' : n);
  focusPanelEl.textContent = '';
  const title = document.createElement('div');
  title.className = 'fpTitle';
  title.textContent =
    focusTarget +
    ': ' +
    s(focusDir === 'out' ? 'Next transitions' : 'Prev transitions');
  const dirBtn = document.createElement('button');
  dirBtn.textContent = s(focusDir === 'out' ? 'Show prev' : 'Show next');
  dirBtn.style.cssText =
    'margin-left:10px;padding:1px 8px;font-size:11px;cursor:pointer;' +
    'background:transparent;color:inherit;' +
    'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;';
  dirBtn.addEventListener('click', () => {
    focusDir = focusDir === 'out' ? 'in' : 'out';
    renderFocusPanel();
  });
  title.appendChild(dirBtn);
  const expandBtn = document.createElement('button');
  expandBtn.innerHTML = ICONS.expand;
  expandBtn.title = s('Zoom to focused area');
  expandBtn.setAttribute('aria-label', expandBtn.title);
  expandBtn.style.cssText =
    'margin-left:6px;padding:1px 6px;cursor:pointer;vertical-align:-2px;' +
    'background:transparent;color:inherit;' +
    'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;';
  expandBtn.addEventListener('click', () => {
    focusFit();
  });
  title.appendChild(expandBtn);
  if (aliasRegex) {
    const aliasBtn = document.createElement('button');
    aliasBtn.textContent = 'alias';
    aliasBtn.title = s('Expand aliases');
    aliasBtn.setAttribute('aria-label', aliasBtn.title);
    aliasBtn.style.cssText =
      'margin-left:6px;padding:1px 8px;font-size:11px;cursor:pointer;' +
      'background:transparent;color:inherit;' +
      'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;' +
      (aliasExpandInTable
        ? 'outline:2px solid var(--vscode-focusBorder,#007fd4);outline-offset:-2px;'
        : '');
    aliasBtn.addEventListener('click', () => {
      aliasExpandInTable = !aliasExpandInTable;
      renderFocusPanel();
    });
    title.appendChild(aliasBtn);
  }
  let addRow = null;
  if (focusDir === 'out') {
    const addBtn = document.createElement('button');
    addBtn.textContent = '+';
    addBtn.title = s('Add transition');
    addBtn.setAttribute('aria-label', addBtn.title);
    addBtn.style.cssText =
      'margin-left:6px;padding:1px 8px;font-size:12px;cursor:pointer;' +
      'background:transparent;color:inherit;' +
      'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;';
    addBtn.addEventListener('click', () => {
      if (editorOpen()) {
        return;
      }
      addRow.style.display = addRow.style.display === 'none' ? 'flex' : 'none';
    });
    title.appendChild(addBtn);
    addRow = document.createElement('div');
    addRow.style.cssText =
      'display:none;margin:4px 0;gap:6px;align-items:center;flex-wrap:wrap;';
    const toLabel = document.createElement('span');
    toLabel.textContent = s('Next state');
    toLabel.style.fontSize = '12px';
    const toSel = document.createElement('select');
    toSel.id = 'addTransTo';
    Object.keys(currentStates || {}).forEach((n) => {
      const opt = document.createElement('option');
      opt.value = n;
      opt.textContent = n;
      toSel.appendChild(opt);
    });
    const endOpt = document.createElement('option');
    endOpt.value = '[*]';
    endOpt.textContent = '[*]';
    toSel.appendChild(endOpt);
    const condInput = document.createElement('input');
    condInput.id = 'addTransLabel';
    condInput.type = 'text';
    condInput.placeholder = s('Condition');
    condInput.style.cssText = 'flex:1 1 140px;min-width:80px;font:inherit;';
    const doAdd = document.createElement('button');
    doAdd.textContent = s('Add');
    doAdd.style.cssText =
      'padding:1px 10px;font-size:12px;cursor:pointer;' +
      'background:transparent;color:inherit;' +
      'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;';
    doAdd.addEventListener('click', () => {
      pendingRefocus = focusTarget;
      vscode.postMessage({
        type: 'addTransition',
        from: focusTarget,
        to: toSel.value,
        label: condInput.value.trim(),
      });
      addRow.style.display = 'none';
    });
    addRow.appendChild(toLabel);
    addRow.appendChild(toSel);
    addRow.appendChild(condInput);
    addRow.appendChild(doAdd);
  }
  focusPanelEl.appendChild(title);
  if (addRow) {
    focusPanelEl.appendChild(addRow);
  }
  if (!rows.length) {
    const none = document.createElement('div');
    none.className = 'none';
    none.textContent = s(
      focusDir === 'out'
        ? 'No next transitions'
        : 'No prev transitions'
    );
    focusPanelEl.appendChild(none);
  } else {
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    [
      ...(showFrom ? [s(focusDir === 'in' ? 'Prev' : 'Prev (inner)')] : []),
      ...(showTo ? [s(focusDir === 'out' ? 'Next' : 'Next (inner)')] : []),
      s('Condition'),
      ...(focusDir === 'out' ? [''] : []),
    ].forEach((h) => {
      const th = document.createElement('th');
      th.textContent = h;
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    rows.forEach((e, i) => {
      const tr = document.createElement('tr');
      if (showFrom) {
        const td = document.createElement('td');
        td.textContent = disp(e.from);
        tr.appendChild(td);
      }
      if (showTo) {
        const tdTo = document.createElement('td');
        tdTo.textContent = disp(e.to);
        tr.appendChild(tdTo);
      }
      const tdCond = document.createElement('td');
      tdCond.className = 'cond';
      const label = currentLabels[e.line];
      tdCond.textContent = label
        ? (aliasExpandInTable
            ? expandAliases(label.replace(/\\n/g, '\n'))
            : label.replace(/\\n/g, '\n'))
        : '–';
      tr.appendChild(tdCond);
      if (focusDir === 'out') {
      const tdMove = document.createElement('td');
      tdMove.style.whiteSpace = 'nowrap';
      const mkMove = (txt, title, disabled, dir) => {
        const b = document.createElement('button');
        b.textContent = txt;
        b.title = title;
        b.disabled = disabled;
        b.style.cssText =
          'padding:0 4px;margin:0 1px;font-size:10px;line-height:1.6;' +
          'cursor:pointer;background:transparent;color:inherit;' +
          'border:1px solid var(--vscode-panel-border,#888);border-radius:3px;';
        if (disabled) {
          b.style.opacity = '0.35';
          b.style.cursor = 'default';
        }
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const j = i + dir;
          [rows[i], rows[j]] = [rows[j], rows[i]];
          postRenumber(rows);
        });
        tdMove.appendChild(b);
      };
      mkMove(
        '▲',
        s('Move up (renumber priorities)'),
        renumberPending || i === 0 || e.priority === 'OTHERS',
        -1
      );
      mkMove(
        '▼',
        s('Move down (renumber priorities)'),
        renumberPending ||
          i === rows.length - 1 ||
          e.priority === 'OTHERS' ||
          rows[i + 1].priority === 'OTHERS',
        1
      );
      tr.appendChild(tdMove);
      }
      if (e.line === focusArcLine) {
        tr.className = 'sel';
      }
      tr.addEventListener('click', (ev) => {
        // Shift+click swaps this row with the selected row and
        // renumbers the priorities in the new order.
        if (
          focusDir === 'out' &&
          ev.shiftKey &&
          !renumberPending &&
          focusArcLine != null &&
          focusArcLine !== e.line
        ) {
          const j = rows.findIndex((r) => r.line === focusArcLine);
          if (
            j >= 0 &&
            e.priority !== 'OTHERS' &&
            rows[j].priority !== 'OTHERS'
          ) {
            [rows[i], rows[j]] = [rows[j], rows[i]];
            postRenumber(rows);
            return;
          }
        }
        // Jump to the line and highlight the arc on the diagram.
        focusArcLine = e.line;
        vscode.postMessage({ type: 'jump', line: e.line });
        restoreEmphasis();
        renderFocusPanel();
      });
      tr.title = s('Double-click to focus this state');
      tr.addEventListener('dblclick', () => {
        focusTo(focusDir === 'out' ? e.to : e.from);
      });
      tr.addEventListener('contextmenu', (ev) => {
        // Same as right-clicking the arc itself: open the
        // attribute editor for this transition.
        ev.preventDefault();
        ev.stopPropagation();
        vscode.postMessage({
          type: 'select',
          line: e.line,
          name: '',
          kind: 'link',
        });
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    focusPanelEl.appendChild(table);
  }
  focusPanelEl.style.display = 'block';
  updateSidePane();
}

// The usage text is no longer shown permanently; the toolbar's
// help button toggles it in the status line.
let helpVisible = false;

function usageText() {
  return s('Left-click a state or arc to jump to its line. Right-click to edit its attributes (written back to the code). Ctrl+click a state to focus on it. Shift+click an arc to hide it temporarily; Shift+click a state hides its incoming transitions, Ctrl+Shift+click hides its outgoing ones. Alt+click a composite state to collapse or expand its sub-states. Shift+drag (or right-drag) zooms to a rectangle.');
}

function restoreStatusHint() {
  // Both usage variants live behind the help button; with help
  // off the status line stays empty.
  if (!helpVisible) {
    statusEl.textContent = '';
    return;
  }
  statusEl.textContent = labelsVisible
    ? usageText()
    : s('Labels hidden (overview). Hover an arc to see its condition. Left-click jumps, right-click edits attributes.');
}

// The flags matrix and the focus table are exclusive: showing
// one hides the other. While the attribute edit form is open,
// neither table mode can be selected.
function editorOpen() {
  const el = document.getElementById('editor');
  return !!el && el.style.display === 'block';
}
function setFlagsVisible(v) {
  flagsPanelVisible = v;
  if (toggleFlagsBtn) {
    toggleFlagsBtn.classList.toggle('active', v);
  }
  renderFlagsPanel();
}

function toggleFocus(name) {
  if (!name || !(name in currentStates) || editorOpen()) {
    return;
  }
  if (flagsPanelVisible) {
    setFlagsVisible(false);
  }
  focusArcLine = null;
  restoreStatusHint();
  focusTarget = focusTarget === name ? null : name;
  // Lets the extension bind Esc to clearing the focus even while
  // the text editor (not this webview) has keyboard focus.
  vscode.postMessage({
    type: 'focusActive',
    active: !!focusTarget,
  });
  restoreEmphasis();
  renderFocusPanel();
}

// Move focus straight to a state (focus-table double-click).
function focusTo(name) {
  if (
    !name ||
    !(name in currentStates) ||
    name === focusTarget ||
    editorOpen()
  ) {
    return;
  }
  if (flagsPanelVisible) {
    setFlagsVisible(false);
  }
  focusTarget = name;
  focusArcLine = null;
  restoreStatusHint();
  vscode.postMessage({ type: 'focusActive', active: true });
  restoreEmphasis();
  renderFocusPanel();
}

function clearFocus() {
  if (!focusTarget) {
    return;
  }
  focusTarget = null;
  focusArcLine = null;
  vscode.postMessage({ type: 'focusActive', active: false });
  clearValueHighlight();
  restoreStatusHint();
  renderFocusPanel();
}

// ---- Temporarily hidden transitions --------------------------------------
// Shift+click an arc hides it; Shift+click a state hides all its
// incoming transitions, Ctrl+Shift+click all its outgoing ones.
// The extension blanks those lines in the render copy, so the
// diagram is laid out as if they were commented out — the source
// file is untouched. The toolbar restore button brings
// everything back.
const hiddenLines = new Set();
function updateRestoreBtn() {
  if (restoreHiddenBtn) {
    restoreHiddenBtn.style.display = hiddenLines.size ? '' : 'none';
    restoreHiddenBtn.innerHTML = ICONS.eye + ' (' + hiddenLines.size + ')';
    restoreHiddenBtn.title = s('Restore hidden transitions');
    restoreHiddenBtn.setAttribute('aria-label', restoreHiddenBtn.title);
  }
}
function syncHidden() {
  updateRestoreBtn();
  if (focusTarget) {
    // Keep the focus view across the re-render hiding triggers.
    pendingRefocus = focusTarget;
  }
  vscode.postMessage({ type: 'setHiddenLines', lines: [...hiddenLines] });
}
function hideTransitionLines(lines) {
  let changed = false;
  lines.forEach((line) => {
    if (typeof line === 'number' && line >= 0 && !hiddenLines.has(line)) {
      hiddenLines.add(line);
      changed = true;
    }
  });
  if (changed) {
    syncHidden();
  }
}
function hideStateTransitions(name, dir) {
  const inner = currentCompositeChildren[name]
    ? descendantsOf(name)
    : new Set();
  const lines = (currentEdges || [])
    .filter((e) => {
      if (!e.from || !e.to) {
        return false;
      }
      if (dir === 'out') {
        return (
          e.from === name ||
          (inner.has(e.from) && e.to !== name && !inner.has(e.to))
        );
      }
      return (
        e.to === name ||
        (inner.has(e.to) && e.from !== name && !inner.has(e.from))
      );
    })
    .map((e) => e.line);
  hideTransitionLines(lines);
}

function descendantsOf(name) {
  const out = new Set();
  const walk = (n) => {
    (currentCompositeChildren[n] || []).forEach((c) => {
      if (!out.has(c)) {
        out.add(c);
        walk(c);
      }
    });
  };
  walk(name);
  return out;
}

if (flagsPanelEl) {
  flagsPanelEl.addEventListener('mouseover', (ev) => {
    if (
      !currentFlags ||
      currentFlags.error ||
      flagsPanelEl.querySelector('input')
    ) {
      return;
    }
    const td =
      ev.target.closest && ev.target.closest('td.flagCell, td.defCell');
    if (!td) {
      if (valueHiKey !== null) {
        restoreEmphasis();
      }
      return;
    }
    const flag = td.dataset.flag;
    const target = td.classList.contains('defCell')
      ? ((currentFlags && currentFlags.defaults) || {})[flag]
      : effectiveFlagValue(td.dataset.state, flag);
    const key = flag + ' ' + typeof target + ':' + String(target);
    if (key === valueHiKey) {
      return;
    }
    clearValueHighlight();
    valueHiKey = key;
    applyValueHighlight(flag, target);
  });
  flagsPanelEl.addEventListener('mouseleave', () => restoreEmphasis());
}

if (toggleFlagsBtn) {
  toggleFlagsBtn.addEventListener('click', () => {
    if (editorOpen()) {
      return;
    }
    const next = !flagsPanelVisible;
    if (next && focusTarget) {
      clearFocus();
    }
    setFlagsVisible(next);
  });
}

if (helpBtn) {
  helpBtn.addEventListener('click', () => {
    helpVisible = !helpVisible;
    helpBtn.classList.toggle('active', helpVisible);
    restoreStatusHint();
  });
}

// Middle-button drag pans the preview (instead of the browser's
// autoscroll).
let panDrag = null;
document.addEventListener('mousedown', (ev) => {
  if (ev.button !== 1) {
    return;
  }
  ev.preventDefault();
  panDrag = {
    x: ev.clientX,
    y: ev.clientY,
    sx: diagramPaneEl ? diagramPaneEl.scrollLeft : window.scrollX,
    sy: diagramPaneEl ? diagramPaneEl.scrollTop : window.scrollY,
  };
  document.body.style.cursor = 'grabbing';
});
document.addEventListener('mousemove', (ev) => {
  if (!panDrag) {
    return;
  }
  const nx = panDrag.sx - (ev.clientX - panDrag.x);
  const ny = panDrag.sy - (ev.clientY - panDrag.y);
  if (diagramPaneEl) {
    diagramPaneEl.scrollLeft = nx;
    diagramPaneEl.scrollTop = ny;
  } else {
    window.scrollTo(nx, ny);
  }
});
document.addEventListener('mouseup', (ev) => {
  if (ev.button === 1 && panDrag) {
    panDrag = null;
    document.body.style.cursor = '';
  }
});
document.addEventListener('auxclick', (ev) => {
  if (ev.button === 1) {
    ev.preventDefault();
  }
});

// Dragging a rectangle on the diagram zooms to it (shown while
// dragging): right-button drag, or Shift+left-drag — the latter
// is the trackpad-friendly route (two-finger press-and-drag is
// awkward and summons the context menu). A plain right-click
// still opens the attribute editor: contextmenu actions on the
// diagram are deferred until mouseup and cancelled if the press
// turned into a drag. (contextmenu fires on mousedown on
// Windows/Linux, on mouseup on macOS; both orders are handled.)
// Shift+click without dragging still hides transitions.
const rightDrag = { down: false, dragging: false, justDragged: false, pending: null, x: 0, y: 0, button: 2 };
if (outEl) {
  // No webview context menu (Copy etc.) over the diagram.
  // Right-clicking empty diagram area opens the new-state form
  // (state/arc right-clicks stopPropagation before reaching here).
  outEl.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) {
      return;
    }
    if (
      ev.target.closest &&
      ev.target.closest('g.entity, g.cluster, g.link, [data-loose-state]')
    ) {
      return;
    }
    contextAction(ev, () => openNewStateForm());
  });
}
let dragRectEl = null;
function contextAction(ev, fn) {
  ev.preventDefault();
  ev.stopPropagation();
  if (rightDrag.justDragged) {
    rightDrag.justDragged = false;
    return;
  }
  if (rightDrag.down) {
    rightDrag.pending = fn;
    return;
  }
  fn();
}
document.addEventListener('mousedown', (ev) => {
  const isRight = ev.button === 2;
  const isShiftLeft =
    ev.button === 0 && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
  if ((!isRight && !isShiftLeft) || !outEl.contains(ev.target)) {
    return;
  }
  if (isShiftLeft) {
    ev.preventDefault();
  }
  rightDrag.button = ev.button;
  rightDrag.down = true;
  rightDrag.dragging = false;
  rightDrag.justDragged = false;
  rightDrag.pending = null;
  rightDrag.x = ev.clientX;
  rightDrag.y = ev.clientY;
});
document.addEventListener('mousemove', (ev) => {
  if (!rightDrag.down) {
    return;
  }
  if (
    !rightDrag.dragging &&
    Math.hypot(ev.clientX - rightDrag.x, ev.clientY - rightDrag.y) < 5
  ) {
    return;
  }
  rightDrag.dragging = true;
  if (!dragRectEl) {
    dragRectEl = document.createElement('div');
    dragRectEl.style.cssText =
      'position:fixed;z-index:50;pointer-events:none;' +
      'border:1.5px solid #e8a33d;background:rgba(232,163,61,0.15);';
    document.body.appendChild(dragRectEl);
  }
  const left = Math.min(rightDrag.x, ev.clientX);
  const top = Math.min(rightDrag.y, ev.clientY);
  dragRectEl.style.display = 'block';
  dragRectEl.style.left = left + 'px';
  dragRectEl.style.top = top + 'px';
  dragRectEl.style.width = Math.abs(ev.clientX - rightDrag.x) + 'px';
  dragRectEl.style.height = Math.abs(ev.clientY - rightDrag.y) + 'px';
});
document.addEventListener('mouseup', (ev) => {
  if (!rightDrag.down || ev.button !== rightDrag.button) {
    return;
  }
  const wasDragging = rightDrag.dragging;
  const pending = rightDrag.pending;
  rightDrag.down = false;
  rightDrag.dragging = false;
  rightDrag.pending = null;
  if (dragRectEl) {
    dragRectEl.style.display = 'none';
  }
  if (wasDragging) {
    rightDrag.justDragged = true;
    // Clear the flag if no contextmenu follows (Windows/Linux
    // already delivered it at mousedown).
    setTimeout(() => {
      rightDrag.justDragged = false;
    }, 300);
    zoomToClientRect(rightDrag.x, rightDrag.y, ev.clientX, ev.clientY);
  } else if (pending) {
    pending();
  }
});
document.addEventListener(
  'click',
  (ev) => {
    if (rightDrag.justDragged && ev.button === 0) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  },
  true
);
function zoomToClientRect(cx1, cy1, cx2, cy2) {
  const svg = outEl.querySelector('svg');
  if (!svg || Math.abs(cx2 - cx1) < 10 || Math.abs(cy2 - cy1) < 10) {
    return;
  }
  const svgRect = svg.getBoundingClientRect();
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (!vb || !vb.width || !svgRect.width) {
    return;
  }
  const ratio = vb.width / svgRect.width;
  const x1 = vb.x + (Math.min(cx1, cx2) - svgRect.left) * ratio;
  const x2 = vb.x + (Math.max(cx1, cx2) - svgRect.left) * ratio;
  const y1 = vb.y + (Math.min(cy1, cy2) - svgRect.top) * ratio;
  const y2 = vb.y + (Math.max(cy1, cy2) - svgRect.top) * ratio;
  fitToUserRect(x1, y1, x2, y2, 8, 10);
}

// ---- Zoom -------------------------------------------------------------
// 'fit' scales the whole diagram into the visible preview area;
// 'manual' uses zoomScale (entered via the +/- buttons, continuing
// from whatever scale is currently effective).
let zoomMode = 'fit';
let zoomScale = 1;
let effectiveScale = 1;

function applyZoom() {
  const svg = outEl.querySelector('svg');
  if (!svg) {
    return;
  }
  const nw = parseFloat(svg.getAttribute('width'));
  const nh = parseFloat(svg.getAttribute('height'));
  if (!nw || !nh) {
    return;
  }
  let scale;
  if (zoomMode === 'fit') {
    const availW = Math.max(50, outEl.clientWidth - 16);
    const availH = Math.max(
      50,
      (diagramPaneEl
        ? diagramPaneEl.clientHeight
        : window.innerHeight - outEl.getBoundingClientRect().top) - 16
    );
    scale = Math.min(availW / nw, availH / nh);
    if (!isFinite(scale) || scale <= 0) {
      scale = 1;
    }
  } else {
    scale = zoomScale;
  }
  effectiveScale = scale;
  svg.style.width = Math.max(1, Math.round(nw * scale)) + 'px';
  svg.style.height = 'auto';
  svg.style.maxWidth = 'none';
  if (zoomLabelEl) {
    zoomLabelEl.textContent = Math.round(scale * 100) + '%';
  }
}

// Zoom so the focus-highlighted area (undimmed states and
// transitions) fills the diagram pane.
function focusFit() {
  const svg = outEl.querySelector('svg');
  if (!svg || !diagramPaneEl) {
    return false;
  }
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  let found = false;
  svg
    .querySelectorAll(
      'g.entity, g.cluster, g.link, g.start_entity, g.end_entity, [data-loose-state]'
    )
    .forEach((el) => {
      if (el.style.opacity === '0.3') {
        return;
      }
      let p = el.parentElement;
      while (p && p !== svg) {
        if (p.style && p.style.opacity === '0.3') {
          return;
        }
        p = p.parentElement;
      }
      try {
        const b = el.getBBox();
        if (!b.width && !b.height) {
          return;
        }
        x1 = Math.min(x1, b.x);
        y1 = Math.min(y1, b.y);
        x2 = Math.max(x2, b.x + b.width);
        y2 = Math.max(y2, b.y + b.height);
        found = true;
      } catch (e) {
        // not rendered; skip
      }
    });
  if (!found) {
    return false;
  }
  return fitToUserRect(x1, y1, x2, y2, 24, 5);
}

// Zoom so the given SVG-user-unit rectangle fills the pane.
function fitToUserRect(x1, y1, x2, y2, pad, maxScale) {
  const svg = outEl.querySelector('svg');
  if (!svg || !diagramPaneEl) {
    return false;
  }
  const bw = x2 - x1 + pad * 2;
  const bh = y2 - y1 + pad * 2;
  const availW = Math.max(50, diagramPaneEl.clientWidth - 16);
  const availH = Math.max(50, diagramPaneEl.clientHeight - 16);
  zoomMode = 'manual';
  zoomScale = Math.min(
    maxScale,
    Math.max(0.05, Math.min(availW / bw, availH / bh))
  );
  applyZoom();
  const vb = svg.viewBox && svg.viewBox.baseVal;
  const svgRect = svg.getBoundingClientRect();
  const paneRect = diagramPaneEl.getBoundingClientRect();
  const ratio =
    vb && vb.width ? svgRect.width / vb.width : zoomScale;
  const cx = (x1 + x2) / 2 - (vb ? vb.x : 0);
  const cy = (y1 + y2) / 2 - (vb ? vb.y : 0);
  diagramPaneEl.scrollLeft +=
    svgRect.left - paneRect.left + cx * ratio - paneRect.width / 2;
  diagramPaneEl.scrollTop +=
    svgRect.top - paneRect.top + cy * ratio - paneRect.height / 2;
  return true;
}

if (zoomInBtn) {
  zoomInBtn.addEventListener('click', () => {
    zoomMode = 'manual';
    zoomScale = Math.min(10, effectiveScale * 1.25);
    applyZoom();
  });
  zoomOutBtn.addEventListener('click', () => {
    zoomMode = 'manual';
    zoomScale = Math.max(0.05, effectiveScale / 1.25);
    applyZoom();
  });
  zoomFitBtn.addEventListener('click', () => {
    zoomMode = 'fit';
    applyZoom();
  });
}
window.addEventListener('resize', () => {
    if (zoomMode === 'fit') {
      applyZoom();
    }
  });
  // 'f' key = fit to screen. Ignored while typing in the edit form.
  document.addEventListener('keydown', (ev) => {
    if (
      (ev.key === 'f' || ev.key === 'F') &&
      !ev.ctrlKey &&
      !ev.metaKey &&
      !ev.altKey &&
      !ev.isComposing
    ) {
      const tag = (ev.target && ev.target.tagName) || '';
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        if (focusTarget && focusFit()) {
          return;
        }
        zoomMode = 'fit';
        applyZoom();
      }
    }
  });
  // Trackpad pinch arrives as a ctrl+wheel event in Chromium, so this
  // one handler covers both pinch in/out and Ctrl+mouse-wheel zoom.
  // Plain wheel keeps its normal scroll behaviour.
  outEl.addEventListener(
    'wheel',
    (ev) => {
      if (!ev.ctrlKey) {
        return;
      }
      ev.preventDefault();
      const svg = outEl.querySelector('svg');
      if (!svg) {
        return;
      }
      const unit = ev.deltaMode === 1 ? 33 : 1;
      const factor = Math.exp(-ev.deltaY * unit * 0.0025);
      const before = svg.getBoundingClientRect();
      const rx = (ev.clientX - before.left) / Math.max(1, before.width);
      const ry = (ev.clientY - before.top) / Math.max(1, before.height);
      zoomMode = 'manual';
      zoomScale = Math.min(10, Math.max(0.05, effectiveScale * factor));
      applyZoom();
      const after = svg.getBoundingClientRect();
      const dx = after.left + rx * after.width - ev.clientX;
      const dy = after.top + ry * after.height - ev.clientY;
      if (diagramPaneEl) {
        diagramPaneEl.scrollBy(dx, dy);
      } else {
        window.scrollBy(dx, dy);
      }
    },
    { passive: false }
  );

let plantuml = null;
let renderSeq = 0;
let currentLabels = {};
let currentStates = {};
let currentComments = {};
let labelsVisible = true;
let commentsVisible = true;

toggleBtn.addEventListener('click', () => {
  vscode.postMessage({ type: 'toggleLabels' });
});
toggleCommentsBtn.addEventListener('click', () => {
  vscode.postMessage({ type: 'toggleComments' });
});

async function ensureEngine() {
  if (!plantuml) {
    plantuml = await import(window.__plantumlModuleUrl);
  }
  return plantuml;
}

// The "▸ sub-states" marker in a collapsed composite's
// description area is clickable: a plain click on it expands
// the composite again (Alt+click on the state also works).
function wireCollapseMarkers() {
  if (!currentCollapsed.size) {
    return;
  }
  outEl.querySelectorAll('text').forEach((t) => {
    if ((t.textContent || '').trim() !== '▸ sub-states') {
      return;
    }
    const g = t.closest('g[data-qualified-name]');
    if (!g) {
      return;
    }
    const q = g.getAttribute('data-qualified-name') || '';
    const short = q.split('.').pop();
    if (!currentCollapsed.has(short)) {
      return;
    }
    t.style.cursor = 'pointer';
    t.setAttribute('fill', '#e8a33d');
    t.setAttribute('font-weight', 'bold');
    const title = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'title'
    );
    title.textContent = s('Click to expand');
    t.appendChild(title);
    t.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      vscode.postMessage({ type: 'toggleCollapse', name: short });
    });
  });
}

async function render(text) {
  const seq = ++renderSeq;
  statusEl.textContent = s('Rendering...');
  let mod;
  try {
    mod = await ensureEngine();
  } catch (e) {
    statusEl.textContent = s('PlantUML engine failed to load: ') + e;
    return;
  }
  mod.renderToString(
    text.split(/\r\n|\r|\n/),
    (svg) => {
      if (seq !== renderSeq) return;
      clearValueHighlight();
      outEl.innerHTML = svg;
      wireInteractions();
      wireCollapseMarkers();
      updateRestoreBtn();
      paintEditorArc();
      if (pendingRefocus) {
        const name = pendingRefocus;
        pendingRefocus = null;
        if (
          focusTarget === name &&
          (name in currentStates || currentComposites.has(name))
        ) {
          restoreEmphasis();
        } else {
          focusTarget = null;
          focusArcLine = null;
          renderFocusPanel();
          vscode.postMessage({ type: 'focusActive', active: false });
        }
      }
      restoreStatusHint();
      setBtnIcon(toggleBtn, 'labels', labelsVisible ? s('Hide transition labels') : s('Show transition labels'));
      toggleBtn.classList.toggle('active', labelsVisible);
      setBtnIcon(toggleCommentsBtn, 'comments', commentsVisible ? s('Hide state comments') : s('Show state comments'));
      toggleCommentsBtn.classList.toggle('active', commentsVisible);
      if (helpBtn) {
        helpBtn.title = s('Show usage');
      }
      saveBtn.title = s('Save diagram');
      if (zoomFitBtn) {
        zoomFitBtn.textContent = s('Fit to screen');
        zoomInBtn.title = s('Zoom in');
        zoomOutBtn.title = s('Zoom out');
      }
      applyZoom();
    },
    (err) => {
      if (seq !== renderSeq) return;
      statusEl.textContent = s('Render error: ') + err + '\n' + s('(previous diagram kept)');
    }
  );
}

function showTooltip(text, x, y) {
  tooltipEl.textContent = text;
  tooltipEl.style.display = 'block';
  tooltipEl.style.left = x + 12 + 'px';
  tooltipEl.style.top = y + 12 + 'px';
}

function hideTooltip() {
  tooltipEl.style.display = 'none';
}

function wireInteractions() {
  const svgRoot = outEl.querySelector('svg');
  if (svgRoot) {
    // A click on empty canvas (with or without Alt) clears the
    // focus view. Clicks on states and arcs stopPropagation, so
    // only true background clicks reach this handler.
    svgRoot.addEventListener('click', () => {
      clearFocus();
    });
  }
  const nodes = outEl.querySelectorAll('[data-source-line]');
  nodes.forEach((g) => {
    const line = Number(g.getAttribute('data-source-line'));
    const name = g.getAttribute('data-qualified-name') || '';
    const cls = g.getAttribute('class') || '';
    const jump = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      vscode.postMessage({ type: 'jump', line, name, kind: cls });
    };
    const select = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (name && name !== '.start.' && name !== '.end.') {
        vscode.postMessage({ type: 'select', line, name, kind: cls });
      } else if (cls === 'link') {
        vscode.postMessage({ type: 'select', line, name, kind: cls });
      } else {
        jump(ev);
      }
    };
    g.addEventListener('click', (ev) => {
      if (ev.altKey && cls !== 'link') {
        // Alt+click a composite state collapses / expands it.
        ev.preventDefault();
        ev.stopPropagation();
        const short = name ? name.split('.').pop() : '';
        if (short && currentComposites.has(short)) {
          vscode.postMessage({ type: 'toggleCollapse', name: short });
        }
        return;
      }
      if (ev.shiftKey && cls === 'link') {
        // Shift+click an arc hides it temporarily.
        ev.preventDefault();
        ev.stopPropagation();
        hideTransitionLines([line]);
        return;
      }
      if (ev.shiftKey && cls !== 'link' && name) {
        // Shift+click a state hides its incoming transitions;
        // Ctrl+Shift+click hides its outgoing ones.
        ev.preventDefault();
        ev.stopPropagation();
        hideStateTransitions(
          name.startsWith('.') ? name : name.split('.').pop(),
          ev.ctrlKey ? 'out' : 'in'
        );
        return;
      }
      if (
        ev.ctrlKey &&
        cls !== 'link' &&
        name &&
        name !== '.start.' &&
        name !== '.end.'
      ) {
        ev.preventDefault();
        ev.stopPropagation();
        toggleFocus(name.split('.').pop());
        return;
      }
      if (focusTarget) {
        // While the focus view is up, clicking anything other
        // than the focused state itself — another state, its
        // parent, an arc — just clears it (the click is
        // consumed, no jump). Clicking the focused state
        // itself jumps as usual.
        const clicked =
          cls === 'link' || !name ? null : name.split('.').pop();
        if (!(focusTarget && clicked === focusTarget)) {
          ev.preventDefault();
          ev.stopPropagation();
          clearFocus();
          return;
        }
      }
      jump(ev);
    });
    g.addEventListener('contextmenu', (ev) => {
      contextAction(ev, () => {
        // macOS delivers Ctrl+click as contextmenu: focus, not edit.
        // Ctrl+Shift+click (hide outgoing) arrives the same way.
        if (ev.ctrlKey && ev.shiftKey && cls !== 'link' && name) {
          hideStateTransitions(name.startsWith('.') ? name : name.split('.').pop(), 'out');
          return;
        }
        if (
          ev.ctrlKey &&
          cls !== 'link' &&
          name &&
          name !== '.start.' &&
          name !== '.end.'
        ) {
          toggleFocus(name.split('.').pop());
          return;
        }
        select(ev);
      });
    });
    if (cls === 'link') {
      // The visible arc is a 1px stroke and hard to hover/click.
      // Add an invisible fat twin of the path as the hit area.
      const visiblePath = g.querySelector('path');
      if (visiblePath && !g.querySelector('path.hit')) {
        const hit = visiblePath.cloneNode();
        hit.removeAttribute('id');
        hit.setAttribute('class', 'hit');
        hit.setAttribute(
          'style',
          'stroke:rgba(0,0,0,0);stroke-width:16;fill:none;pointer-events:stroke;'
        );
        g.appendChild(hit);
      }
      const label = currentLabels[line];
      if (label) {
        g.addEventListener('mousemove', (ev) => {
          ev.stopPropagation();
          // Always pop the label on arc hover, whether labels are
          // currently shown or hidden.
          showTooltip(
            expandAliases(label.replace(/\\n/g, '\n')),
            ev.clientX,
            ev.clientY
          );
        });
        g.addEventListener('mouseleave', hideTooltip);
      }
    }
    if (cls === 'entity' || cls === 'cluster') {
      const short = name.split('.').pop();
      // States that carry visible content under their name — a comment
      // (description), or inner states in a composite — should only
      // react (tooltip / highlight) in the name band; the area below
      // belongs to the content, not to the state itself.
      const childTexts = [...g.children].filter((e) => e.tagName === 'text');
      const nameText = childTexts.find(
        (e) => (e.textContent || '').trim() === short
      );
      const hasDesc = childTexts.some((e) => {
        const c = (e.textContent || '').trim();
        return c !== '' && c !== short && !(c in currentStates);
      });
      const hasInner =
        g.querySelector('g.link, g.start_entity, g.entity, g.cluster') !==
          null ||
        childTexts.some((e) => {
          const c = (e.textContent || '').trim();
          return c !== '' && c !== short && c in currentStates;
        });
      const bandRestricted = hasDesc || hasInner;
      const boxRect = [...g.children].find((e) => e.tagName === 'rect');
      const sepLine = [...g.children].find((e) => e.tagName === 'line');
      const inNameBand = (ev) => {
        if (ev.target === nameText) {
          return true;
        }
        if (!boxRect || ev.target !== boxRect || !nameText) {
          return false;
        }
        try {
          const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(
            boxRect.getScreenCTM().inverse()
          );
          const nb = nameText.getBBox();
          const bottom = sepLine ? sepLine.getBBox().y : nb.y + nb.height + 3;
          return pt.y <= bottom;
        } catch (e) {
          return false;
        }
      };
      // Hover highlight in JS (not CSS :hover, which also fires when
      // hovering inner states/links of a composite and would paint
      // every direct-child rect, inner states included). Highlight
      // only this state's own box, and only while the pointer is over
      // the state's own area — not over a nested link, subgroup or
      // loose inner state.
      // Evaluated per event: wireLooseStates (which marks the inner
      // states' rects) runs after this wiring.
      const setHi = (on) => {
        [...g.children].forEach((r) => {
          if (r.tagName !== 'rect' || r.hasAttribute('data-loose-state')) {
            return;
          }
          if (valueHiSaved.has(r)) {
            return; // an emphasis (focus / spotlight) owns this rect
          }
          r.style.stroke = on ? '#e51400' : '';
          r.style.strokeWidth = on ? '2' : '';
        });
      };
      hoverClearers.push(() => {
        setHi(false);
        matrixRowHighlight(short, false);
      });
      // Both events: 'mouseover' catches moves onto inner states
      // (whose mousemove is stopped for their tooltips), 'mousemove'
      // re-checks the name band while moving inside the state's own
      // box (same target, so mouseover does not refire there).
      const hiCheck = (ev) => {
        const tgt = ev.target;
        const innerGroup =
          tgt.closest && tgt.closest('g.link, g.entity, g.cluster');
        const overLoose =
          tgt.hasAttribute && tgt.hasAttribute('data-loose-state');
        const on =
          (!innerGroup || innerGroup === g) &&
          !overLoose &&
          (!bandRestricted || inNameBand(ev));
        setHi(on);
        matrixRowHighlight(short, on);
      };
      g.addEventListener('mouseover', hiCheck);
      g.addEventListener('mousemove', hiCheck);
      g.addEventListener('mouseleave', () => {
        setHi(false);
        matrixRowHighlight(short, false);
      });
      if (stateTooltipText(short)) {
        g.addEventListener('mousemove', (ev) => {
          // Hovers over a nested link or subgroup belong to that
          // element, not to this (composite) state.
          const inner = ev.target.closest('g.link, g.entity, g.cluster');
          if (inner && inner !== g) {
            return;
          }
          if (bandRestricted && nameText && !inNameBand(ev)) {
            hideTooltip();
            return;
          }
          const tip = stateTooltipText(short);
          if (tip) {
            showTooltip(tip, ev.clientX, ev.clientY);
          }
        });
        g.addEventListener('mouseleave', hideTooltip);
      }
    }
  });
  wireLooseStates();
  applyTextHiding(outEl);
}

// Hides label texts in place (visibility) instead of removing
// them from the source, so the diagram layout stays exactly the same.
// (State comments use the older render-copy strip instead: the user
// prefers the compact layout it gives, accepting that it changes.)
function applyTextHiding(svgEl) {
  if (!labelsVisible) {
    svgEl.querySelectorAll('g.link text').forEach((el) => {
      el.style.visibility = 'hidden';
    });
  }
}

// With `hide empty description`, PlantUML emits no <g class="entity">
// for description-less states: the box rect and name text sit loose in
// the SVG. Wire those by name using the state->line map from the extension.
function wireLooseStates() {
  outEl.querySelectorAll('text').forEach((t) => {
    const name = (t.textContent || '').trim();
    const line = currentStates[name];
    if (t.closest('g.link, g.start_entity, g.end_entity')) {
      return;
    }
    const grp = t.closest('g.entity, g.cluster');
    if (grp) {
      // Inside a group: the group's own name and its description texts
      // are handled by the group itself. But inner states of a composite
      // are loose rect+text pairs inside the parent group — wire those.
      const own = (grp.getAttribute('data-qualified-name') || '')
        .split('.')
        .pop();
      if (name === own || line === undefined) {
        return;
      }
    } else if (line === undefined) {
      return;
    }
    // Pair the text with the SMALLEST rect in the same parent that
    // contains the text. (Scanning previous siblings is wrong inside
    // composites: it can walk back to the cluster's big border rect,
    // which then swallows hovers/clicks meant for the inner arcs.)
    let rect = null;
    try {
      const tb = t.getBBox();
      const cx = tb.x + tb.width / 2;
      const cy = tb.y + tb.height / 2;
      let bestArea = Infinity;
      t.parentElement.querySelectorAll(':scope > rect').forEach((r) => {
        const rb = r.getBBox();
        if (
          cx >= rb.x &&
          cx <= rb.x + rb.width &&
          cy >= rb.y &&
          cy <= rb.y + rb.height
        ) {
          const area = rb.width * rb.height;
          if (area < bestArea) {
            bestArea = area;
            rect = r;
          }
        }
      });
    } catch (e) {
      rect = null;
    }
    const on = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.type === 'click' && ev.altKey) {
        // Alt+click a composite state collapses / expands it (a
        // collapsed composite without a description renders as a
        // loose rect + text pair like this one).
        if (currentComposites.has(name)) {
          vscode.postMessage({ type: 'toggleCollapse', name });
        }
        return;
      }
      if (ev.type === 'click' && ev.shiftKey) {
        // Shift+click hides incoming, Ctrl+Shift+click outgoing.
        hideStateTransitions(name, ev.ctrlKey ? 'out' : 'in');
        return;
      }
      if (ev.type === 'click' && ev.ctrlKey) {
        toggleFocus(name);
        return;
      }
      if (ev.type === 'contextmenu') {
        contextAction(ev, () => {
          if (ev.ctrlKey && ev.shiftKey) {
            hideStateTransitions(name, 'out');
          } else if (ev.ctrlKey) {
            // macOS delivers Ctrl+click as contextmenu: focus.
            toggleFocus(name);
          } else {
            vscode.postMessage({ type: 'select', line, name, kind: 'entity' });
          }
        });
        return;
      }
      if (
        ev.type === 'click' &&
        focusTarget &&
        name !== focusTarget
      ) {
        // Same rule as for grouped states: clicking anything but
        // the focused state clears the emphasis, click consumed.
        clearFocus();
        return;
      }
      vscode.postMessage({ type: 'jump', line, name, kind: 'entity' });
    };
    const targets = rect ? [t, rect] : [t];
    targets.forEach((el) => el.setAttribute('data-loose-state', name));
    if (stateTooltipText(name)) {
      // Attach to the whole box (rect + name text), not just the text,
      // so hovering the edges of the state also shows the tooltip.
      targets.forEach((el) => {
        el.addEventListener('mousemove', (ev) => {
          ev.stopPropagation();
          const tip = stateTooltipText(name);
          if (tip) {
            showTooltip(tip, ev.clientX, ev.clientY);
          }
        });
        el.addEventListener('mouseleave', hideTooltip);
      });
    }
    targets.forEach((el) => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', on);
      el.addEventListener('contextmenu', on);
    });
    if (rect) {
      const origStroke = rect.getAttribute('stroke');
      const origWidth = rect.getAttribute('stroke-width');
      const hi = () => {
        matrixRowHighlight(name, true);
        if (valueHiSaved.has(rect)) {
          return; // an emphasis (focus / spotlight) owns this rect
        }
        rect.setAttribute('stroke', '#e51400');
        rect.setAttribute('stroke-width', '2');
      };
      const lo = () => {
        matrixRowHighlight(name, false);
        if (valueHiSaved.has(rect)) {
          return;
        }
        if (origStroke === null) {
          rect.removeAttribute('stroke');
        } else {
          rect.setAttribute('stroke', origStroke);
        }
        if (origWidth === null) {
          rect.removeAttribute('stroke-width');
        } else {
          rect.setAttribute('stroke-width', origWidth);
        }
      };
      hoverClearers.push(lo);
      targets.forEach((el) => {
        el.addEventListener('mouseenter', hi);
        el.addEventListener('mouseleave', lo);
      });
    }
  });
}

const editorEl = document.getElementById('editor');
function hideEditor() {
  editorEl.style.display = 'none';
  if (toggleFlagsBtn) {
    toggleFlagsBtn.disabled = false;
  }
}
// Esc cancels the property editor no matter where the focus is
// (the form's own onkeydown only fires while focus is inside it).
// Matrix cell inputs and the flag menu stopPropagation / handle
// their own Esc first, so this only fires for the form itself.
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.isComposing) {
    return;
  }
  if (flagMenuEl && flagMenuEl.style.display === 'block') {
    return; // the menu's own handler closes it; next Esc closes the form
  }
  if (editorEl.style.display === 'block') {
    hideEditor();
  } else if (focusTarget) {
    clearFocus();
  }
});
let selection = null;

const LINE_STYLE_OPTS = [
  ['', 'Not specified'],
  ['bold', 'Bold'],
  ['dashed', 'Dashed'],
  ['dotted', 'Dotted'],
];
// Typical color patterns for diagrams: pastel row for fills,
// standard colors for lines. '' means "no color specified".
const COLOR_PRESETS = [
  ['No color', ''],
  ['White', '#FFFFFF'],
  ['Light gray', '#EEEEEE'],
  ['Pink', '#FFCCCC'],
  ['Light orange', '#FFE0B2'],
  ['Light yellow', '#FFF3B0'],
  ['Light green', '#C8E6C9'],
  ['Light blue', '#BBDEFB'],
  ['Light purple', '#E1BEE7'],
  ['Red', '#FF0000'],
  ['Orange', '#FFA500'],
  ['Green', '#008000'],
  ['Blue', '#0000FF'],
  ['Purple', '#800080'],
  ['Gray', '#808080'],
  ['Black', '#000000'],
];

// Resolves a PlantUML color value ('red', 'FFAAAA', '#FFAAAA') to a
// '#rrggbb' string for the swatch / native color picker, or null.
function resolveColorHex(value) {
  let v = (value || '').trim();
  if (!v) {
    return null;
  }
  if (/^[0-9A-Fa-f]{6}$/.test(v)) {
    return '#' + v.toLowerCase();
  }
  if (/^[0-9A-Fa-f]{3}$/.test(v)) {
    return '#' + v.split('').map((c) => c + c).join('').toLowerCase();
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000001';
    ctx.fillStyle = v.startsWith('#') ? v : v;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const hex = '#' + [d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join('');
    // An unresolvable value keeps the sentinel color in some engines;
    // accept the result unless the input was exactly the sentinel.
    if (hex === '#000001' && v.toLowerCase() !== '#000001' && v.toLowerCase() !== 'black') {
      // '#000001' also results from invalid input in some engines; verify
      // with a second sentinel to be safe.
      ctx.fillStyle = '#000002';
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, 1, 1);
      const d2 = ctx.getImageData(0, 0, 1, 1).data;
      if (d2[0] === 0 && d2[1] === 0 && d2[2] === 2) {
        return null;
      }
    }
    return hex;
  } catch (e) {
    return null;
  }
}

// ---- Form modes -------------------------------------------------------
// State comment: 'unified' = one free-form textarea; 'split' = separate
// entry / exit / do fields plus an "other lines" box. The stored code is
// the same description lines either way; the switch only changes the form.
// Transition label: 'split' = event / guard / action fields; 'single' =
// one field holding the whole label text, written back verbatim.
let commentMode = 'unified';
let labelMode = 'split';
let formState = null; // {kind, line, name, title, values}

// Trim spaces/tabs only. Plain .trim() would also eat the line breaks
// at the edges of a part (e.g. an action that starts with a break),
// silently dropping them when the label is composed back together.
function trimSpaces(s) {
  return s.replace(/^[ \t]+/, '').replace(/[ \t]+$/, '');
}

function parseLabelJS(label) {
  let rest = trimSpaces(label || '');
  let action = '';
  let guard = '';
  const slash = rest.indexOf('/');
  if (slash >= 0) {
    action = trimSpaces(rest.slice(slash + 1));
    rest = trimSpaces(rest.slice(0, slash));
  }
  const open = rest.indexOf('[');
  const close = rest.lastIndexOf(']');
  if (open >= 0 && close > open) {
    guard = trimSpaces(rest.slice(open + 1, close));
    rest = trimSpaces(rest.slice(0, open) + ' ' + rest.slice(close + 1));
  }
  return { event: rest, guard, action };
}

function composeLabelJS(p) {
  const parts = [];
  const event = trimSpaces(p.event || '');
  const guard = trimSpaces(p.guard || '');
  const action = trimSpaces(p.action || '');
  if (event) {
    parts.push(event);
  }
  if (guard) {
    parts.push(`[${guard}]`);
  }
  let out = parts.join(' ');
  if (action) {
    out = out ? `${out} / ${action}` : `/ ${action}`;
  }
  return out;
}

function splitCommentJS(text) {
  const out = { c_entry: [], c_exit: [], c_do: [], c_other: [] };
  String(text || '')
    .split('\n')
    .forEach((line) => {
      const m = line.match(/^(entry|exit|do)\s*\/\s?(.*)$/);
      if (m) {
        out['c_' + m[1]].push(m[2]);
      } else {
        out.c_other.push(line);
      }
    });
  return {
    c_entry: out.c_entry.join('\n'),
    c_exit: out.c_exit.join('\n'),
    c_do: out.c_do.join('\n'),
    c_other: out.c_other.join('\n'),
  };
}

function joinCommentJS(v) {
  const lines = [];
  const push = (prefix, text) => {
    String(text || '')
      .split('\n')
      .forEach((l) => {
        if (l.trim()) {
          lines.push(prefix + l);
        }
      });
  };
  push('entry / ', v.c_entry);
  push('exit / ', v.c_exit);
  push('do / ', v.c_do);
  String(v.c_other || '')
    .split('\n')
    .forEach((l) => lines.push(l));
  while (lines.length && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\n');
}

function defsFor(kind, values) {
  if (kind === 'link') {
    const aliasDef =
      labelMode === 'single' && formState && formState.aliasChecked
        ? [
            {
              key: 'aliasDef',
              label: s('Label definition'),
              type: 'textarea',
              rows: 3,
            },
          ]
        : [];
    const head = (
      labelMode === 'single'
        ? [
            {
              key: 'label',
              label: s('Label'),
              type: 'textarea',
              // With an alias, the label is a single token:
              // one line. Otherwise multi-line as before.
              rows: formState && formState.aliasChecked ? 1 : 3,
              aliasCheck: true,
            },
          ]
        : [
            { key: 'event', label: s('Event'), type: 'textarea', rows: 2 },
            { key: 'guard', label: s('Condition'), type: 'textarea', rows: 2 },
            { key: 'action', label: s('Action'), type: 'textarea', rows: 2 },
          ]
    ).concat(aliasDef);
    return head.concat([
      { key: 'color', label: s('Line color'), type: 'color', row: 'line', cat: 'attribute' },
      { key: 'lineStyle', label: s('Line style'), type: 'select', options: LINE_STYLE_OPTS, row: 'line', cat: 'attribute' },
      { key: 'thickness', label: s('Thickness'), row: 'line', cat: 'attribute' },
      {
        key: 'direction',
        label: s('Direction'),
        type: 'select',
        options: [
          ['', 'Not specified'],
          ['up', 'up'],
          ['down', 'down'],
          ['left', 'left'],
          ['right', 'right'],
        ],
        row: 'line',
        cat: 'attribute',
      },
      {
        key: 'length',
        label: s('Length'),
        type: 'select',
        options: [
          ['2', '1 (-->)'],
          ['3', '2 (--->)'],
          ['4', '3 (---->)'],
          ['5', '4 (----->)'],
          ['6', '5 (------>)'],
        ],
        row: 'line',
        cat: 'attribute',
      },
    ]);
  }
  const mid =
    commentMode === 'split'
      ? [
          { key: 'c_entry', label: 'entry', type: 'textarea', rows: 2 },
          { key: 'c_exit', label: 'exit', type: 'textarea', rows: 2 },
          { key: 'c_do', label: 'do', type: 'textarea', rows: 2 },
          { key: 'c_other', label: s('Other lines (not entry/exit/do)'), type: 'textarea', rows: 3 },
        ]
      : [
          {
            key: 'comment',
            label: s('Comment (free-form; each line is shown inside the state)'),
            type: 'textarea',
            rows: 4,
          },
        ];
  return mid.concat([
    { key: 'bg', label: s('Background color'), type: 'color', row: 'stateLine', cat: 'attribute' },
    { key: 'lineColor', label: s('Border color'), type: 'color', row: 'stateLine', cat: 'attribute' },
    { key: 'lineStyle', label: s('Border style'), type: 'select', options: LINE_STYLE_OPTS, row: 'stateLine', cat: 'attribute' },
  ]);
}

function collectFormValues() {
  if (!formState) {
    return {};
  }
  const values = { ...formState.values };
  const nameEl = document.getElementById('f-name');
  if (nameEl) {
    values.name = nameEl.value;
  }
  if (formState.kind === 'link') {
    const priEl = document.getElementById('f-priority');
    values.priority = priEl ? priEl.value : '';
    if (labelMode === 'single') {
      const aliasEl = document.getElementById('f-aliasDef');
      values.aliasDef = aliasEl ? aliasEl.value : '';
    }
    // In split mode the definition is kept in form state (so
    // switching back shows it) but not sent on apply.
  }
  defsFor(formState.kind, formState.values).forEach((def) => {
    const el = document.getElementById('f-' + def.key);
    if (el) {
      values[def.key] = el.value;
    }
  });
  return values;
}

function setMode(which, mode) {
  if (!formState) {
    return;
  }
  const values = collectFormValues();
  if (which === 'label') {
    if (mode === 'single') {
      values.label = composeLabelJS(values);
    } else {
      Object.assign(values, parseLabelJS(values.label || ''));
    }
    labelMode = mode;
    vscode.postMessage({ type: 'setPref', key: 'labelMode', value: mode });
  } else {
    if (mode === 'split') {
      Object.assign(values, splitCommentJS(values.comment || ''));
    } else {
      values.comment = joinCommentJS(values);
    }
    commentMode = mode;
    vscode.postMessage({ type: 'setPref', key: 'commentMode', value: mode });
  }
  formState.values = values;
  buildForm();
}

let attributeCategoryOpen = false;
function buildForm() {
  const msg = formState;
  selection = { kind: msg.kind, line: msg.line, name: msg.name || '' };
  msg.priorityChecked = !!formState.priorityChecked;
  const defs = defsFor(msg.kind, msg.values);
  editorEl.innerHTML = '';
  const titleRow = document.createElement('div');
  titleRow.style.cssText =
    'display:flex;align-items:center;gap:8px;flex-wrap:wrap;';
  const title = document.createElement('div');
  title.className = 'title';
  if (msg.kind !== 'link') {
    // 状態 [name textbox] (line n) — renaming replaces all
    // occurrences, as the old name field did.
    title.textContent = s(msg.kind === 'newState' ? 'New state' : 'State');
    titleRow.appendChild(title);
    const nameInput = document.createElement('input');
    nameInput.id = 'f-name';
    nameInput.type = 'text';
    nameInput.value = (msg.values && msg.values.name) || msg.name || '';
    nameInput.title = s('Name (renaming replaces all occurrences)');
    nameInput.style.cssText =
      'flex:0 1 180px;min-width:80px;font:inherit;font-weight:600;';
    titleRow.appendChild(nameInput);
    if (msg.kind !== 'newState') {
      const lineSpan = document.createElement('span');
      lineSpan.className = 'title';
      lineSpan.textContent = `(line ${msg.line + 1})`;
      titleRow.appendChild(lineSpan);
    }
    const spacer = document.createElement('span');
    spacer.style.flex = '1';
    titleRow.appendChild(spacer);
    const actionLabel = document.createElement('label');
    actionLabel.style.cssText =
      'display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0;';
    const actionCheck = document.createElement('input');
    actionCheck.type = 'checkbox';
    actionCheck.id = 'actionDefsCheck';
    actionCheck.checked = commentMode === 'split';
    actionCheck.addEventListener('change', () =>
      setMode('comment', actionCheck.checked ? 'split' : 'unified')
    );
    actionLabel.appendChild(actionCheck);
    actionLabel.appendChild(
      document.createTextNode(s('Action definitions'))
    );
    titleRow.appendChild(actionLabel);
  } else {
    title.textContent = s('Transition');
    titleRow.appendChild(title);
    const lineSpan = document.createElement('span');
    lineSpan.className = 'title';
    lineSpan.textContent = `(line ${msg.line + 1})`;
    titleRow.appendChild(lineSpan);
    const spacer = document.createElement('span');
    spacer.style.flex = '1';
    titleRow.appendChild(spacer);
    const mkCheck = (id, label, checked, onchange) => {
      const lab = document.createElement('label');
      lab.style.cssText =
        'display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0;';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.id = id;
      check.checked = checked;
      check.addEventListener('change', () => onchange(check.checked));
      lab.appendChild(check);
      lab.appendChild(document.createTextNode(label));
      return lab;
    };
    titleRow.appendChild(
      mkCheck('priorityCheck', s('Priority'), !!msg.priorityChecked, (on) => {
        formState.values = collectFormValues();
        formState.priorityChecked = on;
        if (!on) {
          formState.values.priority = '';
        }
        buildForm();
      })
    );
    if (msg.priorityChecked) {
      const priInput = document.createElement('input');
      priInput.id = 'f-priority';
      priInput.type = 'text';
      priInput.placeholder = '1 / OTHERS';
      priInput.value = (msg.values && msg.values.priority) || '';
      priInput.style.cssText = 'flex:0 0 84px;font:inherit;';
      titleRow.appendChild(priInput);
    }
    titleRow.appendChild(
      mkCheck(
        'labelDetailsCheck',
        s('Label details'),
        labelMode === 'split',
        (on) => setMode('label', on ? 'split' : 'single')
      )
    );
  }
  editorEl.appendChild(titleRow);
  // Mode switch row (label form / comment form).
  const modeRow = document.createElement('div');
  modeRow.className = 'tabs';
  const modeLabel = document.createElement('span');
  modeLabel.style.fontSize = '12px';
  modeLabel.style.alignSelf = 'center';
  const mkTab = (text, active, onclick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab' + (active ? ' active' : '');
    b.textContent = text;
    b.addEventListener('click', onclick);
    return b;
  };
  // (Mode switches live in the title row as checkboxes now.)
  let rowContainer = null;
  let rowKey = null;
  let catContainer = null;
  const appendField = (lab, def) => {
    let parent = editorEl;
    if (def.cat) {
      if (!catContainer) {
        const details = document.createElement('details');
        details.open = attributeCategoryOpen;
        details.addEventListener('toggle', () => {
          attributeCategoryOpen = details.open;
          if (catContainer) {
            catContainer.style.display = details.open ? '' : 'none';
          }
        });
        const summary = document.createElement('summary');
        summary.textContent = s('Attribute');
        summary.style.cssText =
          'cursor:pointer;font-size:12px;padding:4px 0;user-select:none;';
        details.appendChild(summary);
        catContainer = document.createElement('div');
        // Explicit display: author label CSS can override the
        // UA rule that hides closed-details content.
        catContainer.style.display = details.open ? '' : 'none';
        details.appendChild(catContainer);
        editorEl.appendChild(details);
      }
      parent = catContainer;
    }
    if (def.aliasCheck) {
      const wrap = document.createElement('div');
      wrap.style.cssText =
        'display:flex;gap:8px;align-items:flex-start;';
      lab.style.flex = '1';
      lab.style.minWidth = '0';
      wrap.appendChild(lab);
      const aliasLabel = document.createElement('label');
      aliasLabel.style.cssText =
        'display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;white-space:nowrap;flex-shrink:0;padding-top:18px;';
      const aliasCheck = document.createElement('input');
      aliasCheck.type = 'checkbox';
      aliasCheck.id = 'aliasCheck';
      aliasCheck.checked = !!(formState && formState.aliasChecked);
      aliasCheck.addEventListener('change', () => {
        formState.values = collectFormValues();
        formState.aliasChecked = aliasCheck.checked;
        if (!aliasCheck.checked) {
          formState.values.aliasDef = '';
        }
        buildForm();
      });
      aliasLabel.appendChild(aliasCheck);
      aliasLabel.appendChild(document.createTextNode(s('Alias')));
      wrap.appendChild(aliasLabel);
      parent.appendChild(wrap);
      rowContainer = null;
      rowKey = null;
      return;
    }
    if (def.row) {
      if (rowKey !== def.row || !rowContainer) {
        rowContainer = document.createElement('div');
        rowContainer.style.cssText =
          'display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;';
        parent.appendChild(rowContainer);
        rowKey = def.row;
      }
      lab.style.flex = '1 1 90px';
      lab.style.minWidth = '0';
      rowContainer.appendChild(lab);
    } else {
      rowContainer = null;
      rowKey = null;
      parent.appendChild(lab);
    }
  };
  defs.forEach((def) => {
    const lab = document.createElement('label');
    lab.textContent = def.label;
    let input;
    if (def.type === 'color') {
      const wrap = document.createElement('div');
      const row = document.createElement('div');
      row.className = 'colorRow';
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'swatch';
      swatch.title = s('Click to pick a color');
      input = document.createElement('input');
      input.id = 'f-' + def.key;
      input.type = 'text';
      input.placeholder = s('red / #FF0000 (empty = not specified)');
      input.value = (msg.values && msg.values[def.key]) || '';
      // Popup with two tabs: typical patterns / free color picker.
      const popup = document.createElement('div');
      popup.className = 'colorPopup';
      popup.style.display = 'none';
      const tabs = document.createElement('div');
      tabs.className = 'tabs';
      const tabPresets = document.createElement('button');
      tabPresets.type = 'button';
      tabPresets.className = 'tab active';
      tabPresets.textContent = s('Presets');
      const tabCustom = document.createElement('button');
      tabCustom.type = 'button';
      tabCustom.className = 'tab';
      tabCustom.textContent = s('Custom');
      tabs.appendChild(tabPresets);
      tabs.appendChild(tabCustom);
      popup.appendChild(tabs);
      const panePresets = document.createElement('div');
      panePresets.className = 'presetGrid';
      COLOR_PRESETS.forEach(([name, hex]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'preset' + (hex ? '' : ' preset-clear');
        b.title = hex ? `${s(name)} ${hex}` : s('No color (clear the setting)');
        if (hex) {
          b.style.background = hex;
        } else {
          b.textContent = s('No color');
        }
        b.addEventListener('click', () => {
          input.value = hex || '';
          paint();
          popup.style.display = 'none';
        });
        panePresets.appendChild(b);
      });
      popup.appendChild(panePresets);
      // The custom-color tab is an action, not a pane: clicking it opens
      // the OS color palette directly (no extra click on a picker area).
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.style.display = 'none';
      picker.addEventListener('input', () => {
        input.value = picker.value;
        paint();
      });
      picker.addEventListener('change', () => {
        popup.style.display = 'none';
      });
      wrap.appendChild(picker);
      const paint = () => {
        const hex = resolveColorHex(input.value);
        swatch.style.background = hex || 'transparent';
        if (hex) {
          picker.value = hex;
        }
      };
      tabCustom.addEventListener('click', () => {
        paint();
        picker.click();
      });
      swatch.addEventListener('click', () => {
        const opening = popup.style.display === 'none';
        editorEl.querySelectorAll('.colorPopup').forEach((p) => {
          p.style.display = 'none';
        });
        if (opening) {
          popup.style.display = 'block';
        }
      });
      input.addEventListener('input', paint);
      row.appendChild(swatch);
      row.appendChild(input);
      wrap.appendChild(row);
      wrap.appendChild(popup);
      lab.appendChild(wrap);
      appendField(lab, def);
      paint();
      return;
    }
    if (def.type === 'select') {
      input = document.createElement('select');
      input.id = 'f-' + def.key;
      (def.options || []).forEach(([value, text]) => {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = s(text);
        input.appendChild(opt);
      });
      input.value = (msg.values && msg.values[def.key]) || '';
    } else if (def.type === 'textarea') {
      input = document.createElement('textarea');
      input.id = 'f-' + def.key;
      input.rows = def.rows || 4;
      input.value = (msg.values && msg.values[def.key]) || '';
    } else {
      input = document.createElement('input');
      input.id = 'f-' + def.key;
      input.type = 'text';
      input.value = (msg.values && msg.values[def.key]) || '';
    }
    if (def.row) {
      input.style.width = '100%';
      input.style.boxSizing = 'border-box';
    }
    lab.appendChild(input);
    appendField(lab, def);
  });
  // Composite states get a collapse / expand button: the reliable
  // route on platforms where Alt+click never reaches the webview
  // (Linux window managers grab it for window moving).
  if (msg.kind !== 'link') {
    const short = (msg.name || '').split('.').pop();
    if (short && currentComposites.has(short)) {
      const row = document.createElement('div');
      row.className = 'buttons';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'secondary';
      toggle.id = 'collapseToggle';
      toggle.textContent = currentCollapsed.has(short)
        ? s('Expand sub-states')
        : s('Collapse sub-states');
      toggle.addEventListener('click', () => {
        vscode.postMessage({ type: 'toggleCollapse', name: short });
        hideEditor();
      });
      row.appendChild(toggle);
      editorEl.appendChild(row);
    }
  }
  const buttons = document.createElement('div');
  buttons.className = 'buttons';
  const apply = document.createElement('button');
  apply.className = 'primary';
  apply.textContent = s('Apply');
  const doApply = () => {
    const values = collectFormValues();
    if (formState.kind === 'link') {
      ['event', 'guard', 'action', 'label', 'aliasDef'].forEach((k) => {
        if (typeof values[k] === 'string') {
          values[k] = values[k].replace(/\r?\n/g, '\\n');
        }
      });
      if (labelMode === 'single') {
        values.rawLabel = values.label || '';
      } else {
        // Aliases are definable only in combined-label mode;
        // undefined tells the extension to leave them alone.
        delete values.aliasDef;
      }
    }
    if (formState.kind !== 'link' && commentMode === 'split') {
      values.comment = joinCommentJS(values);
    }
    if (formState.kind === 'newState') {
      if (!String(values.name || '').trim()) {
        const nameEl = document.getElementById('f-name');
        if (nameEl) {
          nameEl.focus();
        }
        return;
      }
      vscode.postMessage({ type: 'createState', values });
      hideEditor();
      return;
    }
    vscode.postMessage({
      type: 'applyEdit',
      kind: formState.kind,
      line: formState.line,
      name: formState.name,
      values,
    });
    hideEditor();
  };
  apply.addEventListener('click', doApply);
  const cancel = document.createElement('button');
  cancel.className = 'secondary';
  cancel.textContent = s('Cancel');
  cancel.addEventListener('click', () => {
    hideEditor();
  });
  buttons.appendChild(apply);
  buttons.appendChild(cancel);
  editorEl.appendChild(buttons);
  editorEl.onkeydown = (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing && ev.target.tagName !== 'TEXTAREA') {
      ev.preventDefault();
      doApply();
    } else if (ev.key === 'Escape') {
      hideEditor();
    }
  };
  editorEl.style.display = 'block';
  if (toggleFlagsBtn) {
    toggleFlagsBtn.disabled = true;
  }
}

function openNewStateForm() {
  if (editorOpen()) {
    return;
  }
  formState = {
    kind: 'newState',
    line: -1,
    name: '',
    title: 'New state',
    values: { name: '', comment: '', bg: '', lineColor: '', lineStyle: '' },
    priorityChecked: false,
    aliasChecked: false,
  };
  if (commentMode === 'split') {
    Object.assign(formState.values, splitCommentJS(''));
  }
  buildForm();
  const nameEl = document.getElementById('f-name');
  if (nameEl) {
    nameEl.focus();
  }
}

function showEditForm(msg) {
  if (msg.strings) {
    STR = msg.strings;
  }
  if (msg.prefs) {
    commentMode = msg.prefs.commentMode || commentMode;
    labelMode = msg.prefs.labelMode || labelMode;
    if (msg.prefs.layoutDir && msg.prefs.layoutDir !== layoutDir) {
      layoutDir = msg.prefs.layoutDir;
      applyLayoutDir();
    }
  }
  const values = { ...(msg.fields || {}) };
  if (msg.kind === 'link') {
    ['event', 'guard', 'action', 'aliasDef'].forEach((k) => {
      if (typeof values[k] === 'string') {
        values[k] = values[k].replace(/\\n/g, '\n');
      }
    });
  }
  if (msg.kind === 'link' && labelMode === 'single' && values.label === undefined) {
    values.label = composeLabelJS(values);
  }
  if (msg.kind !== 'link' && commentMode === 'split') {
    Object.assign(values, splitCommentJS(values.comment || ''));
  }
  formState = {
    kind: msg.kind,
    line: msg.line,
    name: msg.name || '',
    title: msg.title || 'Edit attributes',
    values,
    priorityChecked: !!(values.priority || '').trim(),
    aliasChecked: !!(values.aliasDef || '').trim(),
  };
  buildForm();
}

window.addEventListener('message', (ev) => {
  const msg = ev.data;
  if (msg && msg.type === 'update') {
    currentLabels = msg.labels || {};
    currentStates = msg.states || {};
    currentComments = msg.comments || {};
    if (msg.prefs) {
      commentMode = msg.prefs.commentMode || commentMode;
      labelMode = msg.prefs.labelMode || labelMode;
      if (msg.prefs.layoutDir && msg.prefs.layoutDir !== layoutDir) {
        layoutDir = msg.prefs.layoutDir;
        applyLayoutDir();
      }
    }
    if (msg.strings) {
      STR = msg.strings;
    }
    currentFlags = msg.flagsData || null;
    setAliases(msg.aliases);
    currentComposites = new Set(msg.composites || []);
    currentCollapsed = new Set(msg.collapsed || []);
    currentEdges = msg.edges || [];
    currentCompositeChildren = msg.compositeChildren || {};
    // A renumber write-back keeps the focus (and panel) alive
    // across the re-render it triggers.
    const keepFocus = pendingRefocus && focusTarget === pendingRefocus;
    if (focusTarget && !keepFocus) {
      vscode.postMessage({ type: 'focusActive', active: false });
    }
    if (!keepFocus) {
      focusTarget = null;
      focusArcLine = null;
    }
    renumberPending = false;
    renderFocusPanel();
    if (toggleFlagsBtn) {
      setBtnIcon(toggleFlagsBtn, 'flags', s('Flags'));
      toggleFlagsBtn.style.display = '';
    }
    renderFlagsPanel();
    labelsVisible = msg.showLabels !== false;
    commentsVisible = msg.showComments !== false;
    void render(msg.text);
  } else if (msg && msg.type === 'highlightLine') {
    editorArcLine =
      typeof msg.line === 'number' && msg.line >= 0 ? msg.line : null;
    clearAllHovers();
    restoreEmphasis();
  } else if (msg && msg.type === 'editForm') {
    showEditForm(msg);
  } else if (msg && msg.type === 'clearFocus') {
    // Esc pressed while the editor had focus (extension command).
    clearFocus();
    vscode.postMessage({ type: 'focusActive', active: false });
  }
});

vscode.postMessage({ type: 'ready' });
