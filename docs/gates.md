# Universal gates: reference

The `gates/` exploration asks two questions:

1. What makes a set of logic gates **universal** (able to build every truth table)?
2. Which gates are universal **and reversible**: 3-in/3-out for binary, 2-in/2-out for balanced ternary?

It works in binary (`0 1`) and balanced ternary (`− 0 +`, typed `- 0 +` in scripts).

## The idea: traps

A **trap** is a promise about columns of values. Run a gate on several rows at once, so each input is a column. A gate *keeps* the promise when, whenever every input column keeps it, the output column keeps it too. If every gate in a set keeps a promise, every circuit wired from them keeps it, so the set can never build a gate that breaks it.

**Theorem.** A set of gates is universal exactly when every maximal trap is broken by some gate in it.

- Two values (Post, 1941): five traps. Keeps 0, keeps 1, monotone, self-dual, affine.
- Three values (Jablonskij, 1958): eighteen traps in seven families.

| Family | Binary | Ternary | The promise |
|---|---|---|---|
| Keeps a value set | keeps 0, keeps 1 | keeps −, 0, +; stays in {−,0}, {−,+}, {0,+} | inputs in the set give an output in the set |
| Monotone | 0 < 1 | − < 0 < +, 0 < − < +, − < + < 0 | raising inputs never lowers the output |
| Commutes with a shift | self-dual (flip) | rotation − → 0 → + → − | shifting every input shifts the output |
| Respects a grouping | | − ≈ 0, 0 ≈ +, − ≈ + | inputs moved within a group keep the output's group |
| Affine | parity (mod 2) | mod 3 | output = weighted sum of inputs + constant |
| Keeps two values apart | | −/+, 0/+, −/0 (each with the third as centre) | if no input column has the two values facing each other, neither does the output |
| Słupecki | | one trap | three rows: if each input column repeats a value, so does the output |

**Constants.** When constants are on, each value is also a 0-input gate. A constant keeps a trap exactly when the trap allows a column of that one value, so constants break "keeps a value", "self-dual" and "rotation" for free.

**Reversible gates** are bijections (n inputs, n outputs, every output row different). They are judged with constants on, as reversible circuits use constant inputs (ancillas) and ignore spare outputs (garbage). The explorer assumes splitting a wire is free.

### Counts the Census button reproduces

| | universal | out of |
|---|---|---|
| 2-input binary gates alone | 2 (NAND, NOR) | 16 |
| 3-input binary gates alone | 56 | 256 |
| 2-input ternary gates alone | 3,774 | 19,683 |
| 2-wire binary reversible, with constants | 0 (all 24 are affine) | 24 |
| 3-wire binary reversible, with constants | 38,976 (1,344 affine) | 40,320 |
| 2-wire ternary reversible, with constants | 361,896 (432 affine) | 362,880 |

The trap tests were checked against brute force: for every 2-input ternary gate, "breaks all 18 traps" matches "its one-variable compositions give all 27 unary functions" (Słupecki's criterion), and every 2- and 3-input binary gate's closure was computed directly.

## The postfix script

The Script tab holds the whole workspace: logic, gates and the circuit on the board. Editing either side updates the other. It runs on the shared Forth-like interpreter in `shared/postfix.js`, so `\` comments, `( … )` comments, `[ … ]` quotations and the stack words work as elsewhere on the site.

```
ternary                          \ or binary (the default)
constants                        \ constants may be wired into circuits

\ Gates
"WEBB" [ a b max inc ] gate      \ from an expression
"CINC" [ a  a b b b inc mux ] gate   \ two outputs: whatever the body leaves
"G" 2 "-0+0+-+-0" table          \ from a truth table

\ Circuit: what is left on the stack is its output
2 inputs
a b WEBB  dup WEBB  dup WEBB     \ = MAX
```

### Two modes

- **Inside a gate body** `[ … ]`, words compute values. `a b c` are the current row's inputs and the built-in operators below are allowed. The body runs once per row. The gate's input count is the last of `a b c` it uses; its outputs are what it leaves on the stack.
- **Outside**, words wire the circuit. `a b c` are input wires, `?` is an unconnected wire, and only your own gates (capitalised names) and constants (when `constants` is on) may be used. Built-in operators are refused here: that is the point of the exercise.

### Words

| Word | Stack | Meaning |
|---|---|---|
| `binary` / `ternary` | `( -- )` | Choose the logic. Must come before any gate or wire. |
| `constants` | `( -- )` | Allow constant values as circuit inputs. |
| `gate` | `( "Name" [ body ] -- )` | Define a gate from an expression. |
| `table` | `( "Name" n "rows" -- )` | Define an n-input gate from its outputs. Rows run in counting order (00, 01, 10, 11; for ternary −−, −0, −+, 0−, …) with input a most significant. Several outputs: separate rows with spaces, e.g. `"00 01 11 10"`. |
| `inputs` | `( n -- )` | The circuit has n inputs (1 to 3). |
| `a` `b` `c` | `( -- x )` | An input value (body) or input wire (circuit). |
| `0 1` / `- 0 +` | `( -- x )` | A constant. At the top level a digit is also a number, as in `2 inputs`. |
| `?` | `( -- x )` | An unconnected wire. |
| `Name` | `( inputs -- outputs )` | Apply a gate: pops n, pushes m. |
| `Name.k` | `( inputs -- output )` | Apply a gate and keep only output k (1-based). |
| `dup drop swap over rot nip` | | Shared stack words. `dup` is how a circuit splits a wire. |

Binary operators (bodies only): `not and or xor nand nor imp eq maj mux` (`s x y mux` gives y when s is 1, else x).

Ternary operators (bodies only): `neg inc dec min max sum mul cons eq mux` (`sum` wraps mod 3; `cons` is x if x = y else 0; `eq` is + if equal else −; `s x y z mux` picks x, y or z when s is −, 0 or +).

Names of gates start with a capital letter and use letters, digits and `_`. Because `+` and `-` are values here, the shared arithmetic words `+` and `-` are not available in this script.

When the script is written back from the board, a gate no output reaches yet is kept as `… Name drop` so nothing on the board is lost, and identical sub-circuits are shared (the same gate on the same wires is one node).

## Code

All files are plain scripts with no build step.

### `gates/logic.js` → `window.Logic`

Pure maths, no DOM; it also loads in Node (`require('./gates/logic.js')` then `globalThis.Logic`).

- Values are digits `0..k-1`; ternary digit 0, 1, 2 means −, 0, +. `sym(k, d)` shows one, `parseSym(k, ch)` reads one.
- A gate is `{ name, k, n, m, rows }` where `rows[r]` lists the m output digits for input row r (`rowDigits(k, n, r)` / `rowIndex(k, digits)` convert). `makeGate`, `blankGate`, `outFn(g, j)`, `tableText(g)`, `parseTable(k, n, text)`, `sameTable`, `dependsOn(g, j, i)`.
- `TRAPS[k]`: the traps, each `{ id, fam, short, name, text, r, tuples, set }`. `FAMILIES` describes the seven families.
- `breaks(f, n, k, trap)`: `null` if the output function keeps the trap, else a witness `{ cols, out }` (the input columns from the relation and the output column that falls outside).
- `analyse(gates, k, { constants })` → `{ universal, traps: [{ trap, stuck, breakers: [{ gate, out, witness }] }] }`.
- `bijective(g)`, `inverse(g)`, `reversibleInfo(g)` → `{ reversible, selfInverse, conservative, affine, universal }` (universal judged with constants).
- Censuses: `trapMasks(k, n)` (a bit mask of traps per function), `countSheffer(k, n)`, `countReversible(k, wires)` (all permutations, Heap's algorithm).
- Circuits: `{ nodes: Map(id → { kind: 'in' | 'const' | 'gate', i?, d?, gate?, args? }), outputs: [ref | null] }` with `ref = { node, port }`. `evalCircuit(c, gatesByName, k, nIn)`, `topo(c)`, `wouldLoop(c, from, to)`.

### `gates/script.js` → `window.GateScript`

- `read(src, { k })` → `{ ok, error, ws: { k, constants, gates, circuit } }`. Errors are `Postfix.PostfixError` with a token (line, column).
- `write(ws)` → script text.
- `gateFromExpr(name, k, expr, otherGates)` builds one gate from a body.
- `wordsFor(k)` lists the words for the in-page reference. `OPS` holds the built-in operators.

### `gates/lessons.js` → `window.GateLessons`

- `LIBRARY[k]`: `[name, body, description]` for the + Gate menu.
- `STEPS`: the guided steps. Each has `id, k, short, title, text[]` (HTML), `setup` (a script), optional `reveal` (trap ids, or `'all'`), `goals` and `outro`. Goals:
  - `{ type: 'build', target, only?, needConstants?, impossible?, hint? }`: done when the board's table equals `target`. `impossible` goals are settled by the next question.
  - `{ type: 'find', label, test(ctx), hint? }`: done once `test` is true; `ctx` has `ws`, `analysis`, `known(trapId)` and `found(key, n)`.
  - `{ type: 'quiz', q, options: [{ t, ok?, why }], reveal? }`: a right answer reveals the listed traps.

### `gates/ui.js`

The page: step card and navigation, trap list (unmet traps show as `?` until a question or a click reveals them), gate set and library menu, the SVG board (pointer events for dragging gates, wires and wire ends; tap one port then another on touch screens), the truth-table editor (click a cell to cycle it, drag ⇅ to swap rows), and the script tab. Progress and each step's workspace are saved in `localStorage` under `computer_science_explorations-gates`.
