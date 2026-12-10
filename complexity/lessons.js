// The guided steps and the example programs for the time and space
// complexity exploration. Each step has a starting script, optionally a
// second program to compare against (drawn in orange), and goals:
//   quiz    – one question; the first quiz named in predict hides the
//             measurements until it is answered
//   build   – change the program until its measured growth matches
//             time / space (class ids from machine.js), its answer matches
//             expect(n) for n ≤ 64, and shape(blocks, script) holds
//   find    – change the workspace (usually the input order) until test(ctx)
//   witness – pick c and n₀ that prove f(n) ≤ c·g(n) for all n ≥ n₀
// Text is HTML. See docs/complexity.md for how the pieces fit together.
(function (global) {
'use strict';

const PROGRAMS = {
  linear: '[ tick ] n times',
  triangle: '[ >i\n  [ tick ] i times\n] n for',
  hundredN: '[\n  [ tick ] 100 times\n] n times',
  square: '[\n  [ tick ] n times\n] n times',
  halving: '[ >i tick ] n halving',
  sumLoop: '( add 1 + 2 + … + n: the counter i runs 0…n−1, so add i+1 )\n0 [ 1 + + ] n for',
  linearSearch: `( linear search: look at every item until we find n )
: find ( arr x -- i )  >x >a
  0 >i
  [ i a len <  [ a i @ x = not ] [ 0 ] if ]
  [ i 1 + >i ] while
  i ;
input n find`,
  binarySearch: `( binary search: input must be sorted )
: bsearch ( arr x -- i )  >x >a
  0 >lo  a len >hi
  [ lo hi < ] [
    lo hi + 2 / >mid
    a mid @ x <  [ mid 1 + >lo ] [ mid >hi ] if
  ] while
  lo ;
input n bsearch`,
  insertionSort: `( insertion sort: slide each item left until it fits )
: isort ( arr -- arr )  >a
  [ >i
    [ i 0 >  [ a i 1 - @  a i @ > ] [ 0 ] if ]
    [ a i 1 - i xchg  i 1 - >i ] while
  ] a len for
  a ;
input isort`,
  mergeSort: `( merge sort, bottom up: merge runs of 1, 2, 4, … through array b )
: merge ( lo mid hi -- )  >hi >mid >lo
  lo >i  mid >j  lo >k
  [ k hi < ] [
    i mid <  [ j hi <  [ a i @  a j @ <= ] [ 1 ] if ] [ 0 ] if
    [ a i @ b k !  i 1 + >i ] [ a j @ b k !  j 1 + >j ] if
    k 1 + >k
  ] while
  [ lo + >k  b k @ a k ! ] hi lo - for ;
: msort ( arr -- arr )  >a
  a len array >b
  1 >w
  [ w a len < ] [
    0 >s
    [ s a len < ] [
      s  s w + a len min  s w 2 * + a len min  merge
      s w 2 * + >s
    ] while
    w 2 * >w
  ] while
  a ;
input msort`,
  sumCopy: `( add up the input, after copying it )
input copy >a
0 [ a swap @ + ] a len for`,
  recursiveSum: `( sum k = k + sum of k − 1, and sum 0 = 0 )
: sum ( k -- s )  dup 0 >  [ dup 1 - sum + ] [ ] if ;
n sum`,
  fib: `( fib k = fib of k − 1 plus fib of k − 2; fib 0 = 0, fib 1 = 1 )
: fib ( k -- f )  dup 2 <  [ ] [ dup 1 - fib  swap 2 - fib  + ] if ;
n fib`,
  fibTable: `( fill a table t with fib 0 … fib n, each computed once )
n 1 + array >t
1 t 1 !
[ 2 + >i  t i 1 - @  t i 2 - @ +  t i ! ] n 1 - for
t n @`,
  appendBy1: `( append 0, 1, … n−1 to a growable array, growing by 1 cell )
vec [ append-by-1 ] n for
len`,
  subsets: `( count the subsets of n things by trying both choices for each )
: subsets ( k -- c )  dup 0 >  [ 1 - dup subsets swap subsets + ] [ drop 1 ] if ;
n subsets`
};

const EXAMPLES = [
  ['One loop', PROGRAMS.linear], ['Triangle loop', PROGRAMS.triangle], ['Square loop', PROGRAMS.square],
  ['Halving', PROGRAMS.halving], ['Sum by loop', PROGRAMS.sumLoop], ['Sum by formula', 'n n 1 + * 2 /'],
  ['Linear search', PROGRAMS.linearSearch], ['Binary search', PROGRAMS.binarySearch],
  ['Insertion sort', PROGRAMS.insertionSort], ['Merge sort', PROGRAMS.mergeSort],
  ['Sum of a copy', PROGRAMS.sumCopy], ['Recursive sum', PROGRAMS.recursiveSum],
  ['Fibonacci, naive', PROGRAMS.fib], ['Fibonacci, table', PROGRAMS.fibTable],
  ['Fibonacci, two variables', '0 >a 1 >b\n[ a b + >c  b >a  c >b ] n 1 - times\nb'],
  ['Growing array (by 1)', PROGRAMS.appendBy1], ['Growing array (doubling)', 'vec [ append ] n for\nlen'],
  ['Count subsets', PROGRAMS.subsets]
];

const CLASS_OPTS = (right, whys) => [
  ['O(1)', '1'], ['O(log n)', 'log'], ['O(n)', 'n'], ['O(n log n)', 'nlogn'], ['O(n²)', 'n2']
].map(([t, id]) => ({ t, ok: id === right, why: whys[id] || (id === right ? '' : 'Run it and look at the × column under Results.') }));

const sumTo = n => n * (n + 1) / 2;
const FIB = [0, 1]; for (let i = 2; i <= 80; i++) FIB[i] = FIB[i - 1] + FIB[i - 2];
const countLoops = (blocks, depth) => { let m = 0; for (const b of blocks || []) if (b.t === 'loop') m = Math.max(m, depth + 1, countLoops(b.body, depth + 1)); return m; };

const STEPS = [
  // ------------------------------------------------------------ time
  {
    id: 'count', group: 'time', short: 'Counting steps', title: 'Counting steps',
    text: [
      'How long does a program take? Seconds depend on the computer, so we count <b>steps</b> instead. Here every word, number and <code>[ … ]</code> the machine runs is one step, and each pass of a loop costs one more.',
      'The program on the right repeats one step of work (<code>tick</code>) <b>n</b> times, where n is the size of the input. Complexity asks how the count <em>grows</em> as n grows, so Results runs it for n = 1, 2, 4, … 1024.'
    ],
    setup: PROGRAMS.linear, predict: 'q1', tab: 'blocks',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict first: when n doubles, what happens to the number of steps?', options: [
        { t: 'Stays about the same', why: 'Every extra item means another pass through the loop. Look at the × column.' },
        { t: 'Grows by a few steps', why: 'That is what happens with halving, later on. Here every item costs a pass.' },
        { t: 'About doubles', ok: true, why: 'Each item adds the same amount of work, so twice the items is twice the work. This is <b>linear</b> growth, written <b>O(n)</b>. The × column under Results shows the ratio for each doubling.' },
        { t: 'About ×4', why: 'That would need work for every <em>pair</em> of items. Look at the × column.' }] },
      { id: 'b1', type: 'build', label: 'Change the program so its work grows like n² (×4 when n doubles)', time: 'n2',
        hint: 'Drag a <b>repeat</b> block into the repeat block, and move the work inside it. In the script: <code>[ [ tick ] n times ] n times</code>.' }
    ],
    outro: 'A loop inside a loop multiplies: n passes, each doing n steps. The <b>shape</b> of the loops decides the growth.'
  },
  {
    id: 'nest', group: 'time', short: 'Nesting', title: 'Loops inside loops',
    text: [
      'A <b>for</b> loop hands its body a counter: i = 0, 1, …, n−1. Here the inner loop runs only i times, so the total work is 0 + 1 + … + (n−1) = n(n−1)/2: about half of a full n × n square.'
    ],
    setup: PROGRAMS.triangle, predict: 'q1', tab: 'blocks',
    goals: [
      { id: 'q1', type: 'quiz', q: 'It does half the work of an n × n loop. What is its growth class?', options: [
        { t: 'O(n)', why: 'The inner loop grows with i, and i grows up to n. Look at the × column.' },
        { t: 'O(n²)', ok: true, why: 'Half of n² still grows ×4 when n doubles. Growth classes ignore constant factors, so n²/2, 3n² and n² + 5n are all O(n²).' },
        { t: 'O(n²/2), a class of its own', why: 'Look at the × column: still ×4 per doubling. A constant factor like ½ never changes the class.' }] },
      { id: 'b1', type: 'build', label: 'Build work that grows like n³', time: 'n3', hint: 'Three loops, each inside the one before.' },
      { id: 'b2', type: 'build', label: 'Make it O(n²) with no loop inside another loop', time: 'n2',
        shape: blocks => blocks && countLoops(blocks, 0) === 1,
        hint: 'A single loop can run more than n times: set its count to <b>n × n</b>.' }
    ],
    outro: 'Nesting is not the point. What counts is how many times the work runs, however the loops are written.'
  },
  {
    id: 'const', group: 'time', short: 'Constants', title: 'Constants fade',
    text: [
      'Your program (blue) does 100 steps of work per item: O(n) with a big constant. The orange one is a plain n × n loop: O(n²) with a small constant.',
      'For small n the orange program is cheaper. Turn on <b>log scale</b> under Results to see both lines clearly.'
    ],
    setup: PROGRAMS.hundredN, compare: { label: 'n × n loop', script: PROGRAMS.square }, tab: 'blocks',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Roughly where does the n × n program start costing more?', options: [
        { t: 'n ≈ 10', why: 'At n = 10 the square loop does about 100 steps of work and yours about 1,000.' },
        { t: 'n ≈ 100', ok: true, why: 'n² passes 100·n at n = 100. After that the gap only widens: at n = 1,000 the square loop is 10 times worse, at a million, 10,000 times.' },
        { t: 'n ≈ 1,000', why: 'Find where the two lines cross on the chart.' },
        { t: 'Never', why: 'Find where the two lines cross on the chart.' }] },
      { id: 'q2', type: 'quiz', q: 'Which would you pick for inputs of a million items?', options: [
        { t: 'Yours, O(n)', ok: true, why: 'For large inputs the growth class wins over any constant. That is why complexity drops constants: they matter for small inputs and fine tuning, not for how a program scales.' },
        { t: 'The n × n loop', why: 'At n = 1,000,000 it does 10¹² steps of work; yours does 10⁸.' }] }
    ]
  },
  {
    id: 'bigo', group: 'time', short: 'O, Ω, Θ', title: 'What O(…) means',
    text: [
      '<b>f(n) is O(g(n))</b> means: there is a constant c and a size n₀ so that f(n) ≤ c · g(n) for every n ≥ n₀. The constant soaks up how much each step costs; n₀ lets small inputs misbehave.',
      '<b>Ω</b> is the same with ≥ (a lower bound), and <b>Θ</b> means both at once: a tight bound. The verdicts under Results are Θ: how fast the measured cost really grows.'
    ],
    setup: PROGRAMS.linear, tab: 'blocks',
    goals: [
      { id: 'w1', type: 'witness', label: 'Show that 3n + 20 is O(n): pick c and n₀', f: n => 3 * n + 20, g: n => n, fText: '3n + 20', gText: 'n' },
      { id: 'w2', type: 'witness', label: 'Show that n² + 10n is O(n²)', f: n => n * n + 10 * n, g: n => n * n, fText: 'n² + 10n', gText: 'n²' },
      { id: 'q1', type: 'quiz', q: 'Is n² in O(n)?', options: [
        { t: 'Yes', why: 'Try it: whatever c you choose, n² is bigger than c · n as soon as n > c.' },
        { t: 'No', ok: true, why: 'Whatever c you choose, n² > c · n once n > c. No constant keeps up with a faster class.' }] },
      { id: 'q2', type: 'quiz', q: 'Is n in O(n²)?', options: [
        { t: 'Yes', ok: true, why: 'O is only an upper bound, so this is true but loose, like saying "it takes less than a year". That is why the tight Θ is more useful when you can get it.' },
        { t: 'No', why: 'O is only an upper bound: n ≤ 1 · n² for every n ≥ 1.' }] }
    ]
  },
  {
    id: 'formula', group: 'time', short: 'Better ideas', title: 'Same answer, less work',
    text: [
      'This program adds 1 + 2 + … + n with a loop. The answer is left on the stack: see <b>Run once</b> under Results.'
    ],
    setup: PROGRAMS.sumLoop, predict: 'q1', tab: 'script',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict its time:', options: CLASS_OPTS('n', { n: 'One pass per number, so O(n).' }) },
      { id: 'b1', type: 'build', label: 'Get the same answer in O(1) time', time: '1', expect: sumTo,
        hint: 'Pair 1 with n, 2 with n−1, …: each pair adds to n+1, and there are n/2 pairs. So the sum is n(n+1)/2, which is <code>n n 1 + * 2 /</code>.' }
    ],
    outro: 'The biggest speed-ups usually come from a better idea, not a faster loop.'
  },
  {
    id: 'halve', group: 'time', short: 'Halving', title: 'Halving',
    text: [
      '<b>halving</b> runs its body for i = n, n/2, n/4, …, 1. How many passes is that? It is how many times you can halve n before reaching 1: about <b>log₂ n</b>.'
    ],
    setup: PROGRAMS.halving, predict: 'q1', tab: 'blocks',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict: when n doubles, what happens to the steps?', options: [
        { t: 'They double', why: 'Doubling n adds only one halving. Look at the steps column.' },
        { t: 'A few more steps: one extra pass', ok: true, why: 'Doubling n adds just one halving. That is <b>logarithmic</b> growth, O(log n): a million items needs only 20 passes, a billion 30.' },
        { t: 'No change at all', why: 'Look again: each doubling adds one pass.' }] },
      { id: 'b1', type: 'build', label: 'Build O(n log n)', time: 'nlogn', hint: 'Put a halving loop inside a repeat-n loop, or the other way round.' },
      { id: 'b2', type: 'build', label: 'Make it O(n) with a halving loop whose inner loop repeats i times', time: 'n',
        shape: blocks => !!blocks && (function has(list) { return list.some(b => b.t === 'loop' && ((b.mode === 'halving' && b.body.some(c => c.t === 'loop' && c.count === b.v)) || has(b.body))); })(blocks),
        hint: 'Inside the halving loop, add a repeat block and set its count to <b>i</b>. The work is n + n/2 + n/4 + … which adds up to less than 2n.' }
    ],
    outro: 'n + n/2 + n/4 + … < 2n: a shrinking series adds up to a constant times its first term. Remember it, it explains merge sort and growing arrays later.'
  },
  {
    id: 'search', group: 'time', short: 'Searching', title: 'Searching',
    text: [
      'Two ways to find the number n in a sorted input. <b>Linear search</b> (orange) looks at each item in turn. <b>Binary search</b> (yours) looks at the middle, throws away the half that can\'t hold n, and repeats.'
    ],
    setup: PROGRAMS.binarySearch, compare: { label: 'linear search', script: PROGRAMS.linearSearch }, kind: 'sorted', lockKind: true, predict: 'q1', tab: 'script',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict binary search\'s time:', options: CLASS_OPTS('log', { log: 'Each look halves what is left, just like the halving loop: O(log n).' }) },
      { id: 'q2', type: 'quiz', q: 'About how many looks does binary search need for 1,000,000 sorted items?', options: [
        { t: 'About 20', ok: true, why: '2²⁰ ≈ 1,000,000, so 20 halvings get down to one item. Linear search would need up to a million looks.' },
        { t: 'About 1,000', why: 'That would be √n. Count halvings: 1,000,000 → 500,000 → … → 1.' },
        { t: 'About 500,000', why: 'That is linear search on average.' }] },
      { id: 'q3', type: 'quiz', q: 'Sorting first costs O(n log n). When is sorting and then binary searching worth it?', options: [
        { t: 'Always', why: 'For a single search, O(n log n) + O(log n) loses to O(n).' },
        { t: 'When you search the same data many times', ok: true, why: 'Pay O(n log n) once and every later search is O(log n). For one search, linear O(n) wins. Complexity is about the whole job, not one function.' },
        { t: 'Never', why: 'With k searches, linear costs O(k·n); sort-then-search costs O(n log n + k log n).' }] }
    ]
  },
  {
    id: 'cases', group: 'time', short: 'Best and worst', title: 'Best, worst and average case',
    text: [
      'The same program can take very different times on inputs of the same size. This is linear search for n again. Try the orders in the <b>Input</b> menu under Results.',
      'Unless someone says otherwise, complexity means the <b>worst case</b>: a guarantee for every input of size n.'
    ],
    setup: PROGRAMS.linearSearch, kind: 'random', tab: 'script',
    goals: [
      { id: 'f1', type: 'find', label: 'Find the input order that makes linear search O(1)', test: c => c.time === '1', hint: 'Where is n in each order? In the reversed order it comes first.' },
      { id: 'f2', type: 'find', label: 'Find the order that gives the worst case, O(n)', test: c => c.time === 'n' && c.kind === 'sorted' },
      { id: 'q1', type: 'quiz', q: 'In a shuffled input n is equally likely to be anywhere. On average, how many items does linear search look at?', options: [
        { t: 'About 1', why: 'Only if it is usually first.' },
        { t: 'About n/2', ok: true, why: 'On average it is halfway along, so n/2 looks: still O(n). (The shuffled line jumps about because each n gets one shuffle.) Average and worst case often share a class, but not always: quicksort is n log n on average and n² at worst.' },
        { t: 'About log n', why: 'Linear search can\'t skip anything: it has no idea where n is.' }] }
    ]
  },
  {
    id: 'sort', group: 'time', short: 'Sorting', title: 'Sorting: n² or n log n',
    text: [
      '<b>Insertion sort</b> (yours) takes the items one at a time and slides each one left until it fits. <b>Merge sort</b> (orange) merges sorted runs of length 1, 2, 4, … through a second array.',
      'Try the orders in the <b>Input</b> menu, and switch the chart between time and memory.'
    ],
    setup: PROGRAMS.insertionSort, compare: { label: 'merge sort', script: PROGRAMS.mergeSort }, kind: 'random', tab: 'script',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Insertion sort on reversed input:', options: CLASS_OPTS('n2', { n2: 'Every item slides all the way to the front: 1 + 2 + … + (n−1), the triangle again.' }) },
      { id: 'f1', type: 'find', label: 'Find an input order where insertion sort grows slower than merge sort', test: c => c.kind === 'sorted' && c.time === 'n',
        hint: 'What if nothing needs to slide?' },
      { id: 'q2', type: 'quiz', q: 'How much extra memory does merge sort use?', options: CLASS_OPTS('n', { n: 'Its second array b holds n items. Insertion sort works in place: O(1) extra.' }) },
      { id: 'q3', type: 'quiz', q: 'Could a cleverer sort that only compares items beat n log n in the worst case?', options: [
        { t: 'Yes, nobody has found it yet', why: 'This one is proved impossible. Think about how many orderings the comparisons must tell apart.' },
        { t: 'No', ok: true, why: 'Each comparison has two outcomes, so k comparisons can tell apart at most 2ᵏ orderings. There are n! orderings, so the worst case needs log₂(n!) ≈ n log₂ n − 1.44 n comparisons. Sorts that look at the values themselves, like counting sort for small whole numbers, can do better.' }] }
    ]
  },
  // ------------------------------------------------------------ memory
  {
    id: 'memory', group: 'space', short: 'Memory', title: 'Measuring memory',
    text: [
      'Memory is counted in <b>cells</b>: each item on the stack, each unfinished call, each variable and each array cell is one. Results shows the <b>peak</b>. The input itself is not counted: this is the <em>extra</em> memory a program needs.',
      'This program copies the input, then adds it up.'
    ],
    setup: PROGRAMS.sumCopy, predict: 'q1', tab: 'script', chart: 'space',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict its memory:', options: CLASS_OPTS('n', { n: 'The copy holds all n items: O(n) memory, while the sum itself only needs one cell.' }) },
      { id: 'b1', type: 'build', label: 'Get the same total with O(1) memory', space: '1', expect: sumTo, hint: 'The copy isn\'t needed: read the input directly.' },
      { id: 'q2', type: 'quiz', q: 'Can a program here use more memory than time?', options: [
        { t: 'Yes', why: 'Every cell has to be made, and making a cell takes a step.' },
        { t: 'No', ok: true, why: 'Each cell costs at least one step to create, so memory ≤ time (plus a constant). The other way round is not true: O(n²) time can run in O(1) memory.' }] }
    ]
  },
  {
    id: 'recursion', group: 'space', short: 'Recursion', title: 'Recursion remembers',
    text: [
      'A word that calls itself has to remember every unfinished call, and whatever each one left on the stack. <code>sum k</code> leaves n calls waiting at once before the first one returns.'
    ],
    setup: PROGRAMS.recursiveSum, predict: 'q1', tab: 'script', chart: 'space',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict its memory:', options: CLASS_OPTS('n', { n: 'n calls are waiting at the deepest point, each with a number on the stack: O(n).' }) },
      { id: 'b1', type: 'build', label: 'Compute the same sum with O(1) memory', space: '1', expect: sumTo, hint: 'A loop keeps one running total: <code>0 [ 1 + + ] n for</code>. (Or use the formula.)' },
      { id: 'q2', type: 'quiz', q: 'A recursive binary search calls itself on half the range. How much memory does its recursion need?', options: CLASS_OPTS('log', { log: 'Each call halves the range, so the calls are only log₂ n deep.' }) }
    ]
  },
  {
    id: 'explode', group: 'space', short: 'Exponential', title: 'Exponential blow-up',
    text: [
      '<code>fib k = fib (k−1) + fib (k−2)</code> looks innocent, but every call makes two more calls, and most of them repeat work already done elsewhere.'
    ],
    setup: PROGRAMS.fib, predict: 'q1', tab: 'script',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict: when n goes up by just one, the steps…', options: [
        { t: 'Go up by a constant', why: 'Look at the last rows of the table.' },
        { t: 'Go up by a factor (n+1)/n', why: 'That is polynomial growth. Look at the last rows of the table.' },
        { t: 'Multiply by about 1.6, every time', ok: true, why: 'The calls form a tree that grows by the golden ratio φ ≈ 1.618 per level: <b>exponential</b>, O(φⁿ). The measurements stop early because the step budget runs out by n ≈ 25.' },
        { t: 'Double', why: 'Close: the tree is lopsided (fib (k−2) is smaller), so it grows by about 1.6.' }] },
      { id: 'q2', type: 'quiz', q: 'At a billion steps a second, about how long would n = 100 take?', options: [
        { t: 'About a minute', why: 'fib 100 is about 3.5 × 10²⁰, and this program takes about 34 steps per unit of the answer.' },
        { t: 'About a year', why: 'fib 100 is about 3.5 × 10²⁰, and this program takes about 34 steps per unit of the answer.' },
        { t: 'Hundreds of thousands of years', ok: true, why: 'About 1.2 × 10²² steps: roughly 380,000 years. Each extra 1 on n multiplies that by 1.6. Exponential algorithms are only usable for tiny inputs.' }] },
      { id: 'q3', type: 'quiz', q: 'And its memory?', options: CLASS_OPTS('n', { n: 'Only one path down the call tree is unfinished at a time, so memory is its depth: exponential time, yet O(n) memory.' }) }
    ]
  },
  {
    id: 'memo', group: 'space', short: 'Memory for time', title: 'Trading memory for time',
    text: [
      'Naive fib computes the same values again and again. Store each value in a table the first time and every value is computed only once.'
    ],
    setup: PROGRAMS.fibTable, tab: 'script',
    goals: [
      { id: 'q1', type: 'quiz', q: 'This takes O(n) time, down from φⁿ. What does it pay in memory?', options: CLASS_OPTS('n', { n: 'The table t has n+1 cells: O(n) memory buys an exponential speed-up.' }) },
      { id: 'b1', type: 'build', label: 'Compute fib n in O(n) time and O(1) memory', time: 'n', space: '1', expect: n => FIB[n],
        hint: 'Each value only needs the two before it. Keep them in two variables: <code>0 >a 1 >b</code>, then repeat n−1 times: new a is b, new b is a + b.' }
    ],
    outro: 'The table traded memory for time. Noticing that only the last two values are ever read traded it back.'
  },
  // ------------------------------------------------------------ more
  {
    id: 'amortized', group: 'more', short: 'Growing arrays', title: 'Growing arrays and amortised cost',
    text: [
      '<code>vec</code> makes an array that grows as you append to it. When it is full, it must copy everything into a bigger buffer. <code>append-by-1</code> grows the buffer by one cell each time it is full.'
    ],
    setup: PROGRAMS.appendBy1, predict: 'q1', tab: 'script',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict the time for n appends:', options: CLASS_OPTS('n2', { n2: 'Every append copies everything so far: 1 + 2 + … + n, the triangle again.' }) },
      { id: 'b1', type: 'build', label: 'Make n appends cost O(n) in total', time: 'n', expect: n => n,
        hint: 'Use <code>append</code>, which doubles the buffer when it is full.' },
      { id: 'q2', type: 'quiz', q: 'With doubling, a single append can still copy n items. Why is the total only O(n)?', options: [
        { t: 'Copies are free', why: 'Each copied item costs a step here.' },
        { t: 'Big copies are rare: 1 + 2 + 4 + … + n < 2n', ok: true, why: 'Copies happen at sizes 1, 2, 4, 8, …, and that shrinking-backwards series adds to less than 2n. Spread over n appends, each costs O(1) on average: <b>amortised</b> O(1). (Not average over random inputs: a guarantee for every sequence of appends.)' },
        { t: 'Doubling never copies', why: 'It copies when it is full, just less often.' }] }
    ]
  },
  {
    id: 'play', group: 'more', short: 'Playground', title: 'Playground',
    text: [
      'Build or write anything and measure it. Pick an example to start from, or check the word list under Script. Your program is saved in this browser.'
    ],
    setup: PROGRAMS.linear, tab: 'blocks', playground: true, goals: []
  }
];

const GROUPS = [['time', 'Time'], ['space', 'Memory'], ['more', 'More']];

global.ComplexityLessons = { STEPS, GROUPS, EXAMPLES, PROGRAMS, FIB, sumTo };
})(typeof window !== 'undefined' ? window : globalThis);
