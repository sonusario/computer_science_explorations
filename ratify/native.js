// Ratify -> WebAssembly: the course's native-code compiler (Part 3).
//
// No VM of ours runs the result. compileNative() writes a WebAssembly module
// byte by byte; the browser's engine turns those instructions into machine
// code for the CPU, and they run directly.
//
// Pieces
//   leb128          variable-length integers (the binary format uses them everywhere)
//   Asm             a tiny assembler: instruction lists -> bytes, and -> readable text (WAT)
//   memory layout   tagged 32-bit values: word = id*2+1 (odd), list = address of
//                   [length, item, item, ...] (multiple of 4, so even)
//   runtime         hand-written WebAssembly: push/pop, bump allocator, list building,
//                   deep equality, calls through a dispatch table, evaluating lists
//                   that are only known at run time, fuel
//   compiler        each definition becomes two functions (called at depth 0 and
//                   at depth 1); the top level becomes main
//
// What it can't compile ("static Ratify"): '$' that runs anywhere except right
// after a literal definition list at the top level, because that would need the
// whole definition parser at run time. compileNative() reports that up front, and
// a '$' reached at run time inside data stops with a clear error.
(function (root) {
'use strict';
const R = root.Ratify || (typeof require !== 'undefined' ? require('./core.js') : null);

// ---------------------------------------------------------------- LEB128

/** Unsigned (signed=false) or signed LEB128: 7 bits per byte, low bits first, high bit = "more". */
function leb128(n, signed) {
  const out = [];
  if (!signed) {
    n = n >>> 0;
    do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
    return out;
  }
  n |= 0;
  for (;;) {
    const b = n & 0x7f; n >>= 7;
    const done = (n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40));
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
}
const str = s => { const b = Array.from(new TextEncoder().encode(s)); return [...leb128(b.length), ...b]; };
const vec = items => [...leb128(items.length), ...items.flat()];

// ---------------------------------------------------------------- instructions

// name -> [opcode bytes, immediate kinds]
const OPS = {
  'unreachable': [[0x00]], 'block': [[0x02, 0x40]], 'loop': [[0x03, 0x40]], 'if': [[0x04, 0x40]], 'else': [[0x05]], 'end': [[0x0b]],
  'br': [[0x0c], 'u'], 'br_if': [[0x0d], 'u'], 'return': [[0x0f]], 'call': [[0x10], 'f'], 'call_indirect': [[0x11], 't'],
  'drop': [[0x1a]], 'local.get': [[0x20], 'u'], 'local.set': [[0x21], 'u'], 'local.tee': [[0x22], 'u'],
  'global.get': [[0x23], 'g'], 'global.set': [[0x24], 'g'],
  'i32.load': [[0x28, 0x02], 'u'], 'i32.store': [[0x36, 0x02], 'u'], 'memory.size': [[0x3f, 0x00]], 'memory.grow': [[0x40, 0x00]],
  'i32.const': [[0x41], 's'], 'i32.eqz': [[0x45]], 'i32.eq': [[0x46]], 'i32.ne': [[0x47]], 'i32.lt_s': [[0x48]], 'i32.lt_u': [[0x49]],
  'i32.gt_u': [[0x4b]], 'i32.le_u': [[0x4d]], 'i32.ge_u': [[0x4f]],
  'i32.add': [[0x6a]], 'i32.sub': [[0x6b]], 'i32.and': [[0x71]], 'i32.or': [[0x72]], 'i32.shl': [[0x74]], 'i32.shr_u': [[0x76]]
};

/**
 * A function under construction. Instructions are arrays: ['i32.const', 5],
 * ['call', '$push'] (resolved by name), with an optional third item: a comment.
 */
class Fn {
  constructor(name, type, params, results) {
    this.name = name; this.type = type; this.params = params; this.results = results;
    this.nlocals = 0; this.code = []; this.localNames = [];
  }
  local(name) { this.localNames[this.params + this.nlocals] = name; return this.params + this.nlocals++; }
  op(...ins) { this.code.push(ins); return this; }
  ops(list) { for (const i of list) this.code.push(i); return this; }
}

/** Encode one function body. names: function and global name -> index. */
function encodeBody(fn, names) {
  const bytes = [];
  for (const [op, imm] of fn.code) {
    const spec = OPS[op];
    if (!spec) throw new Error('unknown op ' + op);
    bytes.push(...spec[0]);
    if (spec[1] === 'u') bytes.push(...leb128(imm));
    else if (spec[1] === 's') bytes.push(...leb128(imm, true));
    else if (spec[1] === 'f') bytes.push(...leb128(names.funcs[imm]));
    else if (spec[1] === 'g') bytes.push(...leb128(names.globals[imm]));
    else if (spec[1] === 't') bytes.push(...leb128(imm), 0x00);
    if (op === 'i32.load' || op === 'i32.store') { /* memarg = align, offset: align pushed above, offset here */ }
  }
  bytes.push(0x0b);
  const locals = fn.nlocals ? [...leb128(1), ...leb128(fn.nlocals), 0x7f] : [0x00];
  const body = [...locals, ...bytes];
  return [...leb128(body.length), ...body];
}

/** Readable WebAssembly text for one function. */
function watOf(fn, typeNames, note) {
  const lines = [];
  const params = Array.from({ length: fn.params }, (_, i) => `(param $${fn.localNames[i] || 'p' + i} i32)`).join(' ');
  const res = fn.results ? ' (result i32)' : '';
  lines.push(`(func ${fn.name}${params ? ' ' + params : ''}${res}` + (note ? `   ;; ${note}` : ''));
  for (let i = 0; i < fn.nlocals; i++) lines.push(`  (local $${fn.localNames[fn.params + i] || 'l' + i} i32)`);
  let ind = 1;
  for (const [op, imm, c] of fn.code) {
    if (op === 'end' || op === 'else') ind--;
    let t = op;
    if (imm !== undefined) {
      if (op === 'local.get' || op === 'local.set' || op === 'local.tee') t += ' $' + (fn.localNames[imm] || 'l' + imm);
      else if (op === 'i32.load' || op === 'i32.store') t += imm ? ' offset=' + imm : '';
      else if (op === 'call_indirect') t += ' (type ' + (typeNames[imm] || imm) + ')';
      else t += ' ' + imm;
    }
    lines.push('  '.repeat(Math.max(ind, 1)) + t + (c ? '   ;; ' + c : ''));
    if (op === 'block' || op === 'loop' || op === 'if' || op === 'else') ind++;
  }
  lines.push(')');
  return lines.join('\n');
}

// ---------------------------------------------------------------- layout

const SYM_AT = 0, SYM_FWD = 1, SYM_DOLLAR = 2, SYM_ARROW = 3;
const enc = id => id * 2 + 1;            // a word's 32-bit value
const ERR = { 1: 'Out of fuel (an endless loop?).', 2: "Unexpected '->' outside a definition.",
  3: "This program defines a function at run time ('$' inside data), which the native compiler doesn't support. Use the interpreter for it.",
  4: 'Out of memory.', 5: 'Value stack overflow.' };

/** Encode an Expr into a heap (used by the data segment, and the "values in memory" exercise). */
function encodeValue(x, heap) {
  if (!Array.isArray(x)) return enc(heap.intern(x));
  const vals = x.map(y => encodeValue(y, heap));
  const addr = heap.alloc(x.length + 1);
  heap.store(addr, x.length);
  vals.forEach((v, i) => heap.store(addr + 4 * (i + 1), v));
  return addr;
}
/** Read a value back from memory (an Int32Array view or any object with get(addr)). */
function decodeValue(v, load, symbols) {
  if (v & 1) return symbols[v >>> 1];
  const n = load(v), out = [];
  for (let i = 1; i <= n; i++) out.push(decodeValue(load(v + 4 * i), load, symbols));
  return out;
}

// ---------------------------------------------------------------- compiler

/**
 * Compile a whole program to a WebAssembly module.
 * Returns { bytes, wat, functions, symbols, sections, layout, stats } or throws RatifyError.
 */
function compileNative(src) {
  const items = R.read(R.tokenize(src));
  const symbols = ['@', '/@', '$', '->'], symId = new Map(symbols.map((s, i) => [s, i]));
  const intern = w => { if (!symId.has(w)) { symId.set(w, symbols.length); symbols.push(w); } return symId.get(w); };
  (function walk(xs) { for (const x of xs) Array.isArray(x) ? walk(x) : intern(x); })(items);

  // Definitions: find "(list) $" pairs at the top level, and refuse any other live '$'.
  const defs = [];                                     // { def, at } in program order
  for (let i = 0; i < items.length; i++) {
    if (items[i] !== '$') continue;
    const prev = items[i - 1];
    if (!Array.isArray(prev)) throw new R.RatifyError(i ? "The native compiler needs '$' to follow a literal definition list; here it follows a word." : "'$' needs a definition list before it.");
    if (!R.isInert(prev, 1)) throw new R.RatifyError("A definition list with '/@' directly inside it runs code before it's defined; the native compiler doesn't support that.");
    defs.push({ def: R.parseDefinition(prev), at: i - 1 });
  }

  const fns = [], typeNames = ['$i32_to_void', '$void_to_void', '$void_to_i32', '$i32_to_i32', '$i32i32_to_i32', '$i32i32_to_void'];
  const TYPES = [[[0x7f], []], [[], []], [[], [0x7f]], [[0x7f], [0x7f]], [[0x7f, 0x7f], [0x7f]], [[0x7f, 0x7f], []]];
  const T = { i_v: 0, v_v: 1, v_i: 2, i_i: 3, ii_i: 4, ii_v: 5 };

  // Memory map (byte addresses).
  const DISPATCH = 16;
  const STACK = align(DISPATCH + symbols.length * 8, 16);
  const STACK_END = STACK + 4 * 65536;
  const DATA = STACK_END;
  const data = [];                                      // i32 words of the data segment
  const dataHeap = {
    intern, store: (a, v) => { data[(a - DATA) >> 2] = v; },
    alloc: n => { const a = DATA + 4 * data.length; for (let i = 0; i < n; i++) data.push(0); return a; }
  };
  const EMPTY = encodeValue([], dataHeap);              // one shared empty list

  // ---------------- runtime (hand-written WebAssembly)
  const rt = {};
  const def = (name, type, params, results, build, note) => { const f = new Fn(name, type, params, results); f.note = note; build(f); fns.push(f); rt[name] = f; return f; };
  const addr = (f, base, idx) => f.ops([['local.get', base], ['local.get', idx], ['i32.const', 1], ['i32.add'], ['i32.const', 2], ['i32.shl'], ['i32.add']]);

  def('$push', T.i_v, 1, 0, f => { f.localNames[0] = 'v'; f.ops([
    ['global.get', '$sp'], ['global.get', '$stack_end'], ['i32.ge_u'], ['if'], ['i32.const', 5], ['call', '$fail'], ['end'],
    ['global.get', '$sp'], ['local.get', 0], ['i32.store', 0], ['global.get', '$sp'], ['i32.const', 4], ['i32.add'], ['global.set', '$sp']]); },
    'stack[sp] = v; sp += 4');
  def('$pop', T.v_i, 0, 1, f => f.ops([['global.get', '$sp'], ['i32.const', 4], ['i32.sub'], ['global.set', '$sp'], ['global.get', '$sp'], ['i32.load', 0]]),
    'sp -= 4; return stack[sp]');
  def('$alloc', T.i_i, 1, 1, f => { f.localNames[0] = 'bytes'; const p = f.local('p'); f.ops([
    ['global.get', '$hp'], ['local.set', p], ['global.get', '$hp'], ['local.get', 0], ['i32.add'], ['global.set', '$hp'],
    ['block'], ['loop'], ['global.get', '$hp'], ['memory.size'], ['i32.const', 16], ['i32.shl'], ['i32.le_u'], ['br_if', 1, 'enough memory'],
    ['i32.const', 16], ['memory.grow', undefined, 'grow by 16 pages of 64 KiB'], ['i32.const', -1], ['i32.eq'], ['if'], ['i32.const', 4], ['call', '$fail'], ['end'],
    ['br', 0], ['end'], ['end'], ['local.get', p]]); }, 'bump allocator: no garbage collector');
  def('$mklist', T.v_i, 0, 1, f => { const n = f.local('n'), p = f.local('list'), i = f.local('i'); f.ops([
    ['global.get', '$sp'], ['global.get', '$fp'], ['i32.sub'], ['i32.const', 2], ['i32.shr_u'], ['local.set', n],
    ['local.get', n], ['i32.const', 1], ['i32.add'], ['i32.const', 2], ['i32.shl'], ['call', '$alloc'], ['local.set', p],
    ['local.get', p], ['local.get', n], ['i32.store', 0, 'length first'], ['i32.const', 0], ['local.set', i],
    ['block'], ['loop'], ['local.get', i], ['local.get', n], ['i32.ge_u'], ['br_if', 1]]);
    addr(f, p, i); f.ops([['global.get', '$fp'], ['local.get', i], ['i32.const', 2], ['i32.shl'], ['i32.add'], ['i32.load', 0], ['i32.store', 0],
    ['local.get', i], ['i32.const', 1], ['i32.add'], ['local.set', i], ['br', 0], ['end'], ['end'],
    ['global.get', '$fp'], ['global.set', '$sp', 'the items move from the stack into the list'], ['local.get', p]]); },
    'turn stack[fp..sp) into a list');
  def('$close', T.i_v, 1, 0, f => { f.localNames[0] = 'outer_fp'; const p = f.local('list'); f.ops([
    ['call', '$mklist'], ['local.set', p], ['local.get', 0], ['global.set', '$fp'], ['local.get', p], ['call', '$push']]); },
    'finish a list: build it, return to the outer frame, push it');
  def('$equal', T.ii_i, 2, 1, f => { f.localNames[0] = 'a'; f.localNames[1] = 'b'; const n = f.local('n'), i = f.local('i'); f.ops([
    ['local.get', 0], ['local.get', 1], ['i32.eq'], ['if'], ['i32.const', 1], ['return'], ['end'],
    ['local.get', 0], ['local.get', 1], ['i32.or'], ['i32.const', 1], ['i32.and'], ['if', undefined, 'a word is only equal to itself'], ['i32.const', 0], ['return'], ['end'],
    ['local.get', 0], ['i32.load', 0], ['local.tee', n], ['local.get', 1], ['i32.load', 0], ['i32.ne'], ['if'], ['i32.const', 0], ['return'], ['end'],
    ['i32.const', 0], ['local.set', i], ['block'], ['loop'], ['local.get', i], ['local.get', n], ['i32.ge_u'], ['br_if', 1]]);
    addr(f, 0, i); f.op('i32.load', 0); addr(f, 1, i); f.ops([['i32.load', 0], ['call', '$equal'], ['i32.eqz'], ['if'], ['i32.const', 0], ['return'], ['end'],
    ['local.get', i], ['i32.const', 1], ['i32.add'], ['local.set', i], ['br', 0], ['end'], ['end'], ['i32.const', 1]]); },
    'structural equality');
  def('$has_fwd', T.i_i, 1, 1, f => { f.localNames[0] = 'list'; const n = f.local('n'), i = f.local('i'); f.ops([
    ['local.get', 0], ['i32.load', 0], ['local.set', n], ['i32.const', 0], ['local.set', i],
    ['block'], ['loop'], ['local.get', i], ['local.get', n], ['i32.ge_u'], ['br_if', 1]]);
    addr(f, 0, i); f.ops([['i32.load', 0], ['i32.const', enc(SYM_FWD), 'the word /@'], ['i32.eq'], ['if'], ['i32.const', 1], ['return'], ['end'],
    ['local.get', i], ['i32.const', 1], ['i32.add'], ['local.set', i], ['br', 0], ['end'], ['end'], ['i32.const', 0]]); },
    "is a '/@' directly in this list? (if not, re-reading it changes nothing)");
  def('$reeval1', T.i_i, 1, 1, f => { f.localNames[0] = 'list'; const old = f.local('outer_fp'), p = f.local('result'); f.ops([
    ['local.get', 0], ['call', '$has_fwd'], ['i32.eqz'], ['if'], ['local.get', 0], ['return', undefined, 'inert: the same list'], ['end'],
    ['global.get', '$fp'], ['local.set', old], ['global.get', '$sp'], ['global.set', '$fp'],
    ['local.get', 0], ['i32.const', 1], ['call', '$eval_items'], ['call', '$mklist'], ['local.set', p],
    ['local.get', old], ['global.set', '$fp'], ['local.get', p]]); },
    'evaluate a list value at depth 1');
  def('$settle0', T.i_v, 1, 0, f => { f.localNames[0] = 'v'; f.ops([
    ['local.get', 0], ['i32.const', 1], ['i32.and'], ['if'], ['local.get', 0], ['call', '$push'], ['return'], ['end'],
    ['local.get', 0], ['call', '$reeval1'], ['call', '$push']]); },
    'push an input at depth 0 (a list is read again one level deeper)');
  def('$eval_items', T.ii_v, 2, 0, f => { f.localNames[0] = 'list'; f.localNames[1] = 'depth'; const n = f.local('n'), i = f.local('i'), x = f.local('item'); f.ops([
    ['local.get', 0], ['i32.load', 0], ['local.set', n], ['i32.const', 0], ['local.set', i],
    ['block'], ['loop'], ['local.get', i], ['local.get', n], ['i32.ge_u'], ['br_if', 1]]);
    addr(f, 0, i); f.ops([['i32.load', 0], ['local.set', x], ['local.get', i], ['i32.const', 1], ['i32.add'], ['local.set', i],
    ['local.get', x], ['i32.const', 1], ['i32.and'], ['i32.eqz'], ['if', undefined, 'a list: evaluate it one level deeper'],
    ['local.get', 1], ['if'], ['local.get', x], ['call', '$push'], ['else'], ['local.get', x], ['call', '$reeval1'], ['call', '$push'], ['end'], ['br', 1], ['end'],
    ['local.get', x], ['i32.const', enc(SYM_AT)], ['i32.eq'], ['local.get', 1], ['i32.eqz'], ['i32.and'],
    ['local.get', x], ['i32.const', enc(SYM_FWD)], ['i32.eq'], ['local.get', 1], ['i32.const', 2], ['i32.lt_u'], ['i32.and'], ['i32.or'],
    ['if', undefined, 'a live @ or /@'], ['local.get', 1], ['call', '$call_value'], ['br', 1], ['end'],
    ['local.get', 1], ['i32.eqz'], ['if'],
    ['local.get', x], ['i32.const', enc(SYM_DOLLAR)], ['i32.eq'], ['if'], ['i32.const', 3], ['call', '$fail'], ['end'],
    ['local.get', x], ['i32.const', enc(SYM_ARROW)], ['i32.eq'], ['if'], ['i32.const', 2], ['call', '$fail'], ['end'], ['end'],
    ['local.get', x], ['call', '$push'], ['br', 0], ['end'], ['end']]); },
    'run items only known at run time (a spilled list)');
  def('$call_value', T.i_v, 1, 0, f => { f.localNames[0] = 'depth'; const v = f.local('v'), fi = f.local('fn'); f.ops([
    ['global.get', '$sp'], ['global.get', '$fp'], ['i32.le_u'], ['if', undefined, 'empty stack: nothing happens'], ['return'], ['end'],
    ['global.get', '$fuel'], ['i32.const', 1], ['i32.sub'], ['global.set', '$fuel'],
    ['global.get', '$fuel'], ['i32.const', 0], ['i32.lt_s'], ['if'], ['i32.const', 1], ['call', '$fail'], ['end'],
    ['call', '$pop'], ['local.set', v],
    ['local.get', v], ['i32.const', 1], ['i32.and'], ['i32.eqz'], ['if', undefined, 'a list spills its items'], ['local.get', v], ['local.get', 0], ['call', '$eval_items'], ['return'], ['end'],
    ['i32.const', DISPATCH], ['local.get', v], ['i32.const', 1], ['i32.shr_u'], ['i32.const', 1], ['i32.shl'], ['local.get', 0], ['i32.add'], ['i32.const', 2], ['i32.shl'], ['i32.add'],
    ['i32.load', 0, 'dispatch[word][depth]'], ['local.tee', fi], ['i32.eqz'], ['if', undefined, 'not defined: the word stays'], ['local.get', v], ['call', '$push'], ['return'], ['end'],
    ['local.get', fi], ['call_indirect', T.v_v]]); },
    'call the value on top of the stack');

  // ---------------- code for items whose shape is known at compile time
  const constCache = new Map();
  const constList = list => {                           // a list placed in the data segment
    const key = JSON.stringify(list);
    if (!constCache.has(key)) constCache.set(key, list.length ? encodeValue(list, dataHeap) : EMPTY);
    return constCache.get(key);
  };
  const hasHole = (x, holes) => Array.isArray(x) ? x.some(y => hasHole(y, holes)) : holes.has(x);
  const stats = { constLists: 0, builtLists: 0, calls: 0 };

  /**
   * Emit code that does what reading `items` at `depth` does.
   * holes: Map name -> emitter(f, depth) for parameters (empty at the top level).
   */
  function emitItems(f, items, depth, holes) {
    for (const x of items) {
      if (Array.isArray(x)) {
        if (!hasHole(x, holes) && R.isInert(x, depth + 1)) { stats.constLists++; f.op('i32.const', constList(x), 'constant list (' + clip(R.show(x), 30) + ')').op('call', '$push'); continue; }
        stats.builtLists++;
        const old = f.local('outer_fp');
        f.op('global.get', '$fp', 'begin a list').op('local.set', old).op('global.get', '$sp').op('global.set', '$fp');
        emitItems(f, x, depth + 1, holes);
        f.op('local.get', old).op('call', '$close', 'end of list');
      } else if (holes.has(x)) {
        holes.get(x)(f, depth);
      } else if ((x === '@' && depth === 0) || (x === '/@' && depth < 2)) {
        stats.calls++;
        f.op('i32.const', depth).op('call', '$call_value', x);
      } else if (x === '$' && depth === 0) {
        throw new R.RatifyError("A function's output contains a live '$' (a definition made at run time). The native compiler doesn't support that.");
      } else if (x === '->' && depth === 0) {
        f.op('i32.const', 2).op('call', '$fail', "a live '->' is an error");
      } else {
        f.op('i32.const', enc(symId.get(x)), 'word ' + x).op('call', '$push');
      }
    }
  }

  // ---------------- one function per definition and depth
  const compiled = [];                                  // { def, depth, fn }
  for (const { def: d } of defs) {
    for (const depth of [0, 1]) {
      let nm = `$${d.name}@${depth}`.replace(/[^\w@$/.+\-*<>=!?:]/g, '_');
      while (compiled.some(c => c.fn.name === nm) || rt[nm] || nm === '$main') nm += "'";
      const f = new Fn(nm, T.v_v, 0, 0);
      f.note = `(${R.show(d.source)}) called at depth ${depth}`;
      compileDefinitionFn(f, d, depth);
      compiled.push({ def: d, depth, fn: f });
    }
  }
  function compileDefinitionFn(f, d, depth) {
    const k = d.params.length;
    const n = f.local('n');
    const a = d.params.map((p, i) => f.local('a' + i + '_' + p));
    if (k) f.ops([['global.get', '$sp'], ['global.get', '$fp'], ['i32.sub'], ['i32.const', 2], ['i32.shr_u'], ['local.set', n, 'items in this frame']]);
    if (k) {
      f.ops([['local.get', n], ['i32.const', k], ['i32.gt_u'], ['if'], ['i32.const', k], ['local.set', n], ['end'],
        ['global.get', '$sp'], ['local.get', n], ['i32.const', 2], ['i32.shl'], ['i32.sub'], ['global.set', '$sp', `take up to ${k} input(s)`]]);
      a.forEach((li, i) => f.ops([['local.get', n], ['i32.const', i], ['i32.gt_u'], ['if'], ['global.get', '$sp'], ['i32.load', 4 * i], ['local.set', li, d.params[i]], ['end']]));
    }
    const lastSlot = new Map(); d.params.forEach((p, i) => lastSlot.set(p, i));
    const pushArg = (li) => (g, dep) => { g.op('local.get', li); g.op('call', dep === 0 ? '$settle0' : '$push'); };
    const fast = new Map([...lastSlot].map(([p, i]) => [p, pushArg(a[i])]));
    const symOf = w => enc(symId.get(w));
    // all inputs present
    f.ops([['local.get', n], ['i32.const', k], ['i32.eq'], ['if', undefined, 'all inputs present']]);
    for (const c of d.clauses) {
      const test = compileMatchOps(c.matches, d.params, symOf).map(s => parseWat(s, a));
      if (!test.length) { emitItems(f, c.outputs, depth, fast); f.op('return'); break; }
      f.ops(test).op('if', undefined, '(' + R.show(c.matches) + ' -> …)');
      emitItems(f, c.outputs, depth, fast);
      f.op('return').op('end');
    }
    f.op('return', undefined, 'no clause matched: nothing').op('end');
    // missing inputs: only a clause without conditions can match
    const open = d.clauses.find(c => !c.matches.length);
    if (open && k) {
      const slow = new Map([...lastSlot.keys()].map(p => {
        const slots = d.params.map((q, i) => q === p ? i : -1).filter(i => i >= 0).reverse();
        return [p, (g, dep) => {
          slots.forEach(i => { g.ops([['local.get', n], ['i32.const', i], ['i32.gt_u'], ['if']]); pushArg(a[i])(g, dep); g.op('else'); });
          slots.forEach(() => g.op('end'));
        }];
      }));
      emitItems(f, open.outputs, depth, slow);
    }
  }

  // ---------------- main: the top level
  const main = new Fn('$main', T.i_v, 1, 0);
  main.localNames[0] = 'fuel';
  main.note = 'the program';
  main.op('local.get', 0).op('global.set', '$fuel');
  const funcIndexOf = new Map();                       // fn -> table index (filled below)
  for (let i = 0; i < items.length; i++) {
    const d = defs.find(e => e.at === i);
    if (d) {
      for (const depth of [0, 1]) {
        const c = compiled.find(e => e.def === d.def && e.depth === depth);
        main.op('i32.const', DISPATCH + (symId.get(d.def.name) * 2 + depth) * 4).op('i32.const', { ref: c.fn }, `table slot of ${c.fn.name}`)
          .op('i32.store', 0, depth ? '' : `define ${d.def.name}`);
      }
      i++;                                              // skip the '$'
      continue;
    }
    emitItems(main, [items[i]], 0, new Map());
  }
  fns.push(main);
  compiled.forEach(c => fns.push(c.fn));
  fns.push(new Fn('$get_sp', T.v_i, 0, 1).op('global.get', '$sp'));
  fns.push(new Fn('$get_hp', T.v_i, 0, 1).op('global.get', '$hp'));

  // ---------------- assemble
  const IMPORTS = 1;                                    // env.fail
  const names = { funcs: { '$fail': 0 }, globals: { '$sp': 0, '$fp': 1, '$hp': 2, '$fuel': 3, '$stack_end': 4 } };
  fns.forEach((f, i) => { names.funcs[f.name] = IMPORTS + i; });
  const tableFns = compiled.map(c => c.fn);
  tableFns.forEach((f, i) => funcIndexOf.set(f, i + 1));
  for (const ins of main.code) if (ins[1] && typeof ins[1] === 'object') ins[1] = funcIndexOf.get(ins[1].ref);

  const DATA_END = DATA + 4 * data.length;
  const HEAP = align(DATA_END, 16);
  const pages = Math.ceil((HEAP + 65536) / 65536);
  const sections = [];
  const out = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const section = (id, name, body) => { const start = out.length; out.push(id, ...leb128(body.length), ...body); sections.push({ id, name, start, end: out.length, size: out.length - start }); };
  section(1, 'type', vec(TYPES.map(([p, r]) => [0x60, ...vec(p), ...vec(r)])));
  section(2, 'import', vec([[...str('env'), ...str('fail'), 0x00, ...leb128(T.i_v)]]));
  section(3, 'function', vec(fns.map(f => leb128(f.type))));
  section(4, 'table', vec([[0x70, 0x00, ...leb128(tableFns.length + 1)]]));
  section(5, 'memory', vec([[0x00, ...leb128(pages)]]));
  const g = (mut, v) => [0x7f, mut, 0x41, ...leb128(v, true), 0x0b];
  section(6, 'global', vec([g(1, STACK), g(1, STACK), g(1, HEAP), g(1, 0), g(0, STACK_END)]));
  section(7, 'export', vec([[...str('memory'), 0x02, 0x00], [...str('main'), 0x00, ...leb128(names.funcs.$main)],
    [...str('sp'), 0x00, ...leb128(names.funcs.$get_sp)], [...str('hp'), 0x00, ...leb128(names.funcs.$get_hp)]]));
  if (tableFns.length) section(9, 'element', vec([[0x00, 0x41, 0x01, 0x0b, ...vec(tableFns.map(f => leb128(names.funcs[f.name])))]]));
  section(10, 'code', vec(fns.map(f => encodeBody(f, names))));
  if (data.length) {
    const bytes = new Uint8Array(new Int32Array(data).buffer);
    section(11, 'data', vec([[0x00, 0x41, ...leb128(DATA, true), 0x0b, ...leb128(bytes.length), ...bytes]]));
  }

  const wat = fns.map(f => watOf(f, typeNames, f.note)).join('\n\n');
  return {
    bytes: new Uint8Array(out), wat, symbols, sections,
    functions: fns.map(f => ({ name: f.name, runtime: !!rt[f.name], note: f.note || '', wat: watOf(f, typeNames, f.note), size: encodeBody(f, names).length })),
    layout: { DISPATCH, STACK, STACK_END, DATA, DATA_END, HEAP, pages },
    stats: Object.assign(stats, { definitions: defs.length, functions: compiled.length })
  };
}

/** 'local.get 2' / 'i32.const 7' / 'call $equal' -> instruction (local indices mapped through `locals`). */
function parseWat(s, locals) {
  const [op, arg] = s.trim().split(/\s+/);
  if (!OPS[op]) throw new Error('unknown instruction ' + op);
  if (op === 'local.get') return [op, locals[+arg]];
  if (op === 'i32.const') return [op, +arg];
  if (op === 'call') return [op, arg];
  return [op];
}

/**
 * The condition test of one clause as WebAssembly text, leaving 1 (match) or 0 on the stack.
 * Inputs are in locals 0..k-1; sym(word) is a word's 32-bit value.
 */
function compileMatchOps(matches, params, sym) {
  const last = new Map(); params.forEach((p, i) => last.set(p, i));
  const out = [];
  let tests = 0;
  matches.forEach((m, i) => {
    if (last.has(m)) {
      if (last.get(m) === i) return;                    // a parameter in its own place always matches
      out.push(`local.get ${last.get(m)}`, `local.get ${i}`, 'call $equal');
    } else out.push(`local.get ${i}`, `i32.const ${sym(m)}`, 'i32.eq');
    if (++tests > 1) out.push('i32.and');
  });
  if (matches.length && !tests) out.push('i32.const 1');
  return out;
}

const align = (n, a) => Math.ceil(n / a) * a;
const clip = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

// ---------------------------------------------------------------- running

class NativeTrap extends Error { constructor(code) { super(ERR[code] || 'trap ' + code); this.code = code; this.name = 'RatifyError'; } }

/** Instantiate (synchronously: use in a worker or Node) and run. */
function runNative(compiled, opts) {
  opts = opts || {};
  const fuel = opts.fuel || 2e6;
  const t0 = now();
  const module = opts.module || new WebAssembly.Module(compiled.bytes);
  const inst = new WebAssembly.Instance(module, { env: { fail(code) { throw new NativeTrap(code); } } });
  const ex = inst.exports;
  const t1 = now();
  let error = null;
  try { ex.main(fuel); }
  catch (e) {
    if (e instanceof NativeTrap) error = new R.RatifyError(e.message);
    else if (e instanceof RangeError || /stack|recursion/i.test(e.message)) error = new R.RatifyError('Call stack exhausted: the program nests calls too deeply for native code (try fewer repetitions).');
    else error = new R.RatifyError('Native code trapped: ' + e.message);
  }
  const t2 = now();
  const mem = new Int32Array(ex.memory.buffer);
  const load = a => mem[a >> 2];
  const L = compiled.layout, sp = ex.sp(), hp = ex.hp();
  const stack = [];
  if (!error) for (let a = L.STACK; a < sp; a += 4) stack.push(decodeValue(load(a), load, compiled.symbols));
  return { ok: !error, error, stack, instantiateMs: t1 - t0, runMs: t2 - t1, heapBytes: hp - L.HEAP, sp, hp,
    raw: opts.keepMemory ? { heap: Array.from(mem.subarray(L.HEAP >> 2, Math.min(hp, L.HEAP + 4096) >> 2)), stackWords: Array.from(mem.subarray(L.STACK >> 2, sp >> 2)) } : null };
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Hex dump lines, 16 bytes each, marking which section each byte belongs to. */
function hexDump(bytes, sections) {
  const lines = [];
  const secAt = i => sections.find(s => i >= s.start && i < s.end);
  for (let i = 0; i < bytes.length; i += 16) {
    const row = Array.from(bytes.subarray(i, i + 16));
    lines.push({ offset: i, bytes: row.map((b, j) => ({ b, sec: (secAt(i + j) || { name: 'header' }).name })) });
  }
  return lines;
}

const api = { leb128, encodeValue, decodeValue, compileNative, compileMatchOps, runNative, hexDump, OPS, ERR, enc, SYM: { AT: SYM_AT, FWD: SYM_FWD, DOLLAR: SYM_DOLLAR, ARROW: SYM_ARROW } };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.RatifyNative = api;
})(typeof self !== 'undefined' ? self : this);
