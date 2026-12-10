# Time and space complexity: reference

The `complexity/` exploration teaches growth rates by measuring them. A program is run for n = 1, 2, 4, … 1024. Every step and every memory cell is counted exactly, and the growth of each count is named (Θ(1), Θ(log n), Θ(n), Θ(n log n), Θ(n²), Θ(n³) or exponential).

## The cost model

| Measure | What counts |
|---|---|
| **Time** (steps) | Every word, number and `[ … ]` the machine runs is 1 step. Built-in loops (`times`, `for`, `halving`, `while`) add 1 step per pass. Words that touch many cells charge one step per cell: `array k` costs k, `copy` costs the length, and a full `append` costs the number of items it copies. |
| **Memory** (cells) | The peak, over the whole run, of stack items + unfinished calls (recursion depth) + variables + live array cells. The input itself is not counted, so this is *extra* memory. When a growable array moves to a bigger buffer, the old buffer is freed after the copy. Other arrays are never freed. |

Because every cell costs at least one step to create, memory never exceeds time (plus a constant).

Limits: each run stops after 1.5 million steps (Results) or 20 million (Run once); calls may nest 4,000 deep.

## Inputs

`input` pushes an array of the numbers 1…n in one of three orders, chosen in the Input menu: **shuffled** (seeded per n, so the same n always gives the same shuffle), **sorted** or **reversed**. Programs that don't use `input` ignore the choice.

## How growth is named

`measure(src)` runs the program at n = 1, 2, 4, … up to 1024, stopping at the first size over budget. If that happens before n = 64 (a fast-growing program), it also runs every n in between, so there are enough points.

`classify(points, key)` then looks at the two largest power-of-two sizes, n/2 and n, and computes the growth exponent p = log(cost(n) / cost(n/2)) / log 2.

- If p > 4.5, or the last few sizes one apart each multiply the cost by more than 1.25, the growth is **exponential**; the base is the geometric mean of those ratios (fib gives 1.62ⁿ, counting subsets gives 2.00ⁿ).
- Otherwise the class whose own exponent between the same two sizes is closest to p wins (log n's exponent is small but not 0; n log n's is a little over 1). Equal costs mean Θ(1). If the best class is still more than 0.3 away, it reports "about n^p".
- To tell Θ(1) from Θ(log n), it also checks whether the last two doublings each added a similar amount.

These are measurements, not proofs: a program whose cost changes behaviour after n = 1024 would fool it. The lessons say so where it matters (the shuffled linear search line jumps about, because each n gets one shuffle).

## The script

Shared syntax (see the site's [Reference](../reference/index.html#postfix)): words read left to right, `( … )` and `\ …` are comments, `[ … ]` is a quotation run later, `: name … ;` defines a word, which may call itself.

Two things differ from the other explorations:

- **Variables.** `>x` pops the top of the stack into variable `x`; afterwards the bare word `x` pushes its value. Variables are global (recursive words should keep their state on the stack) and each costs one memory cell.
- **Unknown words are errors**, not symbols, so a typo can't silently push a string.

### Words

| Word | Stack | Does |
|---|---|---|
| `n` | `( -- n )` | the input size |
| `tick` | `( -- )` | one step of work |
| `input` | `( -- arr )` | the input array (not counted as memory) |
| `array` | `( k -- arr )` | new array of k zeros: k steps, k cells |
| `copy` | `( arr -- arr2 )` | copy of an array: its length in steps and cells |
| `len` | `( arr -- k )` | length |
| `@` | `( arr i -- x )` | read item i (from 0) |
| `!` | `( x arr i -- )` | write item i |
| `xchg` | `( arr i j -- )` | swap items i and j |
| `vec` | `( -- v )` | growable array, room for 1 |
| `append` | `( v x -- v )` | add to the end; when full, copy into a buffer twice as big |
| `append-by-1` | `( v x -- v )` | the same, but the buffer grows by one cell |
| `times` | `( [q] k -- )` | run q k times |
| `for` | `( [q] k -- )` | run q for i = 0…k−1, pushing i first |
| `halving` | `( [q] k -- )` | run q for k, k/2, k/4, … 1, pushing that number first |
| `while` | `( [cond] [body] -- )` | run cond; while it leaves true, run body |
| `>` `<=` `>=` | `( x y -- flag )` | comparisons (`<` and `=` are core words) |
| `not` `and` `or` | | logic on flags (0 is false); `and`/`or` evaluate both sides |
| `min` `max` | `( x y -- m )` | |

Core words (`dup drop swap over rot nip + - * / mod = < if call .` …) are listed on the Reference page.

### Example: binary search

```
: bsearch ( arr x -- i )  >x >a
  0 >lo  a len >hi
  [ lo hi < ] [
    lo hi + 2 / >mid
    a mid @ x <  [ mid 1 + >lo ] [ mid >hi ] if
  ] while
  lo ;
input n bsearch
```

## Blocks

The Blocks tab shows programs built only from these blocks, and the script and blocks stay in sync. Any other script is edited in the Script tab, and Blocks offers to start over.

| Block | Script |
|---|---|
| work | `tick` |
| repeat COUNT times | `[ … ] COUNT times` |
| for i = 0 … COUNT − 1 | `[ >i … ] COUNT for` |
| halving i = COUNT ÷ 2 … 1 | `[ >i … ] COUNT halving` |
| allocate COUNT cells | `COUNT array drop` |

COUNT is `n`, `n 2 /`, `n n *`, 2, 3, 10, 100, or the variable of an enclosing for or halving loop. Loop variables are named i, j, k, … by depth.

Drag from the palette into the program, drag a block by its ⠿ handle to move it, drag it out of the program (or press ×) to remove it. Tapping a palette block adds it at the end. Dragging uses pointer events, so it works with touch.

## The lessons

Fifteen steps in three groups. Most start with a prediction; the measurements stay hidden until it is answered (there is a "show them anyway" link).

| # | Step | Goals |
|---|---|---|
| 1 | Counting steps | predict ×2 per doubling; build Θ(n²) |
| 2 | Loops inside loops | triangle loop is still Θ(n²); build Θ(n³); Θ(n²) from one loop |
| 3 | Constants fade | 100n against n²: where they cross, which to pick |
| 4 | What O(…) means | pick c and n₀ for 3n + 20 ∈ O(n) and n² + 10n ∈ O(n²) (checked to n = 100,000); O is an upper bound |
| 5 | Same answer, less work | sum 1…n in O(1) (answer checked for n ≤ 64) |
| 6 | Halving | predict log n; build Θ(n log n); build Θ(n) from halving (n + n/2 + … < 2n) |
| 7 | Searching | binary vs linear search; 20 looks for a million; when sorting first pays |
| 8 | Best, worst, average | find the input order for O(1) and for the worst case |
| 9 | Sorting | insertion sort vs merge sort, by input order and memory; the n log n lower bound |
| 10 | Measuring memory | copy vs no copy; memory ≤ time |
| 11 | Recursion remembers | recursion depth costs memory; rewrite in O(1) memory |
| 12 | Exponential blow-up | naive fib: ×1.6 per step, 380,000 years for n = 100, O(n) memory |
| 13 | Trading memory for time | table fib; then O(n) time and O(1) memory |
| 14 | Growing arrays | grow by 1 is Θ(n²); doubling is Θ(n) total, amortised O(1) |
| 15 | Playground | examples to load and change |

## Code

| File | Holds |
|---|---|
| `complexity/machine.js` | `CountingVM` (extends `Postfix.VM`: step charging, peak memory, call depth, variables), `VOCAB`, `makeInput`, `prepare`/`runOnce`/`run`, `measure`, `CLASSES`, `classify`, and the blocks: `COUNTS`, `blocksToScript`, `scriptToBlocks`, `tidyBlocks`. Global: `Complexity`. Also loads in Node after `shared/postfix.js`. |
| `complexity/lessons.js` | `PROGRAMS` (the example programs), `EXAMPLES`, `STEPS` (text, setup script, optional comparison program, input order, goals), `GROUPS`. Global: `ComplexityLessons`. |
| `complexity/ui.js` | The page: steps, goals (quiz, build, find, witness), block editor with drag and drop, script tab, results (verdicts, SVG chart with fitted curves, table, single run). Progress is saved in `localStorage` under `computer_science_explorations-complexity`. |

Goal types in `lessons.js`:

- `quiz`: `{ q, options: [{ t, ok, why }] }`. A step's `predict` names the quiz that must be answered before Results shows anything.
- `build`: `{ label, time, space, expect(n), shape(blocks, script), hint }`. Done when the measured classes equal `time`/`space` (class ids `1 log n nlogn n2 n3 exp`), the top of the stack equals `expect(n)` for every n ≤ 64, and `shape` holds.
- `find`: `{ label, test({ kind, time, space }) }`, for goals about the input order.
- `witness`: `{ label, f, g, fText, gText }`: the learner enters c and n₀.
