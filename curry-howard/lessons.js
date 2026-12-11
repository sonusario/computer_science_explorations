// The guided steps of the Curry–Howard–Lambek exploration. Each step opens a
// workspace (a sequent to prove, optionally a starting term) and has goals:
//   quiz     – one question; options carry ok and why. A step's predict
//              quiz hides the panels named in hide until it is answered
//   prove    – finish a proof of seq (no holes left); test(term) may ask for
//              a particular proof (term is the tidy normal form, raw)
//   distinct – find count different proofs of seq (compared after
//              normalising, so detours do not count as new)
//   arrow    – write an arrow in the Arrow panel that proves seq
//   normal   – remove every detour from the workspace's proof
// Text is HTML. See docs/curry-howard.md.
(function (global) {
'use strict';
const C = global.CHL;
const is = src => t => C.termKey(t) === C.termKey(C.parseTerm(src));

const GROUPS = [['logic', 'Logic'], ['compute', 'Computation'], ['cat', 'Categories']];

const STEPS = [
  {
    id: 'intro', group: 'logic', short: 'Three views', title: 'One thing, three ways',
    text: [
      'A <b>proposition</b> is a claim, like “if A then A”. A <b>proof</b> is a tree of rules that ends in it. Curry and Howard noticed that the proof trees of logic are exactly the <b>programs</b> of the typed λ-calculus, with the proposition as the program’s <b>type</b>. Lambek added a third view: both are <b>arrows</b> in a cartesian closed category.',
      'The workspace on the right shows all three at once. Build the proof by dragging a rule onto the dashed goal (or tap the goal, then the rule). Point at any part of one view to light up the same part in the other two.'
    ],
    seq: 'A -> A', hide: ['program', 'arrow'], predict: 'q1',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict first: a program of type A → A takes an A and returns an A. With A unknown, what can it do?', options: [
        { t: 'Return its argument', ok: true, why: 'It knows nothing about A, so the only A it has is the one it was given: λx:A. x, the identity. That is also the only proof of “A implies A”: assume A, and there it is.' },
        { t: 'Return some fixed A', why: 'A could be any type at all, even an empty one, so there is no fixed A to return. The only A it has is its argument.' },
        { t: 'Nothing: no program has that type', why: 'One does: it takes x and gives x back.' }] },
      { id: 'p1', type: 'prove', label: 'Prove A → A', hint: 'Drag <b>→I</b> onto the goal: to prove A → A, assume A (as hypothesis a) and prove A. Then drag the hypothesis <b>a</b> onto the new goal.', solution: 'λa:A. a' }
    ],
    outro: 'The rule →I became <code>λa:A.</code>, and using the hypothesis became the variable <code>a</code>. As an arrow it is <code>id</code>: the arrow from A to A that does nothing.'
  },
  {
    id: 'imp', group: 'logic', short: 'Implication', title: 'Implication is a function type',
    text: [
      'A proof of <b>A → B</b> is a method that turns any proof of A into a proof of B: a <b>function</b>. The rule <b>→I</b> (introduce →) makes one, written <code>λx:A. …</code>. Inside, x is a hypothesis you may use, as often as you like or not at all.',
      'Implication associates to the right: A → B → A means A → (B → A), a function that takes an A and then a B.'
    ],
    seq: 'A -> B -> A',
    goals: [
      { id: 'p1', type: 'prove', label: 'Prove A → B → A', hint: '→I twice, then use the hypothesis of type A.', solution: 'λa:A. λb:B. a' },
      { id: 'q1', type: 'quiz', q: 'What does this program do with its second argument?', options: [
        { t: 'Ignores it', ok: true, why: 'The hypothesis B is never used. In logic that is <i>weakening</i>: adding an assumption never breaks a proof. In programs it is a function that ignores an argument.' },
        { t: 'Returns it', why: 'It returns something of type A, the first argument.' },
        { t: 'Applies it to the first', why: 'b : B is not a function, so it can\'t be applied.' }] },
      { id: 'q2', type: 'quiz', q: 'Predict: how many different proofs does A → A → A have?', options: [
        { t: 'One', why: 'There are two hypotheses of type A, and either can be returned.' },
        { t: 'Two', ok: true, why: 'Return the first or the second argument. Same proposition, two different programs: a proof carries more information than just “it is true”.' },
        { t: 'Infinitely many', why: 'With no functions around, all a proof can do is pick one of the two hypotheses.' }] },
      { id: 'd1', type: 'distinct', label: 'Find both proofs of A → A → A', seq: 'A -> A -> A', count: 2, hint: 'After →I twice there are two hypotheses of type A: <b>a</b> and <b>a2</b>. Finish once with each (Clear the step and try again).' }
    ]
  },
  {
    id: 'mp', group: 'logic', short: 'Modus ponens', title: 'Modus ponens is application',
    text: [
      'To use an implication you need its premise. <b>→E</b> (eliminate →), also called modus ponens: from A → B and A, conclude B. In the program it is <b>function application</b>, <code>f a</code>.',
      'Tip: drag a hypothesis onto a goal and the workspace works out which eliminations reach the goal. Drag <b>f : A → B</b> onto the goal B and it becomes <code>f ?</code>, leaving the premise A to prove.'
    ],
    seq: 'f : A -> B, a : A |- B',
    goals: [
      { id: 'p1', type: 'prove', label: 'From f : A → B and a : A, prove B', solution: 'f a' },
      { id: 'p2', type: 'prove', label: 'Prove (A → B) → (B → C) → A → C', seq: '(A -> B) -> (B -> C) -> A -> C', hint: 'Assume f, g and a (→I three times). The goal C comes from g, which needs a B, which comes from f.', solution: 'λf:A → B. λg:B → C. λa:A. g (f a)' },
      { id: 'q1', type: 'quiz', q: 'The proof of (A → B) → (B → C) → A → C is which familiar program?', options: [
        { t: 'Function composition', ok: true, why: 'It takes f and g and returns “g after f”. Chaining implications is composing functions, and in the Arrow panel it is composing arrows.' },
        { t: 'Function application', why: 'Application is used inside it, twice, but the whole program builds a new function from two.' },
        { t: 'The identity', why: 'The identity returns its argument unchanged; this one returns a new function.' }] }
    ]
  },
  {
    id: 'and', group: 'logic', short: 'And', title: 'Conjunction is a pair',
    text: [
      'A proof of <b>A ∧ B</b> is a proof of A together with a proof of B: a <b>pair</b> <code>(a, b)</code> of type <b>A × B</b>. <b>∧I</b> builds the pair; <b>∧E₁</b> and <b>∧E₂</b> take it apart (<code>fst</code>, <code>snd</code>).',
      'In a category the product A × B comes with two projection arrows <b>π₁</b> : A × B → A and <b>π₂</b> : A × B → B, and any two arrows f, g out of the same object combine into one arrow <b>⟨f, g⟩</b> into the product.'
    ],
    seq: 'A /\\ B -> B /\\ A', hide: ['arrow'], predict: 'q1',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict: which arrow A × B → B × A swaps the two parts?', options: [
        { t: '⟨π₂, π₁⟩', ok: true, why: 'Its first part is π₂ (the B) and its second is π₁ (the A). That is exactly the program λp. (snd p, fst p).' },
        { t: '⟨π₁, π₂⟩', why: 'That pairs the first part with the second: it changes nothing. In fact ⟨π₁, π₂⟩ = id is one of the laws of products.' },
        { t: 'π₂ ∘ π₁', why: 'π₁ gives an A, which is not a pair, so π₂ can\'t follow it.' }] },
      { id: 'p1', type: 'prove', label: 'Prove A ∧ B → B ∧ A', hint: '→I, then ∧I splits the goal in two. Drag the hypothesis p onto each half: the workspace picks fst or snd.', solution: 'λp:A × B. (snd p, fst p)' },
      { id: 'p2', type: 'prove', label: 'Prove A ∧ (B ∧ C) → (A ∧ B) ∧ C', seq: 'A /\\ (B /\\ C) -> (A /\\ B) /\\ C', solution: 'λp:A × B × C. ((fst p, fst (snd p)), snd (snd p))' }
    ],
    outro: 'The Arrow panel shows a closed proof of X → Y as an arrow X → Y. For swap it is ⟨π₂, π₁⟩ (look under “as a point” for the same proof as an arrow out of 1).'
  },
  {
    id: 'or', group: 'logic', short: 'Or', title: 'Disjunction is a tagged choice',
    text: [
      'A proof of <b>A ∨ B</b> is a proof of one side <i>with a tag saying which</i>: <code>inl a</code> or <code>inr b</code>, a value of the sum type <b>A + B</b>. To use one (<b>∨E</b>) you must handle both cases: <code>case s of inl a ⇒ … | inr b ⇒ …</code>.',
      'Each open goal shows a dot: <span class="ok">●</span> means it can still be proved from its hypotheses, <span class="bad">●</span> means it can\'t (a decision procedure checks every possible proof). A red dot means: clear a step and choose differently.'
    ],
    seq: 'A \\/ B -> B \\/ A', predict: 'q1',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict: after →I, the goal is B ∨ A with s : A ∨ B. What should come first?', options: [
        { t: '∨E on s: split into cases', ok: true, why: 'Until you look inside s you don\'t know whether you have an A or a B, so you can\'t choose a side of B ∨ A yet. Try ∨I first and watch the dot turn red.' },
        { t: '∨I₁: prove B', why: 'You may not have a B: s might hold an A. Try it and the goal\'s dot turns red.' },
        { t: '∨I₂: prove A', why: 'You may not have an A: s might hold a B. Try it and the goal\'s dot turns red.' }] },
      { id: 'p1', type: 'prove', label: 'Prove A ∨ B → B ∨ A', hint: 'Drag s onto the goal: that does ∨E. Then in each case pick the side you now have.', solution: 'λs:A + B. case s of inl a ⇒ inr a | inr b ⇒ inl b' },
      { id: 'p2', type: 'prove', label: 'Prove A ∧ (B ∨ C) → (A ∧ B) ∨ (A ∧ C)', seq: 'A /\\ (B \\/ C) -> (A /\\ B) \\/ (A /\\ C)', hint: 'Assume p. Use ∨E on snd p (the ∨E rule asks which disjunction: pick B ∨ C, then prove it from p).', solution: 'λp:A × (B + C). case snd p of inl b ⇒ inl (fst p, b) | inr c ⇒ inr (fst p, c)' }
    ]
  },
  {
    id: 'bot', group: 'logic', short: 'False and not', title: 'Falsity and negation',
    text: [
      '<b>⊥</b> (false) has no proof: it is the <b>empty type 0</b>, with no values. Its rule <b>⊥E</b> says that from ⊥ anything follows (<i>ex falso</i>): <code>absurd z</code>. A function out of an empty type never runs, so it may promise any result.',
      '<b>¬A</b> is shorthand for <b>A → ⊥</b>: a proof that A leads to absurdity. So to prove ¬A, assume A and derive ⊥; and to use n : ¬A, give it an A to get ⊥.'
    ],
    seq: '~A -> A -> B',
    goals: [
      { id: 'p1', type: 'prove', label: 'Prove ¬A → A → B', hint: 'After →I twice the goal is B. Use ⊥E to change the goal to ⊥, then apply n to a.', solution: 'λn:A → 0. λa:A. absurd (n a)' },
      { id: 'p2', type: 'prove', label: 'Prove A → ¬¬A', seq: 'A -> ~~A', hint: '¬¬A is (A → ⊥) → ⊥: assume a : A and n : ¬A, then apply n to a.', solution: 'λa:A. λn:A → 0. n a' },
      { id: 'p3', type: 'prove', label: 'Prove ¬(A ∨ B) → ¬A ∧ ¬B (De Morgan)', seq: '~(A \\/ B) -> ~A /\\ ~B', hint: 'Each half: assume an A (or B), tag it with inl (or inr), and give it to n.', solution: 'λn:A + B → 0. (λa:A. n (inl a), λb:B. n (inr b))' }
    ]
  },
  {
    id: 'classical', group: 'logic', short: 'Not classical', title: 'What programs can\'t do',
    text: [
      'Truth tables say <b>¬¬A → A</b> and <b>A ∨ ¬A</b> are true whatever A is. But a proof here is a program, and a program of type A ∨ ¬A would have to <i>decide</i>, for a completely unknown A, which side holds, and hand over the evidence. No program can.',
      'The logic of programs is <b>intuitionistic</b> logic: it keeps every rule except these classical ones. The workspace has a decision procedure for it, shown by the dots on open goals.'
    ],
    seq: '~~A -> A', predict: 'q1',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Try to prove ¬¬A → A. Can it be done?', options: [
        { t: 'No', ok: true, why: 'n : ¬¬A can only ever produce ⊥, never an A, and there is no other way to get an A. The red dot after →I is the search reporting that it tried every proof.' },
        { t: 'Yes', why: 'Try it: after →I the goal A has a red dot. The only hypothesis can only produce ⊥.' }] },
      { id: 'q2', type: 'quiz', q: 'A ∨ ¬A is a classical tautology. Is it provable here?', options: [
        { t: 'No', ok: true, why: 'Proving A ∨ B means choosing a side. Neither A nor ¬A can be proved for an unknown A, so there is no side to choose.' },
        { t: 'Yes', why: 'Proving a disjunction means proving one side, and neither A nor ¬A has a proof on its own. Check: set the goal to A ∨ ¬A with the Goal button.' }] },
      { id: 'p1', type: 'prove', label: 'But ¬¬(A ∨ ¬A) is provable: prove it', seq: '~~(A \\/ ~A)', hint: 'Assume k : ¬(A ∨ ¬A). To get ⊥, give k an <code>inr</code> of a proof of ¬A. That proof assumes a : A and gives k an <code>inl a</code>. The program “changes its mind”: it first claims ¬A, and if that claim is ever used on an a, it switches to A.', solution: 'λk:A + (A → 0) → 0. k (inr (λa:A. k (inl a)))' }
    ],
    outro: 'Classical logic matches programs with control operators: Peirce\'s law ((A → B) → A) → A is the type of call/cc, which can jump back in time just like the proof above.'
  },
  {
    id: 'detour', group: 'compute', short: 'Detours', title: 'Simplifying a proof runs the program',
    text: [
      'This proof takes a <b>detour</b>: it proves an implication with →I and then immediately uses it with →E. A detour can always be cut out, by putting the proof of the premise where the hypothesis was used (Prawitz’s normalisation).',
      'In the program a detour is a <b>β-redex</b>: <code>(λx. b) a</code>. Cutting it out is running the program one step: <code>b</code> with <code>a</code> in place of <code>x</code>. Use <b>Normalise</b> under the program, one step at a time.'
    ],
    seq: 'a : A, b : B |- B /\\ A', term: '(λx:A. λy:B. (y, x)) a b', predict: 'q1', hide: ['arrow'],
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict: what is left once every detour is removed?', options: [
        { t: '(b, a)', ok: true, why: 'The function swaps its two arguments, and it is given a and b.' },
        { t: '(a, b)', why: 'Look at the body: it builds (y, x), the second argument first.' },
        { t: 'λx. λy. (y, x)', why: 'That is the function without its arguments. Applying it is the detour.' }] },
      { id: 'n1', type: 'normal', label: 'Remove every detour (Normalise)', hint: 'Press <b>Step</b> under the Program panel until no detours are left, and watch the proof tree shrink.' },
      { id: 'q2', type: 'quiz', q: 'Each detour is an intro rule followed by the matching elim. Which pair is <code>fst (a, b)</code>?', options: [
        { t: '∧I then ∧E₁', ok: true, why: 'Build a pair, then take its first part: the same as having a all along.' },
        { t: '→I then →E', why: 'No function is involved: (a, b) is a pair.' },
        { t: '∨I₁ then ∨E', why: 'That is case (inl a) of …' }] }
    ],
    outro: 'Every proof has a normal form with no detours, and every well-typed program terminates: the same theorem, seen twice. Notice that the Arrow panel never changed. In the category the proof before and after is the same arrow: the equations of the category are exactly the detours. Tick <b>as built</b> to see the arrows before the equations are applied.'
  },
  {
    id: 'numerals', group: 'compute', short: 'Many proofs', title: 'Many proofs of one proposition',
    text: [
      'Logic usually asks only <i>whether</i> something is true. Here proofs are programs, so different proofs of the same proposition can be told apart, and some propositions have infinitely many.',
      'Proofs of <b>(A → A) → A → A</b> take a function f and a starting point x and apply f some number of times: these are the <b>Church numerals</b>, a way to write numbers as pure functions.'
    ],
    seq: '(A -> A) -> A -> A', predict: 'q1',
    goals: [
      { id: 'q1', type: 'quiz', q: 'Predict: how many different (detour-free) proofs does (A → A) → A → A have?', options: [
        { t: 'One', why: 'λf. λx. x and λf. λx. f x are both proofs, and different programs.' },
        { t: 'Two', why: 'f can be applied any number of times: f x, f (f x), …' },
        { t: 'Infinitely many', ok: true, why: 'One for each natural number n: apply f n times. Proofs of this proposition are numbers.' }] },
      { id: 'p1', type: 'prove', label: 'Build the numeral 3: apply f three times', test: is('λf:A → A. λa:A. f (f (f a))'), hint: 'After →I twice, drag f onto the goal three times, then finish with a.', solution: 'λf:A → A. λa:A. f (f (f a))' },
      { id: 'd1', type: 'distinct', label: 'Find three different proofs', seq: '(A -> A) -> A -> A', count: 3, hint: 'Zero, one and two applications of f are three different proofs.' }
    ]
  },
  {
    id: 'arrows', group: 'cat', short: 'Arrows', title: 'Proofs are arrows',
    text: [
      'Lambek’s side: a <b>category</b> has objects and arrows f : X → Y between them, which compose (g ∘ f, “g after f”) and have identities. Read objects as propositions and an arrow X → Y as a proof of Y from one hypothesis X. Composition is then <b>substitution</b>: plug the proof f into the hypothesis of g.',
      'Several hypotheses x : A, y : B are one object, their product A × B. The Arrow panel shows each workspace proof as an arrow from its hypotheses to its goal. You can also write the arrow yourself in the box there: the workspace turns it into a program and a proof.'
    ],
    seq: 'p : A /\\ B |- B /\\ A',
    goals: [
      { id: 'a1', type: 'arrow', label: 'Write the arrow A × B → B × A in the Arrow box', hint: 'Pair the two projections in the other order: <code>⟨π₂, π₁⟩</code> (type <code>&lt;pi2, pi1&gt;</code>).', solution: '⟨π₂, π₁⟩' },
      { id: 'q1', type: 'quiz', q: 'f : X → Y and g : Y → Z. As proofs, what is g ∘ f : X → Z?', options: [
        { t: 'g\'s proof with f\'s proof plugged in where g used Y', ok: true, why: 'g proves Z from a hypothesis Y; f proves Y from X. Replace the hypothesis by f and you have a proof of Z from X. In programs: g (f x).' },
        { t: 'A pair of the two proofs', why: 'That would be ⟨f, g⟩, which needs f and g to start at the same object.' },
        { t: 'f\'s proof with g\'s plugged in', why: 'The order matters: g ∘ f means f first, then g.' }] },
      { id: 'a2', type: 'arrow', label: 'Write an arrow A × (B × C) → (A × B) × C', seq: 'p : A /\\ (B /\\ C) |- (A /\\ B) /\\ C', hint: 'The A is π₁; the B is π₁ ∘ π₂; the C is π₂ ∘ π₂. Pair them up: <code>⟨⟨π₁, π₁ ∘ π₂⟩, π₂ ∘ π₂⟩</code>.', solution: '⟨⟨π₁, π₁ ∘ π₂⟩, π₂ ∘ π₂⟩' }
    ]
  },
  {
    id: 'exp', group: 'cat', short: 'Exponentials', title: 'Implication is an exponential',
    text: [
      'A <b>cartesian closed</b> category also has, for objects A and C, an object <b>A ⇒ C</b> (also written Cᴬ) of arrows from A to C, with an arrow <b>ev</b> : (A ⇒ C) × A → C that applies one.',
      'The key fact: arrows X × A → C match one for one with arrows X → (A ⇒ C). <b>Λ</b> (curry) goes one way. This matching is →I: a proof of C from hypotheses X and A is the same as a proof of A → C from X alone.'
    ],
    seq: 'p : (A -> B) /\\ A |- B',
    goals: [
      { id: 'a1', type: 'arrow', label: 'Write modus ponens as an arrow (A ⇒ B) × A → B', hint: 'It is one of the basic arrows.', solution: 'ev' },
      { id: 'a2', type: 'arrow', label: 'Write an arrow A → (B ⇒ A)', seq: 'A -> B -> A', hint: 'Curry an arrow A × B → A, which is π₁: <code>Λ(π₁)</code>.', solution: 'Λ(π₁)' },
      { id: 'p1', type: 'prove', label: 'Prove currying: (A ∧ B → C) → A → B → C', seq: '(A /\\ B -> C) -> A -> B -> C', solution: 'λf:A × B → C. λa:A. λb:B. f (a, b)' },
      { id: 'q1', type: 'quiz', q: 'Which law says “applying a freshly made function is running its body”?', options: [
        { t: 'ev ∘ ⟨Λf ∘ h, k⟩ = f ∘ ⟨h, k⟩', ok: true, why: 'Make a function with Λf, apply it with ev: the same as running f on the argument. It is β-reduction, (λx. b) a = b[x := a].' },
        { t: 'π₁ ∘ ⟨f, g⟩ = f', why: 'That one is about pairs: fst (a, b) = a.' },
        { t: '! ∘ f = !', why: 'That one says there is only one arrow into 1.' }] }
    ]
  },
  {
    id: 'points', group: 'cat', short: 'Points', title: 'Closed proofs are points of 1 → A',
    text: [
      '<b>⊤</b> is the <b>terminal object 1</b>: every object has exactly one arrow <b>!</b> into it, just as ⊤ has one proof, (). A proof with no hypotheses at all is an arrow <b>1 → A</b>, a “point” of A.',
      '<b>⊥</b> is the <b>initial object 0</b>: exactly one arrow <b>¡</b> out of it into every object. That is ex falso.'
    ],
    seq: 'A -> A',
    goals: [
      { id: 'a1', type: 'arrow', label: 'Write the identity as a point 1 → (A ⇒ A)', hint: 'From 1 × A → A, which is π₂, curry: <code>Λ(π₂)</code>. (Typing id instead gives the arrow A → A.)', test: a => a.how === 'ctx', solution: 'Λ(π₂)' },
      { id: 'q1', type: 'quiz', q: 'How many arrows are there from A to 1?', options: [
        { t: 'Exactly one', ok: true, why: 'That is what terminal means. As proofs: ⊤ has one proof, so A → ⊤ has one (detour-free) proof, λa. ().' },
        { t: 'One for each point of A', why: 'Every arrow into 1 is the same arrow !, whatever it starts from.' },
        { t: 'None', why: '! : A → 1 always exists: it forgets its input.' }] },
      { id: 'a3', type: 'arrow', label: 'Write ex falso as an arrow 0 → A', seq: 'False -> A', hint: 'It is the unique arrow out of 0: <code>¡</code> (type <code>absurd</code>).', solution: '¡' }
    ]
  },
  {
    id: 'sums', group: 'cat', short: 'Sums', title: 'Sums, and cases in context',
    text: [
      'The <b>coproduct</b> A + B has injections <b>ι₁</b> : A → A + B and <b>ι₂</b> : B → A + B, and two arrows f : A → C and g : B → C combine into <b>[f, g]</b> : A + B → C, “do f on the left, g on the right”. That is ∨E.',
      'A case analysis that also uses other hypotheses Γ needs Γ × (A + B) to split into Γ × A + Γ × B. In a cartesian closed category that arrow, <b>dist</b>, always exists: the Arrow panel uses it whenever a case has company.'
    ],
    seq: 'A \\/ B -> B \\/ A',
    goals: [
      { id: 'a1', type: 'arrow', label: 'Write the swap A + B → B + A', hint: 'Left goes to the right and right to the left: <code>[ι₂, ι₁]</code>.', solution: '[ι₂, ι₁]' },
      { id: 'q1', type: 'quiz', q: 'Which law is <code>case (inl a) of inl x ⇒ u | inr y ⇒ v = u[x := a]</code>?', options: [
        { t: '[f, g] ∘ ι₁ = f', ok: true, why: 'Inject on the left, then case-split: only the left case runs.' },
        { t: '⟨π₁, π₂⟩ = id', why: 'That is about products: taking a pair apart and putting it back changes nothing.' },
        { t: '[ι₁, ι₂] = id', why: 'That is the η law for sums: a case that just re-tags its input changes nothing.' }] },
      { id: 'p1', type: 'prove', label: 'Prove (A ∨ B → C) → (A → C) ∧ (B → C)', seq: '(A \\/ B -> C) -> (A -> C) /\\ (B -> C)', solution: 'λf:A + B → C. (λa:A. f (inl a), λb:B. f (inr b))' }
    ],
    outro: 'That is the whole correspondence: ∧ × ×, ∨ + +, → → ⇒, ⊤ 1 1, ⊥ 0 0; proofs, programs, arrows; normalisation, evaluation, the equations of a bicartesian closed category.'
  },
  {
    id: 'play', group: 'cat', short: 'Playground', title: 'Playground',
    text: [
      'Set any goal with the <b>Goal</b> button (for example <code>p : A ∧ B ⊢ B</code> or <code>((A → B) → A) → ¬¬A</code>) and prove it by rules, by typing a program, by writing an arrow, or in the script. The dot on each goal tells you whether it can still be done.'
    ],
    seq: '(A -> B -> C) -> B -> A -> C', goals: []
  }
];

global.CHLLessons = { GROUPS, STEPS };
})(typeof window !== 'undefined' ? window : globalThis);
