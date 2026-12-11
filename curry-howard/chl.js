// The Curry–Howard–Lambek correspondence, as code. One typed term is read
// three ways:
//   a proof in natural deduction   (propositions: →  ∧  ∨  ⊤  ⊥)
//   a program in the typed λ-calculus (types:    →  ×  +  1  0)
//   an arrow in a bicartesian closed category (objects: ⇒ × + 1 0)
// This file holds the types, the term language (parser, bidirectional
// checker, printer, normaliser), proof search, the translation of terms
// into arrows and back, the arrow equations, and the postfix script words.
// It has no DOM code and loads in Node: require('./curry-howard/chl.js').
// Global: CHL. Reference: docs/curry-howard.md.
(function (global) {
'use strict';

// ===================================================================== types
const TV = n => ({ t: 'var', n });
const Arr = (a, b) => ({ t: 'arr', a, b });
const Prod = (a, b) => ({ t: 'prod', a, b });
const Sum = (a, b) => ({ t: 'sum', a, b });
const Top = { t: 'top' }, Bot = { t: 'bot' };
const Not = a => Arr(a, Bot);

function tyEq(a, b) {
  if (a === b) return true;
  if (!a || !b || a.t !== b.t) return false;
  switch (a.t) {
    case 'var': return a.n === b.n;
    case 'meta': return a.id === b.id;
    case 'top': case 'bot': return true;
    default: return tyEq(a.a, b.a) && tyEq(a.b, b.b);
  }
}
function tyVars(T, out) {
  out = out || new Set();
  if (T.t === 'var') out.add(T.n);
  else if (T.a) { tyVars(T.a, out); tyVars(T.b, out); }
  return out;
}

// Three notations for the same type.
const NOTATION = {
  logic: { arr: '→', prod: '∧', sum: '∨', top: '⊤', bot: '⊥' },
  type: { arr: '→', prod: '×', sum: '+', top: '1', bot: '0' },
  object: { arr: '⇒', prod: '×', sum: '+', top: '1', bot: '0' },
  ascii: { arr: '->', prod: '/\\', sum: '\\/', top: 'True', bot: 'False' }
};
function showTy(T, mode, p) {
  mode = mode || 'logic'; p = p || 0;
  const N = NOTATION[mode];
  let s, q;
  switch (T.t) {
    case 'var': return T.n;
    case 'meta': return '?' + T.id;
    case 'top': return N.top;
    case 'bot': return N.bot;
    case 'arr':
      if ((mode === 'logic' || mode === 'ascii') && T.b.t === 'bot' && T.a.t !== 'bot') { s = (mode === 'ascii' ? '~' : '¬') + showTy(T.a, mode, 4); q = 4; }
      else { s = showTy(T.a, mode, 2) + ' ' + N.arr + ' ' + showTy(T.b, mode, 1); q = 1; }
      break;
    case 'sum': {
      // ∧ binds tighter than ∨, but parentheses read better when they mix
      const side = (X, pp) => X.t === 'prod' ? '(' + showTy(X, mode) + ')' : showTy(X, mode, pp);
      s = side(T.a, 3) + ' ' + N.sum + ' ' + side(T.b, 2); q = 2; break;
    }
    case 'prod': s = showTy(T.a, mode, 4) + ' ' + N.prod + ' ' + showTy(T.b, mode, 3); q = 3; break;
    default: return '?';
  }
  return q < p ? '(' + s + ')' : s;
}

// ===================================================================== lexer
class SyntaxErr extends Error { constructor(msg, at) { super(msg); this.at = at; } }
const SYMS = ['|-', '->', '=>', '/\\', '\\/', '<', '>', '⊢', '→', '⇒', '∧', '∨', '&', '*', '×', '+', '~', '¬', '(', ')', '⟨', '⟩',
  '[', ']', ',', ':', '.', '∘', '?', '!', '¡', '⊤', '⊥', 'λ', '\\', 'Λ', '|'];
function lex(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith('--', i) && !src.startsWith('-->', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (/\d/.test(c)) { let j = i; while (j < src.length && /\d/.test(src[j])) j++; toks.push({ k: 'num', v: src.slice(i, j), at: i }); i = j; continue; }
    const m = /^[\p{L}_][\p{L}\p{N}_']*/u.exec(src.slice(i));
    if (m && c !== 'λ' && c !== 'Λ') { toks.push({ k: 'id', v: m[0], at: i }); i += m[0].length; continue; }
    const s = SYMS.find(x => src.startsWith(x, i));
    if (!s) throw new SyntaxErr(`Unexpected "${c}"`, i);
    toks.push({ k: 'sym', v: s, at: i }); i += s.length;
  }
  toks.push({ k: 'end', v: '', at: src.length });
  return toks;
}
class Reader {
  constructor(src) { this.src = src; this.toks = lex(src); this.i = 0; }
  peek(o) { return this.toks[this.i + (o || 0)]; }
  next() { return this.toks[this.i++]; }
  is(...vs) { const t = this.peek(); return (t.k === 'sym' || t.k === 'id' || t.k === 'num') && vs.includes(t.v); }
  eat(...vs) { if (this.is(...vs)) return this.next(); return null; }
  want(...vs) { const t = this.eat(...vs); if (!t) this.fail(`Expected "${vs[0]}"`); return t; }
  fail(msg, t) { t = t || this.peek(); throw new SyntaxErr(msg + (t.k === 'end' ? ' at the end' : ` near "${t.v}"`), t.at); }
  done() { if (this.peek().k !== 'end') this.fail('Unexpected text'); }
}

// ===================================================================== type syntax
const TOP_NAMES = ['True', 'true', 'top', 'Top', 'Unit', 'unit'];
const BOT_NAMES = ['False', 'false', 'bot', 'Bot', 'Void', 'void'];
function readType(r) {
  const a = readSum(r);
  if (r.eat('->', '→', '=>', '⇒')) return Arr(a, readType(r));
  return a;
}
function readSum(r) {
  const a = readProd(r);
  if (r.eat('\\/', '∨', '+')) return Sum(a, readSum(r));
  return a;
}
function readProd(r) {
  const a = readUn(r);
  if (r.eat('/\\', '∧', '&', '*', '×')) return Prod(a, readProd(r));
  return a;
}
function readUn(r) {
  if (r.eat('~', '¬')) return Not(readUn(r));
  const t = r.peek();
  if (r.eat('(')) { const T = readType(r); r.want(')'); return T; }
  if (r.eat('⊤')) return Top;
  if (r.eat('⊥')) return Bot;
  if (t.k === 'num') { r.next(); if (t.v === '1') return Top; if (t.v === '0') return Bot; r.fail('The only number types are 1 and 0', t); }
  if (t.k === 'id' && !KEYWORDS.has(t.v)) {
    r.next();
    if (TOP_NAMES.includes(t.v)) return Top;
    if (BOT_NAMES.includes(t.v)) return Bot;
    return TV(t.v);
  }
  r.fail('Expected a type');
}
function parseType(src) { const r = new Reader(src); const T = readType(r); r.done(); return T; }

// A sequent: "x : A, B ⊢ C" or just "C". Unnamed hypotheses get names.
function parseSequent(src) {
  const parts = src.split(/⊢|\|-/);
  if (parts.length > 2) throw new SyntaxErr('Only one ⊢ is allowed', 0);
  const goal = parseType(parts[parts.length - 1]);
  const hyps = [];
  if (parts.length === 2 && parts[0].trim()) {
    for (const piece of splitTop(parts[0])) {
      const m = /^\s*([\p{L}_][\p{L}\p{N}_']*)\s*:(?!=)([\s\S]*)$/u.exec(piece);
      if (m && !KEYWORDS.has(m[1])) hyps.push({ x: m[1], ty: parseType(m[2]) });
      else { const ty = parseType(piece); hyps.push({ x: freshName(nameBase(ty), hyps.map(h => h.x)), ty }); }
    }
  }
  return { hyps, goal };
}
function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const c of s) {
    if (c === '(') depth++; else if (c === ')') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
function showSequent(hyps, goal, mode) {
  const l = hyps.map(h => h.x + ' : ' + showTy(h.ty, mode)).join(', ');
  return (l ? l + ' ' : '') + '⊢ ' + showTy(goal, mode);
}

// ===================================================================== terms
// Raw terms (what the user writes):
//   var{x}  lam{x, A?, body}  app{f, a}  pair{a, b}  fst{t}  snd{t}  unit
//   inl{t}  inr{t}  case{t, x, u, y, v}  absurd{t}  hole
// Any node may carry T, a type written as (t : T); it lets the checker
// infer the type of a hole, inl, inr, case or absurd in a position that
// needs one (the function of an application, the pair of fst/snd, …).
const KEYWORDS = new Set(['fun', 'case', 'of', 'inl', 'inr', 'fst', 'snd', 'absurd', 'tt']);
const KIDS = { var: [], hole: [], unit: [], lam: ['body'], app: ['f', 'a'], pair: ['a', 'b'], fst: ['t'], snd: ['t'],
  inl: ['t'], inr: ['t'], absurd: ['t'], case: ['t', 'u', 'v'] };
const V = x => ({ k: 'var', x });
const Lam = (x, A, body) => ({ k: 'lam', x, A, body });
const App = (f, a) => ({ k: 'app', f, a });
const Pair = (a, b) => ({ k: 'pair', a, b });
const Fst = t => ({ k: 'fst', t }), Snd = t => ({ k: 'snd', t });
const Inl = t => ({ k: 'inl', t }), Inr = t => ({ k: 'inr', t });
const Case = (t, x, u, y, v) => ({ k: 'case', t, x, u, y, v });
const Absurd = t => ({ k: 'absurd', t });
const Unit = () => ({ k: 'unit' });
const Hole = T => T ? { k: 'hole', T } : { k: 'hole' };
const withT = (n, T) => Object.assign({}, n, { T });

function readTerm(r) {
  if (r.eat('λ', '\\') || r.eat('fun')) {
    const bs = [];
    do {
      const paren = !!r.eat('(');
      const x = r.next();
      if (x.k !== 'id' || KEYWORDS.has(x.v)) r.fail('Expected a variable name after λ', x);
      let A = null;
      if (r.eat(':')) A = readType(r);
      if (paren) r.want(')');
      bs.push([x.v, A]);
    } while (r.peek().k === 'id' || r.is('('));
    r.want('.', '=>', '⇒');
    const body = readTerm(r);
    return bs.reduceRight((b, [x, A]) => Lam(x, A, b), body);
  }
  if (r.eat('case')) {
    const t = readTerm(r);
    r.want('of');
    r.eat('|');
    r.want('inl');
    const x = r.next(); if (x.k !== 'id') r.fail('Expected a variable name after inl', x);
    r.want('=>', '⇒', '->', '→', '.');
    const u = readTerm(r);
    r.want('|');
    r.want('inr');
    const y = r.next(); if (y.k !== 'id') r.fail('Expected a variable name after inr', y);
    r.want('=>', '⇒', '->', '→', '.');
    const v = readTerm(r);
    return Case(t, x.v, u, y.v, v);
  }
  let f;
  const t = r.peek();
  if (t.k === 'id' && ['fst', 'snd', 'inl', 'inr', 'absurd'].includes(t.v)) {
    r.next();
    const a = readAtom(r);
    f = { fst: Fst, snd: Snd, inl: Inl, inr: Inr, absurd: Absurd }[t.v](a);
  } else f = readAtom(r);
  while (startsAtom(r)) f = App(f, readAtom(r));
  return f;
}
function startsAtom(r) {
  const t = r.peek();
  if (t.k === 'id') return !KEYWORDS.has(t.v) || t.v === 'tt';
  return r.is('(', '⟨', '?');
}
function readAtom(r) {
  const t = r.peek();
  if (r.eat('?')) { if (r.peek().k === 'num' && r.peek().at === t.at + 1) r.next(); return Hole(); }
  if (r.eat('tt')) return Unit();
  if (t.k === 'id' && !KEYWORDS.has(t.v)) { r.next(); return V(t.v); }
  if (r.eat('⟨')) { const a = readTerm(r); r.want(','); const b = readTerm(r); r.want('⟩'); return Pair(a, b); }
  if (r.eat('(')) {
    if (r.eat(')')) return Unit();
    const a = readTerm(r);
    if (r.eat(',')) { const b = readTerm(r); r.want(')'); return Pair(a, b); }
    if (r.eat(':')) { const T = readType(r); r.want(')'); return withT(a, T); }
    r.want(')');
    return a;
  }
  r.fail('Expected a term');
}
function parseTerm(src) { const r = new Reader(src); const t = readTerm(r); r.done(); return t; }

// ------------------------------------------------------------------ names
function nameBase(T) {
  switch (T.t) {
    case 'var': { const c = T.n[0]; return c === c.toLowerCase() ? 'x' : c.toLowerCase(); }
    case 'arr': return T.b.t === 'bot' ? 'n' : 'f';
    case 'prod': return 'p';
    case 'sum': return 's';
    case 'top': return 'u';
    default: return 'z';
  }
}
function freshName(base, avoid) {
  const used = new Set(avoid);
  const order = base === 'f' ? ['f', 'g', 'h', 'k'] : base === 'p' ? ['p', 'q'] : [base];
  for (const n of order) if (!used.has(n) && !KEYWORDS.has(n)) return n;
  for (let i = 2; ; i++) if (!used.has(base + i)) return base + i;
}

// ===================================================================== checking
// elaborate() checks a raw term against a goal and returns a typed copy in
// which every node has: id, path (child keys from the root), ctx
// ([{x, ty}], innermost last), ty. Holes are numbered n = 1, 2, … in
// reading order. A lam always gets its A, and every node keeps T only if
// it needs it to be re-read.
class TypeErr extends Error { constructor(msg, node) { super(msg); this.node = node; } }
function elaborate(raw, hyps, goal) {
  let ids = 0, holes = 0;
  const holeList = [];
  const mk = (raw, ctx, path, ty, extra) => Object.assign({ k: raw.k, id: 'n' + (ids++), path, ctx, ty }, extra);
  const lookup = (ctx, x) => { for (let i = ctx.length - 1; i >= 0; i--) if (ctx[i].x === x) return ctx[i]; return null; };
  const show = T => showTy(T, 'type');
  function check(ctx, t, T, path) {
    if (t.T && !tyEq(t.T, T)) throw new TypeErr(`${showTerm(t)} is written as ${show(t.T)} but should be ${show(T)}`, t);
    switch (t.k) {
      case 'hole': { const n = mk(t, ctx, path, T, { n: ++holes }); holeList.push(n); return n; }
      case 'lam': {
        if (T.t !== 'arr') throw new TypeErr(`A λ is a function, but the goal ${show(T)} is not a function type`, t);
        if (t.A && !tyEq(t.A, T.a)) throw new TypeErr(`λ${t.x} takes ${show(t.A)}, but ${show(T)} needs ${show(T.a)}`, t);
        const id = 'n' + (ids++);
        const body = check(ctx.concat([{ x: t.x, ty: T.a }]), t.body, T.b, path.concat('body'));
        return { k: 'lam', id, path, ctx, ty: T, x: t.x, A: T.a, body };
      }
      case 'pair': {
        if (T.t !== 'prod') throw new TypeErr(`A pair has a × type, but the goal is ${show(T)}`, t);
        const id = 'n' + (ids++);
        return { k: 'pair', id, path, ctx, ty: T, a: check(ctx, t.a, T.a, path.concat('a')), b: check(ctx, t.b, T.b, path.concat('b')) };
      }
      case 'unit':
        if (T.t !== 'top') throw new TypeErr(`() has type 1, not ${show(T)}`, t);
        return mk(t, ctx, path, T);
      case 'inl': case 'inr': {
        if (T.t !== 'sum') throw new TypeErr(`${t.k} builds a + type, but the goal is ${show(T)}`, t);
        const id = 'n' + (ids++);
        return { k: t.k, id, path, ctx, ty: T, t: check(ctx, t.t, t.k === 'inl' ? T.a : T.b, path.concat('t')) };
      }
      case 'case': {
        const id = 'n' + (ids++);
        const s = infer(ctx, t.t, path.concat('t'));
        if (s.ty.t !== 'sum') throw new TypeErr(`case needs something of a + type, but ${showTerm(t.t)} has type ${show(s.ty)}`, t.t);
        const u = check(ctx.concat([{ x: t.x, ty: s.ty.a }]), t.u, T, path.concat('u'));
        const v = check(ctx.concat([{ x: t.y, ty: s.ty.b }]), t.v, T, path.concat('v'));
        return { k: 'case', id, path, ctx, ty: T, t: s, x: t.x, u, y: t.y, v };
      }
      case 'absurd': {
        const id = 'n' + (ids++);
        return { k: 'absurd', id, path, ctx, ty: T, t: check(ctx, t.t, Bot, path.concat('t')) };
      }
      default: {
        const n = infer(ctx, t, path);
        if (!tyEq(n.ty, T)) throw new TypeErr(`${showTerm(t)} has type ${show(n.ty)}, but ${show(T)} is needed here`, t);
        return n;
      }
    }
  }
  function infer(ctx, t, path) {
    if (t.T) return check(ctx, Object.assign({}, t, { T: undefined }), t.T, path);
    switch (t.k) {
      case 'var': {
        const b = lookup(ctx, t.x);
        if (!b) throw new TypeErr(`${t.x} is not a hypothesis here`, t);
        return mk(t, ctx, path, b.ty, { x: t.x });
      }
      case 'app': {
        const id = 'n' + (ids++);
        const f = infer(ctx, t.f, path.concat('f'));
        if (f.ty.t !== 'arr') throw new TypeErr(`${showTerm(t.f)} has type ${show(f.ty)}, which is not a function, so it can't be applied`, t);
        const a = check(ctx, t.a, f.ty.a, path.concat('a'));
        return { k: 'app', id, path, ctx, ty: f.ty.b, f, a };
      }
      case 'fst': case 'snd': {
        const id = 'n' + (ids++);
        const p = infer(ctx, t.t, path.concat('t'));
        if (p.ty.t !== 'prod') throw new TypeErr(`${t.k} needs a pair, but ${showTerm(t.t)} has type ${show(p.ty)}`, t);
        return { k: t.k, id, path, ctx, ty: t.k === 'fst' ? p.ty.a : p.ty.b, t: p };
      }
      case 'lam': {
        if (!t.A) throw new TypeErr(`Can't tell the type of λ${t.x} here: write λ${t.x}:A.`, t);
        const id = 'n' + (ids++);
        const body = infer(ctx.concat([{ x: t.x, ty: t.A }]), t.body, path.concat('body'));
        return { k: 'lam', id, path, ctx, ty: Arr(t.A, body.ty), x: t.x, A: t.A, body };
      }
      case 'pair': {
        const id = 'n' + (ids++);
        const a = infer(ctx, t.a, path.concat('a')), b = infer(ctx, t.b, path.concat('b'));
        return { k: 'pair', id, path, ctx, ty: Prod(a.ty, b.ty), a, b };
      }
      case 'unit': return mk(t, ctx, path, Top);
      case 'hole': throw new TypeErr('Can\'t tell the type of ? here: write (? : A)', t);
      default: throw new TypeErr(`Can't tell the type of ${showTerm(t)} here: write (${showTerm(t)} : A)`, t);
    }
  }
  const root = check(hyps.slice(), raw, goal, []);
  return { root, holes: holeList, complete: holeList.length === 0 };
}

// Does this node need (… : T) to be read back where it stands?
const SYNTH_KIDS = { app: ['f'], fst: ['t'], snd: ['t'], case: ['t'] };
const NEEDS_T = new Set(['hole', 'inl', 'inr', 'case', 'absurd']);
// Turn a typed term back into a raw one that re-checks to the same thing.
function toRaw(n, synth) {
  let r;
  switch (n.k) {
    case 'var': r = V(n.x); break;
    case 'hole': r = Hole(); break;
    case 'unit': r = Unit(); break;
    case 'lam': r = Lam(n.x, n.A, toRaw(n.body)); break;
    case 'app': r = App(toRaw(n.f, true), toRaw(n.a)); break;
    case 'pair': r = Pair(toRaw(n.a, synth), toRaw(n.b, synth)); break;
    case 'fst': case 'snd': r = { k: n.k, t: toRaw(n.t, true) }; break;
    case 'inl': case 'inr': case 'absurd': r = { k: n.k, t: toRaw(n.t) }; break;
    case 'case': r = Case(toRaw(n.t, true), n.x, toRaw(n.u), n.y, toRaw(n.v)); break;
  }
  if (synth && NEEDS_T.has(n.k)) r.T = n.ty;
  return r;
}

// ------------------------------------------------------------------ printing
// showTerm works on raw and typed terms. With parts=true it returns a tree
// of {s, id, hole} pieces for the page to turn into hoverable spans.
function termParts(t, p, synth) {
  p = p || 0;
  const typed = !!t.id;
  const ty = T => showTy(T, 'type');
  const need = synth && NEEDS_T.has(t.k) && (t.T || t.ty);
  let kids, q;
  switch (t.k) {
    case 'var': kids = [t.x]; q = 3; break;
    case 'hole': kids = [t.n ? '?' + t.n : '?']; q = 3; break;
    case 'unit': kids = ['()']; q = 3; break;
    case 'lam': kids = ['λ' + t.x + (t.A ? ':' + ty(t.A) : '') + '. ', termParts(t.body, 0)]; q = 0; break;
    case 'app': kids = [termParts(t.f, 1, true), ' ', termParts(t.a, 2)]; q = 1; break;
    case 'pair': kids = ['(', termParts(t.a, 0), ', ', termParts(t.b, 0), ')']; q = 3; break;
    case 'fst': case 'snd': kids = [t.k + ' ', termParts(t.t, 2, true)]; q = 1; break;
    case 'inl': case 'inr': case 'absurd': kids = [t.k + ' ', termParts(t.t, 2)]; q = 1; break;
    case 'case': kids = ['case ', termParts(t.t, 0, true), ' of inl ' + t.x + ' ⇒ ', termParts(t.u, 1), ' | inr ' + t.y + ' ⇒ ', termParts(t.v, 0)]; q = 0; break;
    default: kids = ['?']; q = 3;
  }
  if (need) { kids = ['(', ...kids, ' : ' + ty(t.T || t.ty) + ')']; q = 3; }
  else if (q < p) kids = ['(', ...kids, ')'];
  return { id: typed ? t.id : null, hole: t.k === 'hole' ? (t.n || true) : null, kids };
}
function flatParts(x) { return typeof x === 'string' ? x : x.kids.map(flatParts).join(''); }
function showTerm(t) { return flatParts(termParts(t, 0)); }

// ===================================================================== editing
function getAt(t, path) { for (const k of path) t = t[k]; return t; }
function setAt(t, path, v) {
  if (!path.length) return v;
  const c = Object.assign({}, t);
  c[path[0]] = setAt(t[path[0]], path.slice(1), v);
  return c;
}
function holesOf(t, path, out) {
  out = out || []; path = path || [];
  if (t.k === 'hole') out.push(path);
  for (const k of KIDS[t.k] || []) holesOf(t[k], path.concat(k), out);
  return out;
}
function countNodes(t) { let n = 1; for (const k of KIDS[t.k] || []) n += countNodes(t[k]); return n; }

// The rules of natural deduction, as hole fillers. Each gets the goal hole
// (typed: ctx and ty) and, for eliminations, an extra type the user picks.
const RULES = [
  { id: 'impI', name: '→I', logic: 'implication intro', term: 'λx. ?', fits: T => T.t === 'arr' },
  { id: 'impE', name: '→E', logic: 'implication elim (modus ponens)', term: '? ?', ask: 'premise' },
  { id: 'andI', name: '∧I', logic: 'conjunction intro', term: '(?, ?)', fits: T => T.t === 'prod' },
  { id: 'andE1', name: '∧E₁', logic: 'conjunction elim, left', term: 'fst ?', ask: 'right' },
  { id: 'andE2', name: '∧E₂', logic: 'conjunction elim, right', term: 'snd ?', ask: 'left' },
  { id: 'orI1', name: '∨I₁', logic: 'disjunction intro, left', term: 'inl ?', fits: T => T.t === 'sum' },
  { id: 'orI2', name: '∨I₂', logic: 'disjunction intro, right', term: 'inr ?', fits: T => T.t === 'sum' },
  { id: 'orE', name: '∨E', logic: 'disjunction elim (cases)', term: 'case ? of …', ask: 'disjunction' },
  { id: 'topI', name: '⊤I', logic: 'truth intro', term: '()', fits: T => T.t === 'top' },
  { id: 'botE', name: '⊥E', logic: 'falsity elim (ex falso)', term: 'absurd ?' }
];
const RULE_SCHEMA = {
  impI: ['[A]ˣ … B', 'A → B'], impE: ['A → B    A', 'B'], andI: ['A    B', 'A ∧ B'], andE1: ['A ∧ B', 'A'], andE2: ['A ∧ B', 'B'],
  orI1: ['A', 'A ∨ B'], orI2: ['B', 'A ∨ B'], orE: ['A ∨ B   [A]ˣ…C   [B]ʸ…C', 'C'], topI: ['', '⊤'], botE: ['⊥', 'C']
};
function applyRule(id, hole, extra) {
  const T = hole.ty, names = hole.ctx.map(c => c.x);
  switch (id) {
    case 'impI': if (T.t !== 'arr') throw new TypeErr('→I proves an implication A → B, and the goal is not one'); return Lam(freshName(nameBase(T.a), names), T.a, Hole());
    case 'impE': return App(Hole(Arr(extra, T)), Hole());
    case 'andI': if (T.t !== 'prod') throw new TypeErr('∧I proves a conjunction A ∧ B, and the goal is not one'); return Pair(Hole(), Hole());
    case 'andE1': return Fst(Hole(Prod(T, extra)));
    case 'andE2': return Snd(Hole(Prod(extra, T)));
    case 'orI1': if (T.t !== 'sum') throw new TypeErr('∨I proves a disjunction A ∨ B, and the goal is not one'); return Inl(Hole());
    case 'orI2': if (T.t !== 'sum') throw new TypeErr('∨I proves a disjunction A ∨ B, and the goal is not one'); return Inr(Hole());
    case 'orE': {
      if (extra.t !== 'sum') throw new TypeErr('∨E splits a disjunction: give one like A ∨ B');
      const x = freshName(nameBase(extra.a), names), y = freshName(nameBase(extra.b), names.concat(x));
      return Case(Hole(extra), x, Hole(), y, Hole());
    }
    case 'topI': if (T.t !== 'top') throw new TypeErr('⊤I only proves ⊤'); return Unit();
    case 'botE': return Absurd(Hole(Bot));
  }
  throw new TypeErr('Unknown rule ' + id);
}
// Suggestions for the extra type an elimination needs, from the hypotheses.
function suggest(id, hole) {
  const T = hole.ty, out = [];
  const add = X => { if (X && !out.some(Y => tyEq(X, Y))) out.push(X); };
  const walk = (A, f) => { f(A); if (A.a) { walk(A.a, f); walk(A.b, f); } };
  for (const c of hole.ctx) walk(c.ty, A => {
    if (id === 'impE' && A.t === 'arr' && tyEq(A.b, T)) add(A.a);
    if (id === 'andE1' && A.t === 'prod' && tyEq(A.a, T)) add(A.b);
    if (id === 'andE2' && A.t === 'prod' && tyEq(A.b, T)) add(A.a);
    if (id === 'orE' && A.t === 'sum') add(A);
  });
  return out;
}
// Use a hypothesis on a goal: exactly, or by eliminating it down to the goal
// (apply it, project from it, split it, or ex falso).
function useHyp(x, hole) {
  const h = hole.ctx.slice().reverse().find(c => c.x === x);
  if (!h) throw new TypeErr(`${x} is not available here`);
  const T = hole.ty;
  if (tyEq(h.ty, T)) return V(x);
  // apply: A1 → … → An → T
  let A = h.ty, args = 0;
  while (A.t === 'arr' && !tyEq(A, T)) { A = A.b; args++; if (tyEq(A, T)) { let t = V(x); for (let i = 0; i < args; i++) t = App(t, Hole()); return t; } }
  // project: a path of fst/snd that reaches T
  const proj = (A, t) => {
    if (tyEq(A, T)) return t;
    if (A.t === 'prod') return proj(A.a, Fst(t)) || proj(A.b, Snd(t));
    return null;
  };
  const p = h.ty.t === 'prod' ? proj(h.ty, V(x)) : null;
  if (p) return p;
  if (h.ty.t === 'bot') return Absurd(V(x));
  if (h.ty.t === 'sum') {
    const names = hole.ctx.map(c => c.x);
    const a = freshName(nameBase(h.ty.a), names), b = freshName(nameBase(h.ty.b), names.concat(a));
    return Case(V(x), a, Hole(), b, Hole());
  }
  if (h.ty.t === 'arr' && h.ty.b.t === 'bot') {
    throw new TypeErr(`${x} : ${showTy(h.ty)} only gives ⊥: use it on a goal ⊥ (or under ⊥E)`);
  }
  throw new TypeErr(`${x} : ${showTy(h.ty)} doesn't lead to ${showTy(T)}`);
}

// ===================================================================== reduction
function freeVars(t, out) {
  out = out || new Set();
  switch (t.k) {
    case 'var': out.add(t.x); break;
    case 'lam': { const s = freeVars(t.body); s.delete(t.x); s.forEach(v => out.add(v)); break; }
    case 'case': {
      freeVars(t.t, out);
      const u = freeVars(t.u); u.delete(t.x); u.forEach(v => out.add(v));
      const v = freeVars(t.v); v.delete(t.y); v.forEach(w => out.add(w));
      break;
    }
    default: for (const k of KIDS[t.k] || []) freeVars(t[k], out);
  }
  return out;
}
function allNames(t, out) {
  out = out || new Set();
  if (t.x) out.add(t.x);
  if (t.y) out.add(t.y);
  for (const k of KIDS[t.k] || []) allNames(t[k], out);
  return out;
}
// Capture-avoiding substitution t[x := s].
function subst(t, x, s, fvS) {
  fvS = fvS || freeVars(s);
  const keepT = r => (t.T ? Object.assign(r, { T: t.T }) : r);
  switch (t.k) {
    case 'var': return t.x === x ? (t.T ? withT(s, t.T) : s) : t;
    case 'lam': {
      if (t.x === x) return t;
      if (fvS.has(t.x)) {
        const y = freshName(t.x, [...fvS, ...allNames(t.body), x]);
        return keepT(Lam(y, t.A, subst(subst(t.body, t.x, V(y)), x, s, fvS)));
      }
      return keepT(Lam(t.x, t.A, subst(t.body, x, s, fvS)));
    }
    case 'case': {
      const branch = (b, y) => {
        if (b === x) return [y, b];
        if (fvS.has(b)) { const z = freshName(b, [...fvS, ...allNames(y), x]); return [subst(subst(y, b, V(z)), x, s, fvS), z]; }
        return [subst(y, x, s, fvS), b];
      };
      const [u, bx] = branch(t.x, t.u), [v, by] = branch(t.y, t.v);
      return keepT(Case(subst(t.t, x, s, fvS), bx, u, by, v));
    }
    default: {
      const r = Object.assign({}, t);
      for (const k of KIDS[t.k] || []) r[k] = subst(t[k], x, s, fvS);
      return r;
    }
  }
}
// One leftmost-outermost β step: [rule, term] or null. The rules are the
// "detours" of natural deduction: an introduction followed at once by the
// matching elimination.
function redex(t) {
  if (t.k === 'app' && t.f.k === 'lam') return ['→', subst(t.f.body, t.f.x, t.a)];
  if (t.k === 'fst' && t.t.k === 'pair') return ['∧₁', t.t.a];
  if (t.k === 'snd' && t.t.k === 'pair') return ['∧₂', t.t.b];
  if (t.k === 'case' && t.t.k === 'inl') return ['∨₁', subst(t.u, t.x, t.t.t)];
  if (t.k === 'case' && t.t.k === 'inr') return ['∨₂', subst(t.v, t.y, t.t.t)];
  // Commuting conversions: an elimination applied to a case moves into
  // both branches (so the detour inside can then be removed).
  const c = t.k === 'case' || t.k === 'fst' || t.k === 'snd' || t.k === 'app' || t.k === 'absurd' ? t[t.k === 'app' ? 'f' : 't'] : null;
  if (c && c.k === 'case') {
    const outside = t.k === 'case' ? [t.u, t.v] : t.k === 'app' ? [t.a] : [];
    const fv = new Set(); outside.forEach(o => freeVars(o, fv)); if (t.k === 'case') { fv.add(t.x); fv.add(t.y); }
    let { x, u, y, v } = c;
    if (fv.has(x)) { const z = freshName(x, [...fv, ...allNames(u)]); u = subst(u, x, V(z)); x = z; }
    if (fv.has(y)) { const z = freshName(y, [...fv, ...allNames(v)]); v = subst(v, y, V(z)); y = z; }
    const inner = b => {
      const bT = c.T && !b.T ? withT(b, c.T) : b;
      const r = Object.assign({}, t); r[t.k === 'app' ? 'f' : 't'] = bT; delete r.T; return r;
    };
    const out = Case(c.t, x, inner(u), y, inner(v));
    if (t.T) out.T = t.T;
    return ['∨c', out];
  }
  return null;
}
function step(t, path) {
  path = path || [];
  const r = redex(t);
  if (r) return { rule: r[0], term: t.T && !r[1].T ? withT(r[1], t.T) : r[1], path };
  for (const k of KIDS[t.k] || []) {
    const s = step(t[k], path.concat(k));
    if (s) { const c = Object.assign({}, t); c[k] = s.term; return { rule: s.rule, term: c, path: s.path }; }
  }
  return null;
}
const RULE_TEXT = {
  '→': '→I then →E: (λx. b) a ⟶ b[x := a]',
  '∧₁': '∧I then ∧E₁: fst (a, b) ⟶ a', '∧₂': '∧I then ∧E₂: snd (a, b) ⟶ b',
  '∨c': 'an elimination after ∨E moves into both cases (commuting conversion)',
  '∨₁': '∨I₁ then ∨E: case (inl a) of inl x ⇒ u | … ⟶ u[x := a]', '∨₂': '∨I₂ then ∨E: case (inr b) of … | inr y ⇒ v ⟶ v[y := b]'
};
function normalize(t, limit) {
  const steps = [];
  limit = limit || 500;
  let s;
  while (steps.length < limit && (s = step(t))) { steps.push(s); t = s.term; }
  return { term: t, steps, done: !step(t) };
}
function countRedexes(t) { let n = redex(t) ? 1 : 0; for (const k of KIDS[t.k] || []) n += countRedexes(t[k]); return n; }

// Alpha-invariant key (de Bruijn style): equal keys mean the same program.
function termKey(t, env) {
  env = env || [];
  const ix = x => { const i = env.lastIndexOf(x); return i < 0 ? 'free:' + x : '#' + (env.length - 1 - i); };
  switch (t.k) {
    case 'var': return ix(t.x);
    case 'hole': return '?';
    case 'unit': return '()';
    case 'lam': return 'λ.' + termKey(t.body, env.concat(t.x));
    case 'app': return '(' + termKey(t.f, env) + ' ' + termKey(t.a, env) + ')';
    case 'pair': return '<' + termKey(t.a, env) + ',' + termKey(t.b, env) + '>';
    case 'case': return 'case(' + termKey(t.t, env) + ';' + termKey(t.u, env.concat(t.x)) + ';' + termKey(t.v, env.concat(t.y)) + ')';
    default: return t.k + '(' + termKey(t.t, env) + ')';
  }
}
// Rename binders to readable names chosen from their types. Works on a
// typed term (from elaborate) and returns a raw one.
function prettify(t, scope) {
  const fvs = (body, x, ren) => [...freeVars(body)].filter(v => v !== x).map(v => ren.get(v) || v);
  const go = (t, ren, scope) => {
    switch (t.k) {
      case 'var': return Object.assign({}, t, { x: ren.get(t.x) || t.x });
      case 'lam': {
        const n = freshName(nameBase(t.A), scope.concat(fvs(t.body, t.x, ren)));
        return Object.assign({}, t, { x: n, body: go(t.body, new Map(ren).set(t.x, n), scope.concat(n)) });
      }
      case 'case': {
        const S = t.t.ty;
        const nx = freshName(nameBase(S.a), scope.concat(fvs(t.u, t.x, ren)));
        const ny = freshName(nameBase(S.b), scope.concat(fvs(t.v, t.y, ren)));
        return Object.assign({}, t, { t: go(t.t, ren, scope), x: nx, u: go(t.u, new Map(ren).set(t.x, nx), scope.concat(nx)),
          y: ny, v: go(t.v, new Map(ren).set(t.y, ny), scope.concat(ny)) });
      }
      default: {
        const r = Object.assign({}, t);
        for (const k of KIDS[t.k] || []) r[k] = go(t[k], ren, scope);
        return r;
      }
    }
  };
  return go(t, new Map(), scope || []);
}
// Normalise, check, and give readable names: the tidy form of a raw term.
function tidy(raw, hyps, goal) {
  const e = elaborate(normalize(raw).term, hyps, goal);
  return toRaw(prettify(e.root, hyps.map(h => h.x)));
}

// ===================================================================== proof search
// A decision procedure for intuitionistic propositional logic: goal-directed
// search in a sequent calculus (G3i style) with loop checking, so it always
// stops. Hypotheses carry the term that proves them, so the result is a
// program. Returns { term } or { term: null } (no proof exists) or
// { unknown: true } if the budget ran out.
function search(hyps, goal, budget) {
  let left = budget || 30000;
  const key = T => showTy(T, 'ascii');
  let gen = 0;
  const fresh = () => 'v' + (++gen) + '_';
  function add(H, ty, e) { return H.some(h => tyEq(h.ty, ty)) ? H : H.concat([{ ty, e }]); }
  function prove(H, G, hist) {
    if (--left < 0) throw 'budget';
    const k = H.map(h => key(h.ty)).sort().join(',') + '⊢' + key(G);
    if (hist.has(k)) return null;
    hist = new Set(hist).add(k);
    for (const h of H) if (tyEq(h.ty, G)) return h.e;
    const bot = H.find(h => h.ty.t === 'bot');
    if (bot) return withT(Absurd(bot.e), G);
    // invertible right rules
    if (G.t === 'arr') { const x = fresh(); const b = prove(add(H, G.a, V(x)), G.b, hist); return b && Lam(x, G.a, b); }
    if (G.t === 'prod') { const a = prove(H, G.a, hist); if (!a) return null; const b = prove(H, G.b, hist); return b && Pair(a, b); }
    if (G.t === 'top') return Unit();
    // invertible left rules
    for (let i = 0; i < H.length; i++) {
      const h = H[i], rest = H.slice(0, i).concat(H.slice(i + 1));
      if (h.ty.t === 'prod') return prove(add(add(rest, h.ty.a, Fst(h.e)), h.ty.b, Snd(h.e)), G, hist);
      if (h.ty.t === 'top') return prove(rest, G, hist);
      if (h.ty.t === 'sum') {
        const x = fresh(), y = fresh();
        const u = prove(add(rest, h.ty.a, V(x)), G, hist); if (!u) return null;
        const v = prove(add(rest, h.ty.b, V(y)), G, hist); if (!v) return null;
        return Case(withT(h.e, h.ty), x, u, y, v);
      }
    }
    // the choices
    if (G.t === 'sum') {
      const a = prove(H, G.a, hist); if (a) return Inl(a);
      const b = prove(H, G.b, hist); if (b) return Inr(b);
    }
    const ends = T => T.t === 'arr' ? ends(T.b) : T;
    const order = H.map((h, i) => i).filter(i => H[i].ty.t === 'arr')
      .map(i => [i, (tyEq(ends(H[i].ty), G) ? 2 : 0) + (H.some(h => tyEq(h.ty, H[i].ty.a)) ? 1 : 0)])
      .sort((a, b) => b[1] - a[1]).map(a => a[0]);
    for (const i of order) {
      const h = H[i];
      const a = prove(H, h.ty.a, hist);
      if (!a) continue;
      const rest = H.slice(0, i).concat(H.slice(i + 1));
      const r = prove(add(rest, h.ty.b, App(h.e, a)), G, hist);
      if (r) return r;
    }
    return null;
  }
  try {
    const t = prove(hyps.map(h => ({ ty: h.ty, e: V(h.x) })), goal, new Set());
    if (!t) return { term: null };
    return { term: tidy(t, hyps, goal) };
  } catch (e) {
    if (e === 'budget') return { unknown: true };
    throw e;
  }
}

// Classical truth: is the formula true under every assignment of T/F?
function classical(hyps, goal) {
  const vars = [...tyVars(goal, new Set(hyps.reduce((s, h) => tyVars(h.ty, s), new Set())))];
  const ev = (T, env) => {
    switch (T.t) {
      case 'var': return env[T.n]; case 'top': return true; case 'bot': return false;
      case 'arr': return !ev(T.a, env) || ev(T.b, env);
      case 'prod': return ev(T.a, env) && ev(T.b, env);
      case 'sum': return ev(T.a, env) || ev(T.b, env);
    }
  };
  for (let m = 0; m < (1 << vars.length); m++) {
    const env = {}; vars.forEach((v, i) => { env[v] = !!(m >> i & 1); });
    if (hyps.every(h => ev(h.ty, env)) && !ev(goal, env)) return { valid: false, counter: env };
  }
  return { valid: true };
}

// ===================================================================== arrows
// Arrows of a bicartesian closed category:
//   id{A}  π₁{A,B}  π₂{A,B}  !{A}  ev{A,B}  ι₁{A,B}  ι₂{A,B}  ¡{A}  dist{G,A,B}
//   ⟨f, g⟩  [f, g]  Λ(f)  comp{fs: [f_n … f_1]}  hole{dom, cod, n}
// Every arrow may carry src, the id of the term node it came from.
const M = {
  id: A => ({ m: 'id', A }), pi1: (A, B) => ({ m: 'pi1', A, B }), pi2: (A, B) => ({ m: 'pi2', A, B }),
  bang: A => ({ m: 'bang', A }), ev: (A, B) => ({ m: 'ev', A, B }), in1: (A, B) => ({ m: 'in1', A, B }), in2: (A, B) => ({ m: 'in2', A, B }),
  init: A => ({ m: 'init', A }), dist: (G, A, B) => ({ m: 'dist', G, A, B }),
  pair: (f, g) => ({ m: 'pair', f, g }), copair: (f, g) => ({ m: 'copair', f, g }), cur: f => ({ m: 'cur', f }),
  hole: (dom, cod, n) => ({ m: 'hole', dom, cod, n })
};
const MKIDS = { pair: ['f', 'g'], copair: ['f', 'g'], cur: ['f'] };
const src = (m, s) => { if (s && !m.src) m.src = s; return m; };
function comp(fs, s) {
  const flat = [];
  for (const f of fs) if (f.m === 'comp') flat.push(...f.fs); else flat.push(f);
  const keep = flat.filter(f => f.m !== 'id');
  if (!keep.length) return flat[flat.length - 1];
  if (keep.length === 1) return keep[0];
  return src({ m: 'comp', fs: keep }, s);
}
function sig(m) {
  switch (m.m) {
    case 'id': return { dom: m.A, cod: m.A };
    case 'pi1': return { dom: Prod(m.A, m.B), cod: m.A };
    case 'pi2': return { dom: Prod(m.A, m.B), cod: m.B };
    case 'bang': return { dom: m.A, cod: Top };
    case 'ev': return { dom: Prod(Arr(m.A, m.B), m.A), cod: m.B };
    case 'in1': return { dom: m.A, cod: Sum(m.A, m.B) };
    case 'in2': return { dom: m.B, cod: Sum(m.A, m.B) };
    case 'init': return { dom: Bot, cod: m.A };
    case 'dist': return { dom: Prod(m.G, Sum(m.A, m.B)), cod: Sum(Prod(m.G, m.A), Prod(m.G, m.B)) };
    case 'pair': { const f = sig(m.f), g = sig(m.g); return { dom: f.dom, cod: Prod(f.cod, g.cod) }; }
    case 'copair': { const f = sig(m.f), g = sig(m.g); return { dom: Sum(f.dom, g.dom), cod: f.cod }; }
    case 'cur': { const f = sig(m.f); return { dom: f.dom.a, cod: Arr(f.dom.b, f.cod) }; }
    case 'comp': return { dom: sig(m.fs[m.fs.length - 1]).dom, cod: sig(m.fs[0]).cod };
    case 'hole': return { dom: m.dom, cod: m.cod };
  }
}

// A context x₁:A₁ … xₙ:Aₙ is the object A₁ × … × Aₙ (nested to the left),
// and the empty context is 1.
function ctxObj(ctx) {
  if (!ctx.length) return Top;
  let o = ctx[0].ty;
  for (let i = 1; i < ctx.length; i++) o = Prod(o, ctx[i].ty);
  return o;
}
function varArrow(ctx, i) {
  const n = ctx.length;
  if (n === 1) return M.id(ctx[0].ty);
  const pre = ctx.slice(0, n - 1);
  if (i === n - 1) return M.pi2(ctxObj(pre), ctx[n - 1].ty);
  return comp([varArrow(pre, i), M.pi1(ctxObj(pre), ctx[n - 1].ty)]);
}
// The meaning ⟦t⟧ : ⟦Γ⟧ → A of a typed term, built rule by rule.
function toArrow(n) {
  const G = ctxObj(n.ctx);
  let m;
  switch (n.k) {
    case 'var': { let i = n.ctx.length - 1; while (n.ctx[i].x !== n.x) i--; m = varArrow(n.ctx, i); break; }
    case 'hole': m = M.hole(G, n.ty, n.n); break;
    case 'unit': m = M.bang(G); break;
    case 'lam': m = n.ctx.length ? M.cur(toArrow(n.body)) : M.cur(comp([toArrow(n.body), M.pi2(Top, n.A)])); break;
    case 'app': m = comp([M.ev(n.f.ty.a, n.f.ty.b), M.pair(toArrow(n.f), toArrow(n.a))]); break;
    case 'pair': m = M.pair(toArrow(n.a), toArrow(n.b)); break;
    case 'fst': m = comp([M.pi1(n.t.ty.a, n.t.ty.b), toArrow(n.t)]); break;
    case 'snd': m = comp([M.pi2(n.t.ty.a, n.t.ty.b), toArrow(n.t)]); break;
    case 'inl': m = comp([M.in1(n.ty.a, n.ty.b), toArrow(n.t)]); break;
    case 'inr': m = comp([M.in2(n.ty.a, n.ty.b), toArrow(n.t)]); break;
    case 'absurd': m = comp([M.init(n.ty), toArrow(n.t)]); break;
    case 'case': {
      const S = n.t.ty;
      if (!n.ctx.length) m = comp([M.copair(toArrow(n.u), toArrow(n.v)), toArrow(n.t)]);
      else m = comp([M.copair(toArrow(n.u), toArrow(n.v)), M.dist(G, S.a, S.b), M.pair(M.id(G), toArrow(n.t))]);
      break;
    }
  }
  return src(m, n.id);
}

// ------------------------------------------------------------------ equations
function mEq(a, b) {
  if (a.m !== b.m) return false;
  if (a.m === 'comp') return a.fs.length === b.fs.length && a.fs.every((f, i) => mEq(f, b.fs[i]));
  if (a.m === 'hole') return a.n === b.n;
  for (const k of ['A', 'B', 'G']) if (a[k] && !tyEq(a[k], b[k])) return false;
  for (const k of MKIDS[a.m] || []) if (!mEq(a[k], b[k])) return false;
  return true;
}
const factors = m => m.m === 'comp' ? m.fs : [m];
const leftmost = m => factors(m)[0];
const rightmost = m => { const f = factors(m); return f[f.length - 1]; };
const dropLeft = (m, dom) => { const f = factors(m).slice(1); return f.length ? comp(f) : M.id(dom); };
const dropRight = (m) => { const f = factors(m); return f.length > 1 ? comp(f.slice(0, -1)) : M.id(sig(m).cod); };
// Each law: name, the equation, and a function that rewrites two
// neighbouring factors L ∘ R (or one arrow) or returns null.
const LAWS = {
  pi1: ['π₁ ∘ ⟨f, g⟩ = f', 'product: first projection (fst (a, b) = a)'],
  pi2: ['π₂ ∘ ⟨f, g⟩ = g', 'product: second projection (snd (a, b) = b)'],
  surj: ['⟨π₁ ∘ h, π₂ ∘ h⟩ = h', 'product: uniqueness of pairing (η for ×)'],
  fuse: ['⟨f, g⟩ ∘ h = ⟨f ∘ h, g ∘ h⟩', 'pairing after an arrow'],
  bang: ['! ∘ f = !', 'terminal: only one arrow into 1'],
  bang1: ['!₁ = id₁', 'terminal: only one arrow 1 → 1'],
  beta: ['ev ∘ ⟨Λf ∘ h, k⟩ = f ∘ ⟨h, k⟩', 'exponential: β ((λx. b) a = b[x := a])'],
  eta: ['Λ(ev ∘ ⟨f ∘ π₁, π₂⟩) = f', 'exponential: η (λx. f x = f)'],
  co1: ['[f, g] ∘ ι₁ = f', 'coproduct: first case'],
  co2: ['[f, g] ∘ ι₂ = g', 'coproduct: second case'],
  coEta: ['[ι₁, ι₂] = id', 'coproduct: uniqueness (η for +)'],
  dist1: ['[f, g] ∘ dist ∘ ⟨h, ι₁ ∘ k⟩ = f ∘ ⟨h, k⟩', 'coproduct in context: first case'],
  dist2: ['[f, g] ∘ dist ∘ ⟨h, ι₂ ∘ k⟩ = g ∘ ⟨h, k⟩', 'coproduct in context: second case'],
  distPi: ['[f ∘ π₂, g ∘ π₂] ∘ dist = [f, g] ∘ π₂', 'a case that ignores the context'],
  init: ['f ∘ ¡ = ¡', 'initial: only one arrow out of 0'],
  id: ['id ∘ f = f = f ∘ id', 'identity']
};
function pairOfProjs(m) { return ['pi1', 'pi2', 'bang', 'id'].includes(rightmost(m).m); }
function rootLaw(m) {
  if (m.m === 'comp') {
    const fs = m.fs;
    for (let i = 0; i + 1 < fs.length; i++) {
      const L = fs[i], R = fs[i + 1];
      const rep = (k, ...with_) => ['', comp(fs.slice(0, i).concat(with_, fs.slice(i + k)), m.src)];
      let r = null;
      if (L.m === 'pi1' && R.m === 'pair') r = ['pi1', rep(2, R.f)[1]];
      else if (L.m === 'pi2' && R.m === 'pair') r = ['pi2', rep(2, R.g)[1]];
      else if (L.m === 'bang') r = ['bang', rep(2, src(M.bang(sig(R).dom), L.src))[1]];
      else if (L.m === 'copair' && R.m === 'in1') r = ['co1', rep(2, L.f)[1]];
      else if (L.m === 'copair' && R.m === 'in2') r = ['co2', rep(2, L.g)[1]];
      else if (R.m === 'init') r = ['init', rep(2, src(M.init(sig(L).cod), R.src))[1]];
      else if (L.m === 'ev' && R.m === 'pair' && leftmost(R.f).m === 'cur') {
        const f = leftmost(R.f).f, hh = dropLeft(R.f, sig(R).dom);
        r = ['beta', rep(2, f, src(M.pair(hh, R.g), R.src))[1]];
      } else if (L.m === 'copair' && R.m === 'dist' && rightmost(L.f).m === 'pi2' && rightmost(L.g).m === 'pi2') {
        r = ['distPi', rep(2, src(M.copair(dropRight(L.f), dropRight(L.g)), L.src), src(M.pi2(R.G, Sum(R.A, R.B)), R.src))[1]];
      } else if (L.m === 'copair' && R.m === 'dist' && fs[i + 2] && fs[i + 2].m === 'pair' && ['in1', 'in2'].includes(leftmost(fs[i + 2].g).m)) {
        const P = fs[i + 2], which = leftmost(P.g).m;
        const k = dropLeft(P.g, sig(P).dom);
        r = [which === 'in1' ? 'dist1' : 'dist2', rep(3, which === 'in1' ? L.f : L.g, src(M.pair(P.f, k), P.src))[1]];
      } else if (L.m === 'pair' && (R.m === 'pair' || R.m === 'pi1' || R.m === 'pi2') && pairOfProjs(L.f) && pairOfProjs(L.g)) {
        r = ['fuse', rep(2, src(M.pair(comp([L.f, R]), comp([L.g, R])), L.src))[1]];
      }
      if (r) return r;
    }
    return null;
  }
  if (m.m === 'bang' && m.A.t === 'top') return ['bang1', src(M.id(Top), m.src)];
  if (m.m === 'pair') {
    const f = m.f, g = m.g;
    if (f.m === 'pi1' && g.m === 'pi2') return ['surj', src(M.id(Prod(f.A, f.B)), m.src)];
    if (leftmost(f).m === 'pi1' && leftmost(g).m === 'pi2' && f.m === 'comp' && g.m === 'comp') {
      const a = dropLeft(f), b = dropLeft(g);
      if (mEq(a, b)) return ['surj', a];
    }
  }
  if (m.m === 'copair' && m.f.m === 'in1' && m.g.m === 'in2') return ['coEta', src(M.id(Sum(m.f.A, m.f.B)), m.src)];
  if (m.m === 'cur') {
    const f = m.f;
    if (f.m === 'ev') return ['eta', src(M.id(Arr(f.A, f.B)), m.src)];
    if (f.m === 'comp' && f.fs.length === 2 && f.fs[0].m === 'ev' && f.fs[1].m === 'pair' && f.fs[1].g.m === 'pi2') {
      const a = f.fs[1].f;
      if (a.m === 'pi1') return ['eta', src(M.id(sig(m).cod), m.src)];
      if (a.m === 'comp' && rightmost(a).m === 'pi1') return ['eta', dropRight(a)];
    }
  }
  return null;
}
function rewrite(m) {
  const r = rootLaw(m);
  if (r) return r;
  if (m.m === 'comp') {
    for (let i = 0; i < m.fs.length; i++) {
      const s = rewrite(m.fs[i]);
      if (s) { const fs = m.fs.slice(); fs[i] = s[1]; return [s[0], comp(fs, m.src)]; }
    }
    return null;
  }
  for (const k of MKIDS[m.m] || []) {
    const s = rewrite(m[k]);
    if (s) return [s[0], src(Object.assign({}, m, { [k]: s[1], src: m.src }), m.src)];
  }
  return null;
}
function simplify(m, limit) {
  const steps = [];
  limit = limit || 300;
  m = recomp(m);
  let r;
  while (steps.length < limit && (r = rewrite(m))) { m = recomp(r[1]); steps.push({ law: r[0], m }); }
  return { m, steps };
}
// Re-flatten compositions and drop identities everywhere.
function recomp(m) {
  if (m.m === 'comp') return comp(m.fs.map(recomp), m.src);
  const kids = MKIDS[m.m];
  if (!kids) return m;
  const c = Object.assign({}, m);
  for (const k of kids) c[k] = recomp(m[k]);
  return c;
}

// ------------------------------------------------------------------ printing arrows
const MNAME = { id: 'id', pi1: 'π₁', pi2: 'π₂', bang: '!', ev: 'ev', in1: 'ι₁', in2: 'ι₂', init: '¡', dist: 'dist' };
function arrowParts(m) {
  const tip = () => { const s = sig(m); return showTy(s.dom, 'object') + ' → ' + showTy(s.cod, 'object'); };
  let kids;
  switch (m.m) {
    case 'comp': kids = m.fs.flatMap((f, i) => i ? [' ∘ ', arrowParts(f)] : [arrowParts(f)]); break;
    case 'pair': kids = ['⟨', arrowParts(m.f), ', ', arrowParts(m.g), '⟩']; break;
    case 'copair': kids = ['[', arrowParts(m.f), ', ', arrowParts(m.g), ']']; break;
    case 'cur': kids = ['Λ(', arrowParts(m.f), ')']; break;
    case 'hole': kids = ['?' + m.n]; break;
    default: kids = [MNAME[m.m]];
  }
  return { id: m.src || null, hole: m.m === 'hole' ? m.n : null, tip: tip(), kids };
}
function showArrow(m) { return flatParts(arrowParts(m)); }

// ------------------------------------------------------------------ reading arrows
// Arrow syntax: id π₁ π₂ ! ev ι₁ ι₂ ¡ dist ?  ⟨f, g⟩  [f, g]  Λ(f)  f ∘ g
const ARROW_WORDS = {
  id: 'id', 'π₁': 'pi1', pi1: 'pi1', p1: 'pi1', fst: 'pi1', 'π₂': 'pi2', pi2: 'pi2', p2: 'pi2', snd: 'pi2',
  ev: 'ev', eval: 'ev', apply: 'ev', 'ι₁': 'in1', in1: 'in1', i1: 'in1', inl: 'in1', 'ι₂': 'in2', in2: 'in2', i2: 'in2', inr: 'in2',
  absurd: 'init', dist: 'dist', bang: 'bang', unit: 'bang'
};
function parseArrow(srcText) {
  const r = new Reader(srcText);
  const comp_ = () => {
    const fs = [atom()];
    while (r.eat('∘', '.') || r.eat('o')) fs.push(atom());
    return fs.length === 1 ? fs[0] : { m: 'comp', fs };
  };
  const atom = () => {
    const t = r.peek();
    if (r.eat('!')) return { m: 'bang' };
    if (r.eat('¡')) return { m: 'init' };
    if (r.eat('?')) { if (r.peek().k === 'num' && r.peek().at === t.at + 1) r.next(); return { m: 'hole' }; }
    if (r.eat('⟨', '<')) { const f = comp_(); r.want(','); const g = comp_(); r.want('⟩', '>'); return { m: 'pair', f, g }; }
    if (r.eat('[')) { const f = comp_(); r.want(','); const g = comp_(); r.want(']'); return { m: 'copair', f, g }; }
    if (r.eat('Λ', 'λ', '\\') || (t.k === 'id' && ['cur', 'curry', 'lambda'].includes(t.v) && r.next())) {
      r.want('('); const f = comp_(); r.want(')'); return { m: 'cur', f };
    }
    if (r.eat('(')) { const f = comp_(); r.want(')'); return f; }
    if (t.k === 'id' && ARROW_WORDS[t.v]) { r.next(); return { m: ARROW_WORDS[t.v] }; }
    r.fail('Expected an arrow (id, π₁, π₂, !, ev, ι₁, ι₂, ¡, dist, ⟨f, g⟩, [f, g], Λ(f))');
  };
  const m = comp_();
  r.done();
  return m;
}
// Type an arrow against dom → cod by unification. Fills in the objects of
// every primitive, so the arrow can be printed and translated.
function typeArrow(m, dom, cod) {
  let metas = 0;
  const sub = new Map();
  const meta = () => ({ t: 'meta', id: ++metas });
  const res = T => { while (T.t === 'meta' && sub.has(T.id)) T = sub.get(T.id); return T; };
  const zonk = T => { T = res(T); return T.a ? { t: T.t, a: zonk(T.a), b: zonk(T.b) } : T; };
  const occurs = (id, T) => { T = res(T); return T.t === 'meta' ? T.id === id : !!T.a && (occurs(id, T.a) || occurs(id, T.b)); };
  const unify = (a, b, why) => {
    a = res(a); b = res(b);
    if (a.t === 'meta' && b.t === 'meta' && a.id === b.id) return;
    if (a.t === 'meta') { if (occurs(a.id, b)) throw new TypeErr(why()); sub.set(a.id, b); return; }
    if (b.t === 'meta') { if (occurs(b.id, a)) throw new TypeErr(why()); sub.set(b.id, a); return; }
    if (a.t !== b.t || (a.t === 'var' && a.n !== b.n)) throw new TypeErr(why());
    if (a.a) { unify(a.a, b.a, why); unify(a.b, b.b, why); }
  };
  const nice = T => showTy(zonk(T), 'object').replace(/\?\d+/g, '…');
  const walk = m => {
    switch (m.m) {
      case 'id': m.A = meta(); break;
      case 'pi1': case 'pi2': case 'ev': case 'in1': case 'in2': m.A = meta(); m.B = meta(); break;
      case 'bang': case 'init': m.A = meta(); break;
      case 'dist': m.G = meta(); m.A = meta(); m.B = meta(); break;
      case 'hole': m.dom = meta(); m.cod = meta(); break;
      case 'pair': {
        const f = walk(m.f), g = walk(m.g);
        unify(f.dom, g.dom, () => `In ⟨${showArrow0(m.f)}, ${showArrow0(m.g)}⟩ both sides must start at the same object, but they start at ${nice(f.dom)} and ${nice(g.dom)}`);
        return { dom: f.dom, cod: Prod(f.cod, g.cod) };
      }
      case 'copair': {
        const f = walk(m.f), g = walk(m.g);
        unify(f.cod, g.cod, () => `In [${showArrow0(m.f)}, ${showArrow0(m.g)}] both cases must end at the same object, but they end at ${nice(f.cod)} and ${nice(g.cod)}`);
        return { dom: Sum(f.dom, g.dom), cod: f.cod };
      }
      case 'cur': {
        const f = walk(m.f), X = meta(), A = meta();
        unify(f.dom, Prod(X, A), () => `Λ(f) needs f to start at a product X × A, but ${showArrow0(m.f)} starts at ${nice(f.dom)}`);
        return { dom: X, cod: Arr(A, f.cod) };
      }
      case 'comp': {
        const ss = m.fs.map(walk);
        for (let i = 0; i + 1 < ss.length; i++) {
          unify(ss[i + 1].cod, ss[i].dom, () => `${showArrow0(m.fs[i])} ∘ ${showArrow0(m.fs[i + 1])} doesn't fit: ${showArrow0(m.fs[i + 1])} ends at ${nice(ss[i + 1].cod)} but ${showArrow0(m.fs[i])} starts at ${nice(ss[i].dom)}`);
        }
        return { dom: ss[ss.length - 1].dom, cod: ss[0].cod };
      }
    }
    return sig(m);
  };
  const s = walk(m);
  unify(s.dom, dom, () => `This arrow starts at ${nice(s.dom)}, not ${showTy(dom, 'object')}`);
  unify(s.cod, cod, () => `This arrow ends at ${nice(s.cod)}, not ${showTy(cod, 'object')}`);
  // Anything still unknown can be any object: call it X, Y, …
  let extra = 0;
  const fill = T => { T = res(T); if (T.t === 'meta') { const v = TV(['X', 'Y', 'Z', 'W'][extra] || 'X' + extra); extra++; sub.set(T.id, v); return v; } return T.a ? { t: T.t, a: fill(T.a), b: fill(T.b) } : T; };
  const fin = m => {
    for (const k of ['A', 'B', 'G', 'dom', 'cod']) if (m[k]) m[k] = zonk(fill(m[k]));
    if (m.m === 'comp') m.fs.forEach(fin);
    for (const k of MKIDS[m.m] || []) fin(m[k]);
  };
  fin(m);
  return m;
}
function showArrow0(m) {
  switch (m.m) {
    case 'comp': return m.fs.map(showArrow0).join(' ∘ ');
    case 'pair': return '⟨' + showArrow0(m.f) + ', ' + showArrow0(m.g) + '⟩';
    case 'copair': return '[' + showArrow0(m.f) + ', ' + showArrow0(m.g) + ']';
    case 'cur': return 'Λ(' + showArrow0(m.f) + ')';
    case 'hole': return '?';
    default: return MNAME[m.m];
  }
}
// Read a typed arrow as a program: apply(m, t) is "m applied to t".
function applyArrow(m, t, gen) {
  const fresh = () => 'w' + (++gen.n) + '_';
  switch (m.m) {
    case 'id': return t;
    case 'comp': return m.fs.reduceRight((acc, f) => applyArrow(f, acc, gen), t);
    case 'pi1': return Fst(withT(t, Prod(m.A, m.B)));
    case 'pi2': return Snd(withT(t, Prod(m.A, m.B)));
    case 'bang': return Unit();
    case 'ev': return App(withT(Fst(t), Arr(m.A, m.B)), Snd(t));
    case 'in1': return withT(Inl(t), Sum(m.A, m.B));
    case 'in2': return withT(Inr(t), Sum(m.A, m.B));
    case 'init': return withT(Absurd(t), m.A);
    case 'pair': return Pair(applyArrow(m.f, t, gen), applyArrow(m.g, t, gen));
    case 'cur': { const A = sig(m.f).dom.b, y = fresh(); return Lam(y, A, applyArrow(m.f, Pair(t, V(y)), gen)); }
    case 'copair': {
      const s = sig(m), a = fresh(), b = fresh();
      return withT(Case(withT(t, s.dom), a, applyArrow(m.f, V(a), gen), b, applyArrow(m.g, V(b), gen)), s.cod);
    }
    case 'dist': {
      const a = fresh(), b = fresh();
      return withT(Case(withT(Snd(t), Sum(m.A, m.B)), a, Inl(Pair(Fst(t), V(a))), b, Inr(Pair(Fst(t), V(b)))), Sum(Prod(m.G, m.A), Prod(m.G, m.B)));
    }
    case 'hole': return Hole(m.cod);
  }
}
// The tuple of a context's variables, as a term of type ⟦Γ⟧.
function ctxTuple(ctx) {
  if (!ctx.length) return Unit();
  let t = V(ctx[0].x);
  for (let i = 1; i < ctx.length; i++) t = Pair(t, V(ctx[i].x));
  return t;
}
// Turn an arrow (text) into a proof of hyps ⊢ goal. Accepts ⟦Γ⟧ → goal, and
// for a closed implication X → Y also the arrow X → Y itself.
function arrowToTerm(text, hyps, goal) {
  const tries = [{ dom: ctxObj(hyps), cod: goal, how: 'ctx' }];
  if (!hyps.length && goal.t === 'arr') tries.push({ dom: goal.a, cod: goal.b, how: 'uncurried' });
  let err = null;
  for (const tr of tries) {
    let m;
    try { m = typeArrow(parseArrow(text), tr.dom, tr.cod); } catch (e) { if (e instanceof SyntaxErr) throw e; err = e; continue; }
    const gen = { n: 0 };
    let t;
    if (tr.how === 'ctx') t = applyArrow(m, ctxTuple(hyps), gen);
    else { const x = 'w0_'; t = Lam(x, tr.dom, applyArrow(m, V(x), gen)); }
    t = tidy(t, hyps, goal);
    return { term: t, arrow: m, dom: tr.dom, cod: tr.cod, how: tr.how };
  }
  throw err;
}

// ===================================================================== the postfix script
// A whole workspace as a script: hypotheses, the goal, then one term.
//   a A hyp   A B /\ goal   a ? pair
const isType = v => v && typeof v === 'object' && ['var', 'arr', 'prod', 'sum', 'top', 'bot'].includes(v.t);
const isTerm = v => v && typeof v === 'object' && !!v.k;
function asType(vm, v) {
  if (isType(v)) return v;
  if (typeof v === 'number') { if (v === 1) return Top; if (v === 0) return Bot; }
  if (typeof v === 'string' && v) { if (TOP_NAMES.includes(v)) return Top; if (BOT_NAMES.includes(v)) return Bot; return TV(v); }
  vm.fail(`Expected a type, got ${describe(v)}`);
}
function asTerm(vm, v) {
  if (isTerm(v)) return v;
  if (typeof v === 'string' && v) return V(v);
  vm.fail(`Expected a term, got ${describe(v)}`);
}
function asName(vm, v) {
  if (typeof v === 'string' && /^[\p{L}_][\p{L}\p{N}_']*$/u.test(v)) return v;
  if (isTerm(v) && v.k === 'var') return v.x;
  vm.fail(`Expected a variable name, got ${describe(v)}`);
}
function describe(v) {
  if (isType(v)) return 'the type ' + showTy(v);
  if (isTerm(v)) return 'the term ' + showTerm(v);
  return JSON.stringify(v);
}
const W = (sig_, doc, fn) => ({ sig: sig_, doc, fn });
const pop = vm => vm.pop();
const VOCAB = {
  '->': W('( A B -- A→B )', 'Implication / function type.', vm => { const b = asType(vm, pop(vm)), a = asType(vm, pop(vm)); vm.push(Arr(a, b)); }),
  '/\\': W('( A B -- A∧B )', 'Conjunction / product type (also: and).', vm => { const b = asType(vm, pop(vm)), a = asType(vm, pop(vm)); vm.push(Prod(a, b)); }),
  '\\/': W('( A B -- A∨B )', 'Disjunction / sum type (also: or).', vm => { const b = asType(vm, pop(vm)), a = asType(vm, pop(vm)); vm.push(Sum(a, b)); }),
  and: W('( A B -- A∧B )', 'Same as /\\.', vm => { const b = asType(vm, pop(vm)), a = asType(vm, pop(vm)); vm.push(Prod(a, b)); }),
  or: W('( A B -- A∨B )', 'Same as \\/.', vm => { const b = asType(vm, pop(vm)), a = asType(vm, pop(vm)); vm.push(Sum(a, b)); }),
  not: W('( A -- ¬A )', 'Negation: A → ⊥.', vm => { vm.push(Not(asType(vm, pop(vm)))); }),
  top: W('( -- ⊤ )', 'Truth / the unit type 1.', vm => vm.push(Top)),
  bot: W('( -- ⊥ )', 'Falsity / the empty type 0.', vm => vm.push(Bot)),
  hyp: W('( x A -- )', 'Add the hypothesis x : A to the context.', vm => { const A = asType(vm, pop(vm)), x = asName(vm, pop(vm)); vm.ctx.hyps.push({ x, ty: A }); }),
  goal: W('( A -- )', 'Set the proposition to prove.', vm => { vm.ctx.goal = asType(vm, pop(vm)); }),
  lam: W('( x A body -- λx:A. body )', '→I: a function (a proof of A → B from a proof of B that may use x : A).', vm => { const b = asTerm(vm, pop(vm)), A = asType(vm, pop(vm)), x = asName(vm, pop(vm)); vm.push(Lam(x, A, b)); }),
  '@': W('( f a -- f a )', '→E: apply a function (modus ponens).', vm => { const a = asTerm(vm, pop(vm)), f = asTerm(vm, pop(vm)); vm.push(App(f, a)); }),
  pair: W('( a b -- (a, b) )', '∧I: a pair.', vm => { const b = asTerm(vm, pop(vm)), a = asTerm(vm, pop(vm)); vm.push(Pair(a, b)); }),
  fst: W('( p -- fst p )', '∧E₁: the first part of a pair.', vm => vm.push(Fst(asTerm(vm, pop(vm))))),
  snd: W('( p -- snd p )', '∧E₂: the second part of a pair.', vm => vm.push(Snd(asTerm(vm, pop(vm))))),
  unit: W('( -- () )', '⊤I: the one value of type 1.', vm => vm.push(Unit())),
  inl: W('( a -- inl a )', '∨I₁: tag a value as the left case.', vm => vm.push(Inl(asTerm(vm, pop(vm))))),
  inr: W('( b -- inr b )', '∨I₂: tag a value as the right case.', vm => vm.push(Inr(asTerm(vm, pop(vm))))),
  case: W('( s x u y v -- case … )', '∨E: case s of inl x ⇒ u | inr y ⇒ v.', vm => {
    const v = asTerm(vm, pop(vm)), y = asName(vm, pop(vm)), u = asTerm(vm, pop(vm)), x = asName(vm, pop(vm)), s = asTerm(vm, pop(vm));
    vm.push(Case(s, x, u, y, v));
  }),
  absurd: W('( z -- absurd z )', '⊥E: from a proof of ⊥, anything.', vm => vm.push(Absurd(asTerm(vm, pop(vm))))),
  '?': W('( -- ? )', 'A hole: a goal still to prove.', vm => vm.push(Hole())),
  as: W('( t A -- (t : A) )', 'State the type of a term (needed for a hole or inl/inr/case/absurd in front of @, fst, snd or case).', vm => { const A = asType(vm, pop(vm)), t = asTerm(vm, pop(vm)); vm.push(withT(t, A)); })
};
function tyScript(T) {
  switch (T.t) {
    case 'var': return lit(T.n);
    case 'top': return 'top';
    case 'bot': return 'bot';
    case 'arr': return T.b.t === 'bot' ? tyScript(T.a) + ' not' : tyScript(T.a) + ' ' + tyScript(T.b) + ' ->';
    case 'prod': return tyScript(T.a) + ' ' + tyScript(T.b) + ' /\\';
    case 'sum': return tyScript(T.a) + ' ' + tyScript(T.b) + ' \\/';
  }
}
function lit(s) { return global.Postfix ? global.Postfix.lit(s, VOCAB) : s; }
function termScript(t, synth) {
  let s;
  switch (t.k) {
    case 'var': s = lit(t.x); break;
    case 'hole': s = '?'; break;
    case 'unit': s = 'unit'; break;
    case 'lam': s = `${lit(t.x)} ${tyScript(t.A)} ${termScript(t.body)} lam`; break;
    case 'app': s = `${termScript(t.f, true)} ${termScript(t.a)} @`; break;
    case 'pair': s = `${termScript(t.a)} ${termScript(t.b)} pair`; break;
    case 'fst': case 'snd': s = `${termScript(t.t, true)} ${t.k}`; break;
    case 'inl': case 'inr': case 'absurd': s = `${termScript(t.t)} ${t.k}`; break;
    case 'case': s = `${termScript(t.t, true)}  ${lit(t.x)} ${termScript(t.u)}  ${lit(t.y)} ${termScript(t.v)} case`; break;
  }
  if (synth && NEEDS_T.has(t.k) && (t.T || t.ty)) s += ' ' + tyScript(t.T || t.ty) + ' as';
  return s;
}
function toScript(hyps, goal, term) {
  const lines = ['\\ ' + showSequent(hyps, goal, 'logic')];
  for (const h of hyps) lines.push(`${lit(h.x)} ${tyScript(h.ty)} hyp`);
  lines.push(tyScript(goal) + ' goal');
  lines.push(termScript(term));
  return lines.join('\n');
}
function fromScript(text) {
  const P = global.Postfix;
  const res = P.run(text, VOCAB, { ctx: { hyps: [], goal: null }, maxOps: 20000 });
  if (!res.ok) return { ok: false, error: res.error.message, tok: res.error.tok };
  const c = res.ctx;
  if (!c.goal) return { ok: false, error: 'No goal: end the setup with  A goal' };
  if (res.stack.length !== 1) return { ok: false, error: res.stack.length ? `Expected one term at the end, found ${res.stack.length} items` : 'No term: leave one term (or ?) on the stack' };
  const v = res.stack[0];
  let term;
  if (isTerm(v)) term = v;
  else if (typeof v === 'string') term = V(v);
  else return { ok: false, error: `The last item should be a term, but it is ${describe(v)}` };
  return { ok: true, hyps: c.hyps, goal: c.goal, term };
}

global.CHL = {
  TV, Arr, Prod, Sum, Top, Bot, Not, tyEq, showTy, parseType, parseSequent, showSequent, NOTATION,
  V, Lam, App, Pair, Fst, Snd, Inl, Inr, Case, Absurd, Unit, Hole, KIDS,
  parseTerm, showTerm, termParts, flatParts, elaborate, toRaw, TypeErr, SyntaxErr,
  getAt, setAt, holesOf, countNodes, RULES, RULE_SCHEMA, applyRule, suggest, useHyp, freshName, nameBase,
  subst, freeVars, redex, step, normalize, countRedexes, RULE_TEXT, termKey, prettify, tidy,
  search, classical,
  M, sig, ctxObj, toArrow, simplify, LAWS, arrowParts, showArrow, parseArrow, typeArrow, applyArrow, arrowToTerm, mEq,
  VOCAB, toScript, fromScript, tyScript
};
if (typeof module !== 'undefined' && module.exports) module.exports = global.CHL;
})(typeof window !== 'undefined' ? window : globalThis);
