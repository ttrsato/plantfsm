# PlantFSM

<img src="icon.png" width="96" alt="PlantFSM icon">

A text-first PlantUML state-diagram viewer/editor for VSCode, designed
for reviewing finite state machines — including logic-circuit (hardware)
design data.

You (or your AI assistant) write the diagram as PlantUML text; the
extension renders it live and keeps diagram and source one click apart.
Per-state design data ("flags": output signals, values, logic
expressions) lives in a `@startyaml` block in the same file and is
shown as tooltips and an editable matrix.

日本語のドキュメントは [README.ja.md](README.ja.md) にあります。

## Features

- **Live preview** — renders offline in a Webview with the bundled
  @plantuml/core (no Java or Graphviz needed), updates as you type.
  Switching to another PlantUML source file switches the preview
  to it. Opening the preview on an empty `.puml` file inserts a
  minimal skeleton (`@startuml`, `hide empty description`,
  `[*] --> Idle`, `@enduml`) as an undoable edit.
- **Click to jump** — click a state or a transition arc to jump to the
  corresponding source line. Conversely, placing the text-editor
  cursor on a transition (or state-definition) line highlights the
  corresponding arc (or state) in the preview.
- **Review aids** — show/hide transition labels and state comments
  (hover to peek), trackpad pinch / Ctrl+wheel to zoom, `f`
  key to fit. Shift+drag (or right-button drag) on the diagram
  shows a rectangle and zooms to that area on release (a plain
  right-click still opens the attribute editor). Ctrl+click
  a state to focus on it: its neighbours
  and the transitions between them stay bright and the rest of
  the diagram dims (Esc or a click elsewhere clears).
  While focused, a table lists the state's outgoing
  transitions with their conditions; click a row to jump to
  that transition, double-click a row to move focus to that
  state. Pressing `f` while focused (or the expand icon in
  the table title) zooms to the highlighted states and
  transitions; without focus, `f` fits the whole diagram.
  Alt+click a composite state to collapse it
  (its sub-states hide and outside transitions re-point at the
  composite; its description area shows a clickable
  "▸ sub-states" marker); Alt+click again expands.
  Middle-button drag pans the diagram. Shift+click an arc to
  hide it temporarily (view-only; the source is untouched, and
  the diagram re-layouts as if the line were commented out);
  Shift+click a state hides all its incoming transitions,
  Ctrl+Shift+click all its outgoing ones. The eye icon in the
  toolbar restores everything hidden. The flags matrix and
  the focus table live in a separate pane with its own
  scrolling (drag the divider to resize; the split icon,
  shown only while a table is up, switches the pane between
  the right side and the bottom), so they never cover the
  diagram. The two tables are exclusive — showing one hides
  the other — and neither can be selected while the attribute
  edit form is open. The focus table can switch between the
  state's outgoing (Next) and incoming (Prev) transitions.
  The Next table's + button adds a transition: choose the next
  state from a list (or `[*]`), type a condition, and Add inserts
  it before `@enduml` while focus stays put, so several can be
  added in a row.
- **Transition priority** — a label starting with `N. ` (a number)
  or `OTHERS. ` ("otherwise") is read as a priority. In the
  transition edit form, the **Priority** checkbox in the title
  row shows the priority field; unchecking it removes the
  notation. The focus table's outgoing list is in priority
  order; reordering it with the ▲▼ buttons (or selecting a row
  and Shift+clicking another) renumbers the priorities
  1, 2, 3… in the source, with OTHERS pinned last. The
  incoming list has no reordering.
- **Light editing** — right-click a state or transition to edit it
  in place; the source cursor moves to that line. Right-clicking
  empty diagram area opens the same form as "New state"; Apply
  inserts a definition-only state (with any comment / style)
  before `@enduml`, and a duplicate name is refused with a
  warning. The state form edits
  the name in the title row, switches between one
  description box and entry/exit/do/other fields with the
  **Action definitions** checkbox, and keeps background/border
  colours and border style in a collapsed **Attribute** category.
  The transition form switches between one label box and
  event/condition/action boxes with the **Label details**
  checkbox, and likewise keeps line colour/style/thickness,
  direction and arrow length under **Attribute**. Arrow length
  (the dash count: `-->` is one rank, `--->` two, and so on)
  is preserved when a transition is edited in the form, and
  the Length select (1–5 ranks) next to Direction adjusts it,
  so a layout tuned by arrow length does not collapse on save.
- **Flags (design data)** — a `@startyaml` block in the same `.puml`
  file holds per-state flag values — Moore-type outputs, in
  hardware terms (free-form strings: logic expressions and
  Verilog literals are welcome). Hover a state to see
  its values; open the matrix to review and edit states × flags,
  including defaults, flag renaming, insertion and deletion. Hovering
  a matrix cell spotlights every state that shares that cell's value
  (exact match, defaults included) and dims the rest — a view-only
  aid, nothing is written to the file. The two sections' names and
  placement are configurable (settings `plantfsm.yaml.flagsSection`
  / `plantfsm.yaml.statesSection`), e.g. nested as `OUT.SIGDEF` and
  `OUT.SIGS` instead of the default root `flags` / `states`. The
  settings are folder-scoped, and a file can override them for
  itself with a directive comment
  `' plantfsm: flags=OUT.SIGDEF states=OUT.SIGS`, so only the
  specially-marked places deviate from the defaults. The flag
  button is always shown: with no flags yet, it opens a small
  form (flag name + default value), and Add creates the
  `@startyaml` flags section — the whole block when it is
  missing — and the matrix appears.
- **Condition aliases** — an optional `aliases:` section in the
  `@startyaml` block maps short labels to display strings, so
  transition conditions in the diagram can stay short. Hovering
  an arc shows the condition with each label replaced by its
  definition (the diagram text itself is unchanged). The special
  key `FILE: <path>` loads more definitions from an external
  file (relative to the `.puml` file, or absolute; watched for
  changes; inline definitions win on a clash). In the focus
  table, the `alias` toggle switches the Condition column
  between the raw labels and the expanded text. In a
  definition, a literal `\n` displays as a line break, and
  runs of spaces collapse to a single space. Definitions can
  also be edited in the transition form: with **Label details**
  off, the **Alias** checkbox next to the label box shows a
  multi-line **Label definition** box whose text becomes the
  alias body (unchecking removes the inline definition;
  editing a FILE-sourced definition creates an inline
  override).
- **Save as image** — the save (floppy) icon at the left end of
  the toolbar exports the diagram as PNG or SVG, by default to
  the same folder and base name as the `.puml` file (an existing
  file is overwritten). Selection/highlighting is removed for
  the export, and both formats get a white background so the
  diagram stays readable in documents, Markdown (including
  dark-mode rendering) and VSCode's image preview. PNG is
  rendered at 2× resolution.
- **Built-in language support** — syntax highlighting tuned for
  state diagrams (keywords, arrows, `[*]`, colours, priorities,
  Verilog literals; the `@startyaml` block is highlighted as YAML)
  and snippets (`puml` skeleton, `state`, `composite`, `trans`,
  `transp`, `note`, `yaml`, `aliases`). No other PlantUML
  extension is needed; if one is installed, its highlighting for
  the `plantuml` language may be replaced by this one.
- **Localized UI** — English / Japanese, following the VSCode display
  language.

The file format — written so AI agents can generate these files — is
specified in [FORMAT.md](FORMAT.md).

## Install (from VSIX)

1. Download `plantfsm-<version>.vsix` from the
   [Releases](../../releases) page.
2. In VSCode: Extensions panel → "…" menu → **Install from VSIX…**
3. Open a `.puml` state diagram and run the command
   **PlantFSM: Open Preview**.

## Usage

- **Left-click** a state/arc: jump to its source line.
- **Right-click**: edit attributes (label, comment, colours, styles,
  transition direction); the source cursor moves to that line.
  **Shift+drag / right-button drag**: zoom to the dragged rectangle.
- **Toolbar** (icons; text is in the tooltips): floppy = save
  diagram as PNG/SVG, tag = transition labels, bubble = state
  comments, flag = flags matrix, eye = restore hidden
  transitions. Help ("?") is at the far
  right, with the split-direction icon just left of it while
  a table is shown.
- **Matrix**: click a cell to edit a value (written back to the
  `@startyaml` block), click a flag name to rename it, right-click a
  flag name to insert or delete a flag.

Example files are in [examples/](examples/):

- [traffic-light.puml](examples/traffic-light.puml) — the smallest
  useful example: focus table and Moore-type lamp flags.
- [with-flags.puml](examples/with-flags.puml) — the flags matrix:
  defaults row, editable cells, value spotlight.
- [uart-receiver.puml](examples/uart-receiver.puml) — transition
  priorities (`1.` / `2.` / `OTHERS.`) and aliases.
- [alias-file.puml](examples/alias-file.puml) — alias definitions
  loaded from an external file (`alias-defs.yaml`).
- [power-management.puml](examples/power-management.puml) — nested
  composite states, collapse at each level.
- [custom-sections.puml](examples/custom-sections.puml) — custom
  YAML section names (`OUT.SIGDEF` / `OUT.SIGS`) via the per-file
  directive comment.
- [attributes.puml](examples/attributes.puml) — state and
  transition colors and line styles, edited from the
  Attribute category of the right-click form.
- [exception-hiding.puml](examples/exception-hiding.puml) —
  a fault transition from every state, hidden in one
  Shift+click on Fault so the mission flow stands out.

## Development

```sh
npm install
npm run compile
```

Open this folder in VSCode and press `F5` to launch an Extension
Development Host. Package a VSIX with:

```sh
npx @vscode/vsce package --no-dependencies
```

## License

MIT. The bundled PlantUML renderer (@plantuml/core, including
Viz.js / Graphviz) is third-party software; see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
`media/plantuml/LICENSE`.
