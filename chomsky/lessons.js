// The guided path through the Chomsky hierarchy. Each lesson opens a setup,
// explains one idea, and ends with something to do: predict what a machine
// will do, answer a question, or build something that is checked against
// every string up to a length.
(function (CH) {
'use strict';
const count = (w, c) => [...w].filter(x => x === c).length;
const isPal = w => w === [...w].reverse().join('');
const balanced = w => { let d = 0; for (const c of w) { d += c === '(' ? 1 : -1; if (d < 0) return false; } return d === 0; };
const anbn = (w, k) => { const m = /^(a*)(b*)$/.exec(w); return !!m && m[2].length === k * m[1].length; };

CH.lessons = [
  // ---------------- Type 3 ----------------
  {
    id: 'dfa', level: 3, tab: 'automata', example: 'fa-even-a',
    title: 'A machine whose only memory is its state',
    text: [
      'A <b>deterministic finite automaton</b> (DFA) reads its input one symbol at a time. From its current state it follows the one arrow labelled with that symbol. When the input runs out, it <b>accepts</b> if it is in an accepting state (drawn with a double ring).',
      'This one has two states. Ask yourself what each state “knows” about the input read so far.'
    ],
    quiz: { kind: 'predict', inputs: ['aab', 'abab', 'aaa', ''] },
    takeaway: 'A state is a summary of the past. Here the only thing remembered is whether the number of a’s so far is even or odd, and the machine can never remember more than its number of states allows.'
  },
  {
    id: 'dfa-build', level: 3, tab: 'automata', example: 'fa-even-a',
    title: 'Change what it accepts',
    text: [
      'Make this machine accept strings with an <b>odd</b> number of a’s instead.',
      'Select a state (tap it) to toggle <i>Accepting</i>, or drag the ◎ marker onto a state.'
    ],
    challenge: { kind: 'machine', family: 'fa', sigma: 'ab', maxLen: 7, pred: w => count(w, 'a') % 2 === 1, describe: 'an odd number of a’s' },
    hint: 'You do not need new states or arrows. Only the accepting state changes.',
    takeaway: 'Swapping accepting and non-accepting states of a complete DFA gives the complement language. That is why regular languages are closed under complement.'
  },
  {
    id: 'nfa-build', level: 3, tab: 'automata', script: 'fa kind\n"Ends in ab" name\nq0 120 160 at\nq0 start\n',
    title: 'Build one from scratch: ends in ab',
    text: [
      'Build an automaton over {a, b} that accepts exactly the strings ending in <code>ab</code>.',
      'Use <b>◯ State</b> to add states and <b>→ Edge</b> to drag arrows between them (tap a label to edit it; write <code>a, b</code> for both symbols). It may be <b>nondeterministic</b>: a state can have several arrows with the same label, and the machine accepts if <i>any</i> path ends in an accepting state.'
    ],
    challenge: { kind: 'machine', family: 'fa', sigma: 'ab', maxLen: 7, pred: w => w.endsWith('ab'), describe: 'strings ending in ab' },
    hint: 'Three states are enough with nondeterminism: loop on a and b at the start, then guess “this a is the second-last symbol”.',
    takeaway: 'Nondeterminism lets a machine guess. It never adds power to finite automata, but it can make them much smaller.'
  },
  {
    id: 'subset', level: 3, tab: 'automata', example: 'nfa-third',
    title: 'Guessing has a price: the subset construction',
    text: [
      'This NFA accepts strings whose third symbol from the end is 1. It has 4 states because it guesses where that 1 is.',
      'A DFA cannot guess, so it tracks <i>every</i> state the NFA could be in at once. Press <b>Determinize</b> below the canvas: each new state is a set of NFA states (shown under it). Then press <b>Minimize</b>.'
    ],
    quiz: { kind: 'choice', q: 'How many states does the smallest DFA for this language need?', options: ['4', '6', '8', '16'], answer: 2,
      explain: 'Eight: it must remember the last three symbols, and 2³ = 8 combinations are all different futures. In general, “n-th from the end” needs 2ⁿ DFA states but only n + 1 NFA states.' },
    takeaway: 'Every NFA has an equivalent DFA, but the DFA can be exponentially larger.'
  },
  {
    id: 'limit', level: 3, tab: 'hierarchy',
    title: 'What finite memory cannot do',
    text: [
      'Try to imagine a DFA for <code>aⁿbⁿ</code> (some a’s, then the same number of b’s). Suppose it has k states, and feed it <code>a</code>, <code>aa</code>, …, <code>aᵏ⁺¹</code>.',
      'There are k + 1 inputs and only k states, so two different inputs <code>aⁱ</code> and <code>aʲ</code> (i ≠ j) must land in the <b>same</b> state. From there the machine behaves identically, so it accepts <code>aⁱbⁱ</code> if and only if it accepts <code>aʲbⁱ</code>. One is in the language and one is not: contradiction.'
    ],
    quiz: { kind: 'choice', q: 'Which of these languages is regular?', options: ['aⁿbⁿ', 'strings with as many a’s as b’s', 'strings with an even number of a’s and an even number of b’s', 'palindromes'], answer: 2,
      explain: 'Two parities need only 2 × 2 = 4 states. The other three all need to count without a bound, which this pigeonhole argument (the idea behind the pumping lemma) rules out.' },
    takeaway: 'Regular languages are exactly those that need only a bounded amount of memory. To count without a bound we need more: a stack.'
  },
  // ---------------- Type 2 ----------------
  {
    id: 'cfg', level: 2, tab: 'grammars', example: 'g-anbn',
    title: 'Generating instead of accepting',
    text: [
      'A <b>grammar</b> builds strings instead of reading them. Start from <code>S</code> and repeatedly replace a nonterminal (capital letter) using a rule. When only terminals are left, you have a word of the language.',
      'In <b>Derive step by step</b>, apply <code>S → aSb</code> three times, then <code>S → ε</code>, to make <code>aaabbb</code>. Each <code>aSb</code> wraps a matching pair around the middle, which is exactly the counting a DFA could not do.'
    ],
    challenge: { kind: 'grammar', sigma: 'ab', maxLen: 9, pred: w => anbn(w, 2), describe: 'aⁿb²ⁿ: some a’s followed by twice as many b’s' },
    hint: 'Change one right side so every a comes with two b’s.',
    takeaway: 'Context-free grammars can nest: what is generated on the left of S is matched by what is generated on its right.'
  },
  {
    id: 'parens', level: 2, tab: 'grammars', script: '"Balanced parentheses" name\nS start\nS eps ->\n',
    title: 'Nesting: balanced parentheses',
    text: [
      'Write a grammar for balanced parentheses: <code>()</code>, <code>(())</code>, <code>()()</code>, <code>(()())</code>, and the empty string.',
      'Drag <code>(</code>, <code>)</code> and <code>S</code> from the palette into rules (type a character in the palette’s small box to add a new terminal), or edit the script.'
    ],
    challenge: { kind: 'grammar', sigma: '()', maxLen: 8, pred: balanced, describe: 'balanced parentheses' },
    hint: 'Two rules are enough: one wraps a balanced string in parentheses and follows it with another balanced string.',
    takeaway: 'This language (the Dyck language) is the skeleton of every nested syntax: brackets, blocks, tags, expressions.'
  },
  {
    id: 'pda', level: 2, tab: 'automata', example: 'pda-anbn',
    title: 'Adding a stack',
    text: [
      'A <b>pushdown automaton</b> is a finite automaton with a stack. An edge <code>a, A → AA</code> means: read <code>a</code>, pop <code>A</code>, push <code>AA</code> (top first). ε means “nothing”.',
      'Step through <code>aaabbb</code> and watch the stack in the Simulate panel: one A per a, one popped per b. Then change the machine so it accepts <code>aⁿb²ⁿ</code>.'
    ],
    challenge: { kind: 'machine', family: 'pda', sigma: 'ab', maxLen: 9, pred: w => anbn(w, 2), describe: 'aⁿb²ⁿ' },
    hint: 'Push two A’s for every a (edit the two edges that read a).',
    takeaway: 'A stack is unbounded memory, but you can only see its top. That is exactly enough for nesting and matching.'
  },
  {
    id: 'npda', level: 2, tab: 'automata', example: 'pda-pal',
    title: 'When guessing matters',
    text: [
      'This PDA accepts even-length palindromes. It pushes the first half, <b>guesses</b> the middle (the ε-move), then pops while matching. The badge says <b>NPDA</b>: deterministic PDAs cannot accept this language, because they cannot know where the middle is.',
      'Make it accept <b>all</b> palindromes over {a, b}, odd lengths too (like <code>aba</code>).'
    ],
    challenge: { kind: 'machine', family: 'pda', sigma: 'ab', maxLen: 7, pred: isPal, describe: 'palindromes of any length' },
    hint: 'For odd lengths the middle symbol is skipped: add edges from push to pop that read a (or b) and leave the stack alone (pop ε, push ε).',
    takeaway: 'For pushdown automata, nondeterminism adds real power: deterministic context-free languages (what LR parsers handle) are a proper subset.'
  },
  {
    id: 'ambig', level: 2, tab: 'grammars', example: 'g-ambig',
    title: 'One string, two meanings',
    text: [
      'In <b>Find a derivation</b>, search for <code>a+a*a</code>. This grammar gives two parse trees: one reads it as <code>a+(a*a)</code>, the other as <code>(a+a)*a</code>.',
      'Load the example <i>Context-free: unambiguous expressions</i> and search again: layering sums (E), products (T) and atoms (F) leaves only one tree.'
    ],
    quiz: { kind: 'choice', q: 'In the layered grammar E → E+T | T, T → T*F | F, why does * bind tighter than +?', options: ['Because * comes later in the alphabet', 'Because products are built below sums in the tree (T is inside E)', 'Because the parser reads right to left'], answer: 1,
      explain: 'Anything built by T sits deeper in the tree than the + that combines Ts, so it is grouped first.' },
    takeaway: 'Ambiguity belongs to a grammar, not (usually) to a language. Programming languages pick grammars whose trees mean what we want.'
  },
  // ---------------- Type 1 ----------------
  {
    id: 'csg', level: 1, tab: 'grammars', example: 'g-anbncn',
    title: 'Three counts: beyond context-free',
    text: [
      'A single stack can match two counts but not three: <code>aⁿbⁿcⁿ</code> is not context-free.',
      'This grammar gets around it with <b>context</b>: <code>CB → BC</code> swaps two symbols, and <code>bB → bb</code> only applies next to a b. Find a derivation of <code>aabbcc</code> and read the steps: the B’s and C’s are sorted into place before turning into terminals.'
    ],
    quiz: { kind: 'choice', q: 'No rule here makes the string shorter. Why does that matter?', options: ['It makes the grammar ambiguous', 'It means a derivation of w never gets longer than w, so membership can be decided by searching a finite space', 'It means the grammar is regular'], answer: 1,
      explain: 'Noncontracting grammars only ever produce sentential forms no longer than the target, so a machine with space proportional to the input can check membership. That machine is a linear bounded automaton.' },
    takeaway: 'Context-sensitive = noncontracting. Its machines are Turing machines that may only use the space the input occupies.'
  },
  {
    id: 'lba', level: 1, tab: 'automata', example: 'lba-anbncn',
    title: 'A Turing machine fenced in',
    text: [
      'A <b>linear bounded automaton</b> has a tape it can read <i>and write</i>, and a head that moves both ways, but only between the end markers <code>&lt;</code> and <code>&gt;</code>.',
      'Run <code>aabbcc</code> and watch the tape: each pass crosses off one a (X), one b (Y) and one c (Z). Then try <code>aabbc</code>.'
    ],
    quiz: { kind: 'predict', inputs: ['abc', 'aabbcc', 'aabcc', 'abcabc'] },
    takeaway: 'Rewriting the tape is what lets it keep three counts: the input itself becomes the memory.'
  },
  // ---------------- Type 0 ----------------
  {
    id: 'tm', level: 0, tab: 'automata', script: 'tm kind\n"a^n b^n" name\nq0 120 160 at\nacc 320 160 at\nq0 start\nacc accept\nq0 acc _ _ S edge\n"aabb" input\n',
    title: 'Turing machines',
    text: [
      'A <b>Turing machine</b> has an unbounded tape (blank cells are <code>_</code>). An edge <code>a → X, R</code> means: read a, write X, move right. It accepts as soon as it enters an accepting state.',
      'Build a Turing machine that accepts <code>aⁿbⁿ</code> (n ≥ 0). The machine shown accepts only the empty string so far.'
    ],
    challenge: { kind: 'machine', family: 'tm', sigma: 'ab', maxLen: 8, pred: w => anbn(w, 1), describe: 'aⁿbⁿ' },
    hint: 'Cross off the first a (write X), run right to the last b and blank it, come back to the left end, repeat. Accept when nothing is left. Look at the LBA for aⁿbⁿcⁿ for the same idea with three letters.',
    takeaway: 'A Turing machine is a finite control plus an unbounded read/write tape. Everything a computer can compute, it can compute.'
  },
  {
    id: 'halt', level: 0, tab: 'automata', example: 'tm-walk',
    title: 'The machine that never answers',
    text: [
      'Run this machine. It never stops: the tape keeps growing, so no configuration ever repeats and the simulator can only give up. (The example <i>TM: loops forever (caught)</i> repeats a configuration, so that loop is detected.)',
      'A recogniser for a type-0 language may run forever on strings outside the language.'
    ],
    quiz: { kind: 'choice', q: 'Could a cleverer simulator always tell whether a machine will halt?', options: ['Yes, with enough memory', 'Yes, by detecting repeated configurations', 'No: no program can decide this for every machine and input'], answer: 2,
      explain: 'Turing’s halting problem: if such a program H existed, build a machine that runs H on itself and does the opposite of what H predicts. It halts if and only if it doesn’t.' },
    takeaway: 'Recursively enumerable languages are those a machine can say “yes” to. Decidable ones also get a guaranteed “no”. The gap is the halting problem.'
  }
];
CH.lessonHelpers = { count, isPal, balanced, anbn };
})(window.CH = window.CH || {});
