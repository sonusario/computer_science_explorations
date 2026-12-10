// Automata (acceptors) for the Chomsky hierarchy explorer: the machine model,
// its postfix script form, determinism checks, a step-by-step simulator that
// follows every nondeterministic branch, and the classic constructions
// (regex → ε-NFA, subset construction, minimisation).
(function (CH) {
'use strict';

const FAMILIES = {
  fa: { label: 'Finite automaton', short: 'FA', level: 3, edgeArity: 3, sig: 'from to read edge' },
  pda: { label: 'Pushdown automaton', short: 'PDA', level: 2, edgeArity: 5, sig: 'from to read pop push edge' },
  lba: { label: 'Linear bounded automaton', short: 'LBA', level: 1, edgeArity: 5, sig: 'from to read write move edge' },
  tm: { label: 'Turing machine', short: 'TM', level: 0, edgeArity: 5, sig: 'from to read write move edge' }
};
const ALIASES = { dfa: 'fa', nfa: 'fa', enfa: 'fa', dpda: 'pda', npda: 'pda', dtm: 'tm', ntm: 'tm' };
const EPS = 'ε';
const BLANK = '_';

function blank(family) {
  return { family: family || 'fa', name: 'Untitled', states: [], start: null, accept: [], edges: [], input: '', bottom: 'Z' };
}
function clone(M) { return JSON.parse(JSON.stringify(M)); }
const stateById = (M, id) => M.states.find(s => s.id === id);

// ---------- labels ----------
const e = s => s === '' ? EPS : s;
function edgeLabel(M, ed) {
  if (M.family === 'fa') return e(ed.read);
  if (M.family === 'pda') return `${e(ed.read)}, ${e(ed.pop)} → ${e(ed.push)}`;
  return `${ed.read} → ${ed.write}, ${ed.move}`;
}
const unE = s => { s = s.trim(); return s === EPS || s === 'eps' || s === 'ε' ? '' : s; };
// Parse one text label (as typed in the visual editor) into edge fields.
function parseLabel(family, text) {
  text = text.trim();
  if (!text) return null;
  if (family === 'fa') return text.split(',').map(unE).map(r => ({ read: r }));
  if (family === 'pda') {
    const m = /^(.*?),(.*?)(?:→|->|\/)(.*)$/.exec(text);
    if (!m) throw new Error(`PDA labels look like "a, Z → AZ" (read, pop → push). Got "${text}"`);
    const [read, pop, push] = [unE(m[1]), unE(m[2]), unE(m[3]).replace(/\s+/g, '')];
    if (read.length > 1 || pop.length > 1) throw new Error(`Read and pop are single symbols (or ε): "${text}"`);
    return [{ read, pop, push }];
  }
  const m = /^(.*?)(?:→|->|\/)(.*?),\s*([LRSlrs])\s*$/.exec(text);
  if (!m) throw new Error(`Tape labels look like "a → b, R" (read → write, move L/R/S). Got "${text}"`);
  const read = m[1].trim() || BLANK, write = m[2].trim() || BLANK;
  if (read.length !== 1 || write.length !== 1) throw new Error(`Tape symbols are single characters (use _ for blank): "${text}"`);
  return [{ read, write, move: m[3].toUpperCase() }];
}
const sameEdge = (a, b) => a.from === b.from && a.to === b.to && a.read === b.read && a.pop === b.pop && a.push === b.push && a.write === b.write && a.move === b.move;

// ---------- postfix script ----------
const W = Postfix.word;
function vocab() {
  const M = () => vm => vm.ctx.M;
  const ensure = (vm, id) => {
    const m = vm.ctx.M;
    id = String(id);
    let s = stateById(m, id);
    if (!s) { s = { id, x: null, y: null }; m.states.push(s); }
    return s;
  };
  void M;
  return {
    kind: W('( family -- )', 'Machine family: fa, pda, lba or tm (dfa/nfa/dpda/npda/ntm also work). Put it first.', vm => {
      let f = vm.popStr().toLowerCase(); f = ALIASES[f] || f;
      if (!FAMILIES[f]) vm.fail(`Unknown machine family "${f}". Use fa, pda, lba or tm.`);
      if (vm.ctx.M.edges.length) vm.fail('Set the kind before adding edges');
      vm.ctx.M.family = f;
    }),
    name: W('( "title" -- )', 'Name the machine.', vm => { vm.ctx.M.name = vm.popStr(); }),
    state: W('( q -- )', 'Add a state.', vm => { ensure(vm, vm.popStr()); }),
    at: W('( q x y -- )', 'Add a state at a position on the canvas.', vm => { const y = vm.popNum(), x = vm.popNum(); const s = ensure(vm, vm.popStr()); s.x = x; s.y = y; }),
    start: W('( q -- )', 'Make q the start state.', vm => { vm.ctx.M.start = ensure(vm, vm.popStr()).id; }),
    accept: W('( q -- )', 'Make q an accepting state.', vm => { const s = ensure(vm, vm.popStr()); if (!vm.ctx.M.accept.includes(s.id)) vm.ctx.M.accept.push(s.id); }),
    note: W('( q "text" -- )', 'Attach a note to a state (shown under it).', vm => { const t = vm.popStr(); ensure(vm, vm.popStr()).note = t; }),
    edge: W('FA: ( p q read -- )  PDA: ( p q read pop push -- )  LBA/TM: ( p q read write move -- )', 'Add a transition. Use eps for ε. An FA read of several symbols adds one edge per symbol.', vm => {
      const m = vm.ctx.M;
      if (m.family === 'fa') {
        const read = vm.popStr(), to = vm.popStr(), from = vm.popStr();
        ensure(vm, from); ensure(vm, to);
        const reads = read.length > 1 ? [...read] : [read];
        for (const r of reads) { const ed = { from, to, read: r }; if (!m.edges.some(x => sameEdge(x, ed))) m.edges.push(ed); }
      } else if (m.family === 'pda') {
        const push = vm.popStr(), pop = vm.popStr(), read = vm.popStr(), to = vm.popStr(), from = vm.popStr();
        if (read.length > 1) vm.fail(`A PDA edge reads one symbol (or eps), got "${read}"`);
        if (pop.length > 1) vm.fail(`A PDA edge pops one symbol (or eps), got "${pop}"`);
        ensure(vm, from); ensure(vm, to);
        const ed = { from, to, read, pop, push };
        if (!m.edges.some(x => sameEdge(x, ed))) m.edges.push(ed);
      } else {
        const move = vm.popStr().toUpperCase(), write = vm.popStr(), read = vm.popStr(), to = vm.popStr(), from = vm.popStr();
        if (!/^[LRS]$/.test(move)) vm.fail(`Move must be L, R or S, got "${move}"`);
        if (read.length !== 1 || write.length !== 1) vm.fail('Tape symbols are single characters (use _ for blank)');
        ensure(vm, from); ensure(vm, to);
        const ed = { from, to, read, write, move };
        if (!m.edges.some(x => sameEdge(x, ed))) m.edges.push(ed);
      }
    }),
    eps: W('( -- ε )', 'The empty string ε.', vm => vm.push('')),
    'ε': W('( -- ε )', 'The empty string ε.', vm => vm.push('')),
    input: W('( "w" -- )', 'Default input string for the simulator.', vm => { vm.ctx.M.input = vm.popStr(); }),
    bottom: W('( Z -- )', 'PDA bottom-of-stack symbol (default Z).', vm => { const z = vm.popStr(); if (z.length !== 1) vm.fail('Bottom symbol is one character'); vm.ctx.M.bottom = z; })
  };
}
const VOCAB = vocab();

function fromScript(src) {
  const ctx = { M: blank('fa') };
  ctx.M.name = '';
  const r = Postfix.run(src, VOCAB, { ctx });
  const M = ctx.M;
  if (r.ok && M.states.length && !M.start) M.start = M.states[0].id;
  if (r.ok && r.stack.length) r.warning = `${r.stack.length} item${r.stack.length > 1 ? 's' : ''} left on the stack: ${r.stack.map(Postfix.show).join(' ')}`;
  if (r.ok) placeMissing(M);
  return { ...r, M };
}

function toScript(M) {
  const L = s => Postfix.lit(s, VOCAB);
  const out = [];
  out.push(`${M.family} kind`);
  if (M.name) out.push(`${JSON.stringify(M.name)} name`);
  if (M.family === 'pda' && M.bottom && M.bottom !== 'Z') out.push(`${L(M.bottom)} bottom`);
  out.push('');
  out.push('\\ states: name x y at');
  for (const s of M.states) out.push(`${L(s.id)} ${Math.round(s.x)} ${Math.round(s.y)} at` + (s.note ? `  ${L(s.id)} ${JSON.stringify(s.note)} note` : ''));
  if (M.start) out.push(`${L(M.start)} start`);
  for (const a of M.accept) out.push(`${L(a)} accept`);
  out.push('');
  out.push('\\ ' + FAMILIES[M.family].sig);
  // FA: group symbols on the same edge into one word when all are single plain characters.
  if (M.family === 'fa') {
    const groups = new Map();
    for (const ed of M.edges) {
      const k = ed.from + '\u0000' + ed.to;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(ed.read);
    }
    for (const [k, reads] of groups) {
      const [from, to] = k.split('\u0000');
      const plain = reads.filter(r => r.length === 1 && /^[a-z0-9]$/i.test(r));
      const rest = reads.filter(r => !plain.includes(r));
      if (plain.length > 1) out.push(`${L(from)} ${L(to)} ${plain.join('')} edge`);
      else rest.push(...plain);
      for (const r of rest) out.push(`${L(from)} ${L(to)} ${L(r)} edge`);
    }
  } else if (M.family === 'pda') {
    for (const ed of M.edges) out.push(`${L(ed.from)} ${L(ed.to)} ${L(ed.read)} ${L(ed.pop)} ${L(ed.push)} edge`);
  } else {
    for (const ed of M.edges) out.push(`${L(ed.from)} ${L(ed.to)} ${L(ed.read)} ${L(ed.write)} ${ed.move} edge`);
  }
  if (M.input) { out.push(''); out.push(`${JSON.stringify(M.input)} input`); }
  return out.join('\n') + '\n';
}

// ---------- layout ----------
function layout(M, opts) {
  const o = Object.assign({ dx: 130, dy: 95, x0: 70, y0: 70 }, opts || {});
  const order = [], layer = new Map();
  const ids = M.states.map(s => s.id);
  const q = M.start ? [M.start] : [];
  if (M.start) layer.set(M.start, 0);
  while (q.length) {
    const u = q.shift(); order.push(u);
    for (const ed of M.edges) if (ed.from === u && !layer.has(ed.to)) { layer.set(ed.to, layer.get(u) + 1); q.push(ed.to); }
  }
  let maxL = Math.max(0, ...layer.values());
  for (const id of ids) if (!layer.has(id)) layer.set(id, ++maxL);
  const byLayer = new Map();
  for (const id of ids) { const l = layer.get(id); if (!byLayer.has(l)) byLayer.set(l, []); byLayer.get(l).push(id); }
  const tallest = Math.max(1, ...[...byLayer.values()].map(a => a.length));
  for (const [l, arr] of byLayer) arr.forEach((id, i) => {
    const s = stateById(M, id);
    s.x = o.x0 + l * o.dx;
    s.y = o.y0 + (i + (tallest - arr.length) / 2) * o.dy;
  });
}
function placeMissing(M) {
  const missing = M.states.filter(s => s.x == null || s.y == null);
  if (!missing.length) return;
  if (missing.length === M.states.length) { layout(M); return; }
  let maxX = Math.max(...M.states.filter(s => s.x != null).map(s => s.x));
  missing.forEach((s, i) => { s.x = maxX + 120; s.y = 70 + i * 90; });
}

// ---------- analysis ----------
function alphabet(M, input) {
  const set = new Set();
  for (const ed of M.edges) if (ed.read && ed.read !== BLANK && ed.read !== '<' && ed.read !== '>') set.add(ed.read);
  for (const c of input || '') set.add(c);
  return [...set].sort();
}
// Determinism, with the reasons it fails (the conflicting edges are listed).
function determinism(M) {
  const issues = [], bad = new Set();
  const flag = (msg, idxs) => { issues.push(msg); idxs.forEach(i => bad.add(i)); };
  const byState = new Map();
  M.edges.forEach((ed, i) => { if (!byState.has(ed.from)) byState.set(ed.from, []); byState.get(ed.from).push(i); });
  for (const [st, idxs] of byState) {
    if (M.family === 'fa') {
      const eps = idxs.filter(i => M.edges[i].read === '');
      if (eps.length) flag(`${st} has an ε-move`, eps);
      const seen = new Map();
      for (const i of idxs) { const r = M.edges[i].read; if (r === '') continue; if (!seen.has(r)) seen.set(r, []); seen.get(r).push(i); }
      for (const [r, a] of seen) if (a.length > 1) flag(`${st} has ${a.length} moves on ${r}`, a);
    } else if (M.family === 'pda') {
      for (let x = 0; x < idxs.length; x++) for (let y = x + 1; y < idxs.length; y++) {
        const a = M.edges[idxs[x]], b = M.edges[idxs[y]];
        const popClash = a.pop === b.pop || a.pop === '' || b.pop === '';
        const readClash = a.read === b.read || a.read === '' || b.read === '';
        if (popClash && readClash) flag(`${st}: “${edgeLabel(M, a)}” and “${edgeLabel(M, b)}” can both apply`, [idxs[x], idxs[y]]);
      }
    } else {
      const seen = new Map();
      for (const i of idxs) { const r = M.edges[i].read; if (!seen.has(r)) seen.set(r, []); seen.get(r).push(i); }
      for (const [r, a] of seen) if (a.length > 1) flag(`${st} has ${a.length} moves reading ${r}`, a);
    }
  }
  return { det: issues.length === 0, issues, bad };
}
function kindName(M, det) {
  const d = det === undefined ? determinism(M).det : det;
  return { fa: d ? 'DFA' : 'NFA', pda: d ? 'DPDA' : 'NPDA', lba: d ? 'Deterministic LBA' : 'LBA', tm: d ? 'DTM' : 'NTM' }[M.family];
}
function validate(M) {
  const errs = [];
  if (!M.states.length) errs.push('Add at least one state.');
  else if (!M.start || !stateById(M, M.start)) errs.push('Choose a start state.');
  return errs;
}

// ---------- simulation ----------
// A configuration is one point a branch of the machine can be at. The
// simulator keeps the whole frontier, so nondeterminism shows as several
// live configurations at once.
let cid = 0;
class Sim {
  constructor(M, input, opts) {
    this.M = M; this.input = input;
    this.opts = Object.assign({ maxFrontier: 300, maxStack: 60, maxTape: 400, maxVisited: 150000 }, opts || {});
    this.acc = new Set(M.accept);
    this.det = determinism(M).det;
    this.stepNo = 0; this.status = 'running'; this.note = ''; this.truncated = false;
    this.visited = new Set();
    this.history = [];
    let c;
    if (M.family === 'fa') c = { state: M.start, pos: 0 };
    else if (M.family === 'pda') c = { state: M.start, pos: 0, stack: M.bottom || 'Z' };
    else if (M.family === 'tm') c = { state: M.start, tape: input ? [...input] : [BLANK], head: 0, off: 0 };
    else c = { state: M.start, tape: ['<', ...input, '>'], head: 1, off: 0 };
    c.id = ++cid; c.parent = null; c.via = -1;
    this.frontier = [c];
    this.visited.add(this.key(c));
    this.dead = [];
    this.check();
  }
  key(c) { return this.M.family === 'fa' ? c.state + '|' + c.pos : this.M.family === 'pda' ? c.state + '|' + c.pos + '|' + c.stack : c.state + '|' + (c.head - c.off) + '|' + c.tape.join(''); }
  accepting(c) {
    if (!this.acc.has(c.state)) return false;
    return this.M.family === 'fa' || this.M.family === 'pda' ? c.pos === this.input.length : true;
  }
  check() {
    if (this.status === 'limit') return true;
    const a = this.frontier.find(c => this.accepting(c));
    if (a) { this.status = 'accept'; this.winner = a; return true; }
    if (!this.frontier.length) { this.status = this.status === 'loop' ? 'loop' : 'reject'; return true; }
    return false;
  }
  moves(c) {
    const M = this.M, out = [], w = this.input;
    M.edges.forEach((ed, i) => {
      if (ed.from !== c.state) return;
      if (M.family === 'fa') {
        if (ed.read === '') out.push({ state: ed.to, pos: c.pos, via: i });
        else if (w[c.pos] === ed.read) out.push({ state: ed.to, pos: c.pos + 1, via: i });
      } else if (M.family === 'pda') {
        if (ed.read !== '' && w[c.pos] !== ed.read) return;
        if (ed.pop !== '' && c.stack[0] !== ed.pop) return;
        const stack = ed.push + (ed.pop === '' ? c.stack : c.stack.slice(1));
        if (stack.length > this.opts.maxStack) { this.note = `Branches whose stack grew past ${this.opts.maxStack} symbols were cut.`; this.truncated = true; return; }
        out.push({ state: ed.to, pos: c.pos + (ed.read === '' ? 0 : 1), stack, via: i });
      } else {
        const sym = c.tape[c.head] === undefined ? BLANK : c.tape[c.head];
        if (sym !== ed.read) return;
        if (M.family === 'lba' && (sym === '<' || sym === '>') && ed.write !== sym) { this.note = 'An LBA may not overwrite its end markers; that branch stopped.'; return; }
        const tape = c.tape.slice(); tape[c.head] = ed.write;
        let head = c.head + (ed.move === 'L' ? -1 : ed.move === 'R' ? 1 : 0), off = c.off;
        if (M.family === 'lba') {
          if (head < 0 || head >= tape.length) { this.note = 'An LBA may not move past its end markers; that branch stopped.'; return; }
        } else {
          if (head < 0) { tape.unshift(BLANK); head = 0; off++; }
          if (head >= tape.length) tape.push(BLANK);
          if (tape.length > this.opts.maxTape) { this.note = `The tape grew past ${this.opts.maxTape} cells, so the simulator gave up on that branch. A real Turing machine would keep going.`; this.truncated = true; this.tapeCut = true; return; }
        }
        out.push({ state: ed.to, tape, head, off, via: i });
      }
    });
    return out;
  }
  step() {
    if (this.status !== 'running') return false;
    this.history.push({ frontier: this.frontier, stepNo: this.stepNo, status: this.status, note: this.note });
    if (this.history.length > 400) this.history.shift();
    const next = [];
    let revisits = 0;
    const dead = [];
    for (const c of this.frontier) {
      const ms = this.moves(c);
      if (!ms.length) dead.push(c);
      for (const m of ms) {
        const k = this.key(m);
        if (this.visited.has(k)) { revisits++; continue; }
        if (this.visited.size < this.opts.maxVisited) this.visited.add(k);
        m.id = ++cid; m.parent = c;
        if (next.length >= this.opts.maxFrontier) { this.truncated = true; this.note = `Only ${this.opts.maxFrontier} branches are followed at once.`; break; }
        next.push(m);
      }
    }
    this.dead = dead;
    this.stepNo++;
    this.frontier = next;
    if (!next.length && this.tapeCut) { this.status = 'limit'; }
    else if (!next.length && revisits && this.M.family !== 'fa' && this.M.family !== 'pda') { this.status = 'loop'; this.note = 'Every branch came back to a configuration it had already been in, so the machine runs forever on this input.'; }
    else if (!next.length && revisits && this.det) { this.status = 'loop'; this.note = 'The machine came back to a configuration it had already been in (an ε-loop).'; }
    this.check();
    return true;
  }
  back() {
    const h = this.history.pop();
    if (!h) return false;
    this.frontier = h.frontier; this.stepNo = h.stepNo; this.status = 'running'; this.note = h.note; this.winner = null;
    // Configurations after this point may be visited again.
    this.visited = new Set();
    for (const old of this.history) for (const c of old.frontier) this.visited.add(this.key(c));
    for (const c of this.frontier) this.visited.add(this.key(c));
    this.check();
    return true;
  }
  run(maxSteps) {
    let n = 0;
    while (this.status === 'running' && n < maxSteps) { this.step(); n++; }
    if (this.status === 'running') this.note = `Still running after ${this.stepNo} steps. A Turing machine may never halt: that is the price of recognising every recursively enumerable language.`;
    return n;
  }
  path(c) { const p = []; for (; c; c = c.parent) p.unshift(c); return p; }
}

// ---------- constructions ----------
// Regular expression → ε-NFA (Thompson). Supports | * + ? ( ) and ε (or an
// empty alternative). Any other character is a literal; \x escapes.
function parseRegex(src) {
  let i = 0;
  const peek = () => src[i];
  function alt() {
    const parts = [seq()];
    while (peek() === '|') { i++; parts.push(seq()); }
    return parts.length === 1 ? parts[0] : { t: 'alt', parts };
  }
  function seq() {
    const parts = [];
    while (i < src.length && peek() !== '|' && peek() !== ')') parts.push(post());
    return parts.length === 0 ? { t: 'eps' } : parts.length === 1 ? parts[0] : { t: 'seq', parts };
  }
  function post() {
    let a = atom();
    while (peek() === '*' || peek() === '+' || peek() === '?') a = { t: src[i++], a };
    return a;
  }
  function atom() {
    const c = src[i];
    if (c === '(') { i++; const a = alt(); if (src[i] !== ')') throw new Error('Missing ")" in the expression'); i++; return a; }
    if (c === '*' || c === '+' || c === '?') throw new Error(`"${c}" needs something before it (position ${i + 1})`);
    if (c === 'ε') { i++; return { t: 'eps' }; }
    if (c === '\\') { i += 2; return { t: 'sym', c: src[i - 1] }; }
    if (c === ' ') { i++; return { t: 'eps' }; }
    i++; return { t: 'sym', c };
  }
  const tree = alt();
  if (i < src.length) throw new Error(`Unexpected "${src[i]}" at position ${i + 1}`);
  return tree;
}
function regexToNFA(src) {
  const tree = parseRegex(src.replace(/\s+/g, ''));
  const M = blank('fa');
  M.name = `ε-NFA for ${src}`;
  let n = 0;
  const S = () => { const id = 'q' + n++; M.states.push({ id, x: null, y: null }); return id; };
  const E = (from, to, read) => M.edges.push({ from, to, read });
  function build(t) {
    const s = S(), f = S();
    switch (t.t) {
      case 'eps': E(s, f, ''); break;
      case 'sym': E(s, f, t.c); break;
      case 'seq': {
        let cur = s;
        for (const p of t.parts) { const [a, b] = build(p); E(cur, a, ''); cur = b; }
        E(cur, f, ''); break;
      }
      case 'alt': for (const p of t.parts) { const [a, b] = build(p); E(s, a, ''); E(b, f, ''); } break;
      case '*': case '+': case '?': {
        const [a, b] = build(t.a);
        E(s, a, ''); E(b, f, '');
        if (t.t !== '+') E(s, f, '');
        if (t.t !== '?') E(b, a, '');
        break;
      }
    }
    return [s, f];
  }
  const [s, f] = build(tree);
  M.start = s; M.accept = [f];
  M.states.forEach((st, k) => { st.id = st.id; void k; });
  layout(M, { dx: 92, dy: 80 });
  return M;
}
// Tidy a Thompson NFA: merge chains of plain ε-edges so the picture is smaller.
function epsClosure(M, set) {
  const out = new Set(set), st = [...set];
  while (st.length) { const u = st.pop(); for (const ed of M.edges) if (ed.from === u && ed.read === '' && !out.has(ed.to)) { out.add(ed.to); st.push(ed.to); } }
  return out;
}
function determinize(M) {
  if (M.family !== 'fa') throw new Error('The subset construction is for finite automata.');
  const sigma = alphabet(M).filter(c => c !== '');
  const D = blank('fa');
  D.name = `DFA from ${M.name || 'NFA'} (subset construction)`;
  const acc = new Set(M.accept);
  const keyOf = s => [...s].sort().join(',');
  const startSet = epsClosure(M, [M.start]);
  const ids = new Map(), queue = [startSet];
  const add = set => {
    const k = keyOf(set);
    if (ids.has(k)) return ids.get(k);
    const id = 'D' + ids.size;
    ids.set(k, id);
    D.states.push({ id, x: null, y: null, note: set.size ? '{' + [...set].sort(natural).join(',') + '}' : '∅' });
    if ([...set].some(q => acc.has(q))) D.accept.push(id);
    queue.push(set);
    return id;
  };
  queue.length = 0;
  D.start = add(startSet);
  while (queue.length) {
    const set = queue.shift(), from = ids.get(keyOf(set));
    for (const a of sigma) {
      const move = new Set();
      for (const ed of M.edges) if (set.has(ed.from) && ed.read === a) move.add(ed.to);
      const to = add(epsClosure(M, move));
      D.edges.push({ from, to, read: a });
    }
    if (ids.size > 256) throw new Error('More than 256 subsets: stopping (that is the exponential blow-up in action).');
  }
  layout(D);
  return D;
}
function natural(a, b) { return a.localeCompare(b, undefined, { numeric: true }); }
function minimize(M) {
  if (M.family !== 'fa') throw new Error('Minimisation is for finite automata.');
  if (!determinism(M).det) M = determinize(M);
  const sigma = alphabet(M);
  // Reachable states, completed with a dead state.
  const reach = new Set([M.start]), st = [M.start];
  while (st.length) { const u = st.pop(); for (const ed of M.edges) if (ed.from === u && !reach.has(ed.to)) { reach.add(ed.to); st.push(ed.to); } }
  const Q = [...reach];
  const delta = new Map();
  const DEAD = '∅';
  let usesDead = false;
  for (const q of Q) for (const a of sigma) {
    const ed = M.edges.find(x => x.from === q && x.read === a);
    delta.set(q + '|' + a, ed ? ed.to : (usesDead = true, DEAD));
  }
  if (usesDead) { Q.push(DEAD); for (const a of sigma) delta.set(DEAD + '|' + a, DEAD); }
  const acc = new Set(M.accept);
  let part = new Map(Q.map(q => [q, acc.has(q) ? 1 : 0]));
  for (;;) {
    const sig = new Map();
    const next = new Map();
    for (const q of Q) {
      const k = part.get(q) + ':' + sigma.map(a => part.get(delta.get(q + '|' + a))).join(',');
      if (!sig.has(k)) sig.set(k, sig.size);
      next.set(q, sig.get(k));
    }
    const same = new Set(next.values()).size === new Set(part.values()).size;
    part = next;
    if (same) break;
  }
  const deadBlock = usesDead ? part.get(DEAD) : -1;
  const R = blank('fa');
  R.name = `Minimal DFA for ${(M.name || '').replace(/^DFA from /, '')}`;
  const blocks = new Map();
  for (const q of Q) { const b = part.get(q); if (!blocks.has(b)) blocks.set(b, []); blocks.get(b).push(q); }
  // A non-accepting block that only loops to itself is a dead state: leave it out (partial DFA).
  const isDead = b => !blocks.get(b).some(q => acc.has(q)) && sigma.every(a => part.get(delta.get(blocks.get(b)[0] + '|' + a)) === b);
  const name = new Map();
  let k = 0;
  const order = [part.get(M.start), ...[...blocks.keys()].filter(b => b !== part.get(M.start))];
  for (const b of order) {
    if (isDead(b) && b !== part.get(M.start)) continue;
    const id = 'm' + k++;
    name.set(b, id);
    R.states.push({ id, x: null, y: null, note: '{' + blocks.get(b).filter(q => q !== DEAD).sort(natural).join(',') + '}' });
    if (blocks.get(b).some(q => acc.has(q))) R.accept.push(id);
  }
  void deadBlock;
  R.start = name.get(part.get(M.start));
  for (const [b, id] of name) for (const a of sigma) {
    const to = name.get(part.get(delta.get(blocks.get(b)[0] + '|' + a)));
    if (to) R.edges.push({ from: id, to, read: a });
  }
  layout(R);
  return R;
}

CH.machines = { FAMILIES, EPS, BLANK, blank, clone, stateById, edgeLabel, parseLabel, sameEdge, VOCAB, fromScript, toScript,
  layout, alphabet, determinism, kindName, validate, Sim, parseRegex, regexToNFA, determinize, minimize, epsClosure };
})(window.CH = window.CH || {});
