// A small pure type system (PTS) checker for the lambda cube.
//
// Sorts * (types) and □ (kinds), one axiom * : □, and Π-rules (s1, s2)
// chosen from the three axes of the cube. (*,*) is always on.
//   (□,*)  terms depending on types   polymorphism        λ2
//   (□,□)  types depending on types   type operators      λω̲
//   (*,□)  types depending on terms   dependent types     λP
//
// Terms:  { t: 'sort', s }  { t: 'var', n }  { t: 'pi', x, A, B }
//         { t: 'lam', x, A, b }  { t: 'app', f, a }  { t: 'hole' }
(function (global) {
'use strict';

const STAR = '*', BOX = '□';
const Sort = s => ({ t: 'sort', s });
const Var = n => ({ t: 'var', n });
const Pi = (x, A, B) => ({ t: 'pi', x, A, B });
const Lam = (x, A, b) => ({ t: 'lam', x, A, b });
const App = (f, a) => ({ t: 'app', f, a });
const Hole = () => ({ t: 'hole' });

const AXES = [
  { key: 'poly', rule: [BOX, STAR], name: 'Polymorphism', desc: 'terms depending on types', sym: '(□,*)' },
  { key: 'oper', rule: [BOX, BOX], name: 'Type operators', desc: 'types depending on types', sym: '(□,□)' },
  { key: 'dep', rule: [STAR, BOX], name: 'Dependent types', desc: 'types depending on terms', sym: '(*,□)' }
];
const CORNERS = [
  { id: 'λ→', axes: [], name: 'Simply typed λ-calculus' },
  { id: 'λ2', axes: ['poly'], name: 'System F' },
  { id: 'λω̲', axes: ['oper'], name: 'Weak λω (type operators)' },
  { id: 'λω', axes: ['poly', 'oper'], name: 'System Fω' },
  { id: 'λP', axes: ['dep'], name: 'LF (dependent types)' },
  { id: 'λP2', axes: ['poly', 'dep'], name: 'Dependent + polymorphic' },
  { id: 'λPω̲', axes: ['oper', 'dep'], name: 'Dependent + operators' },
  { id: 'λC', axes: ['poly', 'oper', 'dep'], name: 'Calculus of Constructions' }
];
const cornerOf = axes => CORNERS.find(c => c.axes.length === axes.length && c.axes.every(a => axes.includes(a)));
const axisOfRule = (s1, s2) => s1 === STAR && s2 === STAR ? null : AXES.find(a => a.rule[0] === s1 && a.rule[1] === s2).key;

// ---------- parsing (conventional syntax) ----------
class ParseError extends Error { constructor(msg, pos) { super(msg); this.pos = pos; } }
function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '-' && src[i + 1] === '-') { while (i < src.length && src[i] !== '\n') i++; continue; }
    const two = src.slice(i, i + 2);
    if (two === '->') { toks.push({ k: '->', pos: i }); i += 2; continue; }
    if (two === ':=') { toks.push({ k: ':=', pos: i }); i += 2; continue; }
    if (two === '[]') { toks.push({ k: 'box', pos: i }); i += 2; continue; }
    if (c === '→') { toks.push({ k: '->', pos: i }); i++; continue; }
    if (c === '\\' || c === 'λ') { toks.push({ k: 'lam', pos: i }); i++; continue; }
    if (c === 'Π' || c === '∀') { toks.push({ k: 'pi', pos: i }); i++; continue; }
    if (c === '□') { toks.push({ k: 'box', pos: i }); i++; continue; }
    if (c === '*' || c === '★') { toks.push({ k: 'star', pos: i }); i++; continue; }
    if ('().:,?'.includes(c)) { toks.push({ k: c, pos: i }); i++; continue; }
    const m = /^[A-Za-z_0-9][A-Za-z_0-9']*/.exec(src.slice(i));
    if (m) {
      const w = m[0];
      if (w === 'forall' || w === 'Pi') toks.push({ k: 'pi', pos: i });
      else if (w === 'fun' || w === 'lambda') toks.push({ k: 'lam', pos: i });
      else if (w === 'Type') toks.push({ k: 'star', pos: i });
      else if (w === 'Kind' || w === 'BOX') toks.push({ k: 'box', pos: i });
      else toks.push({ k: 'id', v: w, pos: i });
      i += w.length; continue;
    }
    throw new ParseError(`Unexpected character "${c}"`, i);
  }
  toks.push({ k: 'eof', pos: src.length });
  return toks;
}
function parse(src) {
  const toks = lex(src);
  let p = 0;
  const peek = (o = 0) => toks[p + o];
  const eat = k => { const t = toks[p]; if (t.k !== k) throw new ParseError(`Expected ${k === 'id' ? 'a name' : '"' + k + '"'} but found ${t.k === 'eof' ? 'the end' : t.k === 'id' ? '"' + t.v + '"' : '"' + t.k + '"'}`, t.pos); p++; return t; };
  // binders:  x y : A   or   (x : A) (y z : B)
  function binders() {
    const out = [];
    if (peek().k === '(') {
      while (peek().k === '(') {
        eat('(');
        const names = [];
        while (peek().k === 'id') names.push(eat('id').v);
        if (!names.length) throw new ParseError('Expected a variable name', peek().pos);
        eat(':');
        const A = term();
        eat(')');
        for (const n of names) out.push([n, A]);
      }
    } else {
      const names = [];
      while (peek().k === 'id') names.push(eat('id').v);
      if (!names.length) throw new ParseError('Expected a variable name after λ or Π', peek().pos);
      eat(':');
      const A = term();
      for (const n of names) out.push([n, A]);
    }
    return out;
  }
  function term() {
    const t = peek();
    if (t.k === 'lam' || t.k === 'pi') {
      p++;
      const bs = binders();
      if (peek().k === '.' || peek().k === ',') p++; else if (peek().k === '->' && t.k === 'lam') p++; else eat('.');
      const body = term();
      return bs.reduceRight((acc, [x, A]) => t.k === 'lam' ? Lam(x, A, acc) : Pi(x, A, acc), body);
    }
    // Dependent arrow (x : A) -> B
    if (t.k === '(' && peek(1).k === 'id') {
      let q = p + 1;
      while (toks[q].k === 'id') q++;
      if (toks[q].k === ':') {
        const save = p;
        const bs = binders();
        if (peek().k === '->') { p++; const B = term(); return bs.reduceRight((acc, [x, A]) => Pi(x, A, acc), B); }
        p = save;
      }
    }
    const left = application();
    if (peek().k === '->') { p++; const right = term(); return Pi('_', left, right); }
    return left;
  }
  function application() {
    let f = atom();
    for (;;) {
      const k = peek().k;
      if (k === 'id' || k === 'star' || k === 'box' || k === '(' || k === '?') f = App(f, atom());
      else if (k === 'lam' || k === 'pi') { f = App(f, term()); return f; }
      else return f;
    }
  }
  function atom() {
    const t = peek();
    if (t.k === 'id') { p++; return Var(t.v); }
    if (t.k === 'star') { p++; return Sort(STAR); }
    if (t.k === 'box') { p++; return Sort(BOX); }
    if (t.k === '?') { p++; return Hole(); }
    if (t.k === '(') { p++; const e = term(); eat(')'); return e; }
    throw new ParseError(t.k === 'eof' ? 'The term ends too early' : `Unexpected ${t.k === 'id' ? t.v : t.k}`, t.pos);
  }
  const e = term();
  if (peek().k !== 'eof') throw new ParseError(`Unexpected ${peek().k === 'id' ? '"' + peek().v + '"' : '"' + peek().k + '"'} (missing parentheses?)`, peek().pos);
  return e;
}
// Context: one entry per line.   name : Type     name := term     name : Type := term
function parseContext(src) {
  const out = [];
  src.split('\n').forEach((raw, li) => {
    const line = raw.replace(/--.*$/, '').trim();
    if (!line) return;
    const m = /^([A-Za-z_0-9][A-Za-z_0-9']*)\s*(:=|:)\s*(.*)$/.exec(line);
    if (!m) throw new ParseError(`Line ${li + 1}: write "name : type" or "name := term"`, 0, li);
    const [, n, op, rest] = m;
    const wrap = f => { try { return f(); } catch (e) { e.message = `Line ${li + 1} (${n}): ${e.message}`; e.line = li; throw e; } };
    if (op === ':=') out.push({ n, def: wrap(() => parse(rest)), line: li });
    else {
      const k = rest.indexOf(':=');
      if (k >= 0) out.push({ n, type: wrap(() => parse(rest.slice(0, k))), def: wrap(() => parse(rest.slice(k + 2))), line: li });
      else out.push({ n, type: wrap(() => parse(rest)), line: li });
    }
  });
  return out;
}

// ---------- printing ----------
function free(t, acc) {
  acc = acc || new Set();
  switch (t.t) {
    case 'var': acc.add(t.n); break;
    case 'pi': case 'lam': { free(t.A, acc); const inner = free(t.t === 'pi' ? t.B : t.b); inner.delete(t.x); inner.forEach(v => acc.add(v)); break; }
    case 'app': free(t.f, acc); free(t.a, acc); break;
  }
  return acc;
}
const occurs = (x, t) => free(t).has(x);
function show(t, prec) {
  prec = prec || 0;
  const par = (s, need) => need ? '(' + s + ')' : s;
  switch (t.t) {
    case 'sort': return t.s;
    case 'var': return t.n;
    case 'hole': return '?';
    case 'app': return par(show(t.f, 2) + ' ' + show(t.a, 3), prec > 2);
    case 'lam': {
      let s = 'λ' + t.x + ':' + show(t.A, 1);
      let b = t.b;
      while (b.t === 'lam' && false) b = b.b;
      return par(s + '. ' + show(b, 0), prec > 0);
    }
    case 'pi':
      if (!occurs(t.x, t.B)) return par(show(t.A, 1) + ' → ' + show(t.B, 0), prec > 0);
      return par('Π' + t.x + ':' + show(t.A, 1) + '. ' + show(t.B, 0), prec > 0);
  }
  return '?';
}
// ASCII form (for the editable text boxes).
function showAscii(t) { return show(t).replace(/λ/g, '\\').replace(/Π/g, 'Π').replace(/→/g, '->'); }

// ---------- substitution and equality ----------
function fresh(x, avoid) { let y = x === '_' ? 'x' : x; while (avoid.has(y)) y += '\''; return y; }
function subst(t, x, s, fvS) {
  fvS = fvS || free(s);
  switch (t.t) {
    case 'var': return t.n === x ? s : t;
    case 'sort': case 'hole': return t;
    case 'app': return App(subst(t.f, x, s, fvS), subst(t.a, x, s, fvS));
    case 'pi': case 'lam': {
      const A = subst(t.A, x, s, fvS);
      let y = t.x, body = t.t === 'pi' ? t.B : t.b;
      if (y === x) return t.t === 'pi' ? Pi(y, A, body) : Lam(y, A, body);
      if (fvS.has(y) && occurs(x, body)) {
        const ny = fresh(y, new Set([...fvS, ...free(body), x]));
        body = subst(body, y, Var(ny));
        y = ny;
      }
      body = subst(body, x, s, fvS);
      return t.t === 'pi' ? Pi(y, A, body) : Lam(y, A, body);
    }
  }
  return t;
}
function alphaEq(a, b, ea, eb) {
  ea = ea || []; eb = eb || [];
  if (a.t !== b.t) return false;
  switch (a.t) {
    case 'sort': return a.s === b.s;
    case 'hole': return false;
    case 'var': {
      const i = ea.lastIndexOf(a.n), j = eb.lastIndexOf(b.n);
      return i === -1 && j === -1 ? a.n === b.n : i === j;
    }
    case 'app': return alphaEq(a.f, b.f, ea, eb) && alphaEq(a.a, b.a, ea, eb);
    case 'pi': return alphaEq(a.A, b.A, ea, eb) && alphaEq(a.B, b.B, [...ea, a.x], [...eb, b.x]);
    case 'lam': return alphaEq(a.A, b.A, ea, eb) && alphaEq(a.b, b.b, [...ea, a.x], [...eb, b.x]);
  }
  return false;
}

// ---------- reduction ----------
class OutOfFuel extends Error {}
function lookupDef(defs, n, bound) { if (bound && bound.has(n)) return null; return defs.get(n) || null; }
function whnf(t, defs, fuel, bound) {
  for (;;) {
    if (fuel.n-- <= 0) throw new OutOfFuel('Gave up reducing after too many steps.');
    if (t.t === 'var') { const d = lookupDef(defs, t.n, bound); if (d) { t = d; continue; } return t; }
    if (t.t === 'app') {
      const f = whnf(t.f, defs, fuel, bound);
      if (f.t === 'lam') { t = subst(f.b, f.x, t.a); continue; }
      return f === t.f ? t : App(f, t.a);
    }
    return t;
  }
}
function nf(t, defs, fuel, bound) {
  fuel = fuel || { n: 20000 };
  bound = bound || new Set();
  t = whnf(t, defs, fuel, bound);
  switch (t.t) {
    case 'app': return App(nf(t.f, defs, fuel, bound), nf(t.a, defs, fuel, bound));
    case 'lam': case 'pi': {
      const nb = new Set(bound); nb.add(t.x);
      const A = nf(t.A, defs, fuel, bound), body = nf(t.t === 'pi' ? t.B : t.b, defs, fuel, nb);
      return t.t === 'pi' ? Pi(t.x, A, body) : Lam(t.x, A, body);
    }
  }
  return t;
}
function convertible(a, b, defs) {
  if (alphaEq(a, b)) return true;
  return alphaEq(nf(a, defs), nf(b, defs));
}
// One leftmost-outermost step: β (or δ: unfold a definition when unfold is on).
function step(t, defs, unfold, bound) {
  bound = bound || new Set();
  switch (t.t) {
    case 'var': { const d = unfold && lookupDef(defs, t.n, bound); return d ? { t: d, kind: 'δ', what: t.n } : null; }
    case 'app': {
      if (t.f.t === 'lam') return { t: subst(t.f.b, t.f.x, t.a), kind: 'β', what: show(t.f) };
      const sf = step(t.f, defs, unfold, bound);
      if (sf) return { ...sf, t: App(sf.t, t.a) };
      const sa = step(t.a, defs, unfold, bound);
      return sa ? { ...sa, t: App(t.f, sa.t) } : null;
    }
    case 'lam': case 'pi': {
      const sA = step(t.A, defs, unfold, bound);
      if (sA) return { ...sA, t: t.t === 'pi' ? Pi(t.x, sA.t, t.B) : Lam(t.x, sA.t, t.b) };
      const nb = new Set(bound); nb.add(t.x);
      const sb = step(t.t === 'pi' ? t.B : t.b, defs, unfold, nb);
      return sb ? { ...sb, t: t.t === 'pi' ? Pi(t.x, t.A, sb.t) : Lam(t.x, t.A, sb.t) } : null;
    }
  }
  return null;
}
function evaluate(t, defs, opts) {
  const o = Object.assign({ unfold: true, max: 200 }, opts || {});
  const steps = [{ t, kind: null }];
  let cur = t;
  for (let i = 0; i < o.max; i++) {
    const s = step(cur, defs, o.unfold);
    if (!s) return { steps, done: true };
    cur = s.t;
    steps.push(s);
  }
  return { steps, done: false };
}

// ---------- type checking ----------
class TypeErr extends Error { constructor(msg, term, hint) { super(msg); this.term = term; this.hint = hint; } }
// A checker for one cube corner. Records a derivation tree and the Π-rules used.
class Checker {
  constructor(axes) {
    this.axes = new Set(axes);
    this.used = new Set();
    this.fuel = { n: 60000 };
  }
  allowed(s1, s2) { const k = axisOfRule(s1, s2); return k === null || this.axes.has(k); }
  defsOf(ctx) { const m = new Map(); for (const e of ctx) if (e.def) m.set(e.n, e.def); return m; }
  whnf(t, ctx) { return whnf(t, this.defsOf(ctx), this.fuel, new Set(ctx.filter(e => !e.def && e.bound).map(e => e.n))); }
  conv(a, b, ctx) {
    if (alphaEq(a, b)) return true;
    const defs = this.defsOf(ctx);
    // Bound variables (binders under check) shadow definitions of the same name.
    for (const e of ctx) if (e.bound) defs.delete(e.n);
    return alphaEq(nf(a, defs, this.fuel), nf(b, defs, this.fuel));
  }
  sortOf(t, ctx, node, what) {
    const r = this.infer(t, ctx);
    node.kids.push(r.node);
    const s = this.whnf(r.type, ctx);
    if (s.t !== 'sort') throw new TypeErr(`${what} ${show(t)} has type ${show(r.type)}, which is not a sort (* or □), so it cannot be used as a type.`, t);
    return s.s;
  }
  infer(t, ctx) {
    const node = { term: t, type: null, rule: '', note: '', kids: [], depth: ctx.filter(e => e.bound).length, ctxNew: ctx.filter(e => e.bound) };
    const done = type => { node.type = type; return { type, node }; };
    switch (t.t) {
      case 'hole': throw new TypeErr('There is a hole ? here. Fill it with a term (drag one from the palette).', t);
      case 'sort':
        if (t.s === STAR) { node.rule = 'Axiom'; node.note = '* : □'; return done(Sort(BOX)); }
        throw new TypeErr('□ has no type. It is the top of the tower: allowing □ : □ (“the type of all types”) would make the logic inconsistent (Girard’s paradox).', t);
      case 'var': {
        for (let i = ctx.length - 1; i >= 0; i--) {
          const e = ctx[i];
          if (e.n === t.n) { node.rule = e.bound ? 'Variable' : e.def ? 'Definition' : 'Constant'; node.note = e.bound ? 'from the binder' : e.def ? 'from the context (a definition)' : 'declared in the context'; return done(e.type); }
        }
        throw new TypeErr(`Unknown name ${t.n}. Declare it in the context (e.g. ${t.n} : *) or bind it with λ or Π.`, t);
      }
      case 'pi': {
        node.rule = 'Π-formation';
        const { x, ctx2, body } = this.enter(t.x, t.A, t.B, ctx);
        const s1 = this.sortOf(t.A, ctx, node, 'The domain');
        const s2 = this.sortOf(body, ctx2, node, 'The body');
        node.note = `(${s1}, ${s2})`;
        if (!this.allowed(s1, s2)) {
          const ax = AXES.find(a => a.rule[0] === s1 && a.rule[1] === s2);
          throw new TypeErr(`${show(t)} needs the rule (${s1}, ${s2}): ${ax.desc} (${ax.name.toLowerCase()}). This corner of the cube does not have it.`, t, ax.key);
        }
        const k = axisOfRule(s1, s2);
        if (k) this.used.add(k);
        void x;
        return done(Sort(s2));
      }
      case 'lam': {
        node.rule = 'Abstraction';
        const { x, ctx2, body } = this.enter(t.x, t.A, t.b, ctx);
        this.sortOf(t.A, ctx, node, 'The parameter type');
        const rb = this.infer(body, ctx2);
        node.kids.push(rb.node);
        const ty = Pi(x, t.A, rb.type);
        // The function type itself must be allowed: this is where the cube's rules bite.
        const rf = this.infer(ty, ctx);
        rf.node.note = (rf.node.note || '') + ' — the function’s own type must be well-formed';
        node.kids.push(rf.node);
        return done(ty);
      }
      case 'app': {
        node.rule = 'Application';
        const rf = this.infer(t.f, ctx);
        node.kids.push(rf.node);
        const fty = this.whnf(rf.type, ctx);
        if (fty.t !== 'pi') throw new TypeErr(`${show(t.f)} has type ${show(rf.type)}, which is not a function type, so it cannot be applied to ${show(t.a)}.`, t);
        const ra = this.infer(t.a, ctx);
        node.kids.push(ra.node);
        if (!this.conv(ra.type, fty.A, ctx)) throw new TypeErr(`${show(t.f)} expects an argument of type ${show(fty.A)}, but ${show(t.a)} has type ${show(ra.type)}.`, t);
        if (!alphaEq(ra.type, fty.A)) node.note = `conversion: ${show(ra.type)} ≡ ${show(fty.A)}`;
        return done(subst(fty.B, fty.x, t.a));
      }
    }
    throw new TypeErr('Unknown term', t);
  }
  // Go under a binder, renaming it if the name is already taken in the context.
  enter(x, A, body, ctx) {
    if (x !== '_' && ctx.some(e => e.n === x)) {
      const taken = new Set([...ctx.map(e => e.n), ...free(body)]);
      const y = fresh(x, taken);
      body = subst(body, x, Var(y));
      x = y;
    }
    return { x, body, ctx2: [...ctx, { n: x, type: A, bound: true }] };
  }
}
// Check a whole context, then a term.
function checkContext(entries, axes) {
  const ch = new Checker(axes);
  const ctx = [];
  const results = [];
  for (const e of entries) {
    try {
      let type = e.type;
      if (type) { const s = ch.whnf(ch.infer(type, ctx).type, ctx); if (s.t !== 'sort') throw new TypeErr(`${show(type)} is not a type (its type is ${show(s)}, not a sort)`, type); }
      if (e.def) {
        const r = ch.infer(e.def, ctx);
        if (type && !ch.conv(r.type, type, ctx)) throw new TypeErr(`the definition has type ${show(r.type)}, not ${show(type)}`, e.def);
        type = type || r.type;
      }
      ctx.push({ n: e.n, type, def: e.def || null });
      results.push({ n: e.n, ok: true, type, line: e.line });
    } catch (err) {
      if (!(err instanceof TypeErr) && !(err instanceof OutOfFuel)) throw err;
      results.push({ n: e.n, ok: false, error: err.message, hint: err.hint, line: e.line });
      return { ctx, results, ok: false, used: ch.used };
    }
  }
  return { ctx, results, ok: true, used: ch.used };
}
function check(term, ctx, axes, expected) {
  const ch = new Checker(axes);
  try {
    const r = ch.infer(term, ctx);
    const out = { ok: true, type: r.type, tree: r.node, used: ch.used };
    if (expected) {
      const re = ch.infer(expected, ctx);
      const s = ch.whnf(re.type, ctx);
      if (s.t !== 'sort') throw new TypeErr(`The expected type ${show(expected)} is not a type.`, expected);
      out.matches = ch.conv(r.type, expected, ctx);
    }
    return out;
  } catch (err) {
    if (err instanceof TypeErr || err instanceof OutOfFuel) return { ok: false, error: err.message, hint: err.hint, at: err.term, used: ch.used };
    throw err;
  }
}
// The smallest corner a term needs: try the full cube and read off the rules used.
function minimalCorner(term, entries, expected) {
  const all = AXES.map(a => a.key);
  const c = checkContext(entries, all);
  if (!c.ok) return null;
  const r = check(term, c.ctx, all, expected);
  if (!r.ok) return null;
  const need = new Set([...c.used, ...r.used]);
  return { corner: cornerOf([...need]), termOnly: cornerOf([...r.used]), ctxOnly: cornerOf([...c.used]) };
}

// ---------- postfix form ----------
const W = Postfix.word;
const isTerm = v => v && typeof v === 'object' && typeof v.t === 'string';
function popTerm(vm) {
  const v = vm.pop();
  if (isTerm(v)) return v;
  if (typeof v === 'string' || typeof v === 'number') return Var(String(v));
  vm.fail(`Expected a term, got ${Postfix.show(v)}`);
}
function popName(vm) {
  const v = vm.pop();
  if (isTerm(v) && v.t === 'var') return v.n;
  if (typeof v === 'string') return v;
  vm.fail(`Expected a variable name, got ${isTerm(v) ? show(v) : Postfix.show(v)}`);
}
const VOCAB = {
  '*': W('( -- * )', 'The sort of types.', vm => vm.push(Sort(STAR))),
  box: W('( -- □ )', 'The sort of kinds.', vm => vm.push(Sort(BOX))),
  '□': W('( -- □ )', 'The sort of kinds.', vm => vm.push(Sort(BOX))),
  '?': W('( -- ? )', 'A hole to fill in later.', vm => vm.push(Hole())),
  lam: W('( x A body -- λx:A. body )', 'Abstraction.', vm => { const b = popTerm(vm), A = popTerm(vm), x = popName(vm); vm.push(Lam(x, A, b)); }),
  pi: W('( x A B -- Πx:A. B )', 'Dependent function type.', vm => { const B = popTerm(vm), A = popTerm(vm), x = popName(vm); vm.push(Pi(x, A, B)); }),
  '->': W('( A B -- A → B )', 'Function type (a Π whose body does not use its variable).', vm => { const B = popTerm(vm), A = popTerm(vm); vm.push(Pi('_', A, B)); }),
  '@': W('( f a -- f a )', 'Application.', vm => { const a = popTerm(vm), f = popTerm(vm); vm.push(App(f, a)); }),
  decl: W('( name type -- )', 'Declare a constant in the context: Nat * decl.', vm => { const T = popTerm(vm), n = popName(vm); vm.ctx.entries.push({ n, type: T }); }),
  def: W('( name term -- )', 'Define a name: id A * x A x lam lam def.', vm => { const d = popTerm(vm), n = popName(vm); vm.ctx.entries.push({ n, def: d }); }),
  expect: W('( term type -- term )', 'Optional: the type the term should have.', vm => { const T = popTerm(vm); vm.ctx.expected = T; })
};
function toPostfix(t) {
  const name = n => Postfix.lit(n, VOCAB);
  switch (t.t) {
    case 'sort': return t.s === STAR ? '*' : 'box';
    case 'var': return name(t.n);
    case 'hole': return '?';
    case 'app': return `${toPostfix(t.f)} ${toPostfix(t.a)} @`;
    case 'lam': return `${name(t.x)} ${toPostfix(t.A)} ${toPostfix(t.b)} lam`;
    case 'pi': return occurs(t.x, t.B) ? `${name(t.x)} ${toPostfix(t.A)} ${toPostfix(t.B)} pi` : `${toPostfix(t.A)} ${toPostfix(t.B)} ->`;
  }
  return '?';
}
function setupToPostfix(entries, term, expected) {
  const lines = ['\\ context'];
  for (const e of entries) {
    if (e.def) lines.push(`${Postfix.lit(e.n, VOCAB)} ${toPostfix(e.def)} def`);
    else lines.push(`${Postfix.lit(e.n, VOCAB)} ${toPostfix(e.type)} decl`);
  }
  lines.push('', '\\ term');
  lines.push(term ? toPostfix(term) : '?');
  if (expected) lines.push(`${toPostfix(expected)} expect`);
  return lines.join('\n') + '\n';
}
function setupFromPostfix(src) {
  const ctx = { entries: [], expected: null };
  const r = Postfix.run(src, VOCAB, { ctx, onUnknown: (n, vm) => vm.push(Var(n)) });
  if (!r.ok) return r;
  const terms = r.stack.map(v => isTerm(v) ? v : Var(String(v)));
  if (terms.length > 1) return { ok: false, error: new Postfix.PostfixError(`${terms.length} terms are left on the stack; leave exactly one (the term to check). Missing an @ or lam?`) };
  return { ok: true, entries: ctx.entries, term: terms[0] || Hole(), expected: ctx.expected };
}
function contextToText(entries) {
  return entries.map(e => e.def && e.type ? `${e.n} : ${showAscii(e.type)} := ${showAscii(e.def)}` : e.def ? `${e.n} := ${showAscii(e.def)}` : `${e.n} : ${showAscii(e.type)}`).join('\n');
}

// ---------- tree paths (for the block editor) ----------
const KIDS = { pi: ['A', 'B'], lam: ['A', 'b'], app: ['f', 'a'] };
function getAt(t, path) { for (const k of path) t = t[k]; return t; }
function setAt(t, path, v) {
  if (!path.length) return v;
  const [k, ...rest] = path;
  return Object.assign({}, t, { [k]: setAt(t[k], rest, v) });
}
function scopeAt(t, path) {
  const names = [];
  for (const k of path) {
    if ((t.t === 'lam' && k === 'b') || (t.t === 'pi' && k === 'B')) if (t.x !== '_') names.push(t.x);
    t = t[k];
  }
  return names;
}

global.PTS = { STAR, BOX, Sort, Var, Pi, Lam, App, Hole, AXES, CORNERS, cornerOf, ParseError, parse, parseContext, show, showAscii, free, occurs,
  subst, alphaEq, whnf, nf, step, evaluate, convertible, TypeErr, Checker, checkContext, check, minimalCorner,
  VOCAB, toPostfix, setupToPostfix, setupFromPostfix, contextToText, KIDS, getAt, setAt, scopeAt };
})(typeof window !== 'undefined' ? window : globalThis);
