// The guided steps and the gate library for the logic gates exploration.
// Each step sets up a workspace (a script) and lists goals:
//   build  – wire a circuit whose table matches a target (impossible: true
//            means it can't be done; its questions explain why)
//   find   – change the gate set until test(ctx) is true
//   quiz   – one question; picking the right option may reveal traps
// Text is HTML. See docs/gates.md for how the pieces fit together.
(function (global) {
'use strict';

const LIBRARY = {
  2: [
    ['NOT', 'a not', 'Flips its input.'],
    ['AND', 'a b and', '1 only when both inputs are 1.'],
    ['OR', 'a b or', '1 when either input is 1.'],
    ['XOR', 'a b xor', '1 when the inputs differ.'],
    ['NAND', 'a b nand', 'NOT of AND.'],
    ['NOR', 'a b nor', 'NOT of OR.'],
    ['IMP', 'a b imp', 'Implies: 0 only for 1 → 0.'],
    ['XNOR', 'a b eq', '1 when the inputs are equal.'],
    ['MAJ', 'a b c maj', 'Majority of three.'],
    ['MUX', 'a b c mux', 'c if a is 1, else b.'],
    ['CNOT', 'a  a b xor', 'Reversible: flips b when a is 1.'],
    ['SWAP', 'b a', 'Reversible: swaps two wires.'],
    ['TOF', 'a b  a b and c xor', 'Toffoli, reversible: flips c when a and b are both 1.'],
    ['FRED', 'a  a b c mux  a c b mux', 'Fredkin, reversible: swaps b and c when a is 1.']
  ],
  3: [
    ['NEG', 'a neg', 'Swaps − and +; 0 stays.'],
    ['INC', 'a inc', 'Rotates up: − → 0 → + → −.'],
    ['DEC', 'a dec', 'Rotates down.'],
    ['MIN', 'a b min', 'The smaller of two (three-valued AND).'],
    ['MAX', 'a b max', 'The larger of two (three-valued OR).'],
    ['SUM', 'a b sum', 'Adds mod 3: + plus + is −.'],
    ['MUL', 'a b mul', 'Multiplies: signs multiply, 0 absorbs.'],
    ['CONS', 'a b cons', 'Consensus: the shared value, else 0.'],
    ['WEBB', 'a b max inc', 'Webb: MAX then rotate up.'],
    ['CSUM', 'a  a b sum', 'Reversible: adds a into b.'],
    ['CINC', 'a  a b b b inc mux', 'Reversible: rotates b up when a is +.'],
    ['TSWAP', 'b a', 'Reversible: swaps two wires.']
  ]
};

const t2 = (n, fn) => {  // target table for k=2 from a JS function of digits
  const rows = [];
  for (let r = 0; r < (1 << n); r++) { const d = []; for (let i = n - 1, x = r; i >= 0; i--, x >>= 1) d[i] = x & 1; const o = fn(...d); rows.push(Array.isArray(o) ? o : [o]); }
  return rows;
};
const t3 = (n, fn) => {
  const rows = [];
  for (let r = 0; r < Math.pow(3, n); r++) { const d = []; for (let i = n - 1, x = r; i >= 0; i--, x = Math.floor(x / 3)) d[i] = x % 3; const o = fn(...d); rows.push(Array.isArray(o) ? o : [o]); }
  return rows;
};
const T = (name, k, n, rows) => ({ name, k, n, m: rows[0].length, rows });

const NOT = T('NOT', 2, 1, t2(1, a => 1 - a));
const AND = T('AND', 2, 2, t2(2, (a, b) => a & b));
const OR = T('OR', 2, 2, t2(2, (a, b) => a | b));
const INC = T('INC', 3, 1, t3(1, a => (a + 1) % 3));
const DEC = T('DEC', 3, 1, t3(1, a => (a + 2) % 3));
const MAX = T('MAX', 3, 2, t3(2, Math.max));
const WEBB_TABLE = t3(2, (a, b) => (Math.max(a, b) + 1) % 3).map(r => '-0+'[r[0]]).join('');

const stuckIn = (ctx, id) => ctx.analysis.traps.find(t => t.trap.id === id).stuck;
const gateNamed = (ctx, name) => ctx.ws.gates.find(g => g.name === name);
const alone = (ctx, g) => Logic.analyse([g], g.k, {}).universal;

const STEPS = [
  // ------------------------------------------------------------ binary
  {
    id: 'b1', k: 2, short: 'One gate', title: 'Everything from one gate',
    text: [
      'A gate turns input values into an output value. All there is to know about it is its <b>truth table</b>: one row for every combination of inputs.',
      'A set of gates is <b>universal</b> if wiring copies of them together can give <em>any</em> truth table. You may split a wire to use it twice. For now you get nothing else: no fixed 0 or 1.',
      'You have one gate, <b>NAND</b>. In the <b>Circuit</b> tab, drag it onto the board, then drag from a dot on the right of something to a dot on the left of something else.'
    ],
    setup: 'binary\n"NAND" [ a b nand ] gate',
    goals: [
      { id: 'not', type: 'build', target: NOT, hint: 'Send the same input into both of NAND\'s inputs.' },
      { id: 'and', type: 'build', target: AND, hint: 'AND is NOT of NAND, and you just built NOT.' },
      { id: 'or', type: 'build', target: OR, hint: 'a OR b is (NOT a) NAND (NOT b).' }
    ],
    outro: 'Any table can be written with AND, OR and NOT: take one AND-term for each row that outputs 1 and OR them together. You built all three from NAND, so NAND alone is universal.'
  },
  {
    id: 'b2', k: 2, short: 'Stuck', title: 'Stuck without NOT',
    text: [
      'Now you have AND and OR, and no NAND. Try to build NOT.',
      'When you\'re convinced it can\'t be done, answer the questions: they find out what is stopping you.'
    ],
    setup: 'binary\n"AND" [ a b and ] gate\n"OR" [ a b or ] gate',
    goals: [
      { id: 'not', type: 'build', target: NOT, impossible: true, hint: 'Try a few circuits and watch the row where every input is 0.' },
      { id: 'q0', type: 'quiz', q: 'Feed every input a 0. What can an AND/OR circuit output?', options: [
        { t: 'Always 0', ok: true, why: 'AND(0,0) and OR(0,0) are both 0, so a 0 goes in at every gate and a 0 comes out, all the way through.' },
        { t: 'Always 1', why: 'Look at the first gate: AND(0,0) = 0 and OR(0,0) = 0.' },
        { t: 'It depends on the circuit', why: 'Every gate turns 0s into 0, so every wire carries 0.' }], reveal: ['T0'] },
      { id: 'q1', type: 'quiz', q: 'And with every input 1?', options: [
        { t: 'Always 1', ok: true, why: 'The same argument, with 1s.' },
        { t: 'It depends on the circuit', why: 'AND(1,1) = OR(1,1) = 1, so every wire carries 1.' }], reveal: ['T1'] },
      { id: 'q2', type: 'quiz', q: 'Change one input from 0 to 1. Can the output of an AND/OR circuit drop from 1 to 0?', options: [
        { t: 'Never', ok: true, why: 'Raising an input of AND or OR never lowers its output, and that carries through every wire.' },
        { t: 'Sometimes', why: 'Try it: raising an input of AND or OR can only raise its output or leave it alone.' }], reveal: ['M'] },
      { id: 'escape', type: 'find', label: 'Add one gate so the set breaks all three traps', hint: 'Use + Gate and watch the trap list. You need a gate that turns all 0s into something other than 0, all 1s into something other than 1, and isn\'t monotone.',
        test: ctx => !stuckIn(ctx, 'T0') && !stuckIn(ctx, 'T1') && !stuckIn(ctx, 'M') && gateNamed(ctx, 'AND') && gateNamed(ctx, 'OR') }
    ],
    outro: 'Each of those promises is a <b>trap</b>: every gate in the set keeps it, so every circuit made from them keeps it too. NOT breaks all three, so it was out of reach. To escape a trap you need a gate that breaks it.'
  },
  {
    id: 'b3', k: 2, short: 'Linear', title: 'A trap made of sums',
    text: [
      'Constants are on in this step: you may wire in a fixed 0 or 1 (the switch is next to your gates). A fixed 1 breaks "keeps 0" by itself, and a fixed 0 breaks "keeps 1".',
      'With XOR and NOT, try to build AND.'
    ],
    setup: 'binary\nconstants\n"XOR" [ a b xor ] gate\n"NOT" [ a not ] gate',
    goals: [
      { id: 'and', type: 'build', target: AND, impossible: true, hint: 'Flip input a and see whether the output flips, for each value of b.' },
      { id: 'q0', type: 'quiz', q: 'In an XOR/NOT circuit, flip input a. What happens to the output?', options: [
        { t: 'It always flips, or it never changes, whatever b is', ok: true, why: 'XOR is adding mod 2 and NOT adds 1. A circuit of them adds up some inputs and maybe a 1, so flipping a either always flips the sum or a isn\'t in it. AND flips only when b is 1.' },
        { t: 'Whether it flips can depend on b', why: 'XOR adds mod 2. However you wire it, the output is a sum of some inputs, so a\'s effect can\'t depend on b.' }], reveal: ['A'] },
      { id: 'escape', type: 'find', label: 'Add a gate that makes the set universal', hint: 'Any gate that isn\'t a sum mod 2 will do.', test: ctx => ctx.analysis.universal }
    ],
    outro: 'Gates built from XOR and NOT are <b>affine</b>: the output is a sum mod 2 of some inputs, maybe plus 1. Sums of sums are sums, so this is another trap.'
  },
  {
    id: 'b4', k: 2, short: 'Mirror', title: 'Mirror images',
    text: [
      'MAJ outputs whatever at least two of its three inputs agree on. With MAJ and NOT, and no constants, try to build AND.'
    ],
    setup: 'binary\n"MAJ" [ a b c maj ] gate\n"NOT" [ a not ] gate',
    goals: [
      { id: 'and', type: 'build', target: AND, impossible: true, hint: 'Compare rows 00 and 11, and rows 01 and 10.' },
      { id: 'q0', type: 'quiz', q: 'Flip all three inputs of MAJ. What happens to its output?', options: [
        { t: 'It flips too', ok: true, why: 'If most inputs were 1, now most are 0. NOT behaves the same way, so every circuit of them does: flip every input and the output flips. AND doesn\'t: AND(0,1) = AND(1,0) = 0.' },
        { t: 'It stays the same', why: 'Try MAJ(1,1,0) = 1 and MAJ(0,0,1) = 0.' }], reveal: ['D'] },
      { id: 'and2', type: 'build', target: AND, needConstants: true, label: 'Turn constants on, then build AND', hint: 'Fix one input of MAJ to 0.' }
    ],
    outro: 'A gate is <b>self-dual</b> when flipping every input flips the output. A fixed 0 isn\'t (flipped, it would have to be 1), which is why a constant gets you out.'
  },
  {
    id: 'b5', k: 2, short: 'Five traps', title: 'Post\'s five traps',
    text: [
      'You\'ve met all five: <b>keeps 0</b>, <b>keeps 1</b>, <b>monotone</b>, <b>self-dual</b> and <b>affine</b>. Emil Post proved in 1941 that there are no others: <b>a set of gates is universal exactly when, for each of the five traps, some gate in it breaks it.</b>',
      'Why they are traps: each is a promise about <em>columns</em> of values. Run a gate on a few rows at once, so each input is a column. If every input column keeps the promise and the output column does too, then wiring gates in a chain keeps it for ever.',
      'Edit gate G in the <b>Gate</b> tab: click an output to change it. The trap list updates as you go.'
    ],
    setup: 'binary\n"G" 2 "0000" table',
    reveal: ['T0', 'T1', 'M', 'D', 'A'],
    goals: [
      { id: 'one', type: 'find', label: 'Make G universal all by itself', hint: 'To break keeps 0, row 00 must give 1. To break keeps 1, row 11 must give 0. Two choices are left.', test: ctx => ctx.ws.gates.some(g => g.m === 1 && alone(ctx, g)) },
      { id: 'both', type: 'find', label: 'Find both 2-input gates that are universal alone', hint: 'You found one. Change the middle rows.', test: ctx => ctx.found('sheffer2', 2) },
      { id: 'q0', type: 'quiz', q: 'Of the 256 three-input gates, how many are universal alone?', options: [
        { t: '2', why: 'More than that. The Census button in the Gate tab counts them for a 3-input gate.' },
        { t: '56', ok: true, why: 'Right: 56 of 256. The Census button in the Gate tab recounts them by testing all five traps on every table.' },
        { t: '128', why: 'Fewer. A gate must output 1 on 000 and 0 on 111, which already rules out three quarters.' },
        { t: '254', why: 'Far fewer: every one has to output 1 on 000 and 0 on 111.' }] }
    ],
    outro: 'This is the whole story for two values. The same idea, traps you must break, works for any number of values, with more kinds of trap.'
  },
  {
    id: 'b6', k: 2, short: 'Reversible', title: 'Gates you can run backwards',
    text: [
      'A <b>reversible</b> gate has as many outputs as inputs, and no two rows give the same output, so the output always tells you the input. Nothing is erased. (Erasing a bit costs energy, which is why people care.)',
      'Reversible circuits may feed in constants and ignore spare outputs, so constants are on. That leaves two traps that matter: monotone and affine.',
      'Gate G has two inputs and two outputs. In the Gate tab, drag an output row onto another to swap them: that keeps G reversible.'
    ],
    setup: 'binary\nconstants\n"G" 2 "00 01 10 11" table\n"CNOT" [ a  a b xor ] gate',
    reveal: ['T0', 'T1', 'M', 'D', 'A'],
    goals: [
      { id: 'escape', type: 'find', impossible: true, label: 'Make G reversible and not affine', hint: 'Try several shuffles and watch the affine trap.', test: ctx => { const g = gateNamed(ctx, 'G'); return g && g.n === 2 && g.m === 2 && Logic.reversibleInfo(g).reversible && !Logic.reversibleInfo(g).affine; } },
      { id: 'q0', type: 'quiz', q: 'There are 24 reversible 2-wire gates (ways to shuffle 4 rows). How many of them are affine?', options: [
        { t: '6', why: 'More: 6 is just the invertible 2×2 matrices mod 2. Each can also add any of 4 constant pairs.' },
        { t: '12', why: 'Count again: 6 invertible 2×2 bit matrices times 4 constant shifts.' },
        { t: 'All 24', ok: true, why: 'An affine map on 2 bits is an invertible 2×2 matrix mod 2 (there are 6) plus a constant shift (4): 6 × 4 = 24, which is every shuffle. Two binary wires can never escape the affine trap reversibly.' }] }
    ],
    outro: 'So a reversible universal gate needs at least three binary wires.'
  },
  {
    id: 'b7', k: 2, short: 'Toffoli', title: 'Toffoli and Fredkin',
    text: [
      'Two classic 3-wire reversible gates. <b>TOF</b> (Toffoli) flips c when a and b are both 1. <b>FRED</b> (Fredkin) swaps b and c when a is 1.',
      'A gate with several outputs has several dots on its right; use whichever you need and leave the rest. In the script, TOF.3 means "TOF, keeping only its 3rd output".'
    ],
    setup: 'binary\nconstants\n"TOF" [ a b  a b and c xor ] gate\n"FRED" [ a  a b c mux  a c b mux ] gate',
    reveal: ['T0', 'T1', 'M', 'D', 'A'],
    goals: [
      { id: 'not', type: 'build', target: NOT, only: ['TOF'], label: 'Build NOT with TOF', hint: 'Fix a and b to 1.' },
      { id: 'and', type: 'build', target: AND, only: ['TOF'], label: 'Build AND with TOF', hint: 'Fix c to 0.' },
      { id: 'or', type: 'build', target: OR, only: ['FRED'], label: 'Build OR with FRED', hint: 'When a is 1 you want 1, otherwise b.' }
    ],
    outro: 'Fredkin is also <b>conservative</b>: it never changes how many 1s there are, like billiard balls that bounce but are never created or destroyed.'
  },
  {
    id: 'b8', k: 2, short: 'Your own', title: 'Design your own reversible gate',
    text: [
      'G is a 3-wire gate that does nothing yet. Shuffle its output rows (drag one onto another) to make your own reversible universal gate.',
      'The Gate tab tells you whether G is reversible, affine, conservative (keeps the number of 1s) and its own inverse.'
    ],
    setup: 'binary\nconstants\n"G" 3 "000 001 010 011 100 101 110 111" table',
    reveal: ['T0', 'T1', 'M', 'D', 'A'],
    goals: [
      { id: 'uni', type: 'find', label: 'Make G reversible and universal, and not Toffoli', test: ctx => revG(ctx, i => i.universal) },
      { id: 'cons', type: 'find', label: '… and conservative', hint: 'Only shuffle rows with the same number of 1s.', test: ctx => revG(ctx, i => i.universal && i.conservative) },
      { id: 'self', type: 'find', label: '… and its own inverse', hint: 'Swap rows in pairs: if row x goes to y, row y must go to x.', test: ctx => revG(ctx, i => i.universal && i.selfInverse) },
      { id: 'q0', type: 'quiz', q: 'Of all 40,320 reversible 3-wire gates, how many are universal with constants?', options: [
        { t: '1,344', why: 'That\'s how many are affine (8 shifts × 168 invertible 3×3 bit matrices): those are the stuck ones.' },
        { t: '20,160', why: 'More. Use Census in the Gate tab.' },
        { t: '38,976', ok: true, why: 'Every one that isn\'t affine: 40,320 − 1,344. With constants free, being not affine is enough. (Census in the Gate tab counts them.)' },
        { t: 'All 40,320', why: 'The affine ones (like CNOT on two of the wires) are stuck.' }] }
    ]
  },
  {
    id: 'b9', k: 2, short: 'Playground', title: 'Binary playground',
    text: ['Add any gates from the library or make your own, and test sets against Post\'s five traps.'],
    setup: 'binary\n"NAND" [ a b nand ] gate',
    reveal: ['T0', 'T1', 'M', 'D', 'A'],
    goals: []
  },
  // ------------------------------------------------------------ ternary
  {
    id: 't1', k: 3, short: 'Three values', title: 'Three values: −, 0, +',
    text: [
      '<b>Balanced ternary</b> has three values: − (minus one), 0 and +. MIN and MAX play the parts of AND and OR, and NEG (swap − and +) plays NOT.',
      'In binary, AND, OR and NOT were universal. Are MIN, MAX and NEG?'
    ],
    setup: 'ternary\n"MIN" [ a b min ] gate\n"MAX" [ a b max ] gate\n"NEG" [ a neg ] gate',
    goals: [
      { id: 'q0', type: 'quiz', q: 'Feed a MIN/MAX/NEG circuit only − and +. Can it ever output 0?', options: [
        { t: 'No', ok: true, why: 'MIN, MAX and NEG of − and + are − or +. 0 never appears.' },
        { t: 'Yes', why: 'Try each gate on − and +: you only get − and + back.' }], reveal: ['Kmp', 'K0'] },
      { id: 'peek', type: 'find', label: 'Turn constants on, then open the trap that still holds', hint: 'Click the unknown trap in the trap list to reveal it.', test: ctx => ctx.ws.constants && ctx.known('C0') },
      { id: 'escape', type: 'find', label: 'Add one gate that makes the set universal', hint: 'Something that turns − or + into 0, and puts − next to + in a way MIN and MAX can\'t. Try the library.', test: ctx => ctx.analysis.universal }
    ],
    outro: 'Three values have new kinds of trap. "Keeps − and + apart" says: if no input has − in one row where another row has +, then neither does the output. MIN, MAX and NEG all keep that promise.'
  },
  {
    id: 't2', k: 3, short: '18 traps', title: 'Eighteen traps',
    text: [
      'Jablonskij proved in 1958 that three values have exactly <b>18</b> traps, in seven families. As in binary: <b>a set is universal exactly when every trap is broken.</b>',
      'The binary families come back (keeping a value, an order, a shift, affine), each in more versions, plus three new kinds: <b>groupings</b> (treating two values alike), <b>keeping two values apart</b>, and <b>Słupecki</b>\'s trap of gates that depend on just one input or never output some value.',
      'Edit gate G in the Gate tab. Click an output to cycle it.'
    ],
    setup: 'ternary\n"G" 2 "---------" table',
    reveal: 'all',
    goals: [
      { id: 'one', type: 'find', label: 'Make G universal by itself, and not just WEBB', hint: 'Use Copy table from… to start G from MAX, then change one row at a time and watch the traps fall. Copying WEBB doesn\'t count.', test: ctx => ctx.ws.gates.some(g => g.m === 1 && alone(ctx, g) && Logic.tableText(g) !== WEBB_TABLE) },
      { id: 'q0', type: 'quiz', q: 'Of the 19,683 two-input ternary gates, how many are universal alone?', options: [
        { t: '2, like binary', why: 'Many more. The Census button in the Gate tab counts them.' },
        { t: '54', why: 'More. Census in the Gate tab counts them.' },
        { t: '3,774', ok: true, why: 'Right: 3,774, nearly one in five. In binary it was 2 out of 16.' },
        { t: 'Almost all', why: 'Fewer: any gate that keeps one value (all −s in gives −) is already stuck.' }] }
    ]
  },
  {
    id: 't3', k: 3, short: 'WEBB', title: 'Building with one ternary gate',
    text: [
      '<b>WEBB</b> takes the MAX of its inputs and rotates it up (− → 0 → + → −). It is universal alone.',
      'Build these from WEBB, without constants.'
    ],
    setup: 'ternary\n"WEBB" [ a b max inc ] gate',
    reveal: 'all',
    goals: [
      { id: 'inc', type: 'build', target: INC, hint: 'MAX of a value with itself is the value.' },
      { id: 'dec', type: 'build', target: DEC, hint: 'Rotating up twice is rotating down.' },
      { id: 'max', type: 'build', target: MAX, hint: 'Rotate WEBB\'s output up twice more.' }
    ]
  },
  {
    id: 't4', k: 3, short: 'Reversible', title: 'Two ternary wires are enough',
    text: [
      'Binary needed three wires for a reversible universal gate. With three values, two wires might do.',
      'Constants are on. <b>CSUM</b> adds a into b; it is reversible. G does nothing yet: drag its output rows onto each other to shuffle them.'
    ],
    setup: 'ternary\nconstants\n"CSUM" [ a  a b sum ] gate\n"G" 2 "-- -0 -+ 0- 00 0+ +- +0 ++" table',
    reveal: 'all',
    goals: [
      { id: 'q0', type: 'quiz', q: 'Is CSUM universal, with constants?', options: [
        { t: 'No', ok: true, why: 'Adding is affine, and affine stays affine. Look at the trap list.' },
        { t: 'Yes', why: 'Look at the trap list: it is stuck in the affine trap.' }] },
      { id: 'uni', type: 'find', label: 'Make G reversible and universal', hint: 'Swap just two rows and watch the traps.', test: ctx => { const g = gateNamed(ctx, 'G'); if (!g || g.n !== 2 || g.m !== 2) return false; const i = Logic.reversibleInfo(g); return i.reversible && i.universal; } },
      { id: 'q1', type: 'quiz', q: 'Of the 362,880 reversible 2-wire ternary gates, how many are affine?', options: [
        { t: '24', why: 'More: 24 was the binary count.' },
        { t: '432', ok: true, why: '9 shifts × 48 invertible 2×2 matrices mod 3. With two bits, the affine maps were every one of the 24 shuffles; with two trits they are a tiny fraction of 9! = 362,880. Census in the Gate tab finds 361,896 universal with constants.' },
        { t: '181,440', why: 'Far fewer. An affine map is a 2×2 matrix mod 3 plus a shift.' }] }
    ],
    outro: 'The library\'s <b>CINC</b> rotates b up when a is +. It is the ternary cousin of CNOT, but "is a equal to +?" isn\'t a sum mod 3, so it is not affine, and it is universal.'
  },
  {
    id: 't5', k: 3, short: 'Playground', title: 'Ternary playground',
    text: ['Add any gates from the library or make your own, and test sets against all eighteen traps.'],
    setup: 'ternary\n"WEBB" [ a b max inc ] gate',
    reveal: 'all',
    goals: []
  }
];

function revG(ctx, pred) {
  const g = gateNamed(ctx, 'G');
  if (!g || g.n !== 3 || g.m !== 3) return false;
  const i = Logic.reversibleInfo(g);
  if (!i.reversible || !pred(i)) return false;
  const tof = Logic.makeGate('TOF', 2, 3, 3, t2(3, (a, b, c) => [a, b, c ^ (a & b)]));
  return !Logic.sameTable(tof, g);
}

global.GateLessons = { LIBRARY, STEPS };
})(typeof window !== 'undefined' ? window : globalThis);
