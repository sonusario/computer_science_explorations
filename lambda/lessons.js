// A guided climb through the lambda cube, from simple types to the
// Calculus of Constructions. Each step sets a corner, a context and terms.
(function (global) {
'use strict';
const BASE = `Nat : *
zero : Nat
succ : Nat -> Nat
Bool : *
true : Bool
false : Bool`;

global.LESSONS = [
  {
    id: 'stlc',
    exercise: { prompt: 'Write a function that takes a function f : Nat → Nat and applies it to zero.', expect: '(Nat -> Nat) -> Nat', solution: '\\f:Nat -> Nat. f zero' }, corner: 'λ→', title: '1. Simple types',
    text: [
      'Start at the bottom corner, <b>λ→</b>, the simply typed λ-calculus. A <code>λx:A. b</code> is a function whose parameter <code>x</code> has type <code>A</code>. Application is juxtaposition: <code>f x</code>.',
      'The context declares what exists. Here <code>Nat : *</code> says “Nat is a type”, and <code>succ : Nat -> Nat</code> is a function on it. Nothing is built in: even the base types are just names in the context.',
      'Types are a contract. <code>λx:Nat. x x</code> is rejected because <code>x</code> is a number, not a function. That rule kills self-application, the engine of the looping term <code>(λx. x x)(λx. x x)</code>: every well-typed term of the cube reaches a normal form.'
    ],
    context: BASE,
    terms: [
      { label: 'Add two', term: '\\x:Nat. succ (succ x)' },
      { label: 'Apply it', term: '(\\x:Nat. succ (succ x)) (succ zero)' },
      { label: 'Twice', term: '\\f:Nat -> Nat. \\x:Nat. f (f x)' },
      { label: 'Self-application ✗', term: '\\x:Nat. x x' },
      { label: 'Wrong argument ✗', term: 'succ true' }
    ]
  },
  {
    id: 'sorts',
    exercise: { prompt: 'Write a type whose own type is □ (a kind other than *). It cannot be done in λ→: find the axis it needs.', kind: 'box', solution: '* -> *' }, corner: 'λ→', title: '2. Types of types',
    text: [
      'Every term has a type, and every type has a type too. <code>Nat : *</code> and <code>Nat -> Nat : *</code>: the sort <code>*</code> is the type of types. Above it sits <code>□</code> (box), the type of <code>*</code>: the single axiom is <code>* : □</code>.',
      'A function type <code>Πx:A. B</code> (written <code>A -> B</code> when <code>B</code> does not mention <code>x</code>) is allowed when <code>A : s₁</code>, <code>B : s₂</code>, and <b>(s₁, s₂)</b> is one of the corner’s rules. λ→ has only <b>(*, *)</b>: functions from terms to terms.',
      'The other three rules are the three axes of the cube. Check <code>* -> *</code> here: it needs (□, □). And <code>□</code> itself has no type, which is how the system avoids a “type of all types” (Girard’s paradox).'
    ],
    context: BASE,
    terms: [
      { label: 'Nat → Nat', term: 'Nat -> Nat' },
      { label: 'The sort *', term: '*' },
      { label: '* → * ✗', term: '* -> *' },
      { label: '□ ✗', term: '[]' }
    ]
  },
  {
    id: 'poly',
    exercise: { prompt: 'Write the polymorphic “constant” function: given two types and two values, return the first value.', expect: 'ΠA:*. ΠB:*. A -> B -> A', solution: '\\A:*. \\B:*. \\x:A. \\y:B. x' }, corner: 'λ2', title: '3. Polymorphism (λ2)',
    text: [
      'Go up the cube: <b>λ2</b>, System F, adds the rule <b>(□, *)</b>: <i>terms depending on types</i>. A function can now take a type as an argument: <code>λA:*. λx:A. x</code> is the identity for every type at once, with type <code>ΠA:*. A → A</code>.',
      'Apply it to a type, then to a value: <code>id Nat zero</code>. Switch back to λ→ and watch the same term fail at the Π-formation step.',
      'System F can encode data. A Church numeral is “apply f n times”: <code>CNat := ΠA:*. (A → A) → A → A</code>. Addition and the conversion back to Nat are ordinary functions, defined in the context below. Note the impredicativity: <code>ΠA:*. …</code> is itself in <code>*</code>, so A can be instantiated with CNat.'
    ],
    context: BASE + `
id := \\A:*. \\x:A. x
CNat := ΠA:*. (A -> A) -> A -> A
two := \\A:*. \\f:A -> A. \\x:A. f (f x)
plus := \\m:CNat. \\n:CNat. \\A:*. \\f:A -> A. \\x:A. m A f (n A f x)
toNat := \\n:CNat. n Nat succ zero`,
    terms: [
      { label: 'Polymorphic identity', term: '\\A:*. \\x:A. x' },
      { label: 'id Nat zero', term: 'id Nat zero' },
      { label: 'id at its own type', term: 'id (ΠA:*. A -> A) id' },
      { label: '2 + 2', term: 'toNat (plus two two)' }
    ]
  },
  {
    id: 'oper',
    exercise: { prompt: 'Write a type operator that takes two types A and B and returns the function type A → B.', expect: '* -> * -> *', solution: '\\A:*. \\B:*. A -> B' }, corner: 'λω̲', title: '4. Type operators (λω̲)',
    text: [
      'Back to the bottom, then along the depth axis: <b>λω̲</b> adds <b>(□, □)</b>: <i>types depending on types</i>. Now <code>* → *</code> is a kind, and a type operator like <code>Endo := λA:*. A → A</code> maps types to types (as List or Maybe do).',
      'Types can compute. <code>Endo Nat</code> reduces to <code>Nat → Nat</code>, and the checker compares types up to that reduction (the conversion rule): <code>λf:Endo Nat. f zero</code> type-checks because <code>Endo Nat ≡ Nat → Nat</code>.',
      'This corner still has no polymorphic terms: the identity <code>λA:*. λx:A. x</code> fails here.'
    ],
    context: BASE + `
Endo := \\A:*. A -> A
Twice := \\F:* -> *. \\A:*. F (F A)`,
    terms: [
      { label: 'Endo Nat', term: 'Endo Nat' },
      { label: 'Conversion at work', term: '\\f:Endo Nat. f zero' },
      { label: 'Twice Endo Nat', term: 'Twice Endo Nat' },
      { label: 'Polymorphic id ✗', term: '\\A:*. \\x:A. x' }
    ]
  },
  {
    id: 'fomega',
    exercise: { prompt: 'Write polymorphic function composition: given g : B → C and f : A → B, return a function A → C.', expect: 'ΠA:*. ΠB:*. ΠC:*. (B -> C) -> (A -> B) -> A -> C', solution: '\\A:*. \\B:*. \\C:*. \\g:B -> C. \\f:A -> B. \\x:A. g (f x)' }, corner: 'λω', title: '5. System Fω (λω)',
    text: [
      '<b>λω</b> combines both: polymorphic terms and type operators. The pair type is a type operator built with a polymorphic Π: <code>Pair := λA:*. λB:*. ΠC:*. (A → B → C) → C</code>. Its kind <code>* → * → *</code> needs (□, □); the <code>ΠC:*</code> needs (□, *).',
      'A pair is “something that hands its two parts to any continuation”. <code>fst</code> passes the continuation that keeps the first part. Fω is the core of Haskell’s and OCaml’s type systems.'
    ],
    context: BASE + `
Pair := \\A:*. \\B:*. ΠC:*. (A -> B -> C) -> C
pair := \\A:*. \\B:*. \\a:A. \\b:B. \\C:*. \\k:A -> B -> C. k a b
fst := \\A:*. \\B:*. \\p:Pair A B. p A (\\a:A. \\b:B. a)
snd := \\A:*. \\B:*. \\p:Pair A B. p B (\\a:A. \\b:B. b)`,
    terms: [
      { label: 'Build a pair', term: 'pair Nat Bool zero true' },
      { label: 'fst', term: 'fst Nat Bool (pair Nat Bool (succ zero) true)' },
      { label: 'swap', term: '\\A:*. \\B:*. \\p:Pair A B. pair B A (snd A B p) (fst A B p)' }
    ]
  },
  {
    id: 'dep',
    exercise: { prompt: 'Write a function that takes two numbers and returns a vector of length two holding them.', expect: 'Nat -> Nat -> Vec (succ (succ zero))', solution: '\\x:Nat. \\y:Nat. cons (succ zero) x (cons zero y nil)' }, corner: 'λP', title: '6. Dependent types (λP)',
    text: [
      'From λ→ go right: <b>λP</b> adds <b>(*, □)</b>: <i>types depending on terms</i>. Now <code>Nat → *</code> is a kind, so <code>Vec : Nat → *</code> is a family of types indexed by a number: <code>Vec zero</code>, <code>Vec (succ zero)</code>, …',
      'In <code>Πn:Nat. Vec n → Vec (succ n)</code> the result type mentions the argument <code>n</code>: that is a genuinely dependent Π. The type of <code>head</code> only accepts non-empty vectors, so <code>head zero nil</code> is a <i>type</i> error: the length is checked before the program runs.',
      'Curry–Howard reading: a type is a proposition and a term is its proof. <code>Vec n</code> is a predicate about <code>n</code>, and a function of type <code>Πn:Nat. P n</code> is a proof of “for all n, P n”.'
    ],
    context: BASE + `
Vec : Nat -> *
nil : Vec zero
cons : Πn:Nat. Nat -> Vec n -> Vec (succ n)
head : Πn:Nat. Vec (succ n) -> Nat`,
    terms: [
      { label: 'One-element vector', term: 'cons zero (succ zero) nil' },
      { label: 'Head of it', term: 'head zero (cons zero (succ zero) nil)' },
      { label: 'Head of empty ✗', term: 'head zero nil' },
      { label: 'Prepend zero', term: '\\n:Nat. \\v:Vec n. cons n zero v' }
    ]
  },
  {
    id: 'logic',
    exercise: { prompt: 'Prove that implication is transitive: if A implies B and B implies C, then A implies C.', expect: 'ΠA:*. ΠB:*. ΠC:*. (A -> B) -> (B -> C) -> A -> C', solution: '\\A:*. \\B:*. \\C:*. \\f:A -> B. \\g:B -> C. \\a:A. g (f a)' }, corner: 'λP2', title: '7. Proofs as programs (λP2)',
    text: [
      'Propositions as types, proofs as terms. With polymorphism a proposition variable is just a type variable: <code>λA:*. λx:A. x</code> proves <code>A → A</code>; modus ponens is function application.',
      'Logical connectives are encodings: falsehood <code>False := ΠA:*. A</code> (a proof of it would prove anything, hence <i>ex falso</i>). With dependent types we can quantify over predicates <code>P : Nat → *</code>: the last term proves “if P holds for every n, it holds for zero”.',
      'Check the corner badge under the cube: each term reports the smallest corner it needs.',
      'For the propositional core of this idea, with proof trees, programs and arrows of a category side by side, see <a href="../curry-howard/">Curry–Howard–Lambek</a>.'
    ],
    context: BASE + `
False := ΠA:*. A`,
    terms: [
      { label: 'A → A', term: '\\A:*. \\x:A. x' },
      { label: 'Modus ponens', term: '\\A:*. \\B:*. \\f:A -> B. \\a:A. f a' },
      { label: 'Ex falso', term: '\\f:False. \\B:*. f B' },
      { label: '∀n. P n ⟹ P zero', term: '\\P:Nat -> *. \\h:(Πn:Nat. P n). h zero' }
    ]
  },
  {
    id: 'coc',
    exercise: { prompt: 'Prove that equality is transitive. Hint: an equality proof q : Eq A y z turns any P y into P z; pick P := λw:A. Eq A x w.', expect: 'ΠA:*. Πx:A. Πy:A. Πz:A. Eq A x y -> Eq A y z -> Eq A x z', solution: '\\A:*. \\x:A. \\y:A. \\z:A. \\p:Eq A x y. \\q:Eq A y z. q (\\w:A. Eq A x w) p' }, corner: 'λC', title: '8. Calculus of Constructions (λC)',
    text: [
      'The top corner, <b>λC</b>, has all four rules. Types, terms, type operators and dependent types mix freely: the core of proof assistants like Coq and Lean (which add inductive types and a hierarchy of universes).',
      'Leibniz equality: <code>x = y</code> means every predicate true of <code>x</code> is true of <code>y</code>. Its definition needs all three axes: <code>A → *</code> (dependent), <code>ΠP:A → *. …</code> (polymorphic over a predicate), and the kind <code>ΠA:*. A → A → *</code> (operator).',
      'Reflexivity and symmetry are then just λ-terms. Give an expected type to see the checker confirm that <code>refl Nat zero</code> proves <code>Eq Nat zero zero</code> up to conversion. Try any of these in a lower corner to see which rule it needs.'
    ],
    context: BASE + `
Eq := \\A:*. \\x:A. \\y:A. ΠP:A -> *. P x -> P y
refl := \\A:*. \\x:A. \\P:A -> *. \\p:P x. p
sym := \\A:*. \\x:A. \\y:A. \\e:Eq A x y. e (\\z:A. Eq A z x) (refl A x)`,
    terms: [
      { label: 'refl Nat zero', term: 'refl Nat zero', expect: 'Eq Nat zero zero' },
      { label: 'Symmetry', term: 'sym', expect: 'ΠA:*. Πx:A. Πy:A. Eq A x y -> Eq A y x' },
      { label: 'succ n = succ n', term: '\\n:Nat. refl Nat (succ n)', expect: 'Πn:Nat. Eq Nat (succ n) (succ n)' },
      { label: 'Eq itself', term: 'Eq' }
    ]
  },
  {
    id: 'play', corner: 'λC', title: 'Playground',
    text: [
      'Your own setup. Pick a corner on the cube (or toggle the three axes), declare names in the context, and build a term by typing, by dragging blocks, or in the postfix script. Everything stays in sync and is saved in this browser.'
    ],
    context: BASE,
    terms: [{ label: 'Start', term: '\\A:*. \\x:A. ?' }]
  }
];
})(typeof window !== 'undefined' ? window : globalThis);
