// Grammars (generators) for the Chomsky hierarchy explorer: the grammar
// model and its postfix script form, Chomsky-type classification, derivation
// stepping, bounded enumeration of the language, derivation search with parse
// trees (and an ambiguity check), and grammar → automaton constructions.
//
// Symbols are single characters: A–Z are nonterminals, anything else is a
// terminal, and ε is the empty string.
(function (CH) {
'use strict';
const isNT = c => c >= 'A' && c <= 'Z';
const EPS = 'ε';
const W = Postfix.word;

function blank() { return { name: 'Untitled', start: 'S', rules: [], input: '' }; }
function clone(G) { return JSON.parse(JSON.stringify(G)); }
const show = s => s === '' ? EPS : s;

const VOCAB = {
  name: W('( "title" -- )', 'Name the grammar.', vm => { vm.ctx.G.name = vm.popStr(); }),
  start: W('( S -- )', 'The start symbol (a nonterminal, A–Z).', vm => {
    const s = vm.popStr(); if (s.length !== 1 || !isNT(s)) vm.fail(`The start symbol must be one capital letter, got "${s}"`); vm.ctx.G.start = s;
  }),
  '->': W('( lhs rhs -- )', 'Add a rule lhs → rhs. Use eps for ε. Capital letters are nonterminals.', vm => {
    const rhs = vm.popStr().replace(/\s+/g, ''), lhs = vm.popStr().replace(/\s+/g, '');
    if (!lhs) vm.fail('The left side of a rule cannot be empty');
    if (![...lhs].some(isNT)) vm.fail(`The left side "${lhs}" needs at least one nonterminal (a capital letter)`);
    if (lhs.includes(EPS) || rhs.includes(EPS) && rhs !== EPS) vm.fail('Write ε on its own (eps)');
    const r = { lhs, rhs: rhs === EPS ? '' : rhs };
    if (!vm.ctx.G.rules.some(x => x.lhs === r.lhs && x.rhs === r.rhs)) vm.ctx.G.rules.push(r);
  }),
  '|': W('( lhs rhs -- lhs )', 'Add lhs → rhs and keep lhs for the next alternative: S aSb | eps -> adds S → aSb and S → ε.', vm => {
    vm.need(2); const lhs = vm.stack[vm.stack.length - 2]; VOCAB['->'].fn(vm); vm.push(lhs);
  }),
  eps: W('( -- ε )', 'The empty string ε.', vm => vm.push('')),
  'ε': W('( -- ε )', 'The empty string ε.', vm => vm.push('')),
  target: W('( "w" -- )', 'A string to look for a derivation of.', vm => { vm.ctx.G.input = vm.popStr(); })
};

function fromScript(src) {
  const ctx = { G: blank() };
  ctx.G.name = '';
  ctx.G.start = null;
  const r = Postfix.run(src, VOCAB, { ctx });
  const G = ctx.G;
  if (!G.start) G.start = G.rules.length ? [...G.rules[0].lhs].find(isNT) : 'S';
  if (r.ok && r.stack.length) r.warning = `${r.stack.length} item${r.stack.length > 1 ? 's' : ''} left on the stack: ${r.stack.map(Postfix.show).join(' ')}`;
  return { ...r, G };
}
function toScript(G) {
  const L = s => Postfix.lit(s, VOCAB);
  const out = [];
  if (G.name) out.push(`${JSON.stringify(G.name)} name`);
  out.push(`${G.start} start`, '', '\\ lhs rhs ->');
  // Rules with the same left side in a row use | for the alternatives.
  let i = 0;
  while (i < G.rules.length) {
    const lhs = G.rules[i].lhs, alts = [];
    while (i < G.rules.length && G.rules[i].lhs === lhs) alts.push(L(G.rules[i++].rhs));
    out.push(`${L(lhs)} ${alts.join(' | ')} ->`);
  }
  if (G.input) out.push('', `${JSON.stringify(G.input)} target`);
  return out.join('\n') + '\n';
}

function symbols(G) {
  const N = new Set([G.start]), T = new Set();
  for (const r of G.rules) for (const c of r.lhs + r.rhs) (isNT(c) ? N : T).add(c);
  return { N: [...N].sort(), T: [...T].sort() };
}

// ---------- classification ----------
function classify(G) {
  const rules = G.rules;
  if (!rules.length) return { type: 3, label: 'Regular (empty)', why: ['No rules yet.'] };
  const why = [];
  const cf = rules.every(r => r.lhs.length === 1 && isNT(r.lhs));
  if (cf) {
    const right = rules.every(r => { const nts = [...r.rhs].filter(isNT); return nts.length === 0 || nts.length === 1 && isNT(r.rhs[r.rhs.length - 1]); });
    const left = rules.every(r => { const nts = [...r.rhs].filter(isNT); return nts.length === 0 || nts.length === 1 && isNT(r.rhs[0]); });
    if (right || left) {
      const side = right ? 'right' : 'left';
      why.push(`Every rule is A → w or A → ${side === 'right' ? 'wB' : 'Bw'} (terminals w, one nonterminal at the ${side} end): ${side}-linear.`);
      return { type: 3, label: `Regular (${side}-linear)`, linear: side, why };
    }
    const bad = rules.find(r => [...r.rhs].filter(isNT).length > 1) || rules.find(r => { const nts = [...r.rhs].filter(isNT); return nts.length === 1 && !isNT(r.rhs[0]) && !isNT(r.rhs[r.rhs.length - 1]); });
    if (bad) why.push(`Not regular as written: ${bad.lhs} → ${show(bad.rhs)} has nonterminals away from one end.`);
    else why.push('Not regular as written: it mixes right-linear and left-linear rules.');
    why.push('Every left side is a single nonterminal: context-free.');
    return { type: 2, label: 'Context-free', why };
  }
  const bad = rules.find(r => r.lhs.length !== 1 || !isNT(r.lhs));
  why.push(`Not context-free: ${bad.lhs} → ${show(bad.rhs)} rewrites using context.`);
  const usesStartOnRight = rules.some(r => r.rhs.includes(G.start));
  const contracting = rules.filter(r => r.rhs.length < r.lhs.length && !(r.lhs === G.start && r.rhs === '' && !usesStartOnRight));
  if (!contracting.length) {
    why.push('No rule makes the string shorter (noncontracting), which is equivalent to context-sensitive.');
    return { type: 1, label: 'Context-sensitive', why };
  }
  why.push(`${contracting[0].lhs} → ${show(contracting[0].rhs)} shrinks the string, so it is unrestricted.`);
  return { type: 0, label: 'Unrestricted (type 0)', why };
}

// ---------- derivations ----------
function applicable(G, form) {
  const out = [];
  G.rules.forEach((r, i) => { for (let p = form.indexOf(r.lhs); p >= 0; p = form.indexOf(r.lhs, p + 1)) out.push({ rule: i, pos: p }); });
  return out;
}
const applyAt = (G, form, m) => form.slice(0, m.pos) + G.rules[m.rule].rhs + form.slice(m.pos + G.rules[m.rule].lhs.length);
const firstNT = f => { for (let i = 0; i < f.length; i++) if (isNT(f[i])) return i; return -1; };
const terminalCount = f => { let n = 0; for (const c of f) if (!isNT(c)) n++; return n; };
const ntCount = f => f.length - terminalCount(f);
function leftmostMoves(G, form) {
  const p = firstNT(form);
  if (p < 0) return [];
  const out = [];
  G.rules.forEach((r, i) => { if (r.lhs === form[p]) out.push({ rule: i, pos: p }); });
  return out;
}
const terminalsNeverVanish = G => G.rules.every(r => terminalCount(r.rhs) >= terminalCount(r.lhs));

// Enumerate the words of the language up to a length, breadth first.
function enumerate(G, maxLen, budget) {
  budget = budget || 40000;
  const cls = classify(G);
  const cf = cls.type >= 2;
  const words = new Set();
  const seen = new Set([G.start]);
  let q = [G.start], nodes = 0, cut = false;
  const lenCap = cls.type === 1 ? maxLen : maxLen * 2 + 4;
  const keepT = terminalsNeverVanish(G);
  while (q.length) {
    const next = [];
    for (const f of q) {
      if (++nodes > budget) { cut = true; break; }
      const moves = cf ? leftmostMoves(G, f) : applicable(G, f);
      for (const m of moves) {
        const g = applyAt(G, f, m);
        if (seen.has(g)) continue;
        if ((keepT && terminalCount(g) > maxLen) || g.length > lenCap) { if (cls.type !== 1 && g.length > lenCap) cut = true; continue; }
        seen.add(g);
        if (firstNT(g) < 0) words.add(g);
        else next.push(g);
      }
    }
    if (nodes > budget) break;
    q = next;
  }
  const list = [...words].sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  return { words: list, complete: !cut, nodes };
}

// Find a derivation of w. Context-free grammars use leftmost derivations
// (one per parse tree), keep searching for a second one to show ambiguity.
function derive(G, w, opts) {
  const o = Object.assign({ budget: 60000, want: 2 }, opts || {});
  const cls = classify(G);
  const found = [];
  let nodes = 0, cut = false;
  if (cls.type >= 2) {
    // Tree search without merging, so different parse trees stay different.
    let q = [{ f: G.start, parent: null, m: null }];
    while (q.length && found.length < o.want) {
      const next = [];
      for (const node of q) {
        if (++nodes > o.budget) { cut = true; break; }
        for (const m of leftmostMoves(G, node.f)) {
          const g = applyAt(G, node.f, m);
          const p = firstNT(g);
          const prefix = p < 0 ? g : g.slice(0, p);
          if (!w.startsWith(prefix)) continue;
          if (terminalCount(g) > w.length) continue;
          if (ntCount(g) > w.length + 2) { cut = true; continue; }
          const child = { f: g, parent: node, m };
          if (p < 0) { if (g === w) { found.push(child); if (found.length >= o.want) break; } continue; }
          next.push(child);
        }
        if (found.length >= o.want) break;
      }
      if (nodes > o.budget) break;
      q = next;
    }
  } else {
    const lenCap = cls.type === 1 ? w.length : w.length + 6;
    const seen = new Set([G.start]);
    let q = [{ f: G.start, parent: null, m: null }];
    outer: while (q.length) {
      const next = [];
      for (const node of q) {
        if (++nodes > o.budget) { cut = true; break outer; }
        for (const m of applicable(G, node.f)) {
          const g = applyAt(G, node.f, m);
          if (seen.has(g)) continue;
          if (g.length > lenCap) { if (cls.type === 0) cut = true; continue; }
          seen.add(g);
          const child = { f: g, parent: node, m };
          if (g === w) { found.push(child); break outer; }
          next.push(child);
        }
      }
      q = next;
    }
  }
  const steps = n => { const s = []; for (; n; n = n.parent) s.unshift({ form: n.f, move: n.m }); return s; };
  return { derivations: found.map(steps), complete: !cut, nodes, leftmost: cls.type >= 2 };
}

// Parse tree from a leftmost derivation of a context-free grammar.
function parseTree(G, steps) {
  const root = { sym: G.start, kids: null };
  let leaves = [root];
  for (const st of steps.slice(1)) {
    // Position in the form = index among leaves (each leaf is one symbol, ε leaves are skipped).
    const vis = leaves.filter(l => l.sym !== '');
    const node = vis[st.move.pos];
    const rhs = G.rules[st.move.rule].rhs;
    node.kids = rhs === '' ? [{ sym: '', kids: null }] : [...rhs].map(c => ({ sym: c, kids: null }));
    const at = leaves.indexOf(node);
    leaves = [...leaves.slice(0, at), ...node.kids, ...leaves.slice(at + 1)];
  }
  return root;
}

function randomDerivation(G, maxSteps, rng) {
  rng = rng || Math.random;
  const cls = classify(G);
  let f = G.start;
  const steps = [{ form: f, move: null }];
  for (let k = 0; k < (maxSteps || 120); k++) {
    let moves = cls.type >= 2 ? leftmostMoves(G, f) : applicable(G, f);
    if (!moves.length) break;
    // Past a while, prefer rules that add fewer nonterminals so it finishes.
    if (k > 12) {
      const score = m => ntCount(G.rules[m.rule].rhs) - ntCount(G.rules[m.rule].lhs) + G.rules[m.rule].rhs.length * 0.01;
      const best = Math.min(...moves.map(score));
      moves = moves.filter(m => score(m) <= best + (k > 40 ? 0 : 1));
    }
    const m = moves[Math.floor(rng() * moves.length)];
    f = applyAt(G, f, m);
    steps.push({ form: f, move: m });
    if (firstNT(f) < 0) break;
  }
  return steps;
}

// ---------- grammar → automaton ----------
function toNFA(G) {
  const cls = classify(G);
  if (cls.type !== 3) throw new Error('Only regular (right- or left-linear) grammars turn directly into a finite automaton.');
  const mach = CH.machines;
  const M = mach.blank('fa');
  M.name = `NFA for ${G.name || 'grammar'}`;
  let rules = G.rules, start = G.start, reversed = false;
  if (cls.linear === 'left') {
    // A left-linear grammar generates the reverse of the right-linear grammar with each right side reversed.
    rules = rules.map(r => ({ lhs: r.lhs, rhs: [...r.rhs].reverse().join('') }));
    reversed = true;
  }
  const add = id => { if (!mach.stateById(M, id)) M.states.push({ id, x: null, y: null }); return id; };
  const F = 'F_';
  symbols(G).N.forEach(add);
  add(F); M.accept.push(F);
  let k = 0;
  for (const r of rules) {
    const nt = isNT(r.rhs[r.rhs.length - 1]) ? r.rhs[r.rhs.length - 1] : null;
    const w = nt ? r.rhs.slice(0, -1) : r.rhs;
    const target = nt || F;
    if (!w.length) { M.edges.push({ from: r.lhs, to: target, read: '' }); continue; }
    let cur = r.lhs;
    for (let i = 0; i < w.length; i++) {
      const to = i === w.length - 1 ? target : add('t' + k++);
      M.edges.push({ from: cur, to, read: w[i] });
      cur = to;
    }
  }
  M.start = start;
  if (reversed) {
    // Reverse the automaton: flip edges, new start with ε to old accepting states, old start accepts.
    const R = mach.blank('fa');
    R.name = M.name + ' (from left-linear, reversed)';
    R.states = M.states.map(s => ({ ...s }));
    R.states.push({ id: 'S_', x: null, y: null });
    R.edges = M.edges.map(ed => ({ from: ed.to, to: ed.from, read: ed.read }));
    for (const a of M.accept) R.edges.push({ from: 'S_', to: a, read: '' });
    R.start = 'S_'; R.accept = [start];
    mach.layout(R);
    return R;
  }
  M.states.find(s => s.id === F).id = 'F';
  M.edges.forEach(ed => { if (ed.to === F) ed.to = 'F'; if (ed.from === F) ed.from = 'F'; });
  M.accept = ['F'];
  mach.layout(M);
  return M;
}
function toPDA(G) {
  const cls = classify(G);
  if (cls.type < 2) throw new Error('Only context-free grammars turn directly into a pushdown automaton.');
  const mach = CH.machines;
  const M = mach.blank('pda');
  M.name = `PDA for ${G.name || 'grammar'}`;
  M.bottom = '$';
  M.states = [{ id: 'q0', x: 70, y: 150 }, { id: 'loop', x: 260, y: 150 }, { id: 'acc', x: 450, y: 150 }];
  M.start = 'q0'; M.accept = ['acc'];
  M.edges.push({ from: 'q0', to: 'loop', read: '', pop: '$', push: G.start + '$' });
  for (const r of G.rules) M.edges.push({ from: 'loop', to: 'loop', read: '', pop: r.lhs, push: r.rhs });
  for (const t of symbols(G).T) M.edges.push({ from: 'loop', to: 'loop', read: t, pop: t, push: '' });
  M.edges.push({ from: 'loop', to: 'acc', read: '', pop: '$', push: '$' });
  return M;
}

CH.grammars = { isNT, blank, clone, show, VOCAB, fromScript, toScript, symbols, classify, applicable, applyAt, leftmostMoves, firstNT,
  enumerate, derive, parseTree, randomDerivation, toNFA, toPDA };
})(window.CH = window.CH || {});
