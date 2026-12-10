// The gates exploration's postfix script: read a workspace (logic, gates,
// circuit) from text and write it back. Built on shared/postfix.js; the words
// are listed in WORDS below and documented in docs/gates.md.
//
//   ternary                         \ or binary (the default)
//   constants                       \ constant inputs are free in circuits
//   "WEBB" [ a b max inc ] gate     \ a gate from an expression over inputs a b c
//   "NAND" 2 "1110" table           \ a gate from its truth table
//   2 inputs                        \ the circuit's inputs: a b
//   a a WEBB                        \ the circuit: what is left on the stack is its output
//
// Inside [ … ] of `gate`, words compute on values (built-in operators such as
// `and`, `max`). Outside, they wire a circuit, where only your own gates
// (Capitalised names) and constants may be used.
(function (global) {
'use strict';
const L = Logic, P = Postfix;

/** A concrete value inside a gate body. */
class Val { constructor(k, d) { this.k = k; this.d = d; } show() { return L.sym(this.k, this.d); } }
/** A wire in a circuit being built: output `port` of node `node`. */
/** A constant word at the top level: a number (as in "2 inputs") until it is wired in. */
class Lit { constructor(s) { this.s = s; } valueOf() { return Number(this.s); } toString() { return this.s; } show() { return this.s; } }
class Ref { constructor(node, port) { this.node = node; this.port = port; } show() { return '⟨wire⟩'; } }

const NAME_RE = /^[A-Z][A-Za-z0-9_]*$/;
const INPUTS = ['a', 'b', 'c'];

// Built-in operators, by logic. fn receives digits and returns a digit.
const v3 = d => d - 1;  // ternary digit → value
const toD3 = v => { const m = ((v % 3) + 3) % 3; return m === 0 ? 1 : m === 1 ? 2 : 0; };
const OPS = {
  2: {
    not: { n: 1, sig: '( x -- ¬x )', doc: 'NOT: 0 ↔ 1.', fn: a => 1 - a },
    and: { n: 2, sig: '( x y -- x∧y )', doc: 'AND: 1 only if both are 1.', fn: (a, b) => a & b },
    or: { n: 2, sig: '( x y -- x∨y )', doc: 'OR: 1 if either is 1.', fn: (a, b) => a | b },
    xor: { n: 2, sig: '( x y -- x⊕y )', doc: 'XOR: 1 if they differ (addition mod 2).', fn: (a, b) => a ^ b },
    nand: { n: 2, sig: '( x y -- ¬(x∧y) )', doc: 'NAND.', fn: (a, b) => 1 - (a & b) },
    nor: { n: 2, sig: '( x y -- ¬(x∨y) )', doc: 'NOR.', fn: (a, b) => 1 - (a | b) },
    imp: { n: 2, sig: '( x y -- x→y )', doc: 'Implication: 0 only for 1 → 0.', fn: (a, b) => (1 - a) | b },
    eq: { n: 2, sig: '( x y -- x≡y )', doc: 'XNOR: 1 if they are equal.', fn: (a, b) => a === b ? 1 : 0 },
    maj: { n: 3, sig: '( x y z -- maj )', doc: 'Majority: the value at least two of the three share.', fn: (a, b, c) => (a & b) | (a & c) | (b & c) },
    mux: { n: 3, sig: '( s x y -- s?y:x )', doc: 'Multiplexer: y if s is 1, else x.', fn: (s, x, y) => s ? y : x }
  },
  3: {
    neg: { n: 1, sig: '( x -- −x )', doc: 'Negate: − ↔ +, 0 stays.', fn: a => 2 - a },
    inc: { n: 1, sig: '( x -- x+1 )', doc: 'Rotate up: − → 0 → + → −.', fn: a => (a + 1) % 3 },
    dec: { n: 1, sig: '( x -- x−1 )', doc: 'Rotate down: + → 0 → − → +.', fn: a => (a + 2) % 3 },
    min: { n: 2, sig: '( x y -- min )', doc: 'The smaller, with − < 0 < + (three-valued AND).', fn: Math.min },
    max: { n: 2, sig: '( x y -- max )', doc: 'The larger (three-valued OR).', fn: Math.max },
    sum: { n: 2, sig: '( x y -- x+y )', doc: 'Add, wrapping round mod 3: + + gives −.', fn: (a, b) => toD3(v3(a) + v3(b)) },
    mul: { n: 2, sig: '( x y -- x·y )', doc: 'Multiply: signs multiply, 0 absorbs.', fn: (a, b) => v3(a) * v3(b) + 1 },
    cons: { n: 2, sig: '( x y -- c )', doc: 'Consensus: x if x = y, else 0.', fn: (a, b) => a === b ? a : 1 },
    eq: { n: 2, sig: '( x y -- t )', doc: '+ if equal, else −.', fn: (a, b) => a === b ? 2 : 0 },
    mux: { n: 4, sig: '( s x y z -- … )', doc: 'Select x, y or z when s is −, 0 or +.', fn: (s, x, y, z) => [x, y, z][s] }
  }
};

function wordsFor(k) {
  const W = [];
  W.push(['binary', '( -- )', 'Use two values, 0 and 1. Put first.']);
  W.push(['ternary', '( -- )', 'Use balanced ternary: −, 0, +. Type − as -.']);
  W.push(['constants', '( -- )', 'Make constant values free to use as circuit inputs.']);
  W.push(['gate', '( "Name" [ body ] -- )', 'Define a gate. The body runs once per row with a b c set to that row\'s inputs; the number of inputs is the last of a b c it uses, the outputs are what it leaves on the stack.']);
  W.push(['table', '( "Name" n "rows" -- )', 'Define an n-input gate by its outputs, row by row (rows ordered 00, 01, 10, 11…; separate rows with spaces when there are several outputs).']);
  W.push(['inputs', '( n -- )', 'Give the circuit n inputs (a, b, c).']);
  W.push(['a b c', '( -- x )', 'An input: its value in a gate body, its wire in a circuit.']);
  W.push([k === 3 ? '- 0 +' : '0 1', '( -- x )', 'A constant. In a circuit only when constants are on.']);
  W.push(['?', '( -- x )', 'An unconnected wire (circuits only).']);
  W.push(['Name', '( inputs -- outputs )', 'Apply one of your gates. Name.2 keeps only its 2nd output.']);
  for (const [name, o] of Object.entries(OPS[k])) W.push([name, o.sig, o.doc + ' Gate bodies only.']);
  for (const name of ['dup', 'drop', 'swap', 'over', 'rot', 'nip']) W.push([name, P.CORE[name].sig, P.CORE[name].doc]);
  return W;
}

function err(vm, msg) { vm.fail(msg); }

/**
 * Read a script. opts.k: the logic to assume if the script doesn't say.
 * Returns { ok, error?, ws: { k, constants, gates: [gate], circuit: { nIn, nodes: Map, outputs } } }.
 */
function read(src, opts) {
  opts = opts || {};
  const ctx = { k: opts.k || 2, kSet: false, constants: false, gates: [], byName: Object.create(null),
    nodes: new Map(), keys: new Map(), nextId: 1, nIn: null, maxIn: 0, row: null, used: -1, started: false };
  const vocab = Object.create(null);
  const mode = vm => vm.ctx.row ? 'row' : 'wire';
  const node = (vm, nd, key) => {
    if (key && ctx.keys.has(key)) return ctx.keys.get(key);
    const id = 'n' + ctx.nextId++;
    nd.id = id;
    ctx.nodes.set(id, nd);
    if (key) ctx.keys.set(key, id);
    return id;
  };
  const keyOf = ref => ref ? ref.node + ':' + ref.port : '?';
  const popVal = vm => { const v = vm.pop(); if (!(v instanceof Val)) err(vm, `Expected a value, got ${P.show(v)}`); return v.d; };
  const popWire = vm => { let v = vm.pop(); if (v === HOLE) return null; if (v instanceof Lit) v = constRef(vm, v); if (!(v instanceof Ref)) err(vm, `Expected a wire, got ${P.show(v)}`); return v; };
  const HOLE = { show: () => '?' };

  const logic = k => vm => {
    if (ctx.started && ctx.k !== k) err(vm, `"${k === 3 ? 'ternary' : 'binary'}" must come before any gates or wires`);
    ctx.k = k; ctx.kSet = true;
  };
  vocab.binary = P.word('', '', logic(2));
  vocab.ternary = P.word('', '', logic(3));
  vocab.constants = P.word('', '', () => { ctx.constants = true; });
  vocab.inputs = P.word('', '', vm => {
    const n = vm.popNum();
    if (!(n >= 1 && n <= 3 && Number.isInteger(n))) err(vm, 'A circuit has 1, 2 or 3 inputs');
    ctx.nIn = n;
  });
  INPUTS.forEach((nm, i) => {
    vocab[nm] = P.word('', '', vm => {
      ctx.started = true;
      if (mode(vm) === 'row') {
        if (i >= vm.ctx.row.length) err(vm, `Input "${nm}" isn't available here`);
        ctx.used = Math.max(ctx.used, i);
        vm.push(new Val(ctx.k, vm.ctx.row[i]));
      } else {
        if (ctx.nIn != null && i >= ctx.nIn) err(vm, `This circuit has ${ctx.nIn} input${ctx.nIn > 1 ? 's' : ''}; "${nm}" isn't one of them`);
        ctx.maxIn = Math.max(ctx.maxIn, i + 1);
        vm.push(new Ref(node(vm, { kind: 'in', i }, 'in' + i), 0));
      }
    });
  });
  const badValue = (vm, s) => err(vm, `"${s}" is not a ${ctx.k === 3 ? 'balanced ternary' : 'binary'} value (use ${L.LOGICS[ctx.k].sym.join(' ')})`);
  const constWord = s => P.word('', '', vm => {
    if (mode(vm) !== 'row') { vm.push(new Lit(s)); return; }
    const d = L.parseSym(ctx.k, s);
    if (d < 0) badValue(vm, s);
    vm.push(new Val(ctx.k, d));
  });
  const constRef = (vm, lit) => {
    const d = L.parseSym(ctx.k, lit.s);
    if (d < 0) badValue(vm, lit.s);
    ctx.started = true;
    if (!ctx.constants && !opts.allowConstants) err(vm, `Constants are off. Turn them on (the word "constants") to wire in a fixed ${lit.s}.`);
    return new Ref(node(vm, { kind: 'const', d }, 'c' + d), 0);
  };
  for (const s of ['0', '1', '-', '+', '−']) vocab[s] = constWord(s);
  vocab['?'] = P.word('', '', vm => { if (mode(vm) === 'row') err(vm, '"?" only means something in a circuit'); vm.push(HOLE); });

  for (const k of [2, 3]) for (const [name, o] of Object.entries(OPS[k])) {
    const prev = vocab[name];
    vocab[name] = P.word(o.sig, o.doc, vm => {
      const op = OPS[ctx.k][name];
      if (!op) { if (prev) return prev.fn(vm); err(vm, `"${name}" is a ${k === 3 ? 'ternary' : 'binary'} operator; this script is ${ctx.k === 3 ? 'ternary' : 'binary'}`); }
      if (mode(vm) !== 'row') err(vm, `"${name}" is a built-in operator. Use it inside a gate's [ … ]; a circuit may only use your own gates.`);
      const args = []; for (let i = 0; i < op.n; i++) args.unshift(popVal(vm));
      vm.push(new Val(ctx.k, op.fn(...args)));
    });
  }

  const define = (vm, g) => {
    if (!NAME_RE.test(g.name)) err(vm, `Gate names start with a capital letter and use letters, digits or _ ("${g.name}")`);
    if (ctx.byName[g.name]) err(vm, `Gate ${g.name} is defined twice`);
    ctx.gates.push(g); ctx.byName[g.name] = g;
  };
  vocab.gate = P.word('', '', vm => {
    const q = vm.popQuote(), name = vm.popStr();
    if (mode(vm) === 'row') err(vm, 'Define gates at the top level, not inside another gate');
    ctx.started = true;
    const base = vm.stack.length;
    const runRow = row => {
      vm.ctx.row = row;
      try { vm.runQuote(q); } finally { vm.ctx.row = null; }
      const out = vm.stack.splice(base);
      return out.map(v => { if (!(v instanceof Val)) err(vm, `${name} left ${P.show(v)} on the stack; a gate body must leave only values`); return v.d; });
    };
    ctx.used = -1;
    runRow([0, 0, 0]);
    const n = Math.max(1, ctx.used + 1);
    const rows = [];
    let m = null;
    for (let r = 0; r < L.pow(ctx.k, n); r++) {
      const out = runRow(L.rowDigits(ctx.k, n, r));
      if (!out.length) err(vm, `${name} leaves nothing on the stack, so it has no output`);
      if (m != null && out.length !== m) err(vm, `${name} gives ${m} outputs on one row and ${out.length} on another`);
      m = out.length; rows.push(out);
    }
    define(vm, L.makeGate(name, ctx.k, n, m, rows, { expr: quoteText(q) }));
  });
  vocab.table = P.word('', '', vm => {
    const text = vm.popStr(), n = vm.popNum(), name = vm.popStr();
    if (!(n >= 0 && n <= 4 && Number.isInteger(n))) err(vm, 'A gate has 1 to 4 inputs');
    ctx.started = true;
    let rows;
    try { rows = L.parseTable(ctx.k, n, text); } catch (e) { err(vm, e.message); }
    define(vm, L.makeGate(name, ctx.k, n, rows[0].length, rows));
  });

  const quoteText = q => {
    const toks = [];
    const walk = ops => { for (const o of ops) {
      if (o.op === 'quote') { toks.push('['); walk(o.v.body); toks.push(']'); }
      else if (o.op === 'lit') toks.push(JSON.stringify(o.v));
      else if (o.op === 'def') toks.push(': ' + o.name + ' … ;');
      else toks.push(o.name);
    } };
    walk(q.body);
    return toks.join(' ');
  };

  const res = P.run(src, vocab, {
    ctx,
    onUnknown: (name, vm) => {
      const m = /^([A-Z][A-Za-z0-9_]*)(?:\.(\d+))?$/.exec(name);
      const g = m && ctx.byName[m[1]];
      if (!g) {
        if (m) err(vm, `No gate called ${m[1]} yet. Define it with "gate" or "table" first.`);
        err(vm, `Unknown word "${name}"`);
      }
      const pick = m[2] != null ? Number(m[2]) : null;
      if (pick != null && !(pick >= 1 && pick <= g.m)) err(vm, `${g.name} has ${g.m} output${g.m > 1 ? 's' : ''}; there is no ${name}`);
      if (mode(vm) === 'row') {
        const args = []; for (let i = 0; i < g.n; i++) args.unshift(popVal(vm));
        const out = g.rows[L.rowIndex(ctx.k, args)];
        for (let j = 0; j < g.m; j++) if (pick == null || pick === j + 1) vm.push(new Val(ctx.k, out[j]));
      } else {
        ctx.started = true;
        const args = []; for (let i = 0; i < g.n; i++) args.unshift(popWire(vm));
        const holes = args.some(a => !a);
        const key = holes ? null : 'g' + g.name + '(' + args.map(keyOf).join(',') + ')';
        const id = node(vm, { kind: 'gate', gate: g.name, args }, key);
        for (let j = 0; j < g.m; j++) if (pick == null || pick === j + 1) vm.push(new Ref(id, j));
      }
    }
  });
  if (res.ok) {
    try { res.stack.forEach((v, i) => { if (v instanceof Lit) res.stack[i] = constRef(res.vm, v); }); }
    catch (e) { res.ok = false; res.error = e; }
  }
  const outputs = res.stack.map(v => v instanceof Ref ? { node: v.node, port: v.port } : v === HOLE ? null : v);
  const ws = {
    k: ctx.k, constants: ctx.constants, gates: ctx.gates,
    circuit: { nIn: ctx.nIn || Math.max(1, ctx.maxIn), nodes: ctx.nodes, outputs, nextId: ctx.nextId }
  };
  if (res.ok) {
    const bad = outputs.find(o => o !== null && !(o && o.node));
    if (bad !== undefined) return { ok: false, error: new P.PostfixError(`Only wires may be left on the stack at the end; found ${P.show(bad)}`), ws };
  }
  return { ok: res.ok, error: res.error, ws };
}

/** Write a workspace back as a script. */
function write(ws, opts) {
  opts = opts || {};
  const k = ws.k, out = [];
  out.push(k === 3 ? 'ternary' : 'binary');
  if (ws.constants) out.push('constants');
  if (ws.gates.length) out.push('', '\\ Gates');
  for (const g of ws.gates) {
    if (g.expr) out.push(`${JSON.stringify(g.name)} [ ${g.expr} ] gate`);
    else out.push(`${JSON.stringify(g.name)} ${g.n} ${JSON.stringify(L.tableText(g))} table`);
  }
  const c = ws.circuit;
  if (c) {
    out.push('', '\\ Circuit: what is left on the stack is its output');
    out.push(`${c.nIn} inputs`);
    const byName = Object.create(null); for (const g of ws.gates) byName[g.name] = g;
    const emit = ref => {
      if (!ref) return '?';
      const nd = c.nodes.get(ref.node);
      if (!nd) return '?';
      if (nd.kind === 'in') return INPUTS[nd.i];
      if (nd.kind === 'const') return L.asciiSym(k, nd.d);
      const g = byName[nd.gate];
      const args = nd.args.map(emit).join(' ');
      const name = g && g.m > 1 ? `${nd.gate}.${ref.port + 1}` : nd.gate;
      return (args ? args + ' ' : '') + name;
    };
    // Gates no output reaches are kept as "expression drop" so nothing is lost.
    const reach = new Set();
    const mark = ref => { if (!ref || reach.has(ref.node)) return; reach.add(ref.node); const nd = c.nodes.get(ref.node); for (const a of (nd && nd.args) || []) mark(a); };
    c.outputs.forEach(mark);
    const used = new Set();
    for (const nd of c.nodes.values()) for (const a of nd.args || []) if (a) used.add(a.node);
    for (const nd of c.nodes.values()) {
      if (nd.kind !== 'gate' || reach.has(nd.id) || used.has(nd.id)) continue;
      const g = byName[nd.gate];
      const args = nd.args.map(emit).join(' ');
      out.push(`${args ? args + ' ' : ''}${nd.gate} ${new Array(g ? g.m : 1).fill('drop').join(' ')}   \\ not wired to an output yet`);
    }
    out.push(c.outputs.map(emit).join('   ') || '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** Turn an expression (the inside of [ … ]) into a gate, or throw. */
function gateFromExpr(name, k, expr, others) {
  const defs = (others || []).filter(g => g.name !== name).map(g => g.expr ? `${JSON.stringify(g.name)} [ ${g.expr} ] gate` : `${JSON.stringify(g.name)} ${g.n} ${JSON.stringify(L.tableText(g))} table`);
  const src = `${k === 3 ? 'ternary' : 'binary'}\n${defs.join('\n')}\n${JSON.stringify(name)} [ ${expr} ] gate`;
  const r = read(src, { k });
  if (!r.ok) throw r.error;
  const g = r.ws.gates.find(x => x.name === name);
  return g;
}

global.GateScript = { read, write, wordsFor, gateFromExpr, OPS, NAME_RE, INPUTS };
})(typeof window !== 'undefined' ? window : globalThis);
