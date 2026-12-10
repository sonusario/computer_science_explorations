// Logic gates: the mathematics behind the gates exploration.
//
// Everything here is plain data and pure functions, so it runs in a page or
// in Node (see docs/gates.md for the full reference). Nothing touches the DOM.
//
// Values are stored as digits 0..k-1:
//   binary  (k = 2):  0 → "0", 1 → "1"
//   ternary (k = 3):  0 → "-", 1 → "0", 2 → "+"     (balanced: value = digit − 1)
//
// A gate has n inputs and m outputs. Its table has k^n rows; row r lists the
// m output digits for the inputs whose base-k digits spell r, with input a as
// the most significant digit (so rows run 00, 01, 10, 11 for two binary inputs).
//
// A trap is a relation ρ (a set of r-tuples of digits). A gate "keeps" ρ when,
// for any choice of one ρ-tuple per input (read the tuples as columns, so row i
// holds the i-th entries), the output column is again in ρ. Wiring gates that
// all keep ρ only ever gives circuits that keep ρ, so a set of gates is
// universal exactly when, for every maximal trap, some gate breaks it (Post
// 1941 for binary, five traps; Jablonskij 1958 for three values, eighteen).
(function (global) {
'use strict';

const LOGICS = {
  2: { k: 2, id: 'binary', name: 'Binary', sym: ['0', '1'] },
  3: { k: 3, id: 'ternary', name: 'Balanced ternary', sym: ['-', '0', '+'] }
};
const PRETTY3 = ['−', '0', '+'];

/** Display symbol for digit d in base k ("−" uses a real minus sign). */
function sym(k, d) { return d == null ? '?' : k === 3 ? PRETTY3[d] : String(d); }
/** Script symbol for digit d (ASCII, as typed in the postfix script). */
function asciiSym(k, d) { return LOGICS[k].sym[d]; }
/** Parse one script character into a digit, or -1. */
function parseSym(k, ch) {
  if (k === 3 && ch === '−') ch = '-';
  return LOGICS[k].sym.indexOf(ch);
}
const pow = (k, n) => Math.pow(k, n);
/** Input digits of row r for n inputs, input a first. */
function rowDigits(k, n, r) {
  const d = new Array(n);
  for (let i = n - 1; i >= 0; i--) { d[i] = r % k; r = Math.floor(r / k); }
  return d;
}
function rowIndex(k, digits) { let r = 0; for (const x of digits) r = r * k + x; return r; }

// ------------------------------------------------------------------ gates

/**
 * Make a gate. rows: array of k^n arrays of m digits.
 * @returns {{name:string,k:number,n:number,m:number,rows:number[][],expr?:string}}
 */
function makeGate(name, k, n, m, rows, extra) {
  return Object.assign({ name, k, n, m, rows }, extra || {});
}
/** A gate whose every output is digit 0 ('0' or '−'). */
function blankGate(name, k, n, m) {
  return makeGate(name, k, n, m, Array.from({ length: pow(k, n) }, () => new Array(m).fill(0)));
}
/** Output function j of a gate as a flat array of k^n digits. */
function outFn(g, j) { return g.rows.map(r => r[j]); }
/** Table as script text: "1110", or "000 001 …" when there are several outputs. */
function tableText(g) {
  return g.rows.map(r => r.map(d => asciiSym(g.k, d)).join('')).join(g.m > 1 ? ' ' : '');
}
/** Parse table text for a gate with n inputs; m is inferred. Throws on bad input. */
function parseTable(k, n, text) {
  const want = pow(k, n);
  const parts = String(text).trim().split(/\s+/).filter(Boolean);
  let rows;
  if (parts.length === 1 && want > 1) {
    const s = parts[0];
    if (s.length % want) throw new Error(`A ${n}-input table needs ${want} rows, got ${s.length} characters`);
    const m = s.length / want;
    rows = [];
    for (let r = 0; r < want; r++) rows.push(s.slice(r * m, r * m + m).split(''));
  } else {
    if (parts.length !== want) throw new Error(`A ${n}-input table needs ${want} rows, got ${parts.length}`);
    rows = parts.map(p => p.split(''));
  }
  const m = rows[0].length;
  return rows.map((r, i) => {
    if (r.length !== m) throw new Error(`Row ${i + 1} has ${r.length} outputs, row 1 has ${m}`);
    return r.map(ch => { const d = parseSym(k, ch); if (d < 0) throw new Error(`"${ch}" is not a ${LOGICS[k].name.toLowerCase()} value (use ${LOGICS[k].sym.join(' ')})`); return d; });
  });
}
function sameTable(a, b) {
  return a.k === b.k && a.n === b.n && a.m === b.m && a.rows.every((r, i) => r.every((d, j) => d === b.rows[i][j]));
}
/** Does output j depend on input i? */
function dependsOn(g, j, i) {
  const { k, n } = g, step = pow(k, n - 1 - i);
  for (let r = 0; r < g.rows.length; r++) {
    const d = Math.floor(r / step) % k;
    if (d === k - 1) continue;
    if (g.rows[r][j] !== g.rows[r + step][j]) return true;
  }
  return false;
}

// ------------------------------------------------------------------ traps

function tuplesWhere(k, r, pred) {
  const out = [];
  for (let i = 0; i < pow(k, r); i++) { const t = rowDigits(k, r, i); if (pred(t)) out.push(t); }
  return out;
}
const enc = (k, t) => rowIndex(k, t);

/**
 * A trap (maximal clone) described by the relation it keeps.
 * fam: family id (see FAMILIES); short: chip label; name: one line;
 * text: the promise in plain words; tuples: the relation's r-tuples.
 */
function trap(k, id, fam, short, name, text, r, pred) {
  const tuples = tuplesWhere(k, r, pred);
  return { id, k, fam, short, name, text, r, tuples, set: new Set(tuples.map(t => enc(k, t))) };
}

const FAMILIES = {
  keep: { name: 'Keeps a value set', text: 'If every input is in the set, so is the output.' },
  order: { name: 'Monotone', text: 'Raising inputs never lowers the output, for some ordering of the values.' },
  shift: { name: 'Commutes with a shift', text: 'Shifting every input shifts the output the same way.' },
  group: { name: 'Respects a grouping', text: 'Swapping inputs for values in the same group cannot move the output to another group.' },
  affine: { name: 'Affine', text: 'The output is a fixed linear combination of the inputs plus a constant (mod k).' },
  apart: { name: 'Keeps two values apart', text: 'If no input sets the two values against each other, neither does the output.' },
  slupecki: { name: 'Słupecki', text: 'Only gates that depend on one input, or never output some value, stay inside.' }
};

function buildTraps2() {
  return [
    trap(2, 'T0', 'keep', 'keeps 0', 'Keeps 0', 'All inputs 0 gives output 0.', 1, t => t[0] === 0),
    trap(2, 'T1', 'keep', 'keeps 1', 'Keeps 1', 'All inputs 1 gives output 1.', 1, t => t[0] === 1),
    trap(2, 'M', 'order', 'monotone', 'Monotone', 'Turning an input from 0 to 1 never turns the output from 1 to 0.', 2, t => t[0] <= t[1]),
    trap(2, 'D', 'shift', 'self-dual', 'Self-dual', 'Flipping every input flips the output.', 2, t => t[0] !== t[1]),
    trap(2, 'A', 'affine', 'affine', 'Affine (parity)', 'The output is the XOR of some inputs, possibly flipped: each input either always flips the output or never matters.', 4, t => (t[0] ^ t[1] ^ t[2]) === t[3])
  ];
}

function buildTraps3() {
  const S = d => PRETTY3[d];
  const T = [];
  for (let v = 0; v < 3; v++) T.push(trap(3, 'K' + 'm0p'[v], 'keep', `keeps ${S(v)}`, `Keeps ${S(v)}`, `All inputs ${S(v)} gives output ${S(v)}.`, 1, t => t[0] === v));
  for (let out = 2; out >= 0; out--) {
    const a = (out + 1) % 3, b = (out + 2) % 3, lo = Math.min(a, b), hi = Math.max(a, b);
    T.push(trap(3, 'K' + 'm0p'[lo] + 'm0p'[hi], 'keep', `stays in {${S(lo)},${S(hi)}}`, `Stays in {${S(lo)}, ${S(hi)}}`, `Inputs only ${S(lo)} or ${S(hi)} never give ${S(out)}.`, 1, t => t[0] !== out));
  }
  // Orders: a chain with middle value mid (an order and its reverse keep the same gates).
  for (const [mid, lo, hi] of [[1, 0, 2], [0, 1, 2], [2, 0, 1]]) {
    const rank = []; rank[lo] = 0; rank[mid] = 1; rank[hi] = 2;
    T.push(trap(3, 'O' + 'm0p'[mid], 'order', `${S(lo)} < ${S(mid)} < ${S(hi)}`, `Monotone for ${S(lo)} < ${S(mid)} < ${S(hi)}`, `Raising an input in the order ${S(lo)} < ${S(mid)} < ${S(hi)} never lowers the output.`, 2, t => rank[t[0]] <= rank[t[1]]));
  }
  T.push(trap(3, 'R', 'shift', 'rotation', 'Commutes with rotation', 'Rotating every input (− → 0 → + → −) rotates the output the same way. The three-valued cousin of self-dual.', 2, t => t[1] === (t[0] + 1) % 3));
  for (const lone of [2, 0, 1]) {
    const pair = [0, 1, 2].filter(x => x !== lone);
    T.push(trap(3, 'E' + 'm0p'[lone], 'group', `${S(pair[0])} ≈ ${S(pair[1])}`, `Treats ${S(pair[0])} and ${S(pair[1])} alike`, `Group ${S(pair[0])} with ${S(pair[1])}, and ${S(lone)} on its own. Swapping inputs within a group never moves the output into the other group.`, 2, t => (t[0] === lone) === (t[1] === lone)));
  }
  T.push(trap(3, 'L', 'affine', 'affine', 'Affine (mod 3)', 'The output is c₀ + c₁·a + c₂·b + … mod 3: a sum of inputs times fixed weights.', 4, t => ((t[0] - t[1] + t[2] - t[3]) % 3 + 3) % 3 === 0));
  for (const centre of [1, 0, 2]) {
    const [x, y] = [0, 1, 2].filter(v => v !== centre);
    T.push(trap(3, 'C' + 'm0p'[centre], 'apart', `${S(x)} / ${S(y)} apart`, `Keeps ${S(x)} and ${S(y)} apart`, `Call two rows clashing where one has ${S(x)} and the other ${S(y)} in the same place. If no input column clashes, the output doesn't either.`, 2, t => !((t[0] === x && t[1] === y) || (t[0] === y && t[1] === x))));
  }
  T.push(trap(3, 'S', 'slupecki', 'Słupecki', 'Never three from fewer (Słupecki)', 'Take any three rows. If each input column repeats a value, the output column repeats one too. Gates that depend on two inputs and output all three values escape.', 3, t => t[0] === t[1] || t[1] === t[2] || t[0] === t[2]));
  return T;
}

const TRAPS = { 2: buildTraps2(), 3: buildTraps3() };

/**
 * Does output function f (array of k^n digits, n inputs) keep the trap?
 * Returns null if it does, else a witness { cols: n tuples from the relation,
 * out: the output tuple that falls outside }.
 */
function breaks(f, n, k, tr) {
  const T = tr.tuples, r = tr.r, L = T.length;
  if (n === 0) {
    const t = new Array(r).fill(f[0]);
    return tr.set.has(enc(k, t)) ? null : { cols: [], out: t };
  }
  const idx = new Array(n).fill(0);
  const out = new Array(r);
  const mul = []; for (let i = 0; i < n; i++) mul[i] = pow(k, n - 1 - i);
  for (;;) {
    for (let p = 0; p < r; p++) {
      let row = 0;
      for (let i = 0; i < n; i++) row += T[idx[i]][p] * mul[i];
      out[p] = f[row];
    }
    if (!tr.set.has(enc(k, out))) return { cols: idx.map(i => T[i].slice()), out: out.slice() };
    let i = n - 1;
    while (i >= 0 && ++idx[i] === L) idx[i--] = 0;
    if (i < 0) return null;
  }
}
/** The ids of every trap output function f stays inside. */
function trapsOf(f, n, k) { return TRAPS[k].filter(t => !breaks(f, n, k, t)).map(t => t.id); }
function constGate(k, d) { return makeGate(asciiSym(k, d), k, 0, 1, [[d]], { isConst: true }); }

/**
 * Analyse a set of gates.
 * opts.constants: constant inputs are free (every value is a 0-input gate).
 * Returns { universal, traps: [{ trap, keptBy: all gates keep it?, breakers: [{ gate, out, witness }] }] }.
 */
function analyse(gates, k, opts) {
  opts = opts || {};
  const all = gates.slice();
  if (opts.constants) for (let d = 0; d < k; d++) all.push(constGate(k, d));
  const rows = TRAPS[k].map(tr => {
    const breakers = [];
    for (const g of all) for (let j = 0; j < g.m; j++) {
      const w = breaks(outFn(g, j), g.n, k, tr);
      if (w) { breakers.push({ gate: g, out: j, witness: w }); break; }
    }
    return { trap: tr, breakers, stuck: breakers.length === 0 };
  });
  return { universal: gates.length > 0 && rows.every(r => !r.stuck), traps: rows };
}

// ------------------------------------------------------------ reversible

/** Is the gate a bijection (n = m and every output row distinct)? Returns { ok, clash: [r1, r2] }. */
function bijective(g) {
  if (g.n !== g.m) return { ok: false, why: 'inputs ≠ outputs' };
  const seen = new Map();
  for (let r = 0; r < g.rows.length; r++) {
    const key = rowIndex(g.k, g.rows[r]);
    if (seen.has(key)) return { ok: false, clash: [seen.get(key), r] };
    seen.set(key, r);
  }
  return { ok: true };
}
function inverse(g) {
  const rows = new Array(g.rows.length);
  g.rows.forEach((o, r) => { rows[rowIndex(g.k, o)] = rowDigits(g.k, g.n, r); });
  return makeGate(g.name + '⁻¹', g.k, g.n, g.m, rows);
}
/** Reversible-gate facts: self-inverse, conservative (keeps the multiset of values), affine map, universal with constants. */
function reversibleInfo(g) {
  const b = bijective(g);
  if (!b.ok) return { reversible: false, ...b };
  const inv = inverse(g);
  const selfInverse = sameTable(inv, g);
  const conservative = g.rows.every((o, r) => rowDigits(g.k, g.n, r).sort().join() === o.slice().sort().join());
  const a = analyse([g], g.k, { constants: true });
  const affine = !a.traps.find(t => t.trap.fam === 'affine').breakers.length;
  return { reversible: true, selfInverse, conservative, affine, universal: a.universal, analysis: a };
}

// ------------------------------------------------------------ censuses

/** Bit mask of the traps that each n-input single-output function lies in (index = table read as a base-k number, row 0 most significant). */
function trapMasks(k, n) {
  const N = pow(k, pow(k, n)), rowsN = pow(k, n), T = TRAPS[k];
  const masks = new Uint32Array(N);
  const f = new Array(rowsN);
  for (let x = 0; x < N; x++) {
    let y = x;
    for (let r = rowsN - 1; r >= 0; r--) { f[r] = y % k; y = Math.floor(y / k); }
    let m = 0;
    for (let t = 0; t < T.length; t++) if (!breaks(f, n, k, T[t])) m |= 1 << t;
    masks[x] = m;
  }
  return masks;
}
function fnIndex(k, f) { let x = 0; for (const d of f) x = x * k + d; return x; }
function constMask(k) {
  let m = 0;
  TRAPS[k].forEach((t, i) => { let all = true; for (let d = 0; d < k; d++) if (!t.set.has(enc(k, new Array(t.r).fill(d)))) all = false; if (all) m |= 1 << i; });
  return m;  // traps that the constants keep (they stay traps even with constants free)
}

/** How many n-input single gates are universal by themselves. */
function countSheffer(k, n, masks) {
  masks = masks || trapMasks(k, n);
  let c = 0;
  for (let i = 0; i < masks.length; i++) if (!masks[i]) c++;
  return { total: masks.length, universal: c };
}

/**
 * Census of reversible gates on w wires (all (k^w)! permutations).
 * Counts how many are affine maps and how many are universal with free constants.
 */
function countReversible(k, w, masks) {
  masks = masks || trapMasks(k, w);
  const N = pow(k, w), cm = constMask(k);
  const affineBit = 1 << TRAPS[k].findIndex(t => t.fam === 'affine');
  const p = Array.from({ length: N }, (_, i) => i);
  const outDigit = (v, j) => Math.floor(v / pow(k, w - 1 - j)) % k;
  let total = 0, universal = 0, affine = 0;
  const visit = () => {
    total++;
    let all = cm, allAff = true;
    for (let j = 0; j < w; j++) {
      let x = 0;
      for (let r = 0; r < N; r++) x = x * k + outDigit(p[r], j);
      const m = masks[x];
      all &= m;
      if (!(m & affineBit)) allAff = false;
    }
    if (!all) universal++;
    if (allAff) affine++;
  };
  // Heap's algorithm
  const c = new Array(N).fill(0);
  visit();
  let i = 1;
  while (i < N) {
    if (c[i] < i) {
      const j = i % 2 ? c[i] : 0;
      const t = p[j]; p[j] = p[i]; p[i] = t;
      visit();
      c[i]++; i = 1;
    } else { c[i] = 0; i++; }
  }
  return { total, universal, affine };
}

// ------------------------------------------------------------ circuits

/**
 * A circuit is a DAG: inputs (a, b, c), constants, holes and gate nodes.
 * nodes: Map id → { id, kind: 'in'|'const'|'gate', i?, d?, gate?: name, args?: [ref|null] }
 * outputs: [ref|null] where ref = { node: id, port: j }.
 * Evaluate for every input row: returns { rows: [[digit|null]] } with null where
 * a hole (unconnected wire) reaches the output.
 */
function evalCircuit(c, gatesByName, k, nIn) {
  const order = topo(c);
  if (!order) return { error: 'The circuit has a loop.' };
  const rows = [];
  for (let r = 0; r < pow(k, nIn); r++) {
    const ins = rowDigits(k, nIn, r);
    const val = new Map();
    const get = ref => { if (!ref) return null; const v = val.get(ref.node); return v ? v[ref.port] : null; };
    for (const id of order) {
      const nd = c.nodes.get(id);
      if (nd.kind === 'in') val.set(id, [nd.i < nIn ? ins[nd.i] : null]);
      else if (nd.kind === 'const') val.set(id, [nd.d]);
      else {
        const g = gatesByName[nd.gate];
        if (!g) { val.set(id, []); continue; }
        const a = nd.args.map(get);
        val.set(id, a.some(x => x == null) ? new Array(g.m).fill(null) : g.rows[rowIndex(k, a)].slice());
      }
    }
    rows.push(c.outputs.map(get));
  }
  return { rows };
}
function topo(c) {
  const seen = new Map(), out = [];
  const visit = id => {
    const s = seen.get(id);
    if (s === 1) return false;
    if (s === 2) return true;
    seen.set(id, 1);
    const nd = c.nodes.get(id);
    for (const a of (nd && nd.args) || []) if (a && c.nodes.has(a.node) && !visit(a.node)) return false;
    seen.set(id, 2); out.push(id);
    return true;
  };
  for (const id of c.nodes.keys()) if (!visit(id)) return null;
  return out;
}
/** Would wiring from node `from` into node `to` close a loop? */
function wouldLoop(c, from, to) {
  if (from === to) return true;
  const stack = [from], seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const nd = c.nodes.get(id);
    for (const a of (nd && nd.args) || []) if (a) stack.push(a.node);
  }
  return false;
}

global.Logic = {
  LOGICS, FAMILIES, TRAPS, sym, asciiSym, parseSym, pow, rowDigits, rowIndex,
  makeGate, blankGate, outFn, tableText, parseTable, sameTable, dependsOn,
  breaks, trapsOf, analyse, constGate, bijective, inverse, reversibleInfo,
  trapMasks, fnIndex, constMask, countSheffer, countReversible,
  evalCircuit, topo, wouldLoop
};
})(typeof window !== 'undefined' ? window : globalThis);
