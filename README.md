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
- **Click to jump** — click a state or a transition arc to jump to the
  corresponding source line.
- **Review aids** — show/hide transition labels and state comments
  (hover to peek), trackpad pinch / Ctrl+wheel to zoom, `f`
  key to fit. Ctrl+click a state to focus on it: its neighbours
  and the transitions between them stay bright and the rest of
  the diagram dims (Esc or a click elsewhere clears).
  While focused, a table lists the state's outgoing
  transitions with their conditions; click a row to jump to
  that transition. Alt+click a composite state to collapse it
  (its sub-states hide and outside transitions re-point at the
  composite; its description area shows a clickable
  "▸ sub-states" marker); Alt+click again expands.
  Shift+click an arc to hide it temporarily (view-only; the
  source is untouched); Shift+click a state hides all its
  incoming transitions, Ctrl+Shift+click all its outgoing
  ones. A toolbar button restores everything hidden. The
  flags matrix and the focus table live in a side pane with
  its own scrolling (drag the divider to resize), so they
  never cover the diagram.
- **Light editing** — right-click a state or transition to edit its
  label, comment, colours and line style in place.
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
  `OUT.SIGS` instead of the default root `flags` / `states`.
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
- **Right-click**: edit attributes (label, comment, colours, styles).
- **Toolbar**: toggle transition labels / state comments,
  and the flags matrix.
- **Matrix**: click a cell to edit a value (written back to the
  `@startyaml` block), click a flag name to rename it, right-click a
  flag name to insert or delete a flag.

Example files are in [examples/](examples/).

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

MIT. The bundled PlantUML renderer (@plantuml/core) is also MIT;
its license is included under `media/plantuml/`.
