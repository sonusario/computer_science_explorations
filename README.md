# Computer Science Explorations

**Live:** https://sonusario.github.io/computer_science_explorations/

Interactive, visual explorations of ideas from computer science. Each exploration is a page of its own; the landing page links them all. Everything runs in the browser (plain HTML, CSS and JavaScript, no build step) and works offline once loaded.

## Explorations

### The Chomsky hierarchy (`chomsky/`)
Generators and acceptors for every level, with default setups and room to build your own.

| Level | Generator (grammar) | Acceptor (machine) |
|---|---|---|
| Type 3 · regular | right- or left-linear grammars, regular expressions | DFA / NFA (ε-moves allowed) |
| Type 2 · context-free | context-free grammars | NPDA, and DPDA for the deterministic subset (DCFL) |
| Type 1 · context-sensitive | noncontracting grammars | linear bounded automata |
| Type 0 · recursively enumerable | unrestricted grammars | Turing machines (deterministic and nondeterministic) |

- **Learn** tab: a guided path of 14 short lessons, from a two-state DFA to the halting problem. Each lesson opens a setup in the editor and asks you to predict, answer, or build. Builds are checked against every string up to a length, and a failure names the counterexample.
- **Hierarchy** tab: nested map of the classes (finite ⊂ regular ⊂ DCFL ⊂ CFL ⊂ mildly context-sensitive ⊂ CSL ⊂ decidable ⊂ RE ⊂ all), each with properties and examples that open in the editors.
- **Automata** tab: drag-and-drop state diagram (add states by tapping or dragging from the palette, draw edges by dragging or tap-tap, drag the start/accept markers onto states), a simulator that follows every nondeterministic branch (stack and tape views, step back, run, batch tests, loop detection), a live determinism check, and the subset construction + minimisation for finite automata.
- **Grammars** tab: drag-and-drop rule editor (symbols from a palette into rules, reorder rules, drop on the bin), Chomsky-type classification with reasons, a step-by-step derivation explorer, bounded language enumeration, derivation search with parse trees and an ambiguity check, and grammar → NFA / grammar → PDA constructions.
- **Proofs** page (`chomsky/proofs.html`): step-by-step proofs that type 3 ⊊ type 2 ⊊ type 1 ⊊ type 0 ⊊ all languages, built from basic sets, logic, induction and the pigeonhole principle, with puzzles before each result and two-column proofs (pigeonhole on names, the pumping lemma, ε-rule removal, an invariant proof for aⁿbⁿcⁿ, a diagonal language that is decidable but not context-sensitive, a Turing machine → grammar construction, and the halting problem).
- **Regex** tab: Thompson's construction to an ε-NFA, then DFA and minimal DFA; plus a backreference playground showing why programming-language "regex" is not regular.

### The lambda cube (`lambda/`)
A pure type system checker for all eight corners of Barendregt's cube (λ→, λ2, λω̲, λω, λP, λP2, λPω̲, λC). Eight guided steps climb from simple types to the Calculus of Constructions (Church numerals, type operators, Fω pairs, length-indexed vectors, proofs as programs, Leibniz equality), plus a playground. Each step ends with an exercise the checker grades (write a term of a target type, or find the axis a type needs). It reports the type, the smallest corner a term needs, the normal form, β/δ reduction steps and the full typing derivation.

### Universal gates (`gates/`)
What makes a set of logic gates universal, in binary and in balanced ternary (−, 0, +), and which gates are both universal and reversible. Guided steps lead from building NOT out of NAND to discovering Post's five "traps" (keeps 0, keeps 1, monotone, self-dual, affine), then the eighteen traps for three values, and finally reversible universal gates: three binary wires (Toffoli, Fredkin, your own) versus two ternary wires. Circuits are wired by drag and drop and kept in sync with a postfix script; a truth-table editor, a live trap list with counterexamples, and censuses (for example, 3,774 of the 19,683 two-input ternary gates are universal alone). Full reference for the maths, the script and the code: [docs/gates.md](docs/gates.md).

### Interpreters and compilers, with Ratify (`ratify/`)
A guided course that builds an interpreter, then a compiler, then a WebAssembly compiler for Ratify, sonus's stack-and-rewriting language (the 2020 `ratify_py` dialect from The Sterling Python Archive). Eighteen short steps, each with a short lesson, an explorer and, where it fits, an exercise checked against the reference implementation in a Web Worker:

- **Part 1 · Interpreter**: tokens (scanner with positions), reading lists (depth-coloured tree), the stack machine (step-through traces of every frame), definitions, matching, building the output, then a REPL that runs on the learner's own functions.
- **Part 2 · Compiler**: a profiler, bytecode with a recursion-free VM, definitions compiled to JavaScript (fast path / slow path), constant-list folding, and a bench that times four engines and checks they agree.
- **Part 3 · Native code**: no VM. `ratify/native.js` writes a WebAssembly module byte by byte (LEB128, sections), with tagged 32-bit values, a value stack and bump-allocated heap in linear memory, definitions specialised per depth and called through a dispatch table, and a small hand-written runtime with fuel. Exercises: LEB128, value encoding, clause tests as instructions.
- `ratify/reference.html` documents the language (grammar, evaluation rules, errors, idioms, differences from the original) and the code (every function in `core.js`, bytecode, generated code, exercises).

`ratify/core.js` also loads in Node (`require('./ratify/core.js')`). It was checked against the original Python interpreter on 2,500 randomly generated runs.

### Time and space complexity (`complexity/`)
Predict how a program's cost grows, then measure it. Programs (drag-and-drop loop blocks, or the postfix script with arrays, variables and recursion) run for n = 1, 2, 4, … 1024 on a counting machine: every step and every memory cell is counted exactly, and the growth is named (Θ(1) to Θ(n³), or exponential with its base) and charted. Fifteen guided steps, most opening with a prediction that hides the results until answered: counting steps, nested and triangle loops, constants, choosing c and n₀ for big-O, better ideas (Gauss's sum), halving and n log n, binary vs linear search, best/worst/average case on sorted, reversed and shuffled input, insertion vs merge sort and the n log n lower bound, measuring memory, recursion depth, naive Fibonacci's blow-up, memoisation and its O(1)-memory rewrite, and amortised growable arrays; then a playground with 18 examples. Full reference: [docs/complexity.md](docs/complexity.md).

### Curry–Howard–Lambek (`curry-howard/`)
Proofs are programs, and both are arrows in a cartesian closed category. One typed term is shown three ways at once: a natural deduction proof tree (built by dragging rules and hypotheses onto open goals), a typed λ-term (rendered, as text, or as a postfix script), and an arrow of a bicartesian closed category (simplified by the category's equations, with a box to write an arrow and get the proof back). Pointing at part of one view lights up the same part in the others. Fourteen guided steps: implication as functions, conjunction as pairs, disjunction as tagged choice, ⊥ and negation, why ¬¬A → A has no program, detours as β-reduction, Church numerals, then arrows, exponentials and currying, points 1 → A, and coproducts with `dist`. A decision procedure for intuitionistic logic marks each open goal as still provable or not. Full reference: [docs/curry-howard.md](docs/curry-howard.md).

## The postfix script

The full reference (every word, the term syntax, the typing rules and a source code map) is at [`reference/`](reference/index.html).

Every editable component of the Chomsky and lambda explorations can also be written in a small stack-based (Forth-like) language, and the script and the visual editor stay in sync. Unknown words are pushed as symbols, `\` starts a comment, `: name … ;` defines a word, and `[ … ] n for` loops. For example:

```
nfa kind
"Contains aba" name
s start  aba accept
s s ab edge  s a a edge  a ab b edge  ab aba a edge  aba aba ab edge
```

```
"a^n b^n" name
S start
S aSb | eps ->
```

```
\ λA:*. λx:A. x  in the lambda cube
A * x A x lam lam
```

## Structure

```
index.html            landing page (one card per exploration)
shared/shell.js       About panel, change log, update buttons, service worker registration (APP_BUILD lives here)
shared/postfix.js     the postfix interpreter shared by all explorations
chomsky/              the Chomsky hierarchy explorer (lessons.js + learn.js hold the guided path; proofs.html is the proofs page)
lambda/               the lambda cube
gates/                universal and reversible logic gates (reference: docs/gates.md)
ratify/               interpreters and compilers, with Ratify (see ratify/reference.html)
curry-howard/          proofs, programs and arrows (reference: docs/curry-howard.md)
reference/            script and syntax reference; word tables are generated from the live vocabularies
sw.js                 offline cache (only touches caches named computer_science_explorations-*)
```

To add an exploration: make a folder with an `index.html` that loads `../shared/shell.css` and `../shared/shell.js`, add a card to `index.html`, and list its files in `sw.js`.
