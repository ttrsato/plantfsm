import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { extractLabels } from './labels';
import {
  computeStateLines,
  computeCompositeStates,
  computeCompositeChildren,
  computeEdges,
  stripDescriptionLines,
} from './states';
import {
  blankYamlBlock,
  extractYamlBlock,
  parseAliases,
  parseAliasFile,
  parseFlagsData,
  parseSectionPath,
  parseSectionDirective,
  DEFAULT_SECTION_PATHS,
  SectionPaths,
  planDefaultValueEdit,
  planDeleteFlag,
  planFlagValueEdit,
  planAliasEdit,
  planInsertFlag,
  planRenameFlag,
  RangeEdit,
} from './yamlData';

// The flags / states sections may live anywhere in the YAML block.
// Key paths resolve as: per-file directive comment
// (' plantfsm: flags=OUT.SIGDEF states=OUT.SIGS), then the
// plantfsm.yaml.* settings (resource-scoped, so a folder can
// override), then the defaults.
function sectionPathsFor(document: vscode.TextDocument): SectionPaths {
  const cfg = vscode.workspace.getConfiguration('plantfsm', document.uri);
  const directive = parseSectionDirective(document.getText());
  return {
    flags: parseSectionPath(
      directive?.flags ?? cfg.get<string>('yaml.flagsSection'),
      DEFAULT_SECTION_PATHS.flags
    ),
    states: parseSectionPath(
      directive?.states ?? cfg.get<string>('yaml.statesSection'),
      DEFAULT_SECTION_PATHS.states
    ),
  };
}
import { hideEmptyInsertionLine, collapseComposites, blankLines } from './renderSource';
import {
  EditOp,
  extractStateDescription,
  findStateDeclaration,
  composeTransitionLabel,
  composeWithPriority,
  parseArrowStyle,
  parsePriority,
  parseStateStyle,
  parseTransitionLabel,
  planRenameEdits,
  planStateDescriptionEdits,
  planStateStyleEdit,
  composeStateStyleSuffix,
  rewriteTransitionLine,
  rewriteTransitionLineRaw,
  shortNameOf,
} from './edits';

const panels = new Map<string, vscode.WebviewPanel>();
// Retarget callbacks: a preview follows the active PlantUML source,
// so switching editor tabs switches the diagram too.
const panelRetarget = new Map<
  string,
  (doc: vscode.TextDocument) => void
>();
const timers = new Map<string, NodeJS.Timeout>();
const labelVisibility = new Map<string, boolean>();
const commentVisibility = new Map<string, boolean>();
const collapseState = new Map<string, Set<string>>();
const aliasWatchers = new Map<
  string,
  { filePath: string; watcher: vscode.FileSystemWatcher }
>();
const warnedAliasFiles = new Set<string>();
const hiddenLinesState = new Map<string, Set<number>>();
const ensuring = new Set<string>();
let prefStore: vscode.Memento | undefined;

const WEBVIEW_KEYS = [
  'Hide transition labels',
  'Show transition labels',
  'Hide state comments',
  'Show state comments',
  'Rendering...',
  'PlantUML engine failed to load: ',
  'Render error: ',
  '(previous diagram kept)',
  'Left-click a state or arc to jump to its line. Right-click to edit its attributes (written back to the code). Ctrl+click a state to focus on it. Shift+click an arc to hide it temporarily; Shift+click a state hides its incoming transitions, Ctrl+Shift+click hides its outgoing ones. Alt+click a composite state to collapse or expand its sub-states. Shift+drag (or right-drag) zooms to a rectangle.',
  'Outgoing transitions',
  'From',
  'To',
  'Condition',
  'No outgoing transitions',
  'Show usage',
  'Click to expand',
  'Collapse sub-states',
  'Expand sub-states',
  'Priority (number or OTHERS; empty = none)',
  'Move up (renumber priorities)',
  'Move down (renumber priorities)',
  'Restore hidden transitions',
  'Incoming transitions',
  'No incoming transitions',
  'Show incoming',
  'Show outgoing',
  'Next transitions',
  'Prev transitions',
  'Show next',
  'Show prev',
  'No next transitions',
  'No prev transitions',
  'Prev',
  'Next',
  'Prev (inner)',
  'Next (inner)',
  'Double-click to focus this state',
  'Zoom to focused area',
  'Expand aliases',
  'Split: side',
  'Split: bottom',
  'Labels hidden (overview). Hover an arc to see its condition. Left-click jumps, right-click edits attributes.',
  'Edit attributes',
  'Label format:',
  'Comment format:',
  'Split',
  'Combined',
  'Event (line breaks allowed)',
  'Guard (inside [ ]; line breaks allowed)',
  'Action (after /; line breaks allowed)',
  'Label (event [guard] / action in one field; line breaks allowed)',
  'Other lines (not entry/exit/do)',
  'Name (renaming replaces all occurrences)',
  'Comment (free-form; each line is shown inside the state)',
  'Line color',
  'Background color',
  'Border color',
  'Line style',
  'Border style',
  'Thickness',
  'Direction',
  'Length',
  'Alias definition (empty = no alias)',
  'State',
  'Action definitions',
  'Attribute',
  'Transition',
  'Label details',
  'Priority',
  'Label',
  'Event',
  'Action',
  'Alias',
  'Label definition',
  'Save diagram',
  'Not specified',
  'Bold',
  'Dashed',
  'Dotted',
  'Click to pick a color',
  'red / #FF0000 (empty = not specified)',
  'Presets',
  'Custom',
  'No color',
  'No color (clear the setting)',
  'Apply',
  'Cancel',
  'White',
  'Light gray',
  'Pink',
  'Light orange',
  'Light yellow',
  'Light green',
  'Light blue',
  'Light purple',
  'Red',
  'Orange',
  'Green',
  'Blue',
  'Purple',
  'Gray',
  'Black',
  'Zoom in',
  'Zoom out',
  'Fit to screen',
  'Flags',
  'default',
  'Insert',
  'Delete',
  'New state',
  'Add transition',
  'Next state',
  'Add',
  'Flag name',
  'Default value',
];

function webviewStrings(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of WEBVIEW_KEYS) {
    out[k] = vscode.l10n.t(k);
  }
  return out;
}

function currentPrefs(): {
  commentMode: string;
  labelMode: string;
  layoutDir: string;
} {
  return {
    commentMode: prefStore?.get<string>('commentMode', 'unified') ?? 'unified',
    labelMode: prefStore?.get<string>('labelMode', 'split') ?? 'split',
    layoutDir: prefStore?.get<string>('layoutDir', 'row') ?? 'row',
  };
}

export function activate(context: vscode.ExtensionContext) {
  prefStore = context.globalState;
  context.subscriptions.push(
    vscode.commands.registerCommand('stateDiagram.openPreview', () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showInformationMessage(vscode.l10n.t('Open a .puml file first.'));
        return;
      }
      openPreview(context, editor.document);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('stateDiagram.clearFocus', () => {
      // Bound to Esc while the focus view is active (context
      // plantfsm.focusActive), so the keypress reaches the
      // extension even after a jump moved focus to the editor.
      for (const p of panels.values()) {
        if (p.active) {
          void p.webview.postMessage({ type: 'clearFocus' });
        }
      }
    })
  );

  // Editor cursor -> diagram: highlight the transition (or state)
  // on the cursor's source line in the preview.
  const lastCursorLine = new Map<string, number>();
  const sendCursorLine = (key: string, line: number) => {
    const panel = panels.get(key);
    if (!panel || lastCursorLine.get(key) === line) {
      return;
    }
    lastCursorLine.set(key, line);
    void panel.webview.postMessage({ type: 'highlightLine', line });
  };
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection((e) => {
      const key = e.textEditor.document.uri.toString();
      if (!panels.has(key)) {
        return;
      }
      sendCursorLine(key, e.selections[0]?.active.line ?? -1);
    })
  );
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      // Switching to another text document clears the highlight;
      // focusing the preview itself (editor === undefined) keeps it.
      if (!editor) {
        return;
      }
      const activeKey = editor.document.uri.toString();
      for (const key of panels.keys()) {
        if (key !== activeKey) {
          sendCursorLine(key, -1);
        }
      }
      // Follow the source: switching to another PlantUML file
      // retargets the preview to it (unless it already has one).
      const doc = editor.document;
      const isPlantUml =
        doc.languageId === 'plantuml' ||
        /\.(puml|pu|plantuml|iuml)$/i.test(doc.fileName);
      if (isPlantUml && panels.size > 0 && !panels.has(activeKey)) {
        const keys = [...panelRetarget.keys()];
        const retarget = panelRetarget.get(keys[keys.length - 1]);
        if (retarget) {
          retarget(doc);
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('plantfsm')) {
        return;
      }
      for (const doc of vscode.workspace.textDocuments) {
        if (panels.has(doc.uri.toString())) {
          sendUpdate(doc);
        }
      }
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      const key = e.document.uri.toString();
      if (!panels.has(key)) {
        return;
      }
      const old = timers.get(key);
      if (old) {
        clearTimeout(old);
      }
      timers.set(
        key,
        setTimeout(() => sendUpdate(e.document), 300)
      );
    })
  );
}

export function deactivate() {
  for (const t of timers.values()) {
    clearTimeout(t);
  }
}

async function jumpToLine(document: vscode.TextDocument, line: number) {
  const doc = await vscode.workspace.openTextDocument(document.uri);
  // Reveal in the editor's existing group without taking
  // keyboard focus: showing + focusing resized the editor
  // groups (code window grew, preview shrank) on row clicks.
  const existing = vscode.window.visibleTextEditors.find(
    (e) => e.document.uri.toString() === document.uri.toString()
  );
  const editor = await vscode.window.showTextDocument(doc, {
    viewColumn: existing?.viewColumn ?? vscode.ViewColumn.One,
    preserveFocus: true,
  });
  const clamped = Math.max(0, Math.min(line, doc.lineCount - 1));
  const pos = new vscode.Position(clamped, 0);
  editor.selection = new vscode.Selection(pos, pos);
  editor.revealRange(
    new vscode.Range(pos, pos),
    vscode.TextEditorRevealType.InCenter
  );
}

function openPreview(
  context: vscode.ExtensionContext,
  initialDocument: vscode.TextDocument
) {
  let document = initialDocument;
  let key = document.uri.toString();
  const existing = panels.get(key);
  if (existing) {
    existing.reveal(vscode.ViewColumn.Beside);
    sendUpdate(document);
    return;
  }

  const panel = vscode.window.createWebviewPanel(
    'stateDiagramPreview',
    `PlantFSM: ${path.basename(document.fileName)}`,
    vscode.ViewColumn.Beside,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
    }
  );
  panels.set(key, panel);
  const retarget = (doc: vscode.TextDocument) => {
    const newKey = doc.uri.toString();
    if (newKey === key) {
      return;
    }
    panels.delete(key);
    panelRetarget.delete(key);
    document = doc;
    key = newKey;
    panels.set(key, panel);
    panelRetarget.set(key, retarget);
    panel.title = `PlantFSM: ${path.basename(doc.fileName)}`;
    void ensureTemplate(doc);
    sendUpdate(doc);
  };
  panelRetarget.set(key, retarget);
  panel.onDidDispose(() => {
    panels.delete(key);
    panelRetarget.delete(key);
    labelVisibility.delete(key);
    commentVisibility.delete(key);
    collapseState.delete(key);
    hiddenLinesState.delete(key);
    aliasWatchers.get(key)?.watcher.dispose();
    aliasWatchers.delete(key);
  });

  void ensureTemplate(document);

  panel.webview.onDidReceiveMessage(async (msg: any) => {
    if (msg.type === 'select' && typeof msg.line === 'number') {
      // Editing an attribute also moves the source cursor to the
      // selected state / transition line.
      void jumpToLine(document, msg.line);
      const text = document.getText();
      const lines = text.split(/\r\n|\r|\n/);
      const kind: string = msg.kind || '';
      if (kind.includes('link')) {
        const label = extractLabels(text)[msg.line] || '';
        const { priority, rest } = parsePriority(label);
        // A single-token condition can carry an alias definition,
        // editable in the form (empty = no definition).
        const aliasName = /^\S+$/.test(rest.trim()) ? rest.trim() : '';
        const aliasDef = aliasName
          ? resolveAliases(document, extractYamlBlock(text)?.body)[
              aliasName
            ] || ''
          : '';
        void panel.webview.postMessage({
          type: 'editForm',
          kind: 'link',
          line: msg.line,
          title: vscode.l10n.t('Transition (line {0})', msg.line + 1),
          prefs: currentPrefs(),
          strings: webviewStrings(),
          fields: {
            priority,
            aliasName,
            aliasDef,
            label: rest,
            ...parseTransitionLabel(rest),
            ...parseArrowStyle(lines[msg.line] || ''),
          },
        });
      } else if (kind.includes('entity') || kind.includes('cluster')) {
        const name = shortNameOf(String(msg.name || ''));
        const isCluster = kind.includes('cluster');
        const decl = findStateDeclaration(lines, name);
        const style =
          decl >= 0
            ? parseStateStyle(lines[decl])
            : { bg: '', lineColor: '', lineStyle: '' };
        void panel.webview.postMessage({
          type: 'editForm',
          kind: isCluster ? 'cluster' : 'entity',
          line: msg.line,
          name,
          title: vscode.l10n.t('State {0} (line {1})', name, msg.line + 1),
          prefs: currentPrefs(),
          strings: webviewStrings(),
          fields: { name, comment: extractStateDescription(lines, name), ...style },
        });
      }
    } else if (
      msg.type === 'renumberPriorities' &&
      Array.isArray(msg.edits)
    ) {
      // Focus-panel reorder: rewrite each transition's priority
      // prefix, keeping the rest of the label and the arrow style.
      const text = document.getText();
      const lines = text.split(/\r\n|\r|\n/);
      const labels = extractLabels(text);
      const edit = new vscode.WorkspaceEdit();
      for (const e of msg.edits) {
        const line = e?.line;
        if (typeof line !== 'number' || line < 0 || line >= lines.length) {
          continue;
        }
        const { rest } = parsePriority(labels[line] || '');
        const newLabel = composeWithPriority(String(e.priority ?? ''), rest);
        edit.replace(
          document.uri,
          document.lineAt(line).range,
          rewriteTransitionLineRaw(lines[line], newLabel)
        );
      }
      await vscode.workspace.applyEdit(edit);
    } else if (msg.type === 'applyEdit') {
      await applyAttributeEdit(document, msg);
    } else if (msg.type === 'createState') {
      await createState(document, msg.values || {});
    } else if (msg.type === 'addTransition') {
      await addTransition(document, msg);
    } else if (msg.type === 'toggleCollapse') {
      const set = collapseState.get(key) ?? new Set<string>();
      const name = String(msg.name || '');
      if (set.has(name)) {
        set.delete(name);
      } else {
        set.add(name);
      }
      collapseState.set(key, set);
      sendUpdate(document);
    } else if (msg.type === 'setHiddenLines' && Array.isArray(msg.lines)) {
      hiddenLinesState.set(
        key,
        new Set(msg.lines.filter((n: any) => typeof n === 'number'))
      );
      sendUpdate(document);
    } else if (msg.type === 'toggleLabels') {
      labelVisibility.set(key, !(labelVisibility.get(key) ?? true));
      sendUpdate(document);
    } else if (msg.type === 'saveDiagram') {
      // Same directory and base name as the source file,
      // with the chosen extension. Overwrites if present.
      const format = msg.format === 'png' ? 'png' : 'svg';
      const srcPath = document.uri.fsPath;
      const outPath = srcPath.replace(/\.[^.\\/]+$/, '') + '.' + format;
      const data =
        format === 'png'
          ? Buffer.from(String(msg.data || ''), 'base64')
          : Buffer.from(String(msg.data || ''), 'utf8');
      try {
        await vscode.workspace.fs.writeFile(
          vscode.Uri.file(outPath),
          data
        );
        void vscode.window.showInformationMessage(
          vscode.l10n.t('Saved: {0}', outPath)
        );
      } catch (e) {
        void vscode.window.showErrorMessage(String(e));
      }
    } else if (msg.type === 'setPref') {
      if (
        prefStore &&
        (msg.key === 'commentMode' ||
          msg.key === 'labelMode' ||
          msg.key === 'layoutDir')
      ) {
        void prefStore.update(msg.key, String(msg.value || ''));
      }
    } else if (msg.type === 'setFlagValue') {
      await applyRangeEdits(
        document,
        planFlagValueEdit(document.getText(), String(msg.state || ''), String(msg.flag || ''), String(msg.value ?? ''), sectionPathsFor(document))
      );
    } else if (msg.type === 'setFlagDefault') {
      await applyRangeEdits(
        document,
        planDefaultValueEdit(document.getText(), String(msg.flag || ''), String(msg.value ?? ''), sectionPathsFor(document))
      );
    } else if (msg.type === 'deleteFlag') {
      await applyRangeEdits(
        document,
        planDeleteFlag(document.getText(), String(msg.flag || ''), sectionPathsFor(document))
      );
    } else if (msg.type === 'renameFlag') {
      await applyRangeEdits(
        document,
        planRenameFlag(document.getText(), String(msg.from || ''), String(msg.to || ''), sectionPathsFor(document))
      );
    } else if (msg.type === 'insertFlag') {
      await applyRangeEdits(
        document,
        planInsertFlag(document.getText(), msg.after ? String(msg.after) : null, String(msg.name || ''), sectionPathsFor(document), msg.default !== undefined ? String(msg.default) : '0')
      );
    } else if (msg.type === 'toggleComments') {
      commentVisibility.set(key, !(commentVisibility.get(key) ?? true));
      sendUpdate(document);
    } else if (msg.type === 'jump' && typeof msg.line === 'number') {
      await jumpToLine(document, msg.line);
    } else if (msg.type === 'focusActive') {
      void vscode.commands.executeCommand(
        'setContext',
        'plantfsm.focusActive',
        !!msg.active
      );
      if (msg.active) {
        panel.reveal(panel.viewColumn, false);
      }
    } else if (msg.type === 'ready') {
      // A fresh webview starts with nothing hidden.
      hiddenLinesState.delete(key);
      sendUpdate(document);
    }
  });

  panel.webview.html = html(panel.webview, context);
}


// Opening the preview on an empty file inserts a minimal skeleton
// (a normal undoable edit; the file is not auto-saved). Non-empty
// files just get the hide-empty-description check.
async function ensureTemplate(document: vscode.TextDocument) {
  if (document.getText().trim() !== '') {
    await ensureHideEmptyDescription(document);
    return;
  }
  const key = document.uri.toString();
  if (ensuring.has(key)) {
    return;
  }
  ensuring.add(key);
  try {
    const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    const template = [
      '@startuml',
      'hide empty description',
      '',
      '[*] --> Idle',
      '',
      '@enduml',
      '',
    ].join(eol);
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      new vscode.Range(
        new vscode.Position(0, 0),
        document.lineAt(document.lineCount - 1).range.end
      ),
      template
    );
    await vscode.workspace.applyEdit(edit);
  } finally {
    ensuring.delete(key);
  }
}

// Insert lines just before @enduml (or at the end of the file when
// there is none), as one undoable edit.
async function insertBeforeEnduml(
  document: vscode.TextDocument,
  newLines: string[]
) {
  const lines = document.getText().split(/\r\n|\r|\n/);
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^\s*@enduml\b/.test(lines[i])) {
      at = i;
      break;
    }
  }
  const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const edit = new vscode.WorkspaceEdit();
  if (at >= 0) {
    edit.insert(
      document.uri,
      new vscode.Position(at, 0),
      newLines.join(eol) + eol
    );
  } else {
    const last = document.lineAt(document.lineCount - 1);
    const prefix = last.text.trim() === '' ? '' : eol;
    edit.insert(document.uri, last.range.end, prefix + newLines.join(eol) + eol);
  }
  await vscode.workspace.applyEdit(edit);
}

// Right-clicking empty diagram area: create a definition-only state
// from the state edit form.
async function createState(document: vscode.TextDocument, values: any) {
  const name = String(values.name || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t(
        'The state name "{0}" cannot be used (letters, digits and underscore only).',
        name
      )
    );
    return;
  }
  if (name in computeStateLines(document.getText())) {
    void vscode.window.showWarningMessage(
      vscode.l10n.t('State "{0}" already exists.', name)
    );
    return;
  }
  const suffix = composeStateStyleSuffix({
    bg: String(values.bg || ''),
    lineColor: String(values.lineColor || ''),
    lineStyle: String(values.lineStyle || ''),
  });
  const newLines = [`state ${name}${suffix}`];
  const comment = String(values.comment || '');
  for (const l of comment.replace(/\r\n/g, '\n').split('\n')) {
    if (l.trim() !== '') {
      newLines.push(`${name} : ${l.trimEnd()}`);
    }
  }
  await insertBeforeEnduml(document, newLines);
}

// Focus panel (Next): add a transition from the focused state to a
// state chosen from the list.
async function addTransition(document: vscode.TextDocument, msg: any) {
  const ok = (n: string) =>
    n === '[*]' || /^[A-Za-z_][A-Za-z0-9_.]*$/.test(n);
  const from = String(msg.from || '').trim();
  const to = String(msg.to || '').trim();
  if (!ok(from) || !ok(to)) {
    return;
  }
  const label = String(msg.label || '').trim();
  await insertBeforeEnduml(document, [
    label ? `${from} --> ${to} : ${label}` : `${from} --> ${to}`,
  ]);
}

// If the source has no `hide empty description`, insert it into the user's
// own code right after @startuml (once, when the preview is opened).
// It is a normal undoable edit; the file is not auto-saved.
async function ensureHideEmptyDescription(document: vscode.TextDocument) {
  const key = document.uri.toString();
  if (ensuring.has(key)) {
    return;
  }
  const afterLine = hideEmptyInsertionLine(document.getText());
  if (afterLine === null) {
    return;
  }
  ensuring.add(key);
  try {
    const edit = new vscode.WorkspaceEdit();
    const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
    edit.insert(document.uri, new vscode.Position(afterLine + 1, 0), `hide empty description${eol}`);
    await vscode.workspace.applyEdit(edit);
  } finally {
    ensuring.delete(key);
  }
}

// Apply line-range edits planned against the @startyaml block. Sorted
// bottom-up so earlier line numbers stay valid while editing.
async function applyRangeEdits(document: vscode.TextDocument, edits: RangeEdit[]) {
  if (!edits.length) {
    return;
  }
  const sorted = [...edits].sort((a, b) => b.startLine - a.startLine);
  const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const we = new vscode.WorkspaceEdit();
  for (const e of sorted) {
    we.replace(
      document.uri,
      new vscode.Range(new vscode.Position(e.startLine, 0), new vscode.Position(e.endLine, 0)),
      e.newLines.map((l) => l + eol).join('')
    );
  }
  await vscode.workspace.applyEdit(we);
}

async function applyAttributeEdit(document: vscode.TextDocument, msg: any) {
  const lines = document.getText().split(/\r\n|\r|\n/);
  const line: number = msg.line;
  const values = msg.values || {};
  let ops: EditOp[] = [];
  let aliasEdits: RangeEdit[] = [];
  if (msg.kind === 'link') {
    if (line < 0 || line >= lines.length) {
      return;
    }
    const arrowStyle = {
      color: String(values.color || ''),
      lineStyle: String(values.lineStyle || ''),
      thickness: String(values.thickness || ''),
      // Undefined (stale webview) keeps the line's direction.
      direction:
        values.direction !== undefined
          ? String(values.direction)
          : undefined,
      length:
        values.length !== undefined && values.length !== ''
          ? Number(values.length)
          : undefined,
    };
    // A form without the priority field (stale webview) must not
    // drop an existing priority: fall back to the current line's.
    const priority =
      values.priority !== undefined
        ? String(values.priority)
        : parsePriority(extractLabels(document.getText())[line] || '').priority;
    const newLine =
      typeof values.rawLabel === 'string'
        ? rewriteTransitionLineRaw(
            lines[line],
            composeWithPriority(priority, values.rawLabel),
            arrowStyle
          )
        : rewriteTransitionLine(lines[line], values, arrowStyle, priority);
    ops = [{ kind: 'replace', line, text: newLine }];
    if (typeof values.aliasDef === 'string') {
      const labelText =
        typeof values.rawLabel === 'string'
          ? values.rawLabel
          : composeTransitionLabel(values);
      const token = labelText.trim();
      if (/^\S+$/.test(token)) {
        // Planned against the original text; the replace above
        // keeps line numbers, so apply after it below.
        aliasEdits = planAliasEdit(document.getText(), token, values.aliasDef);
      }
    }
  } else {
    const oldName = shortNameOf(String(msg.name || ''));
    const newName = String(values.name || '').trim();
    // Work on a virtually renamed copy so later planners see the new name.
    const work = [...lines];
    if (newName && newName !== oldName) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(newName)) {
        void vscode.window.showWarningMessage(
          vscode.l10n.t(
            'The state name "{0}" cannot be used (letters, digits and underscore only).',
            newName
          )
        );
        return;
      }
      ops = ops.concat(planRenameEdits(lines, oldName, newName));
      for (const op of ops) {
        if (op.kind === 'replace' && op.text !== undefined) {
          work[op.line] = op.text;
        }
      }
    }
    const effectiveName = newName || oldName;
    let laterOps: EditOp[] = [];
    laterOps = laterOps.concat(
      planStateDescriptionEdits(
        work,
        effectiveName,
        line,
        String(values.comment || '')
      )
    );
    laterOps = laterOps.concat(
      planStateStyleEdit(work, effectiveName, line, {
        bg: String(values.bg || ''),
        lineColor: String(values.lineColor || ''),
        lineStyle: String(values.lineStyle || ''),
      })
    );
    // Later planners win over the rename for any line both would replace.
    const laterLines = new Set(
      laterOps.filter((o) => o.kind === 'replace').map((o) => o.line)
    );
    ops = ops.filter((o) => !(o.kind === 'replace' && laterLines.has(o.line)));
    ops = ops.concat(laterOps);
  }
  if (!ops.length) {
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const inserts = new Map<number, string[]>();
  for (const op of ops) {
    if (op.kind === 'replace' && op.text !== undefined) {
      edit.replace(document.uri, document.lineAt(op.line).range, op.text);
    } else if (op.kind === 'delete') {
      const range =
        op.line + 1 < document.lineCount
          ? new vscode.Range(op.line, 0, op.line + 1, 0)
          : document.lineAt(op.line).range;
      edit.delete(document.uri, range);
    } else if (op.kind === 'insertAfter' && op.text) {
      const arr = inserts.get(op.line) || [];
      arr.push(op.text);
      inserts.set(op.line, arr);
    } else if (op.kind === 'insertBefore' && op.text) {
      edit.insert(document.uri, new vscode.Position(op.line, 0), op.text + eol);
    }
  }
  for (const [afterLine, texts] of inserts) {
    edit.insert(
      document.uri,
      new vscode.Position(afterLine + 1, 0),
      texts.join(eol) + eol
    );
  }
  await vscode.workspace.applyEdit(edit);
  if (aliasEdits.length) {
    await applyRangeEdits(document, aliasEdits);
  }
}

// Inline aliases plus the optional FILE of alias definitions
// (path relative to the .puml file, or absolute). Inline
// definitions win over the file's. The file is watched so
// editing it refreshes the preview.
function resolveAliases(
  document: vscode.TextDocument,
  yamlBody: string | undefined
): Record<string, string> {
  const key = document.uri.toString();
  const parsed = yamlBody ? parseAliases(yamlBody) : { aliases: {} };
  let filePath: string | undefined;
  if (parsed.file) {
    filePath = path.isAbsolute(parsed.file)
      ? parsed.file
      : path.join(path.dirname(document.uri.fsPath), parsed.file);
  }
  const existing = aliasWatchers.get(key);
  if (existing?.filePath !== filePath) {
    existing?.watcher.dispose();
    aliasWatchers.delete(key);
    if (filePath) {
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(
          path.dirname(filePath),
          path.basename(filePath)
        )
      );
      const refresh = () => sendUpdate(document);
      watcher.onDidChange(refresh);
      watcher.onDidCreate(refresh);
      watcher.onDidDelete(refresh);
      aliasWatchers.set(key, { filePath, watcher });
    }
  }
  if (!filePath) {
    return parsed.aliases;
  }
  try {
    const fromFile = parseAliasFile(fs.readFileSync(filePath, 'utf8'));
    warnedAliasFiles.delete(filePath);
    return { ...fromFile, ...parsed.aliases };
  } catch {
    if (!warnedAliasFiles.has(filePath)) {
      warnedAliasFiles.add(filePath);
      void vscode.window.showWarningMessage(
        `PlantFSM: cannot read alias file ${filePath}`
      );
    }
    return parsed.aliases;
  }
}

function sendUpdate(document: vscode.TextDocument) {
  const key = document.uri.toString();
  const panel = panels.get(key);
  if (panel) {
    const original = document.getText();
    const showLabels = labelVisibility.get(key) ?? true;
    const showComments = commentVisibility.get(key) ?? true;
    const renderBase = blankYamlBlock(original);
    const yamlBlock = extractYamlBlock(original);
    const flagsData = yamlBlock ? parseFlagsData(yamlBlock.body, sectionPathsFor(document)) : null;
    const aliases = resolveAliases(document, yamlBlock?.body);
    const collapsed = collapseState.get(key) ?? new Set<string>();
    const hidden = hiddenLinesState.get(key) ?? new Set<number>();
    const displayBase = blankLines(
      collapseComposites(renderBase, collapsed),
      hidden
    );
    const stateLines = computeStateLines(displayBase);
    const docLines = displayBase.split(/\r\n|\r|\n/);
    const comments: Record<string, string> = {};
    for (const name of Object.keys(stateLines)) {
      const c = extractStateDescription(docLines, name);
      if (c) {
        comments[name] = c;
      }
    }
    void panel.webview.postMessage({
      type: 'update',
      text: showComments ? displayBase : stripDescriptionLines(displayBase),
      labels: extractLabels(displayBase),
      states: stateLines,
      comments,
      showLabels,
      showComments,
      prefs: currentPrefs(),
      strings: webviewStrings(),
      flagsData,
      aliases,
      composites: computeCompositeStates(renderBase),
      compositeChildren: computeCompositeChildren(renderBase),
      edges: computeEdges(renderBase),
      collapsed: [...collapsed],
    });
  }
}

function html(webview: vscode.Webview, context: vscode.ExtensionContext): string {
  const base = vscode.Uri.joinPath(context.extensionUri, 'media');
  const vizUri = webview.asWebviewUri(vscode.Uri.joinPath(base, 'plantuml', 'viz-global.js'));
  const plantumlUri = webview.asWebviewUri(vscode.Uri.joinPath(base, 'plantuml', 'plantuml.js'));
  const previewUri = webview.asWebviewUri(vscode.Uri.joinPath(base, 'preview.js'));
  const nonce = String(Date.now());
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${webview.cspSource} 'unsafe-inline' 'wasm-unsafe-eval'; worker-src ${webview.cspSource} blob:; style-src ${webview.cspSource} 'unsafe-inline'; img-src ${webview.cspSource} data:; font-src ${webview.cspSource} data:;">
<style>
  html, body { height: 100%; }
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); display: flex; flex-direction: column; margin: 0; padding: 0 6px; box-sizing: border-box; }
  #layout { flex: 1; display: flex; min-height: 0; }
  #diagramPane { flex: 1; overflow: auto; min-width: 0; }
  #splitter { flex: none; width: 5px; cursor: col-resize; }
  #splitter:hover { background: var(--vscode-focusBorder, #007fd4); }
  #sidePane { flex: none; width: 380px; overflow: auto; min-width: 0; }
  #status { font-family: var(--vscode-editor-font-family); font-size: 12px; opacity: 0.8; margin: 6px 2px; white-space: pre-wrap; }
  #out { padding: 8px; user-select: none; -webkit-user-select: none; }
  #out svg { max-width: 100%; height: auto; background: #fff; }
  #out g.entity, #out g.cluster, #out g.link, #out g.start_entity, #out g.end_entity { cursor: pointer; }
  #out g.link:hover path:not(.hit), #out g.link:hover polygon { stroke: #e51400 !important; }
  #out g.link:hover polygon { fill: #e51400 !important; }
  #out g.link path.hit { stroke: rgba(0,0,0,0) !important; fill: none !important; }
  #toolbar { margin: 6px 2px; display: flex; align-items: center; gap: 6px; }
  #toolbar button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 4px 10px; cursor: pointer; border-radius: 2px; }
  #toolbar button:hover { background: var(--vscode-button-hoverBackground); }
  #toolbar button.active { outline: 2px solid var(--vscode-focusBorder); outline-offset: -2px; }
  #toolbar button svg { width: 16px; height: 16px; vertical-align: -3px; }
  #toolbar #help { margin-left: auto; }
  #toolbar.splitOn #layoutToggle { margin-left: auto; }
  #toolbar.splitOn #help { margin-left: 0; }
  #flagsPanel { margin: 6px 2px; overflow-x: auto; }
  #flagsPanel table { border-collapse: collapse; font-size: 12px; }
  #flagsPanel th, #flagsPanel td { border: 1px solid var(--vscode-editorWidget-border, #454545); padding: 3px 8px; text-align: left; white-space: nowrap; }
  #flagsPanel th { background: var(--vscode-editorWidget-background, #252526); }
  #flagsPanel .err { color: var(--vscode-errorForeground, #f48771); }
  #flagsPanel td.def { color: var(--vscode-descriptionForeground, #8b8b8b); }
  #flagsPanel td.vhl { background: rgba(255, 170, 0, 0.28); }
  #flagsPanel td.parentCell { background: rgba(128, 128, 128, 0.12); }
  #focusPanel { position: sticky; top: 0; z-index: 5; background: var(--vscode-editor-background); border: 1px solid var(--vscode-editorWidget-border, #454545); border-radius: 4px; padding: 6px 8px; margin: 6px 2px; overflow-x: auto; }
  #focusPanel .fpTitle { font-size: 12px; font-weight: bold; margin: 2px 0 4px; }
  #focusPanel table { border-collapse: collapse; font-size: 12px; }
  #focusPanel th, #focusPanel td { border: 1px solid var(--vscode-editorWidget-border, #454545); padding: 3px 8px; text-align: left; }
  #focusPanel th { background: var(--vscode-editorWidget-background, #252526); }
  #focusPanel td.cond { white-space: pre-line; }
  #focusPanel tbody tr { cursor: pointer; }
  #focusPanel tbody tr:hover { background: rgba(255, 170, 0, 0.14); }
  #focusPanel tbody tr.sel { background: rgba(255, 170, 0, 0.28); }
  #focusPanel .none { font-size: 12px; color: var(--vscode-descriptionForeground, #8b8b8b); }
  #flagsPanel th.flagHead { cursor: pointer; }
  #flagsPanel td.flagCell { cursor: text; }
  #flagsPanel td.defCell { cursor: text; }
  #flagsPanel tr.defRow th { color: var(--vscode-descriptionForeground, #8b8b8b); }
  #flagsPanel input { background: var(--vscode-input-background, #3c3c3c); color: var(--vscode-input-foreground, #cccccc); border: 1px solid var(--vscode-focusBorder, #007fd4); font: inherit; padding: 1px 4px; width: 90px; }
  #tooltip { position: fixed; display: none; pointer-events: none; background: var(--vscode-editorHoverWidget-background, #252526); color: var(--vscode-editorHoverWidget-foreground, #ccc); border: 1px solid var(--vscode-editorHoverWidget-border, #454545); padding: 4px 8px; border-radius: 3px; font-size: 12px; z-index: 10; max-width: 420px; white-space: pre-wrap; }
  #editor { border: 1px solid var(--vscode-editorWidget-border, #454545); border-radius: 4px; padding: 8px 10px; margin: 6px 2px; }
  #editor .title { font-weight: bold; margin-bottom: 6px; }
  #editor label { display: block; font-size: 12px; opacity: 0.85; margin-top: 6px; }
  #editor input, #editor select, #editor textarea { width: 100%; box-sizing: border-box; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, transparent); padding: 4px 6px; margin-top: 2px; font-family: inherit; }
  #editor .buttons { margin-top: 10px; }
  #editor .colorRow { display: flex; gap: 6px; align-items: stretch; margin-top: 2px; }
  #editor .colorRow input[type="text"] { flex: 1; margin-top: 0; }
  #editor button.swatch { width: 30px; min-height: 26px; border: 1px solid var(--vscode-input-border, #888); border-radius: 2px; cursor: pointer; padding: 0; margin: 0; }
  #editor .colorPopup { border: 1px solid var(--vscode-editorWidget-border, #454545); border-radius: 4px; padding: 6px; margin-top: 4px; }
  #editor .tabs { display: flex; gap: 4px; margin-bottom: 6px; }
  #editor .tabs .tab { background: transparent; color: var(--vscode-foreground); border: 1px solid var(--vscode-input-border, #888); padding: 3px 10px; margin: 0; }
  #editor .tabs .tab.active { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  #editor .presetGrid { display: flex; flex-wrap: wrap; gap: 4px; }
  #editor input.bigPicker { width: 100%; height: 42px; padding: 0; margin: 0; border: 1px solid var(--vscode-input-border, #888); background: none; cursor: pointer; }
  #editor button.preset { width: 18px; height: 18px; min-height: 0; border: 1px solid var(--vscode-input-border, #888); border-radius: 2px; cursor: pointer; padding: 0; margin: 0; }
  #editor button.preset-clear { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); width: auto; padding: 0 8px; font-size: 11px; }
  #editor .buttons { display: flex; gap: 8px; }
  #editor .buttons button { padding: 6px 20px; font-size: 13px; }
  #editor .buttons button.primary { font-weight: bold; }
  #editor button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 4px 12px; cursor: pointer; border-radius: 2px; margin-right: 6px; }
  #editor button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
</style>
</head>
<body>
<div id="toolbar"><button id="toggleLabels">Hide transition labels</button><button id="toggleComments">Hide state comments</button><span style="margin-left:12px"></span><button id="toggleFlags">Flags</button><button id="help">?</button></div>
<div id="editor" style="display:none"></div>
<div id="status">Loading PlantUML engine...</div>
<div id="tooltip"></div>
<div id="layout">
<div id="diagramPane"><div id="out"></div></div>
<div id="splitter" style="display:none"></div>
<div id="sidePane" style="display:none">
<div id="focusPanel" style="display:none"></div>
<div id="flagsPanel" style="display:none"></div>
</div>
</div>
<script src="${vizUri}"></script>
<script nonce="${nonce}">window.__plantumlModuleUrl = "${plantumlUri}";</script>
<script type="module" src="${previewUri}"></script>
</body>
</html>`;
}
