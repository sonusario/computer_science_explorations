# Curry–Howard–Lambek (`curry-howard/`)

One typed term, read three ways:

| Logic (natural deduction) | Programs (typed λ-calculus) | Categories (bicartesian closed) |
|---|---|---|
| proposition A | type A | object A |
| proof of B from hypotheses x₁:A₁ … xₙ:Aₙ | term x₁:A₁ … xₙ:Aₙ ⊢ t : B | arrow A₁ × … × Aₙ → B |
| A → B, →I, →E | function type, `λx:A. t`, `f a` | exponential A ⇒ B, Λ(f), ev |
| A ∧ B, ∧I, ∧E₁, ∧E₂ | product A × B, `(a, b)`, `fst`, `snd` | product, ⟨f, g⟩, π₁, π₂ |
| A ∨ B, ∨I₁, ∨I₂, ∨E | sum A + B, `inl`, `inr`, `case` | coproduct, ι₁, ι₂, [f, g] (with dist in a context) |
| ⊤, ⊤I | unit type 1, `()` | terminal object 1, ! |
| ⊥, ⊥E | empty type 0, `absurd` | initial object 0, ¡ |
| ¬A | A → 0 | A ⇒ 0 |
| removing a detour (normalisation) | β-reduction (running) | the equations of the category |

The logic is intuitionistic propositional logic. Classical principles (¬¬A → A, A ∨ ¬A, Peirce's law) have no proof here, and the page says so: every open goal shows whether it can still be proved.

## The page

- **Steps** (`lessons.js`): fourteen steps in three groups (Logic, Computation, Categories). Goals are `quiz` (a `predict` quiz can hide the Program or Arrow panel until it is answered), `prove` (finish a proof of a sequent, optionally a particular one), `distinct` (find n different proofs, compared after normalising), `arrow` (write an arrow in the Arrow box) and `normal` (remove every detour). Every solution is checked by the engine.
- **Goal**: a sequent `x : A, y : B ⊢ C`. Change it with **Goal…** (`|-` or `⊢`; unnamed hypotheses get names).
- **Proof**: a Gentzen-style tree. Assumptions discharged by a rule are written `[A]ˣ`, with the rule labelled `→Iˣ` or `∨Eˣ'ʸ`. *Show hypotheses* writes every line as a sequent instead. Open goals are dashed boxes with a dot: green (provable), red (not provable from its hypotheses), grey (the search gave up).
- **Goal bar**: for the selected goal, the rules (dimmed when they cannot prove it), its hypotheses, and a box to fill the goal with a program. Drag a rule or hypothesis onto any goal, or tap a goal and then the chip. Eliminations that need an extra formula (→E, ∧E₁, ∧E₂, ∨E) ask for it and suggest candidates from the hypotheses. A dropped hypothesis is used directly if it matches, otherwise applied (`f ? ?`), projected (`fst (snd p)`), split (`case`) or used for ex falso. Tap a finished step's conclusion to clear it.
- **Program**: *Term* (rendered, holes are clickable), *Text* (edit the whole term), *Script* (the whole workspace in postfix). **Step** / **Normalise** remove detours one at a time and name the rule.
- **Arrow**: the arrow of the proof, simplified by the category's equations (*as built* shows it before). For a closed proof of X → Y it shows the arrow X → Y, and below it the same proof as a point 1 → (X ⇒ Y). The box takes an arrow and turns it into a program and a proof.
- Pointing at any part of any view lights up the same node in the other two.

## Syntax

Types: `A -> B` (`→ => ⇒`), `A /\ B` (`∧ & * ×`), `A \/ B` (`∨ +`), `~A` (`¬`), `True` (`⊤ 1 top Unit`), `False` (`⊥ 0 bot Void`). Precedence: `~` > `/\` > `\/` > `->`; binary connectives associate to the right.

Terms:
```
term ::= \x:A. term            also λ, fun; several binders: \x:A y:B. t; the type may be left out where it is known
       | case term of inl x => term | inr y => term
       | fst a | snd a | inl a | inr a | absurd a | a a …
atom ::= x | ? | () | tt | (term) | (term, term) | ⟨term, term⟩ | (term : type)
```
`(t : A)` states a type. It is needed only where the checker has to *infer* a type it cannot: a hole, `inl`, `inr`, `case` or `absurd` used as a function, under `fst`/`snd`, or as the thing a `case` splits. `--` starts a comment.

Arrows:
```
arrow ::= atom ∘ atom ∘ …      also . or o
atom  ::= id | π₁ (pi1 p1 fst) | π₂ | ! | ev (eval apply) | ι₁ (in1 i1 inl) | ι₂ | ¡ (absurd) | dist | ?
        | ⟨arrow, arrow⟩ (<f, g>) | [arrow, arrow] | Λ(arrow) (cur curry λ) | (arrow)
```
Objects are inferred by unification, so primitives carry no subscripts.

## Postfix script

```
\ f : A → B, a : A ⊢ B
f A B -> hyp
a A hyp
B goal
f a @
```
Types: `A B ->`, `A B /\` (`and`), `A B \/` (`or`), `A not`, `top`, `bot` (also `1`, `0`). Terms: `x A body lam`, `f a @`, `a b pair`, `p fst`, `p snd`, `unit`, `a inl`, `b inr`, `s x u y v case`, `z absurd`, `?`, `t A as`. Setup: `x A hyp`, `A goal`. Exactly one term must be left on the stack. Unknown words are names; the core postfix words work too. The full word table is on the reference page.

## How the meaning of a term is built (`toArrow`)

A context x₁:A₁ … xₙ:Aₙ is the object `((A₁ × A₂) × …) × Aₙ`, a single hypothesis is just A₁, and the empty context is 1. Then, for Γ ⊢ t : B, ⟦t⟧ : ⟦Γ⟧ → B:

| term | arrow |
|---|---|
| xᵢ | the projection (π₂ for the last, π₁ then on for earlier ones; id if alone) |
| λx:A. b | Λ(⟦b⟧), or Λ(⟦b⟧ ∘ π₂) when Γ is empty (1 × A → A) |
| f a | ev ∘ ⟨⟦f⟧, ⟦a⟧⟩ |
| (a, b) / fst p / snd p | ⟨⟦a⟧, ⟦b⟧⟩ / π₁ ∘ ⟦p⟧ / π₂ ∘ ⟦p⟧ |
| () | ! |
| inl a / inr b | ι₁ ∘ ⟦a⟧ / ι₂ ∘ ⟦b⟧ |
| case s of inl x ⇒ u \| inr y ⇒ v | [⟦u⟧, ⟦v⟧] ∘ dist ∘ ⟨id, ⟦s⟧⟩, or [⟦u⟧, ⟦v⟧] ∘ ⟦s⟧ when Γ is empty |
| absurd z | ¡ ∘ ⟦z⟧ |
| ? (goal n) | ?n : ⟦Γ⟧ → B |

`dist : Γ × (A + B) → Γ × A + Γ × B` exists in every cartesian closed category with coproducts (Γ × − has a right adjoint, so it preserves sums).

## The equations (`simplify`)

Rewrites applied until none fits (the page lists which ones were used): `id ∘ f = f`; `π₁ ∘ ⟨f, g⟩ = f`; `π₂ ∘ ⟨f, g⟩ = g`; `⟨π₁ ∘ h, π₂ ∘ h⟩ = h` and `⟨π₁, π₂⟩ = id`; `⟨f, g⟩ ∘ h = ⟨f ∘ h, g ∘ h⟩` (only when f and g end in a projection, so it shrinks); `! ∘ f = !`, `!₁ = id`; `ev ∘ ⟨Λf ∘ h, k⟩ = f ∘ ⟨h, k⟩` (β); `Λ(ev ∘ ⟨f ∘ π₁, π₂⟩) = f` (η); `[f, g] ∘ ι₁ = f`, `[f, g] ∘ ι₂ = g`, `[ι₁, ι₂] = id`; `[f, g] ∘ dist ∘ ⟨h, ι₁ ∘ k⟩ = f ∘ ⟨h, k⟩` (and ι₂); `[f ∘ π₂, g ∘ π₂] ∘ dist = [f, g] ∘ π₂`; `f ∘ ¡ = ¡`. This is a simplifier, not a decision procedure for equality of arrows.

## From an arrow to a program (`arrowToTerm`)

The arrow is parsed, typed by unification against ⟦Γ⟧ → goal (or, for a closed goal X → Y, against X → Y), then applied to the tuple of the context's variables with: `id t = t`, `(g ∘ f) t = g (f t)`, `π₁ t = fst t`, `⟨f, g⟩ t = (f t, g t)`, `! t = ()`, `Λ(f) t = λy. f (t, y)`, `ev t = (fst t) (snd t)`, `ι₁ t = inl t`, `[f, g] t = case t of inl a ⇒ f a | inr b ⇒ g b`, `¡ t = absurd t`, `dist t = case snd t of inl a ⇒ inl (fst t, a) | inr b ⇒ inr (fst t, b)`. The result is normalised (β plus the commuting conversions for case) and its binders renamed after their types.

## Proof search (`search`)

A decision procedure for intuitionistic propositional logic: goal-directed search in a G3i-style sequent calculus. Invertible rules first (→R, ∧R, ⊤R, ∧L, ⊤L, ∨L), then the choices (∨R left or right, →L on each implication, those ending in the goal first). Hypotheses carry the term that proves them, so a found proof is a program. Loop checking (a sequent, with hypotheses as a set, may not repeat on a branch) makes it terminate; a budget turns very large searches into "unknown". `classical` checks truth tables, for comparison.

## Code (`curry-howard/chl.js`, global `CHL`, also `require`-able in Node)

| Name | What it does |
|---|---|
| `TV Arr Prod Sum Top Bot Not`, `tyEq`, `showTy(T, mode)` | types; modes `logic`, `type`, `object`, `ascii` |
| `parseType`, `parseSequent`, `showSequent` | reading and writing types and sequents |
| `parseTerm`, `showTerm`, `termParts` | raw terms `{k: var lam app pair fst snd unit inl inr case absurd hole, T?}`; `termParts` gives pieces with node ids for the page |
| `elaborate(raw, hyps, goal)` | bidirectional checker; returns `{root, holes, complete}` with `id`, `path`, `ctx`, `ty` on every node and holes numbered |
| `toRaw(typed)` | back to a raw term that re-checks to the same thing (adds `T` only where needed) |
| `RULES`, `applyRule(id, hole, extra)`, `suggest`, `useHyp(x, hole)` | the rules as hole fillers |
| `getAt`, `setAt`, `holesOf` | editing by path |
| `subst`, `step`, `normalize`, `countRedexes`, `termKey`, `prettify`, `tidy` | reduction, α-invariant keys, readable names |
| `search(hyps, goal, budget)`, `classical` | proof search, truth tables |
| `toArrow`, `simplify`, `LAWS`, `arrowParts`, `showArrow`, `sig`, `ctxObj` | terms to arrows, equations, printing |
| `parseArrow`, `typeArrow`, `applyArrow`, `arrowToTerm` | arrows to terms |
| `VOCAB`, `toScript`, `fromScript` | the postfix script |

`lessons.js` (global `CHLLessons`) holds the steps; `ui.js` the page. State is saved in `localStorage` under `computer_science_explorations-curry-howard`.
