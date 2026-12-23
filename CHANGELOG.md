# Changelog

## 0.33.0

- Arrow length (dash count = rank difference) is preserved
  when a transition is edited in the form; hand-tuned
  layout no longer collapses on save.
- The transition form's Attribute category gains a Length
  select (1-5 ranks) next to Direction.

## 0.32.1

- Add THIRD_PARTY_NOTICES.md (Viz.js, Graphviz under
  EPL-1.0, Expat) and include it in the VSIX; README
  license lines corrected accordingly.

## 0.32.0

- The Flags button is always shown. With no flags yet,
  it opens a small form (flag name + default value);
  Add creates the `@startyaml` flags section (the whole
  block when missing) and the matrix table appears.
- Fixed section creation indenting a new root-level
  section under the previous one.

## 0.31.0

- Opening the preview on an empty file inserts a minimal
  skeleton (`@startuml`, `hide empty description`,
  `[*] --> Idle`, `@enduml`) as an undoable edit.
- Right-clicking empty diagram area opens the state edit
  form as "New state"; Apply inserts a definition-only
  state (with any comment / style) before `@enduml`.
- The focus panel's Next table gets a + button: choose the
  next state from a list, type a condition, and Add inserts
  the transition before `@enduml` (focus stays).

## 0.30.1

- Saved PNG/SVG no longer carries selection/highlight
  (focus dimming, cursor-line arc, spotlight); the
  on-screen emphasis is restored after export.
- Exported SVG gets a white background (a transparent one
  previews as black in VSCode's dark image viewer); PNG
  already had one.

## 0.30.0

- Save button (floppy icon) at the left end of the
  toolbar. Choosing PNG or SVG writes the diagram as
  currently displayed next to the source file, with the
  same base name and the chosen extension (PNG at 2x on
  white). An existing file is overwritten.

## 0.29.2

- With the Alias checkbox on, the label box is a single
  line; otherwise it stays multi-line.

## 0.29.1

- Aliases are definable only while Label details is
  unchecked (combined label mode); in split mode the alias
  checkbox and definition box are hidden and the existing
  definition is left untouched.

## 0.29.0

- Transition edit form reorganized: title line carries a
  Priority checkbox (the priority input appears only while
  checked; unchecking clears the priority) and a Label
  details checkbox (checked = event / condition / action
  fields, unchecked = one label box) at the right end. The
  label (or event) box has an Alias checkbox at its right
  end; while checked, a label-definition box below edits
  the alias content, and unchecking removes the definition.

## 0.28.1

- The "Action definitions" checkbox label no longer wraps.

## 0.28.0

- State edit form reorganized: the state name is a text box
  in the title line (State [name] (line n)); the comment
  format switch is an "Action definitions" checkbox at the
  right end of the title line (checked = entry / exit / do /
  other fields, unchecked = one description box); background
  / border colors and border style live in a collapsible
  "Attribute" category, closed by default. The transition
  form's line color / style / thickness / direction row is
  in the same category.

## 0.27.1

- Transition edit form: when the condition is a single token,
  an alias-definition text box appears. Editing writes the
  inline `aliases:` section (created when missing); empty
  means no definition (the inline entry is removed).

## 0.27.0

- The preview follows the active PlantUML source: switching
  editor tabs switches the diagram.
- Right-click attribute editing also moves the source cursor
  to the selected state / transition line.
- Edit form: line color / style / thickness on one row, plus
  a transition direction field (up / down / left / right).
- Rectangle zoom also works with Shift+left-drag (trackpad
  friendly), and the webview context menu no longer appears
  over the diagram.

## 0.26.1

- Custom YAML section paths now deviate only where specially
  set: the `plantfsm.yaml.*` settings are folder-scoped, and a
  file can override them for itself with a directive comment
  `' plantfsm: flags=OUT.SIGDEF states=OUT.SIGS`.
- Examples refreshed and expanded (traffic-light,
  uart-receiver, power-management, alias-file,
  custom-sections; sample / with-flags / feature-tour
  reviewed).

## 0.26.0

- Built-in PlantUML language support: syntax highlighting
  (state-diagram focused TextMate grammar; the `@startyaml`
  block embeds YAML highlighting) and snippets (`puml`,
  `state`, `composite`, `trans`, `transp`, `note`, `yaml`,
  `aliases`). No other PlantUML extension needed.

## 0.25.1

- Alias display: runs of spaces in a definition collapse to
  a single space.

## 0.25.0

- Right-button drag on the diagram zooms to the dragged
  rectangle (shown while dragging). Plain right-click still
  opens the attribute editor.
- Alias definitions: a literal `\n` displays as a line break.

## 0.24.2

- Jump-to-line (diagram click, focus-table row click) reveals
  the editor in its existing group without taking keyboard
  focus, so editor group widths no longer change.

## 0.24.1

- Focus table: an `alias` toggle button in the panel title
  switches Condition cells between raw labels and expanded
  alias definitions (shown only when aliases are defined).

## 0.24.0

- Transition-condition aliases: an optional `aliases:` section
  in `@startyaml` maps labels to display strings; hovering an
  arc shows the condition with labels replaced by their
  definitions. `FILE: <path>` loads more definitions from an
  external file (relative to the `.puml` file, or absolute;
  watched for changes; inline definitions win).

## 0.23.1

- Focus-area zoom is reachable: an expand button in the focus
  panel title, and becoming focused pulls keyboard focus back
  to the preview so `f` works instead of typing into the
  editor.

## 0.23.0

- Focus table wording: From/To became Prev/Next (columns,
  title, direction button; inner endpoints marked "(inner)").
- Double-click a state in the focus table to move focus to it.
- While focused, `f` zooms to fit the highlighted states and
  transitions instead of the whole diagram.

## 0.22.6

- Flags button icon is now a flag.
- Split-direction button sits just left of Help and only
  appears while a table (flags/focus) is shown.

## 0.22.5

- Help button moved to the right end of the toolbar.

## 0.22.4

- Toolbar buttons are icons now (tag = transition labels,
  bubble = state comments, table = flags, eye = restore
  hidden, split = pane direction); the text moved to
  tooltips. Active toggles keep the outline highlight.

## 0.22.3

- The flags matrix and the focus table are exclusive: showing
  one hides the other (Ctrl+click a state while flags are up
  switches to the focus table, and vice versa).
- While the attribute edit form is open, neither table mode
  can be selected (Flags button disabled, Ctrl+click inert).

## 0.22.2

- Focus panel incoming (From) list: no priority reordering
  (buttons and Shift+click swap removed there; rows keep
  source order).

## 0.22.1

- Split direction toggle in the toolbar (tables on the right
  or below; persisted).
- Diagram text is no longer mouse-selectable.
- Focus panel: header button switches between outgoing (To)
  and incoming (From) transition lists.

## 0.22.0

- Hide keys swapped: Shift+click a state hides its incoming
  transitions, Ctrl+Shift+click its outgoing ones.
- Split layout: the diagram and the tables (flags matrix /
  focus panel) now live in separate panes with independent
  scrolling. The side pane appears only while a table is
  shown; drag the divider to resize it.

## 0.21.1

- Hidden transitions are now blanked in the render copy, so
  the diagram is laid out as if they were commented out (the
  source file is still untouched).
- Middle-button drag pans the preview instead of autoscroll.

## 0.21.0

- Path tracing (Shift+click two states) removed.
- Temporarily hide transitions (view-only, source untouched):
  Shift+click an arc hides it; Shift+click a state hides all
  its outgoing transitions, Ctrl+Shift+click all its incoming
  ones. A toolbar button ("Restore hidden transitions (n)")
  brings everything back.

## 0.20.5

- Focus panel: outgoing transitions are listed in priority
  order (OTHERS last). ▲▼ buttons move a row, Shift+click swaps
  a row with the selected one; either way the priorities are
  renumbered 1, 2, 3... in the new order and written back
  (OTHERS stays OTHERS). The panel stays open across the
  write-back.

## 0.20.4

- Transition priority: a label starting with `N. ` (a number)
  or `OTHERS. ` (otherwise) is treated as carrying a priority.
  The transition edit form has a Priority field (empty allowed);
  write-back is `: N. condition`, or no prefix when empty.

## 0.20.3

- Editor cursor sync: moving the text cursor onto a transition
  line highlights that arc in the preview; a state definition
  line highlights the state box. Other lines clear it.

## 0.20.2

- Hovering a state in the diagram now also spotlights its row
  in the flags matrix while the panel is open, complementing
  the existing matrix-to-diagram value spotlight.

## 0.20.1

- The state edit form now has a Collapse / Expand sub-states
  button for composite states. This is the reliable route on
  Linux, where window managers (Xfce, GNOME, …) grab Alt+click
  for window moving so it never reaches the preview.

## 0.20.0

- The `@startyaml` data sections are now locatable anywhere:
  the settings `plantfsm.yaml.flagsSection` and
  `plantfsm.yaml.statesSection` take dot-separated key paths
  (defaults `flags` / `states`), so definitions and values may
  be renamed or nested, e.g. `OUT.SIGDEF` and `OUT.SIGS`.
  Parsing and every matrix write-back follow the configured
  paths; a missing section is created at the configured path.
- The package is renamed to `plantfsm`, so the VSIX file is
  now `plantfsm-<version>.vsix`. The extension ID changes
  accordingly: uninstall the old `state-diagram-editor`
  extension before installing this one.

## 0.19.2 — Shorter, clickable collapse marker
- The marker is now just "▸ sub-states" (no name list).
- The marker itself is clickable: a plain click on it
  expands the composite again (Alt+click still works).

## 0.19.1 — Collapse marker in the description area
- The "+" badge is gone: a collapsed composite now shows
  "▸ sub-states: Fast, Slow" in its (otherwise empty)
  description area — appended to its own description when
  it has one.
- Fixed child detection: a state referenced from outside
  only by qualified name (Running.Fast) is now correctly
  recognised as a child of Running.

## 0.19.0 — Collapse / expand composite states
- Alt+click a composite state collapses it: the sub-states
  hide and transitions written outside the block that
  referenced them are re-pointed at the composite (line
  numbers preserved, file untouched). A "+" badge marks a
  collapsed composite; Alt+click again expands it.
  Transitions written inside the block are hidden with the
  rest of its content while collapsed.

## 0.18.3 — Focus is Ctrl+click now
- Focus view is activated with Ctrl+click instead of
  Alt+click. On macOS a Ctrl+click arrives as a contextmenu
  event, so that route focuses too instead of opening the
  attribute editor. Usage text updated in both languages.

## 0.18.2 — Japanese fallback for the newest strings
- The usage text (and the other strings added since the
  path-tracing release) showed in English in a Japanese
  VSCode when the extension host's string table predated
  them. preview.js now embeds a Japanese fallback for
  those keys, used when the host provides no translation
  and the UI language is Japanese.

## 0.18.1 — Labels-hidden text also behind help; "?" self-heals
- The "Labels hidden (overview)..." status text is behind
  the help button too: with help off, the status line is
  always empty.
- If the page HTML predates the help button, preview.js
  adds the "?" button to the toolbar itself.

## 0.18.0 — Usage text moves behind a help button
- The always-on usage hint in the status line is gone; the
  status line stays empty except for path-tracing results
  and render messages.
- A "?" button in the toolbar toggles the usage text in
  the status line.

## 0.17.0 — Focus panel: arc highlight + right-click edit
- Clicking a row in the focus panel now also highlights the
  corresponding arc on the diagram (red, widened) and marks
  the row as selected; the highlight lasts until the focus
  is cleared or another row is clicked.
- Right-clicking a row opens the transition's attribute
  editor, the same as right-clicking the arc itself, so the
  condition can be edited straight from the table.

## 0.16.2 — Focus panel self-healing
- If the preview page HTML predates the focus panel (stale
  extension host next to a fresh preview script), preview.js
  now creates the panel element and its styles itself, so
  the outgoing-transitions table appears either way.

## 0.16.1 — Focus panel visibility
- The focus panel is now a bordered panel (like the flags
  table) that sticks to the top of the preview while the
  focus view is up, so it stays visible wherever the diagram
  is scrolled to.

## 0.16.0 — Focus panel: outgoing transitions table
- While the focus view is up, a table under the status line
  lists the focused state's outgoing transitions (To +
  condition). Clicking a row jumps to that transition's
  source line.
- For a composite, transitions from inner states that leave
  the composite are included and gain a From column;
  internal transitions are not listed.
- Fix (found by the new tests): computeCompositeChildren
  counted a transition target outside a composite as its
  child when the transition was written inside the block
  (`B --> Done` inside `state Active { ... }`). Names that
  appear at the top level are no longer counted as children.

## 0.15.1 — Example tour + comment-line fix
- New example: examples/feature-tour.puml, a small
  DMA-style controller that shows off the focus view, path
  tracing (two shortest paths, a dead end), the flags
  matrix and its value spotlight, and composite states.
- Fix: PlantUML comment lines (starting with ') are now
  skipped by the source scans, so an arrow mentioned in a
  comment no longer creates a phantom transition for the
  focus view / path tracing.

## 0.15.0 — Path tracing
- Shift+click a start state, then an end state: a shortest
  path between them is painted on the diagram (states and
  arcs), the rest dims, and the route — with transition
  labels — is written to the status line.
- When several shortest paths exist, Shift+clicking the end
  state again cycles through them (shown as "Path 2/3").
- A composite state can be an endpoint: it stands for itself
  and all its inner states.
- No route: the status line says so and the endpoints stay
  painted. Esc or clicking anything else clears the trace,
  the same rule as the focus view; the two exclude each
  other. View-only, nothing is written to the file.

## 0.14.27 — One rule for clearing the focus
- While the focus view is up, clicking anything other than
  the focused state itself — another state, the parent of a
  focused sub-state, an arc, empty canvas — clears the
  focus, and the click is consumed (no jump). Clicking the
  focused state itself still jumps and keeps the focus.
  This replaces the separate empty-canvas / composite-
  interior rules.

## 0.14.26 — Focus clear fixes
- Clearing the focus no longer resurrects the red hover
  frame on the last selected state: the hover highlight
  could be captured as the "original" style by the
  emphasis save/restore. Hovers are now cleared before an
  emphasis is applied, and hover handlers skip
  emphasis-owned rects.
- Clicking a composite's empty interior now clears the
  focus, like clicking empty canvas (it still jumps to the
  parent when no focus is active).

## 0.14.25 — Focus view fixes
- Clicking empty canvas now clears the focus with or
  without Alt.
- Esc now clears the focus even after a jump moved keyboard
  focus to the text editor: while the focus view is active
  the webview sets the `plantfsm.focusActive` context and
  Esc is bound to the new `stateDiagram.clearFocus` command.

## 0.14.24 — Focus view (Alt+click)
- Alt+click a state to focus on it: the state, its direct
  neighbours and the transitions between them stay bright;
  everything else dims. For a composite, its inner states
  and internal transitions count as part of it. Alt+click
  another state to move the focus; Alt+click the focused
  state, Alt+click empty canvas, or Esc clears it. The
  transition graph is parsed from the source (computeEdges)
  and arcs are matched by source line, since SVG link groups
  only carry opaque entity ids. View-only.

## 0.14.23 — Factory mark in the icon
- Added a small white factory mark (sawtooth roof, two
  chimneys) at the icon's top right, for the plant / factory
  side of PlantFSM.

## 0.14.22 — Simpler icon
- Removed the pencil and magnifying glass from the PlantFSM
  icon; only the three states and their cycle arrows remain.

## 0.14.21 — Composite states carry no flag values
- Parent states (states with inner states) no longer take part
  in flags: their matrix rows are blank and not editable, their
  hover tooltip shows no flag values, values written for them
  in `states:` are ignored, and the value spotlight never
  paints them. Only leaf states have flag settings.

## 0.14.20 — Matrix hover spotlights states sharing a value
- Hovering a flags-matrix cell (or a default-row cell) paints
  every state whose effective value for that flag equals the
  cell's value (exact match; expressions and literals group
  like 1/0) and dims the rest of the diagram. View-only: the
  file is never touched, and leaving the panel restores all.

## 0.14.19 — Nested flag attributes are preserved
- Flag attributes may now be nested maps or `- item` lists, not
  only scalars; matrix operations rewrite the `flags:` section
  without dropping them (attribute values stay ignored by the
  viewer, as before). FORMAT.md updated accordingly.

## 0.14.18 — Fix: pinch / Ctrl+wheel zoom broken in 0.14.17
- The wheel, `f`-key and resize handlers were registered inside
  the zoom-button guard, so removing the buttons in 0.14.17
  disabled gesture zoom as well. Handlers are now registered
  unconditionally; only the button listeners stay guarded.

## 0.14.17 — Zoom buttons removed
- The − / % / + / fit buttons are gone from the toolbar; zooming
  stays available via trackpad pinch, Ctrl+wheel and the `f` key
  (fit). Initial display is still fit-to-screen.

## 0.14.16 — Zoom controls back on top, right-aligned
- The bottom bar from 0.14.15 is reverted; zoom out / percentage /
  zoom in / fit sit at the right end of the top toolbar

## 0.14.15 — Zoom controls moved to the bottom
- Zoom out / percentage / zoom in / fit buttons now sit in a
  centred bar at the bottom of the preview (sticky, stays visible
  while scrolling)

## 0.14.14 — Renamed to PlantFSM
- Display name is now **PlantFSM** (PlantUML + FSM); repository moved
  to github.com/ttrsato/plantfsm. Internal package name unchanged.

## 0.14.x — Flag matrix refinements
- Defaults row in the matrix (click to edit a flag's initial value)
- Right-click menu on flag headers: Insert / Delete / Cancel
- New flags are created with `default: 0`
- Write-side YAML quoting: values with spaces or a leading YAML
  indicator (`'b1010`, `!rst_n`, …) are double-quoted
- Extra flag attributes (e.g. `width:`, `desc:`) are preserved when
  matrix operations rewrite the `flags:` section

## 0.12.0 — Flags in a co-located `@startyaml` block
- Per-state flag values (free-form strings, logic expressions and
  Verilog literals included) stored in the same file, separate from
  the diagram
- Hover tooltip shows a state's effective flag values
- States × flags matrix view

## 0.9.0 – 0.11.1 — Viewer basics
- UI localization (English / Japanese) following the VSCode language
- Zoom buttons, trackpad pinch, Ctrl+wheel zoom, `f` key = fit

## 0.1.0 – 0.8.1 — Editing foundations
- Right-click attribute editing for states and transitions
  (colours, line styles, labels, comments)
- Free-form state comments with unified / split edit forms
- Multi-line transition labels (stored as literal `\n`)
- Show/hide for transition labels and state comments (hover to peek)

## 0.0.x — MVP
- Text-first PlantUML state diagrams rendered offline in a Webview
  (@plantuml/core, no Java/Graphviz needed)
- Click a state or transition to jump to its source line
- Live re-render on edit
