// The counting machine behind the time and space complexity exploration.
//
// A program is a postfix script (shared/postfix.js) run on an input of size n.
//   time   = steps: every word, number or [ quotation ] executed is one step,
//            and built-in loops charge one step per pass. Words that touch
//            many cells (array, copy, a growing append) charge one per cell.
//   memory = the peak, over the run, of stack items + active calls +
//            variables + live array cells. The input itself is not counted.
// measure() runs a program for many sizes and classify() names the growth.
// blocks: a structured subset of the language (loops, halving, work,
// allocation) that the drag-and-drop editor shows. See docs/complexity.md.
(function (global) {
'use strict';
const P = global.Postfix;
const { Quote, PostfixError } = P;

// ------------------------------------------------------------------ arrays
class Arr {
  constructor(cells) { this.a = cells; }
  show() { const a = this.a; return '‹' + (a.length <= 10 ? a.join(' ') : a.slice(0, 10).join(' ') + ' … (' + a.length + ')') + '›'; }
}
class Vec {  // a growable array: len items in a buffer of cap cells
  constructor() { this.a = [0]; this.len = 0; }
  show() { return '‹' + this.a.slice(0, Math.min(this.len, 10)).join(' ') + (this.len > 10 ? ' … (' + this.len + ')' : '') + '›'; }
}

const INPUT_KINDS = {
  random: 'shuffled 1…n',
  sorted: 'sorted 1…n',
  reversed: 'reversed n…1'
};
function makeInput(n, kind) {
  const a = [];
  for (let i = 0; i < n; i++) a.push(i + 1);
  if (kind === 'reversed') a.reverse();
  else if (kind === 'random') {
    let s = 12345 + n * 7919;  // seeded so every run of the same n is the same
    const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  }
  return a;
}

// ------------------------------------------------------------------ the machine
const MAX_DEPTH = 4000;
const isCanonNumber = t => /^-?\d+(\.\d+)?$/.test(t) && String(Number(t)) === t;

class CountingVM extends P.VM {
  constructor(vocab, opts) {
    super(vocab, opts);
    this.depth = 0;
    this.live = 0;      // live array cells
    this.vars = new Map();
    this.peak = 0;
  }
  mem() { return this.stack.length + this.depth + this.vars.size + this.live; }
  note() { const m = this.mem(); if (m > this.peak) this.peak = m; }
  charge(k) {
    this.ops += k;
    if (this.ops > (this.opts.maxOps || 2e6)) this.fail('Stopped: more than ' + fmt(this.opts.maxOps || 2e6) + ' steps');
  }
  exec(ops) {
    const max = this.opts.maxOps || 2e6;
    for (const o of ops) {
      if (++this.ops > max) { this.tok = o.tok; this.fail('Stopped: more than ' + fmt(max) + ' steps'); }
      this.tok = o.tok;
      if (o.op === 'lit' || o.op === 'quote') this.push(o.v);
      else if (o.op === 'def') this.user[o.name] = o.body;
      else this.call(o.name, o.tok);
      const m = this.stack.length + this.depth + this.vars.size + this.live;
      if (m > this.peak) this.peak = m;
    }
  }
  call(name, tok) {
    const body = this.user[name];
    if (body) {
      if (++this.depth > MAX_DEPTH) this.fail(`Calls nested more than ${MAX_DEPTH} deep`);
      this.note();
      const saved = this.tok;
      this.exec(body);
      this.tok = saved;
      this.depth--;
      return;
    }
    const w = this.vocab[name];
    if (w) { this.tok = tok; w.fn(this); return; }
    if (isCanonNumber(name)) { this.push(Number(name)); return; }
    if (name.length > 1 && name[0] === '>') { this.vars.set(name.slice(1), this.pop()); return; }
    if (this.vars.has(name)) { this.push(this.vars.get(name)); return; }
    this.fail(`Unknown word "${name}"` + (/^[a-z]\w*$/i.test(name) ? ` (to store into a variable write >${name} first)` : ''));
  }
  popArr() { const v = this.pop(); if (!(v instanceof Arr) && !(v instanceof Vec)) this.fail('Expected an array, got ' + P.show(v)); return v; }
  index(arr, i) {
    const len = arr instanceof Vec ? arr.len : arr.a.length;
    if (!Number.isInteger(i) || i < 0 || i >= len) this.fail(`Index ${P.show(i)} is outside 0…${len - 1}`);
    return i;
  }
}
const fmt = x => x >= 1e6 ? (x / 1e6).toFixed(x >= 1e7 ? 0 : 1) + 'M' : x >= 1e4 ? Math.round(x / 1e3) + 'k' : String(x);

const W = P.word;
const truthy = f => f && f !== '0';
const VOCAB = {
  n: W('( -- n )', 'The input size.', vm => vm.push(vm.ctx.n)),
  tick: W('( -- )', 'One step of work that does nothing else.', () => {}),
  input: W('( -- arr )', 'The input: n numbers 1…n, shuffled, sorted or reversed (pick one in the Input menu). Not counted as memory.', vm => vm.push(vm.ctx.input)),
  array: W('( k -- arr )', 'A new array of k zeros. Costs k steps and k cells.', vm => {
    const k = vm.popNum();
    if (!Number.isInteger(k) || k < 0) vm.fail('array needs a whole number ≥ 0');
    vm.charge(k); vm.live += k; vm.push(new Arr(new Array(k).fill(0)));
  }),
  copy: W('( arr -- arr2 )', 'A copy of an array. Costs its length in steps and in cells.', vm => {
    const a = vm.popArr(); const cells = a instanceof Vec ? a.a.slice(0, a.len) : a.a.slice();
    vm.charge(cells.length); vm.live += cells.length; vm.push(new Arr(cells));
  }),
  len: W('( arr -- k )', 'How many items an array holds.', vm => { const a = vm.popArr(); vm.push(a instanceof Vec ? a.len : a.a.length); }),
  '@': W('( arr i -- x )', 'Read item i (counting from 0).', vm => { const i = vm.popNum(), a = vm.popArr(); vm.push(a.a[vm.index(a, i)]); }),
  '!': W('( x arr i -- )', 'Write x into item i.', vm => { const i = vm.popNum(), a = vm.popArr(), x = vm.pop(); a.a[vm.index(a, i)] = x; }),
  xchg: W('( arr i j -- )', 'Swap items i and j.', vm => { const j = vm.popNum(), i = vm.popNum(), a = vm.popArr(); vm.index(a, i); vm.index(a, j); [a.a[i], a.a[j]] = [a.a[j], a.a[i]]; }),
  vec: W('( -- v )', 'A new growable array with room for 1 item.', vm => { vm.live += 1; vm.push(new Vec()); }),
  append: W('( v x -- v )', 'Add x to the end. When full, copy into a buffer twice as big (costs one step per item copied).', vm => appendTo(vm, c => c * 2)),
  'append-by-1': W('( v x -- v )', 'Add x to the end. When full, copy into a buffer one bigger.', vm => appendTo(vm, c => c + 1)),
  '>': W('( x y -- flag )', '1 if x > y, else 0.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a > b ? 1 : 0); }),
  '<=': W('( x y -- flag )', '1 if x ≤ y, else 0.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a <= b ? 1 : 0); }),
  '>=': W('( x y -- flag )', '1 if x ≥ y, else 0.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a >= b ? 1 : 0); }),
  not: W('( flag -- flag )', '1 if 0, else 0.', vm => vm.push(truthy(vm.pop()) ? 0 : 1)),
  and: W('( a b -- flag )', '1 if both are true (both are always computed).', vm => { const [a, b] = vm.popN(2); vm.push(truthy(a) && truthy(b) ? 1 : 0); }),
  or: W('( a b -- flag )', '1 if either is true.', vm => { const [a, b] = vm.popN(2); vm.push(truthy(a) || truthy(b) ? 1 : 0); }),
  min: W('( x y -- m )', 'The smaller.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(Math.min(a, b)); }),
  max: W('( x y -- m )', 'The larger.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(Math.max(a, b)); }),
  times: W('( [q] k -- ... )', 'Run a quotation k times (one step per pass).', vm => { const k = vm.popNum(), q = vm.popQuote(); for (let i = 0; i < k; i++) { vm.charge(1); vm.runQuote(q); } }),
  for: W('( [q] k -- ... )', 'Run a quotation k times, pushing the counter 0…k−1 first each time (one step per pass).', vm => { const k = vm.popNum(), q = vm.popQuote(); for (let i = 0; i < k; i++) { vm.charge(1); vm.push(i); vm.runQuote(q); } }),
  halving: W('( [q] k -- ... )', 'Run a quotation for k, k/2, k/4, … 1 (about log₂ k + 1 times), pushing that number first each time.', vm => {
    let k = Math.floor(vm.popNum()); const q = vm.popQuote();
    while (k >= 1) { vm.charge(1); vm.push(k); vm.runQuote(q); k = Math.floor(k / 2); }
  }),
  while: W('( [cond] [body] -- ... )', 'Run cond; while it leaves a true flag, run body and repeat.', vm => {
    const body = vm.popQuote(), cond = vm.popQuote();
    for (;;) { vm.charge(1); vm.runQuote(cond); if (!truthy(vm.pop())) break; vm.runQuote(body); }
  })
};
function appendTo(vm, grow) {
  const x = vm.pop(), v = vm.popArr();
  if (!(v instanceof Vec)) vm.fail('append needs a growable array from vec');
  if (v.len === v.a.length) {
    const cap = grow(v.a.length);
    vm.live += cap; vm.note();               // old and new buffers both exist while copying
    vm.charge(v.len);
    const b = new Array(cap).fill(0);
    for (let i = 0; i < v.len; i++) b[i] = v.a[i];
    vm.live -= v.a.length; v.a = b;          // the old buffer is freed
  }
  v.a[v.len++] = x;
  vm.push(v);
}
const VARIABLE_DOC = [
  ['>name', '( x -- )', 'Store x in the variable name (one memory cell while the program runs).'],
  ['name', '( -- x )', 'Push the value stored in a variable.']
];

// Compile once; run for one size.
function prepare(src) {
  try { return { ok: true, prog: P.compile(P.tokenize(src)) }; }
  catch (e) { return { ok: false, error: e instanceof PostfixError ? e : new PostfixError(String(e && e.message || e)) }; }
}
function runOnce(prog, n, opts) {
  opts = opts || {};
  const input = new Arr(makeInput(n, opts.kind || 'random'));
  const vm = new CountingVM(Object.assign(Object.create(null), P.CORE, VOCAB), { maxOps: opts.maxOps || 2e6, ctx: { n, input } });
  const out = r => Object.assign(r, { n, time: vm.ops, space: vm.peak, stack: vm.stack, log: vm.log });
  try {
    vm.exec(prog);
    return out({ ok: true });
  } catch (e) {
    if (!(e instanceof PostfixError)) e = new PostfixError(e instanceof RangeError ? 'Calls nested too deeply for this browser' : (e && e.message || String(e)), vm.tok);
    return out({ ok: false, error: e, budget: /^Stopped/.test(e.message) });
  }
}
function run(src, n, opts) {
  const p = prepare(src);
  if (!p.ok) return { ok: false, error: p.error, n, time: 0, space: 0, stack: [], log: [] };
  return runOnce(p.prog, n, opts);
}

// Run at n = 1, 2, 4, … maxN while each run stays within budget steps. If
// that stops early (a fast-growing program), also run every n in between so
// there are enough points to see the growth.
function measure(src, opts) {
  opts = Object.assign({ maxN: 1024, budget: 1.5e6, kind: 'random' }, opts || {});
  const p = prepare(src);
  if (!p.ok) return { ok: false, error: p.error, points: [] };
  const points = [];
  let stoppedAt = null, error = null;
  for (let n = 1; n <= opts.maxN; n *= 2) {
    const r = runOnce(p.prog, n, { kind: opts.kind, maxOps: opts.budget });
    if (!r.ok) { if (r.budget) stoppedAt = n; else error = r; break; }
    points.push(r);
  }
  if (error) return { ok: false, error: error.error, at: error.n, points };
  const last = points.length ? points[points.length - 1].n : 0;
  if (stoppedAt && last < 64) {
    for (let n = 3; n < stoppedAt * 2; n++) {
      if (points.some(q => q.n === n)) continue;
      const r = runOnce(p.prog, n, { kind: opts.kind, maxOps: opts.budget });
      if (!r.ok) break;
      points.push(r);
    }
    points.sort((a, b) => a.n - b.n);
  }
  return { ok: true, points, stoppedAt };
}

// ------------------------------------------------------------------ growth classes
const lg = Math.log2;
const CLASSES = [
  { id: '1', label: '1', f: () => 1 },
  { id: 'log', label: 'log n', f: n => lg(n) },
  { id: 'n', label: 'n', f: n => n },
  { id: 'nlogn', label: 'n log n', f: n => n * lg(n) },
  { id: 'n2', label: 'n²', f: n => n * n },
  { id: 'n3', label: 'n³', f: n => n * n * n },
  { id: 'exp', label: 'cⁿ', f: null }
];
const classById = id => CLASSES.find(c => c.id === id);

// The growth exponent between two sizes: how fast cost rises compared with n.
const expo = (f, a, b) => Math.log(f(b) / f(a)) / Math.log(b / a);

// Name the growth of key ('time' or 'space') in measured points. Uses the
// two largest power-of-two sizes: whichever class rises at the same rate
// there wins (constants and smaller terms matter least at the largest n).
// A rate far above n³ that keeps multiplying when n goes up by one is
// exponential, and its base is estimated from consecutive sizes.
function classify(points, key) {
  const pow2 = points.filter(p => (p.n & (p.n - 1)) === 0 && p.n >= 2);
  if (pow2.length < 3) return { id: '?', label: 'not enough sizes measured' };
  const a = pow2[pow2.length - 2], b = pow2[pow2.length - 1];
  const ya = a[key], yb = b[key];
  if (ya === yb) return { id: '1', label: '1', p: 0 };
  if (ya <= 0 || yb <= 0) return { id: '?', label: '?' };
  const p = Math.log(yb / ya) / Math.log(b.n / a.n);
  const tail = points.slice(-4);
  const ratios = [];
  for (let i = 1; i < tail.length; i++) if (tail[i].n === tail[i - 1].n + 1 && tail[i - 1][key] > 0) ratios.push(tail[i][key] / tail[i - 1][key]);
  if (p > 4.5 || (b.n < 64 && ratios.length >= 2 && ratios.every(r => r > 1.25))) {
    const base = ratios.length ? Math.pow(ratios.reduce((x, y) => x * y, 1), 1 / ratios.length) : Math.pow(yb / ya, 1 / (b.n - a.n));
    return { id: 'exp', label: `${base.toFixed(2)}ⁿ`, base, p };
  }
  // A flat top: constant, unless it still creeps up like log n.
  let best = null;
  for (const c of CLASSES) {
    if (!c.f) continue;
    const q = c.id === '1' ? 0 : expo(c.f, a.n, b.n);
    const d = Math.abs(p - q);
    if (!best || d < best.d) best = { c, d };
  }
  if (best.c.id === '1' && yb > ya && pow2.length >= 4) {
    // constant vs log n: log n keeps adding about the same amount per doubling
    const c0 = pow2[pow2.length - 3];
    const d1 = ya - c0[key], d2 = yb - ya;
    if (d1 > 0 && d2 > 0 && d2 >= d1 * 0.5) best = { c: classById('log'), d: 0 };
  }
  if (best.d > 0.3) return { id: 'other', label: `about n^${p.toFixed(1)}`, p };
  return { id: best.c.id, label: best.c.label, p };
}

// ------------------------------------------------------------------ blocks
// The drag-and-drop editor shows programs made only of these blocks:
//   { t: 'work' }                                  tick
//   { t: 'alloc', count }                          COUNT array drop
//   { t: 'loop', mode: 'times'|'for'|'halving', count, v, body: [...] }
//       times:   [ BODY ] COUNT times
//       for:     [ >v BODY ] COUNT for
//       halving: [ >v BODY ] COUNT halving
// COUNT is one of: n, n 2 /, n n *, a whole number, or an enclosing loop's variable.
const COUNTS = [
  { id: 'n', label: 'n', code: 'n' },
  { id: 'half', label: 'n ÷ 2', code: 'n 2 /' },
  { id: 'sq', label: 'n × n', code: 'n n *' },
  { id: '2', label: '2', code: '2' }, { id: '3', label: '3', code: '3' },
  { id: '10', label: '10', code: '10' }, { id: '100', label: '100', code: '100' }
];
const VAR_NAMES = ['i', 'j', 'k', 'm', 'p', 'q', 'r'];
function countCode(c) { const k = COUNTS.find(x => x.id === c); return k ? k.code : String(c); }
function blocksToScript(list, ind) {
  ind = ind || '';
  const out = [];
  for (const b of list) {
    if (b.t === 'work') out.push(ind + 'tick');
    else if (b.t === 'alloc') out.push(ind + countCode(b.count) + ' array drop');
    else if (b.t === 'loop') {
      const head = b.mode === 'times' ? '[' : `[ >${b.v}`;
      if (b.body.length <= 3 && b.body.every(c => c.t === 'work')) out.push(ind + [head].concat(b.body.map(() => 'tick')).join(' ') + ' ] ' + countCode(b.count) + ' ' + b.mode);
      else out.push(ind + head, blocksToScript(b.body, ind + '  '), ind + '] ' + countCode(b.count) + ' ' + b.mode);
    }
  }
  return out.join('\n');
}
// Give loops fresh variable names by depth so nested loops never share one,
// and drop counts that name a variable no longer in scope.
function tidyBlocks(list, scope) {
  scope = scope || [];
  for (const b of list) {
    if (b.t === 'loop' || b.t === 'alloc') {
      if (!COUNTS.find(x => x.id === b.count) && !scope.includes(b.count)) b.count = 'n';
    }
    if (b.t === 'loop') {
      if (b.mode === 'times') delete b.v;
      else b.v = VAR_NAMES.find(v => !scope.includes(v));
      tidyBlocks(b.body, b.v ? scope.concat(b.v) : scope);
    }
  }
  return list;
}
// Read a script back into blocks, or return null if it uses anything else.
function scriptToBlocks(src) {
  let toks;
  try { toks = P.tokenize(src); } catch (e) { return null; }
  if (toks.some(t => t.type !== 'word')) return null;
  const w = toks.map(t => t.text);
  let pos = 0;
  function count(scope) {
    const rest = w.slice(pos);
    for (const c of COUNTS) {
      const parts = c.code.split(' ');
      if (parts.every((p, i) => rest[i] === p) && !(c.id === 'n' && (rest[1] === '2' || rest[1] === 'n'))) { pos += parts.length; return c.id; }
    }
    if (rest[0] && scope.includes(rest[0])) { pos++; return rest[0]; }
    return null;
  }
  function list(scope, inner) {
    const out = [];
    while (pos < w.length) {
      if (w[pos] === ']') { if (inner) return out; return null; }
      if (w[pos] === 'tick') { out.push({ t: 'work' }); pos++; continue; }
      if (w[pos] === '[') {
        pos++;
        let v = null;
        if (w[pos] && /^>[a-z]$/.test(w[pos])) { v = w[pos].slice(1); pos++; }
        const body = list(v ? scope.concat(v) : scope, true);
        if (!body || w[pos] !== ']') return null;
        pos++;
        const c = count(scope);
        const mode = w[pos++];
        if (c == null || !['times', 'for', 'halving'].includes(mode)) return null;
        if ((mode === 'times') !== !v) return null;
        out.push({ t: 'loop', mode, count: c, v: v || undefined, body });
        continue;
      }
      const save = pos;
      const c = count(scope);
      if (c != null && w[pos] === 'array' && w[pos + 1] === 'drop') { pos += 2; out.push({ t: 'alloc', count: c }); continue; }
      pos = save;
      return null;
    }
    return inner ? null : out;
  }
  const r = list([], false);
  return r;
}

function wordsList() {
  const rows = [];
  for (const [k, w] of Object.entries(VOCAB)) rows.push([k, w.sig, w.doc]);
  for (const r of VARIABLE_DOC) rows.push(r);
  return rows;
}

global.Complexity = {
  VOCAB, CORE: P.CORE, VARIABLE_DOC, INPUT_KINDS, CLASSES, COUNTS, VAR_NAMES,
  makeInput, prepare, run, runOnce, measure, classify, classById, fmt,
  blocksToScript, scriptToBlocks, tidyBlocks, wordsList, Arr, Vec
};
})(typeof window !== 'undefined' ? window : globalThis);
