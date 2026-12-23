# File Format — PlantFSM

Specification of the `.puml` file format used by this VSCode extension,
written for AI agents (and humans) who generate these files.

A file contains **one state diagram** plus **one optional data block**,
in a single file:

1. `@startuml` … `@enduml` — the state diagram (standard PlantUML).
2. `@startyaml` … `@endyaml` — extra structured data (flags), placed
   **after** `@enduml`.

The diagram part is standard PlantUML, so other PlantUML tools can
open the file as a state diagram. Note that `@startyaml` is PlantUML's
own YAML-diagram syntax: depending on the tool, the data block may be
rendered as a second (YAML) diagram rather than ignored. The extension
reads both: the diagram is drawn from `@startuml`, the flag data from
`@startyaml`.

### File header (copyright, project info)

A header — copyright, license, project name, author — may be placed
before `@startuml`, written as PlantUML comment lines (each line
starting with `'`):

```plantuml
' ============================================================
' Motor Controller FSM
' Copyright (c) 2026 T. Sato
' SPDX-License-Identifier: MIT
' ============================================================
@startuml
```

Comment lines are ignored by the renderer and by the extension.
Do **not** write bare `Key: value` lines as a header: outside a state
description they are meaningless, and the extension would mistake
them for state descriptions.

---

## 1. The diagram block (`@startuml`)

Standard PlantUML state-diagram syntax. Keep this block limited to
states and transitions — design data belongs in the YAML block.

```plantuml
@startuml
hide empty description
Idle : entry / motor off
[*] --> Idle : !rst_n
Idle --> Running : start [power == on] / motor()
Running --> Idle : stop

state Running {
  [*] --> Fast
  Fast --> Slow : slow_down [load == high]
  Slow --> Fast : speed_up
}
@enduml
```

Rules:

- Always include `hide empty description` on the line after `@startuml`.
- State descriptions (the lines after `StateName :`) are free-form
  comments for humans. Write anything; do not put structured data here.
- Transition label format: `event [guard] / action`. Each part is
  optional. The whole label is free-form text.
- Transition priority: a label may start with a priority prefix,
  `N. ` where N is a number, or `OTHERS. ` meaning "otherwise"
  (the else branch). Example: `Idle --> Running : 1. start [power == on]`
  and `Idle --> Idle : OTHERS. wait`. The viewer edits the priority
  in its own field; a label without the prefix has no priority.
  A dot not followed by a space (e.g. `1.5V`) is not a priority.
- To break a line inside a transition label, write the two characters
  `\n` (backslash + n) in the label. A real line break is not allowed:
  one transition must stay on one source line.
- Composite states use `state Name { ... }`. Inner states are normal
  states in every other respect.
- Visual styles, when needed:
  - State colors: a separate declaration line
    `state Idle #FFAAAA ##[dashed]blue`
    (background, then `##[style]borderColor`; style is one of
    `bold`, `dashed`, `dotted`. There is no numeric border thickness.)
  - Transition colors/styles go in the arrow:
    `Idle -[#red,dashed,thickness=2]-> Running : label`
    (a styled arrow uses a single dash: `-[...]->`, never `-->`).
- Layout is automatic (Graphviz); there are no coordinates.
  Influence it only through the transitions themselves:
  - Arrow length sets the rank difference: `-->` is one rank,
    `--->` two, `---->` three, and so on. Use a longer arrow to
    push a state (e.g. a fault state) further down.
  - Direction hints go in the arrow: `Idle -down-> Running`,
    `Idle -right---> Running` (direction plus length).
  - Do not use hidden transitions (`-[hidden]->`) for layout.
    Every transition line must be a real transition.
  - `left to right direction` makes the whole diagram flow
    horizontally. `!pragma layout smetana` switches to the
    Smetana layout engine, which is often more compact;
    `!pragma layout elk` has no effect in the bundled renderer.

## 2. The data block (`@startyaml`)

Holds **flags**: named signals/values that are defined for all states,
with a value per state. In hardware terms, think Moore outputs.

```yaml
@startyaml
flags:
  motor:
    default: 0
  alarm:
    default: 0
states:
  Idle:
  Running:
    motor: 1
  Fast:
    motor: 1
    alarm: "temp > 120"
  Slow:
    motor: 1
@endyaml
```

**Section location is configurable.** The two sections may be
renamed and nested under other keys when the user's VSCode
settings say so (`plantfsm.yaml.flagsSection` /
`plantfsm.yaml.statesSection`, dot-separated key paths; the
defaults are `flags` and `states` at the root). The settings are
resource-scoped, so a workspace folder can override them while
everything else keeps the defaults; a single file can also
override for itself with a directive comment
`' plantfsm: flags=OUT.SIGDEF states=OUT.SIGS` (either key may
appear alone; the directive wins over settings). Example with
both sections nested under `OUT`:

```yaml
@startyaml
OUT:
  SIGDEF:
    motor:
      default: 0
  SIGS:
    Idle:
    Running:
      motor: 1
@endyaml
```

Unless the project is known to use custom paths, generate the
default root layout above.

### 2.1 `flags:` — flag definitions

Two forms are allowed.

List form (names only, no defaults):

```yaml
flags:
  - motor
  - alarm
```

Map form (each flag may have attributes):

```yaml
flags:
  motor:
    default: 0
    width: 4
    desc: main drive motor
    range:
      min: 0
      max: 255
```

- `default:` is the flag's initial value, used by every state that
  does not specify its own value. Give every flag a `default:` unless
  there is a reason not to. (When a user adds a flag in the viewer,
  the tool creates it with `default: 0`.)
- Other attributes (`width:`, `desc:`, anything) are free-form: the
  value may be a scalar, a nested map, or a `- item` list. The
  extension ignores attribute values but preserves them (structure
  and order) when it rewrites the `flags:` section.

### 2.2 `states:` — per-state values

```yaml
states:
  <StateName>:
    <flagName>: <value>
```

- Keys are state names exactly as written in the diagram. Inner states
  of a composite are keyed by their short name (`Fast`, not
  `Running.Fast`); a qualified name (`Running.Fast`) is also accepted.
- A state with no values may be written as a bare key (`Idle:` above)
  or omitted entirely — both mean "all flags take their defaults".
- A state that contains inner states (a composite state) carries no
  flag values of its own — only leaf states do. Values listed for a
  composite state are ignored by the viewer, and its row in the
  matrix is shown blank and is not editable.
- A flag not listed for a state means: use the flag's `default:`.
  If the flag has no default either, the value is *unspecified*.
- Values are **free-form strings**: logic expressions and Verilog
  literals are expected, e.g. `1`, `4'b1010`, `8'hFF`, `a & b`,
  `cnt == 8'd255`, `temp > 120`.
- Keys that are not flag names may appear in a state's entry; the
  viewer ignores them (they never appear in the matrix or the
  hover tooltip), and because matrix write-backs edit the YAML
  line by line, their lines are preserved verbatim through value
  edits, flag renames, insertions and deletions. Still, the
  recommended home for per-state definitions such as a state
  encoding is a separate top-level section (2.4), which keeps
  `states:` purely flag values. If keys are mixed in, keep them
  flat (`key: value` scalars), and note that a key matching a
  flag name *is* a flag value.

### 2.3 YAML subset and quoting rules

The extension's parser is a small YAML subset. Stay inside it:

- Only indentation-based block mappings, `- item` lists, and scalar
  values. Indent with 2 spaces per level.
- No flow style (`{a: b}`, `[1, 2]`), no multi-line strings (`|`, `>`),
  no anchors/aliases (`&x`, `*x`), no tags.
- One `key: value` per line. A value may contain `:` (e.g. `a ? b : c`,
  `a[3:0]`) — only the first `:` on the line separates key and value.

When you write a value, double-quote it if any of these is true
(the reader strips the quotes, so quoted and bare forms read the same):

- the value contains a space: `alarm: "temp > 120"`, `motor: "a & b"`
- the value starts with a YAML indicator character such as
  `'`, `!`, `&`, `*`, `#`, `[`, `]`, `{`, `}`, `,`, `|`, `>`, `%`, `@`:
  `motor: "'b1010"`, `motor: "!rst_n"`

Values without spaces and without a leading indicator are written
bare: `motor: 1`, `motor: 4'b1010`, `alarm: off`.

### 2.4 Per-state definitions: the `stateDefs:` section

Data that describes each state itself — as opposed to flag
values — belongs in its own top-level section. The convention
is `stateDefs:`:

```yaml
stateDefs:
  Idle:
    type: onehot
    code: 4'b0001
  Running:
    type: gray
```

The viewer reads only the `flags:` and `states:` sections, so
this section (under any name, in fact) is ignored completely
and is never rewritten; nested maps and lists are safe here.
Tools that generate RTL or documentation from the file read
the definitions from this one place.

### 2.5 Transition-condition aliases: the `aliases:` section

An optional top-level `aliases:` section maps short labels to
display strings, so transition conditions in the diagram can
stay short:

```yaml
aliases:
  cond_a: "cnt == 8'd255"
  cond_b: "x > 3"
```

Write the label in the transition condition
(`Idle --> Run : cond_a`); hovering the arc shows the
condition with each label occurrence replaced by its
definition. The diagram text itself is unchanged. A literal
`\n` inside a definition displays as a line break, and runs
of spaces in the displayed text collapse to a single space.

The special key `FILE` points at an external file holding
more definitions as a bare label map (no `aliases:` wrapper):

```yaml
aliases:
  FILE: defs/aliases.yaml
```

```yaml
# defs/aliases.yaml
cond_c: "fifo_empty && !rst_n"
```

The path is relative to the `.puml` file's location, or
absolute. Inline definitions win over the file's on a clash.
The viewer watches the file, so editing it refreshes the
preview.

### 2.6 What the viewer does with this data

- Hovering a state shows its effective flag values (own value, else
  the flag's default).
- A matrix view (states × flags) shows all values; defaults are shown
  dimmed, unspecified values as `–`.
- Users can edit values, defaults, and flag names in the matrix; edits
  are written back into this YAML block. Matrix operations rewrite the
  `flags:` section in map form (list form is normalized to map form),
  preserving flag order and extra attributes (scalar, nested-map
  and list values alike).
- Non-flag keys under a state (2.2) and extra top-level sections
  (2.4) are ignored by the viewer and preserved on write-back.

## 3. Complete example

```plantuml
@startuml
hide empty description
Idle : entry / motor off
[*] --> Idle : !rst_n
Idle --> Running : start [power == on] / motor()
Running --> Idle : stop

state Running {
  [*] --> Fast
  Fast --> Slow : slow_down [load == high]
  Slow --> Fast : speed_up
}
@enduml

@startyaml
flags:
  motor:
    default: 0
  alarm:
    default: 0
states:
  Idle:
  Running:
    motor: 1
  Fast:
    motor: 1
    alarm: "temp > 120"
  Slow:
    motor: 1
stateDefs:
  Fast:
    type: onehot
@endyaml
```

## 4. Checklist for generating agents

- [ ] One file: `@startuml` block first, `@startyaml` block after it.
- [ ] `hide empty description` right after `@startuml`.
- [ ] Diagram block contains only states, transitions, and free-form
      state comments — no structured data.
- [ ] Every flag used in `states:` is defined in `flags:`.
- [ ] Every state key in `states:` matches a state in the diagram.
- [ ] Flags have `default:` values (map form) unless intentionally
      unspecified.
- [ ] Values follow the quoting rules in 2.3.
- [ ] YAML stays inside the subset in 2.3 (block style, 2-space indent).
- [ ] Per-state definitions (e.g. `type:`) go in the `stateDefs:`
      section (2.4), not mixed into `states:`.
