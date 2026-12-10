// Default setups for the Chomsky hierarchy explorer, written in the postfix
// script language (the same text the Script panel shows and edits).
(function (CH) {
'use strict';

const machines = [
  // ---------- Type 3: finite automata ----------
  { id: 'fa-even-a', level: 3, title: "DFA: even number of a's", desc: 'Two states remember the parity of the a’s read so far. A finite automaton’s only memory is which state it is in.', script: `fa kind
"Even number of a's" name
even 120 150 at  odd 320 150 at
even start  even accept
even odd a edge  odd even a edge
even even b edge  odd odd b edge
"abab" input` },
  { id: 'fa-mod3', level: 3, title: 'DFA: binary multiples of 3', desc: 'State r is the remainder so far. Reading bit b takes remainder r to (2r + b) mod 3.', script: `fa kind
"Binary numbers divisible by 3" name
r0 100 160 at  r1 290 160 at  r2 480 160 at
r0 start  r0 accept
r0 r0 0 edge  r0 r1 1 edge
r1 r2 0 edge  r1 r0 1 edge
r2 r1 0 edge  r2 r2 1 edge
"1001" input` },
  { id: 'nfa-third', level: 3, title: 'NFA: third symbol from the end is 1', desc: 'The NFA guesses which 1 is third from the end. Try Determinize: the DFA needs 8 states, because it must remember the last three symbols.', script: `nfa kind
"Third from the end is 1" name
q0 80 150 at  q1 230 150 at  q2 380 150 at  q3 530 150 at
q0 start  q3 accept
q0 q0 01 edge
q0 q1 1 edge
q1 q2 01 edge
q2 q3 01 edge
"0100" input` },
  { id: 'nfa-aba', level: 3, title: 'NFA: contains aba', desc: 'Nondeterminism lets the machine guess where aba starts. Every NFA has an equivalent DFA (subset construction).', script: `nfa kind
"Contains aba" name
s 80 150 at  a 220 150 at  ab 360 150 at  aba 500 150 at
s start  aba accept
s s ab edge  s a a edge  a ab b edge  ab aba a edge  aba aba ab edge
"bbabab" input` },
  // ---------- Type 2: pushdown automata ----------
  { id: 'pda-anbn', level: 2, det: true, title: 'DPDA: aⁿbⁿ', desc: 'Push an A for every a, pop one for every b, accept when only the bottom marker Z is left. No finite automaton can do this: it would need unbounded memory to count.', script: `pda kind
"a^n b^n" name
s 80 160 at  push 240 160 at  pop 400 160 at  done 560 160 at
s start  s accept  done accept
s push a Z AZ edge
push push a A AA edge
push pop b A eps edge
pop pop b A eps edge
pop done eps Z Z edge
"aaabbb" input` },
  { id: 'pda-parens', level: 2, det: true, title: 'DPDA: balanced parentheses', desc: 'Every ( pushes an X and every ) pops one. After a pop the machine peeks (with an ε-move) to see if the stack is back to the bottom.', script: `pda kind
"Balanced parentheses" name
zero 100 230 at  open 420 230 at  peek 260 80 at
zero start  zero accept
zero open "(" Z XZ edge
open open "(" X XX edge
open peek ")" X eps edge
peek open eps X X edge
peek zero eps Z Z edge
"(()())" input` },
  { id: 'pda-pal', level: 2, det: false, title: 'NPDA: even palindromes wwᴿ', desc: 'The machine pushes the first half, guesses the middle (the ε-move), then pops while matching. A deterministic PDA cannot know where the middle is: this language is context-free but not deterministic context-free.', script: `npda kind
"Even palindromes w w^R" name
push 100 160 at  pop 300 160 at  done 500 160 at
push start  done accept
push push a eps a edge
push push b eps b edge
push pop eps eps eps edge
pop pop a a eps edge
pop pop b b eps edge
pop done eps Z Z edge
"abba" input` },
  // ---------- Type 1: linear bounded automata ----------
  { id: 'lba-anbncn', level: 1, det: true, title: 'LBA: aⁿbⁿcⁿ', desc: 'Cross off one a (X), one b (Y) and one c (Z) per pass, then check only marks remain. The tape is just the input between end markers < and >: that bound is what makes it an LBA.', script: `lba kind
"a^n b^n c^n" name
q0 90 200 at  q1 260 90 at  q2 480 90 at  q3 480 300 at  q4 90 380 at  acc 300 380 at
q0 start  acc accept
q0 q1 a X R edge   q0 q4 Y Y R edge   q0 q4 > > S edge
q1 q1 a a R edge   q1 q1 Y Y R edge   q1 q2 b Y R edge
q2 q2 b b R edge   q2 q2 Z Z R edge   q2 q3 c Z L edge
q3 q3 a a L edge   q3 q3 b b L edge   q3 q3 Y Y L edge   q3 q3 Z Z L edge   q3 q0 X X R edge
q4 q4 Y Y R edge   q4 q4 Z Z R edge   q4 acc > > S edge
"aabbcc" input` },
  { id: 'lba-pow2', level: 1, det: true, title: 'LBA: a^(2ⁿ) (length a power of 2)', desc: 'Each pass crosses off every other a. If an odd number (more than one) remain, reject. If one remains, accept. Halving needs only the input’s own space.', script: `lba kind
"a^(2^n)" name
q1 70 170 at  q2 220 170 at  q3 380 90 at  q4 540 90 at  q5 380 260 at  acc 220 40 at
q1 start  acc accept
q1 q2 a A R edge
q2 q2 x x R edge   q2 q3 a x R edge   q2 acc > > S edge
q3 q3 x x R edge   q3 q4 a a R edge   q3 q5 > > L edge
q4 q4 x x R edge   q4 q3 a x R edge
q5 q5 a a L edge   q5 q5 x x L edge   q5 q2 A A R edge
"aaaa" input` },
  // ---------- Type 0: Turing machines ----------
  { id: 'tm-inc', level: 0, det: true, title: 'TM: binary increment', desc: 'A Turing machine can compute, not just accept: run to the end, then add 1 with carry. The tape is unbounded in both directions (blank is _).', script: `tm kind
"Binary increment" name
right 90 160 at  carry 290 160 at  done 490 160 at
right start  done accept
right right 0 0 R edge  right right 1 1 R edge  right carry _ _ L edge
carry carry 1 0 L edge  carry done 0 1 S edge  carry done _ 1 S edge
"1011" input` },
  { id: 'tm-add', level: 0, det: true, title: 'TM: unary addition', desc: 'Turns 111+11 into 11111: replace + with 1, then erase the last 1.', script: `tm kind
"Unary addition" name
s 90 160 at  t 250 160 at  u 410 160 at  done 570 160 at
s start  done accept
s s 1 1 R edge  s t "+" 1 R edge
t t 1 1 R edge  t u _ _ L edge
u done 1 _ S edge
"111+11" input` },
  { id: 'tm-bb3', level: 0, det: true, title: 'TM: 3-state busy beaver', desc: 'Starting on a blank tape, this machine makes 14 moves and halts with six 1s: the most of any 3-state, 2-symbol machine that halts. Busy beaver numbers grow faster than any computable function.', script: `tm kind
"Busy beaver (3 states)" name
A 90 190 at  B 420 190 at  C 255 400 at  H 420 50 at
A start  H accept
A B _ 1 R edge   A H 1 1 R edge
B C _ _ R edge   B B 1 1 R edge
C C _ 1 L edge   C A 1 1 L edge
"" input` },
  { id: 'tm-loop', level: 0, det: true, title: 'TM: loops forever (caught)', desc: 'This machine bounces between two cells forever. The simulator notices a configuration repeating. In general no program can decide whether a machine halts: that is the halting problem.', script: `tm kind
"Ping-pong (never halts)" name
ping 150 160 at  pong 400 160 at  never 275 40 at
ping start  never accept
ping pong _ _ R edge
pong ping _ _ L edge
"" input` },
  { id: 'tm-walk', level: 0, det: true, title: 'TM: walks right forever', desc: 'This one never repeats a configuration (the tape keeps growing), so the simulator can only give up after a step limit. Recognisers may run forever on inputs they do not accept.', script: `tm kind
"Walks right forever" name
walk 200 160 at  never 420 160 at
walk start  never accept
walk walk _ _ R edge  walk walk a a R edge
"a" input` },
  { id: 'ntm-ab', level: 0, det: false, title: 'NTM: ends in ab (guessing)', desc: 'A nondeterministic Turing machine guesses the a that starts the final ab. Watch the branches split. Deterministic and nondeterministic TMs recognise the same languages.', script: `ntm kind
"Ends in ab (guessing)" name
scan 100 160 at  saw 280 160 at  end 440 160 at  yes 600 160 at
scan start  yes accept
scan scan a a R edge  scan scan b b R edge
scan saw a a R edge
saw end b b R edge
end yes _ _ S edge
"abaab" input` }
];

const grammars = [
  { id: 'g-astar', level: 3, title: 'Regular: a*b+ (right-linear)', desc: 'Each rule writes terminals and then at most one nonterminal at the right end. Right-linear grammars generate exactly the regular languages: try Build NFA.', script: `"a* b+" name
S start
S aS | bB | b ->
B bB | b ->
"aabb" target` },
  { id: 'g-left', level: 3, title: 'Regular: 0(0|1)*1 (left-linear)', desc: 'Left-linear grammars (nonterminal at the left end) are regular too. Mixing the two styles in one grammar can produce non-regular languages.', script: `"Starts with 0, ends with 1" name
S start
S A1 ->
A A0 | A1 | 0 ->
"0101" target` },
  { id: 'g-anbn', level: 2, title: 'Context-free: aⁿbⁿ', desc: 'S → aSb wraps matching a and b around the middle. The pumping lemma shows no regular grammar can generate this.', script: `"a^n b^n" name
S start
S aSb | eps ->
"aaabbb" target` },
  { id: 'g-parens', level: 2, title: 'Context-free: balanced parentheses', desc: 'The Dyck language: the backbone of every nested syntax.', script: `"Balanced parentheses" name
S start
S (S)S | eps ->
"(()())" target` },
  { id: 'g-pal', level: 2, title: 'Context-free: palindromes', desc: 'Generated easily, but recognising it needs a nondeterministic PDA.', script: `"Palindromes over {a,b}" name
S start
S aSa | bSb | a | b | eps ->
"abbaabba" target` },
  { id: 'g-ambig', level: 2, title: 'Context-free: ambiguous expressions', desc: 'E → E+E | E*E lets a+a*a be read two ways. Find a derivation to see both parse trees.', script: `"Ambiguous arithmetic" name
E start
E E+E | E*E | (E) | a ->
"a+a*a" target` },
  { id: 'g-expr', level: 2, title: 'Context-free: unambiguous expressions', desc: 'Layering E (sums), T (products) and F (atoms) builds precedence into the grammar: every string has one parse tree.', script: `"Arithmetic with precedence" name
E start
E E+T | T ->
T T*F | F ->
F (E) | a ->
"a+a*a" target` },
  { id: 'g-anbncn', level: 1, title: 'Context-sensitive: aⁿbⁿcⁿ', desc: 'CB → BC uses context to sort the Bs before the Cs. No rule shrinks the string (noncontracting), which is equivalent to context-sensitive.', script: `"a^n b^n c^n" name
S start
S aSBC | aBC ->
CB BC ->
aB ab ->
bB bb ->
bC bc ->
cC cc ->
"aabbcc" target` },
  { id: 'g-pow2', level: 0, title: 'Unrestricted: a^(2ⁿ), n ≥ 1', desc: 'A doubler C runs right turning each a into aa. Rules like AE → ε erase, so this grammar is type 0, even though the language itself is context-sensitive (the LBA tab has a machine for it).', script: `"a^(2^n), doubling" name
S start
S ACaB ->
Ca aaC ->
CB DB | E ->
aD Da ->
AD AC ->
aE Ea ->
AE eps ->
"aaaa" target` }
];

const regexes = [
  { re: '(a|b)*abb', note: 'Ends in abb' },
  { re: '(ab)*|a*', note: 'Alternation of two stars' },
  { re: 'a(b|c)*d', note: 'Starts with a, ends with d' },
  { re: '(0|1(01*0)*1)*', note: 'Binary multiples of 3' }
];

const backrefs = [
  { re: '(a|b)*abb', tests: 'aabb\nabab\nbabb', cls: 'Regular', why: 'No backreferences: a true regular expression.' },
  { re: '(a+)b\\1', tests: 'aba\naabaa\naaba', cls: 'Context-free, not regular', why: 'Matches aⁿbaⁿ: the \\1 must repeat whatever (a+) matched, which needs counting.' },
  { re: '(.+)\\1', tests: 'abab\nabcabc\nabba', cls: 'Not context-free', why: 'Matches ww (a string twice). The copy language is context-sensitive but not context-free.' },
  { re: '(a*)b\\1b\\1', tests: 'aabaabaa\nabab\nbb', cls: 'Not context-free', why: 'Matches aⁿbaⁿbaⁿ, three equal blocks: like aⁿbⁿcⁿ.' },
  { re: '(aa+)\\1+', tests: 'aaaa\naaaaa\naaaaaa', cls: 'Not context-free', why: 'aⁿ for composite n: matching it is NP-hard in general, so “regex” engines with backreferences are far beyond regular.' }
];

CH.examples = { machines, grammars, regexes, backrefs };
})(window.CH = window.CH || {});
