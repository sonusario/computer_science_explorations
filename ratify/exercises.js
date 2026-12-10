// The "Your turn" exercises of the Ratify exploration.
//
// Each exercise names one function of the reference implementation (core.js),
// gives starter code and a worked solution, and lists test cases. A test
// passes when the learner's function gives the same answer as the reference
// (or, where the reference throws a RatifyError, when the learner's throws too).
// Tests run in worker.js so an endless loop can't freeze the page.
//
// Learner code is a function declaration. It runs with these names in scope:
//   RatifyError, equal, show, tokenize, read, parseDefinition, applyDefinition
// (the reference versions), so later exercises don't depend on earlier ones.
(function (root) {
'use strict';
const R = root.Ratify || (typeof require !== 'undefined' ? require('./core.js') : null);

const tree = src => R.read(R.tokenize(src));
const def = src => R.parseDefinition(tree(src)[0]);
const mapObj = m => m instanceof Map ? Object.fromEntries(m) : m;

const EX = {};

EX.tokenize = {
  fn: 'tokenize', sig: 'tokenize(src) → string[]',
  starter:
`// Split source text into tokens.
//  - whitespace separates tokens and is dropped
//  - the specials ( ) /@ @ $ -> are tokens of their own,
//    even with no spaces around them ("a@b" is a, @, b)
//  - try "/@" before "@" so the longer special wins
//  - every other run of characters is a word
function tokenize(src) {
  const tokens = [];
  let word = '';
  for (let i = 0; i < src.length; i++) {
    // TODO
  }
  return tokens;
}`,
  solution:
`function tokenize(src) {
  const SPECIALS = ['(', ')', '/@', '@', '$', '->'];
  const tokens = [];
  let word = '';
  const flush = () => { if (word) { tokens.push(word); word = ''; } };
  for (let i = 0; i < src.length; ) {
    if (/\\s/.test(src[i])) { flush(); i++; continue; }
    const sp = SPECIALS.find(s => src.startsWith(s, i));
    if (sp) { flush(); tokens.push(sp); i += sp.length; continue; }
    word += src[i++];
  }
  flush();
  return tokens;
}`,
  cases: () => ['hello world', '', '(a b) @', 'a@b', 'x/@y', '((x y) eq (y x -> T) (-> F)) $', '//@', '-->', "' hello'",
    'a\n\tb   c', '$$', '1+1 1 +1', '((/@))', 'a->b'].map(s => ({ label: JSON.stringify(s), args: [s] })),
  ref: (src) => R.tokenize(src)
};

EX.read = {
  fn: 'read', sig: 'read(tokens) → Expr[]',
  starter:
`// Turn tokens into a tree: "(" ... ")" becomes a nested array,
// every other token stays a string.
// Throw new RatifyError(...) for a ')' with no '(' and for
// input that ends while a '(' is still open.
function read(tokens) {
  const top = [];
  const open = [top];          // the lists still being filled, innermost last
  for (const t of tokens) {
    // TODO
  }
  return top;
}`,
  solution:
`function read(tokens) {
  const top = [];
  const open = [top];
  for (const t of tokens) {
    if (t === '(') {
      const list = [];
      open[open.length - 1].push(list);
      open.push(list);
    } else if (t === ')') {
      if (open.length === 1) throw new RatifyError("Unexpected ')'.");
      open.pop();
    } else {
      open[open.length - 1].push(t);
    }
  }
  if (open.length > 1) throw new RatifyError('Expected ' + (open.length - 1) + " more ')'.");
  return top;
}`,
  cases: () => ['a b c', '', '()', '(a (b) c) d', '((x y) eq (y x -> T) (-> F)) $', ')', '(a', '(()', 'a ) (', '(((deep)))']
    .map(s => ({ label: JSON.stringify(R.tokenize(s)), args: [R.tokenize(s)] })),
  ref: (tokens) => R.read(tokens)
};

EX.evaluate = {
  fn: 'evaluate', sig: 'evaluate(items, depth, env) → stack',
  starter:
`// Run a list of items at a depth (0 = top level) and return the stack.
// Take items from the FRONT of the input one at a time:
//   a list            -> push evaluate(list, depth + 1, env)
//   '$'  at depth 0   -> env.define(stack.pop())   (throw if the stack is empty)
//   '@'  at depth 0,
//   '/@' at depth < 2 -> if the stack is empty do nothing; otherwise
//                        outputs = env.call(stack.pop(), stack)
//                        and put the outputs on the FRONT of the input
//   '->' at depth 0   -> throw new RatifyError(...)
//   anything else     -> push it
// Call env.tick() once per item.
function evaluate(items, depth, env) {
  const stack = [];
  const input = items.slice();
  while (input.length) {
    env.tick();
    const item = input.shift();
    // TODO
  }
  return stack;
}`,
  solution:
`function evaluate(items, depth, env) {
  const stack = [];
  const input = items.slice();
  while (input.length) {
    env.tick();
    const item = input.shift();
    if (Array.isArray(item)) {
      stack.push(evaluate(item, depth + 1, env));
    } else if (item === '$' && depth === 0) {
      if (!stack.length) throw new RatifyError("'$' needs a definition list.");
      env.define(stack.pop());
    } else if ((item === '@' && depth === 0) || (item === '/@' && depth < 2)) {
      if (stack.length) input.unshift(...env.call(stack.pop(), stack));
    } else if (item === '->' && depth === 0) {
      throw new RatifyError("Unexpected '->'.");
    } else {
      stack.push(item);
    }
  }
  return stack;
}`,
  cases: () => ['a b c', '(a b) c', '(a b) @', 'x @', '@ a', '(a @ $ ->)', '((a /@))', 'a -> b', '$',
    '((x) twice (-> x x)) $ q twice @', '((x) twice (-> x x)) $ (q twice /@)', '((x) twice (-> x x)) $ ((q twice /@))',
    '((x y) T (-> x)) $ ((x y) F (-> y)) $ ((b) NOT (-> F T b @)) $ T NOT @ F NOT @',
    '((x y) swap (-> y x)) $ (1 2 swap /@ 3) @']
    .map(s => ({ label: s, args: [tree(s), 0, null], src: s })),
  // Both versions run against a fresh reference environment.
  run: (fn, c) => {
    const defs = new Map(); let steps = 0;
    const env = {
      tick() { if (++steps > 5000) throw new R.RatifyError('Too many steps.'); },
      define(v) { const d = R.parseDefinition(v); defs.set(d.name, d); },
      call(v, stack) { return R.callValue(v, stack, defs, (d, a) => R.applyDefinition(d, a)); }
    };
    const f = fn || ((i, d, e) => R.evaluate(i, d, e));
    return { stack: f(tree(c.src), 0, env), defined: [...defs.keys()] };
  },
  ref: null
};

EX.parseDefinition = {
  fn: 'parseDefinition', sig: 'parseDefinition(list) → { name, params, clauses }',
  starter:
`// Check a definition list and pull it apart:
//   ( (params...) name (conditions... -> outputs...) ... )
// Return { name, params, clauses: [{ matches, outputs }, ...] }.
// Throw a RatifyError if:
//   - it isn't a non-empty list, or the first item isn't a list
//   - a parameter or the name is a list or one of $ @ /@ ->
//   - there is no name, or no clause after it
//   - a clause isn't a list or has no '->'
//   - a condition (before the first '->') is a list or $ @ /@
//   - a clause has conditions, but not one per parameter
const SPECIAL = ['$', '@', '/@', '->'];
function parseDefinition(list) {
  // TODO
}`,
  solution:
`const SPECIAL = ['$', '@', '/@', '->'];
const bad = x => Array.isArray(x) || SPECIAL.includes(x);
function parseDefinition(list) {
  if (!Array.isArray(list) || !list.length) throw new RatifyError('Expected a definition list.');
  const [params, name, ...rest] = list;
  if (!Array.isArray(params)) throw new RatifyError('Expected a parameter list.');
  if (params.some(bad)) throw new RatifyError('Parameters must be plain words.');
  if (name === undefined || bad(name)) throw new RatifyError('Expected a function name.');
  if (!rest.length) throw new RatifyError('Expected at least one clause.');
  const clauses = rest.map(c => {
    if (!Array.isArray(c) || !c.includes('->')) throw new RatifyError("A clause is a list with '->'.");
    const arrow = c.indexOf('->');
    const matches = c.slice(0, arrow), outputs = c.slice(arrow + 1);
    if (matches.some(bad)) throw new RatifyError('Conditions must be plain words.');
    if (matches.length && matches.length !== params.length)
      throw new RatifyError('One condition per parameter, or none.');
    return { matches, outputs };
  });
  return { name, params, clauses };
}`,
  cases: () => ['((x y) eq (y x -> T) (-> F))', '((b) NOT (F -> T) (T -> F))', '(() hi (-> hello world))',
    '((d) dup (-> d d))', '((x) f (-> a -> b))', '((x y) f (x -> y))', 'a', '()', '(x f (-> y))', '((x) (f) (-> y))',
    '((x) f)', '((x) f x)', '((x) f (x y))', '((x) f ((a) -> y))', '((x) f (@ -> y))', '((x @) f (-> y))', '((x))']
    .map(s => ({ label: s, args: [tree(s)[0]] })),
  ref: (list) => R.parseDefinition(list),
  norm: d => d && { name: d.name, params: d.params, clauses: d.clauses }
};

EX.selectClause = {
  fn: 'selectClause', sig: 'selectClause(def, args) → { index, bindings } | null',
  starter:
`// Find the first clause of def whose conditions hold for these inputs.
//   bindings: a Map from each parameter name to its input, filled left
//             to right (args may be shorter than def.params)
//   a clause with no conditions always matches
//   otherwise, for each position i: if the condition word is a bound
//   parameter name, use that input's value instead of the word; it must
//   equal(...) args[i] (a missing input counts as '')
// Return { index, bindings } or null when nothing matches.
function selectClause(def, args) {
  const bindings = new Map();
  for (let i = 0; i < args.length; i++) bindings.set(def.params[i], args[i]);
  // TODO
  return null;
}`,
  solution:
`function selectClause(def, args) {
  const bindings = new Map();
  for (let i = 0; i < args.length; i++) bindings.set(def.params[i], args[i]);
  for (let index = 0; index < def.clauses.length; index++) {
    const m = def.clauses[index].matches;
    const ok = m.every((word, i) => {
      const want = bindings.has(word) ? bindings.get(word) : word;
      const got = i < args.length ? args[i] : '';
      return equal(want, got);
    });
    if (ok) return { index, bindings };
  }
  return null;
}`,
  cases: () => [
    ['((b) NOT (F -> T) (T -> F))', 'F'], ['((b) NOT (F -> T) (T -> F))', 'T'], ['((b) NOT (F -> T) (T -> F))', 'maybe'],
    ['((x y) eq (y x -> T) (-> F))', 'a a'], ['((x y) eq (y x -> T) (-> F))', 'a b'], ['((x y) eq (y x -> T) (-> F))', '(p q) (p q)'],
    ['((1 2) typical (hello world -> 2 , 1 there) (-> goodbye))', 'hello world'], ['((x y) f (a b -> yes))', 'a'],
    ['((x y) f (a x -> yes) (-> no))', 'a z'], ['((x x) f (a b -> yes) (-> no))', 'a b'], ['(() hi (-> hello))', '']]
    .map(([d, a]) => ({ label: `${d}  on  ${a || '(no inputs)'}`, args: [def(d), tree(a)] })),
  ref: (d, a) => R.selectClause(d, a),
  norm: r => r && { index: r.index, bindings: mapObj(r.bindings) }
};

EX.instantiate = {
  fn: 'instantiate', sig: 'instantiate(outputs, bindings, params) → Expr[]',
  starter:
`// Fill in an output template.
//   a list                  -> instantiate it too (nested lists get filled)
//   a bound parameter name  -> its input
//   an unbound parameter    -> leave it out
//   any other word          -> copy it
function instantiate(outputs, bindings, params) {
  const out = [];
  for (const o of outputs) {
    // TODO
  }
  return out;
}`,
  solution:
`function instantiate(outputs, bindings, params) {
  const out = [];
  for (const o of outputs) {
    if (Array.isArray(o)) out.push(instantiate(o, bindings, params));
    else if (bindings.has(o)) out.push(bindings.get(o));
    else if (params.includes(o)) continue;
    else out.push(o);
  }
  return out;
}`,
  cases: () => [
    ['F T b @', { b: 'T' }, ['b']], ['2 , 1 there', { 1: 'hello', 2: 'world' }, ['1', '2']],
    ['(item lst /@)', { item: 'a', lst: ['b', 'c'] }, ['item', 'lst']], ['x y', { x: 'a' }, ['x', 'y']],
    ['((m /@ /@ raw10 /@))', { m: ['q'] }, ['n', 'm']], ['', {}, []], ['a (b (c x))', { x: [] }, ['x']]]
    .map(([o, b, p]) => ({ label: `${o || '(nothing)'}  with  ${JSON.stringify(b)}`, args: [tree(o), new Map(Object.entries(b)), p] })),
  ref: (o, b, p) => R.instantiate(o, b, p)
};

EX.compileCode = {
  fn: 'compileCode', sig: 'compileCode(items, depth) → Op[]',
  starter:
`// Translate items at a known depth into bytecode, deciding each
// depth rule once, at compile time:
//   a list            -> ['list', compileCode(list, depth + 1)]
//   '$'  at depth 0   -> ['def']
//   '@'  at depth 0,
//   '/@' at depth < 2 -> ['call', item]
//   '->' at depth 0   -> ['error', message]
//   anything else     -> ['push', item]
function compileCode(items, depth) {
  const code = [];
  for (const item of items) {
    // TODO
  }
  return code;
}`,
  solution:
`function compileCode(items, depth) {
  const code = [];
  for (const item of items) {
    if (Array.isArray(item)) code.push(['list', compileCode(item, depth + 1)]);
    else if (item === '$' && depth === 0) code.push(['def']);
    else if ((item === '@' && depth === 0) || (item === '/@' && depth < 2)) code.push(['call', item]);
    else if (item === '->' && depth === 0) code.push(['error', "Unexpected '->'."]);
    else code.push(['push', item]);
  }
  return code;
}`,
  cases: () => [['a b', 0], ['(a @ $) @', 0], ['((/@ @) /@)', 0], ['/@ @ $', 1], ['a -> b', 0], ['a -> b', 1], ['((x) f (-> x)) $', 0], ['', 0]]
    .map(([s, d]) => ({ label: `${s || '(nothing)'}  at depth ${d}`, args: [tree(s), d] })),
  ref: (items, d) => R.compileCode(items, d),
  // Error messages are free text.
  norm: code => JSON.parse(JSON.stringify(code, (k, v) => Array.isArray(v) && v[0] === 'error' ? ['error'] : v))
};

EX.compileDefinition = {
  fn: 'compileDefinition', sig: 'compileDefinition(def) → JavaScript source',
  starter:
`// Return the SOURCE TEXT of a JavaScript function expression that does
// what applyDefinition(def, args) does, without looking at def at run time.
// Inside it you may use eq(a, b) (structural equality) and slow(args)
// (the interpreter, for the unusual case of missing inputs).
// Example for ((b) NOT (F -> T) (T -> F)):
//   function (args) {
//     if (args.length !== 1) return slow(args);
//     const a0 = args[0];
//     if (a0 === "F") return ["T"];
//     if (a0 === "T") return ["F"];
//     return [];
//   }
function compileDefinition(def) {
  const lines = [];
  lines.push('if (args.length !== ' + def.params.length + ') return slow(args);');
  // TODO: one const per parameter, then one if-test per clause
  return 'function (args) {\\n  ' + lines.join('\\n  ') + '\\n}';
}`,
  solution:
`function compileDefinition(def) {
  const slot = new Map();
  def.params.forEach((p, i) => slot.set(p, i));     // a repeated name keeps its last input
  const lit = w => JSON.stringify(w);
  const build = x => Array.isArray(x) ? '[' + x.map(build).join(', ') + ']'
                   : slot.has(x) ? 'a' + slot.get(x) : lit(x);
  const lines = ['if (args.length !== ' + def.params.length + ') return slow(args);'];
  def.params.forEach((p, i) => lines.push('const a' + i + ' = args[' + i + '];'));
  for (const c of def.clauses) {
    const out = 'return [' + c.outputs.map(build).join(', ') + '];';
    const tests = c.matches.map((m, i) =>
      slot.has(m) ? 'eq(a' + slot.get(m) + ', a' + i + ')' : 'a' + i + ' === ' + lit(m));
    if (!tests.length) { lines.push(out); return wrap(lines); }
    lines.push('if (' + tests.join(' && ') + ') ' + out);
  }
  lines.push('return [];');
  return wrap(lines);
}
function wrap(lines) { return 'function (args) {\\n  ' + lines.join('\\n  ') + '\\n}'; }`,
  cases: () => [
    ['((b) NOT (F -> T) (T -> F))', ['F', 'T', 'x', '', '(F)']],
    ['((x y) eq (y x -> T) (-> F))', ['a a', 'a b', '(p) (p)', 'a']],
    ['((1 2) typical (hello world -> 2 , 1 there) (-> goodbye))', ['hello world', 'a b', 'hello']],
    ['((item lst) prepend (-> (item lst /@)))', ['a (b c)', '(x) ()']],
    ['((eat until) eater (until until ->) (-> until eater @))', ['s s', 'a s']],
    ['((x x) f (a x -> yes (x)) (-> no))', ['a b', 'a a', 'b b']],
    ['(() hi (-> hello (world)))', ['']]]
    .map(([d, argSets]) => ({ label: d, def: d, argSets })),
  run: (fn, c) => {
    const d = def(c.def);
    const out = {};
    if (fn === null) {
      for (const a of c.argSets) out[a || '(none)'] = R.applyDefinition(d, tree(a));
      return out;
    }
    const src = fn(d);
    if (typeof src !== 'string') throw new Error('compileDefinition must return a string of JavaScript.');
    const f = new Function('eq', 'slow', 'return (' + src + ');')(R.equal, a => R.applyDefinition(d, a));
    for (const a of c.argSets) out[a || '(none)'] = f(tree(a));
    return out;
  },
  ref: null
};

EX.isInert = {
  fn: 'isInert', sig: 'isInert(list, depth) → boolean',
  starter:
`// Will evaluating this list at this depth (1 or more) certainly give back
// an equal list? Think about which items could do anything:
//   at depth 1, which specials are live?  at depth 2 and below?
//   what happens to the sublists inside it?
function isInert(list, depth) {
  // TODO
}`,
  solution:
`function isInert(list, depth) {
  if (depth >= 2) return true;      // nothing is live below depth 1
  return !list.includes('/@');      // at depth 1 only a '/@' directly inside can run;
                                    // its sublists are at depth 2, so they're inert
}`,
  cases: () => [['(a b c)', 1], ['(a /@)', 1], ['(a /@)', 2], ['((a /@))', 1], ['(a @ $ ->)', 1], ['((x /@) /@)', 3], ['()', 1]]
    .map(([s, d]) => ({ label: `${s} at depth ${d}`, args: [tree(s)[0], d] })),
  ref: (l, d) => R.isInert(l, d)
};

const N = root.RatifyNative || (typeof require !== 'undefined' ? require('./native.js') : null);

EX.leb128 = {
  fn: 'leb128', sig: 'leb128(n, signed) → number[]',
  starter:
`// Encode an integer as LEB128 bytes, the way WebAssembly stores
// almost every number. 7 bits go in each byte, lowest bits first;
// the top bit (0x80) of a byte means "more bytes follow".
//   unsigned: stop when the remaining value is 0
//   signed:   stop when the remaining value is 0 and bit 0x40 of the
//             last byte is clear, or -1 and bit 0x40 is set
//             (use >> so the sign is kept)
// leb128(624485, false) -> [0xE5, 0x8E, 0x26]
// leb128(-123456, true) -> [0xC0, 0xBB, 0x78]
function leb128(n, signed) {
  const out = [];
  // TODO
  return out;
}`,
  solution:
`function leb128(n, signed) {
  const out = [];
  if (!signed) {
    n = n >>> 0;
    do {
      let b = n & 0x7f;
      n >>>= 7;
      if (n) b |= 0x80;
      out.push(b);
    } while (n);
    return out;
  }
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    const done = (n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40));
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
}`,
  cases: () => [[0, false], [1, false], [127, false], [128, false], [300, false], [624485, false], [4294967295, false],
    [0, true], [63, true], [64, true], [-1, true], [-64, true], [-65, true], [-123456, true], [2147483647, true]]
    .map(([n, sg]) => ({ label: `${n}, ${sg ? 'signed' : 'unsigned'}`, args: [n, sg] })),
  ref: (n, sg) => N.leb128(n, sg)
};

// A small memory for the encodeValue tests: addresses are byte offsets, 4 bytes per i32.
function testHeap() {
  const mem = new Map(), syms = [];
  let next = 1024;
  return {
    mem, syms,
    intern(w) { let i = syms.indexOf(w); if (i < 0) { i = syms.length; syms.push(w); } return i; },
    alloc(nWords) { const a = next; next += 4 * nWords; return a; },
    store(addr, v) {
      if (addr % 4) throw new Error('store at ' + addr + ': addresses of i32 values are multiples of 4');
      mem.set(addr, v | 0);
    }
  };
}
EX.encodeValue = {
  fn: 'encodeValue', sig: 'encodeValue(x, heap) → i32',
  starter:
`// Store a Ratify value in linear memory and return its 32-bit value.
//   a word -> heap.intern(word) * 2 + 1          (odd: the low bit tags words)
//   a list -> encode its items first, then
//             addr = heap.alloc(items + 1)       (in 4-byte slots)
//             heap.store(addr, length)
//             heap.store(addr + 4 * (i + 1), item i's value)
//             and return addr                     (a multiple of 4: even)
function encodeValue(x, heap) {
  // TODO
}`,
  solution:
`function encodeValue(x, heap) {
  if (!Array.isArray(x)) return heap.intern(x) * 2 + 1;
  const values = x.map(item => encodeValue(item, heap));
  const addr = heap.alloc(x.length + 1);
  heap.store(addr, x.length);
  values.forEach((v, i) => heap.store(addr + 4 * (i + 1), v));
  return addr;
}`,
  cases: () => ['hello', '(a b c)', '()', '(a (b (c)) () d)', '((x) f (-> x x))', '(@ /@ $ ->)']
    .map(s => ({ label: s, src: s })),
  run: (fn, c) => {
    const x = tree(c.src)[0];
    const heap = testHeap();
    const v = (fn || N.encodeValue)(x, heap);
    if (typeof v !== 'number') throw new Error('return the 32-bit value (a number)');
    const back = N.decodeValue(v | 0, a => { if (!heap.mem.has(a)) throw new Error('nothing stored at ' + a); return heap.mem.get(a); }, heap.syms);
    return { tag: Array.isArray(x) ? 'even (an address)' : 'odd (a word)', decodesTo: back, tagOk: Array.isArray(x) ? (v & 1) === 0 : (v & 1) === 1 };
  },
  ref: null
};

EX.compileMatch = {
  fn: 'compileMatch', sig: 'compileMatch(matches, params, sym) → string[]',
  starter:
`// Emit WebAssembly instructions (as text) that leave 1 on the stack when a
// clause's conditions hold and 0 when they don't. All inputs are present:
// input i is in local i. sym(word) gives a word's 32-bit value.
//   a literal condition at position i:  local.get i, i32.const <sym>, i32.eq
//   a condition naming parameter j:     local.get j, local.get i, call $equal
//     (j is that name's LAST position in params; skip it when j === i,
//      a parameter in its own place always matches)
//   combine two tests with i32.and; if every test was skipped, i32.const 1
// Example for ((x y) eq (y x -> T)):  local.get 1, local.get 0, call $equal,
//                                     local.get 0, local.get 1, call $equal, i32.and
function compileMatch(matches, params, sym) {
  const out = [];
  // TODO
  return out;
}`,
  solution:
`function compileMatch(matches, params, sym) {
  const last = new Map();
  params.forEach((p, i) => last.set(p, i));
  const out = [];
  let tests = 0;
  matches.forEach((m, i) => {
    if (last.has(m)) {
      const j = last.get(m);
      if (j === i) return;
      out.push('local.get ' + j, 'local.get ' + i, 'call $equal');
    } else {
      out.push('local.get ' + i, 'i32.const ' + sym(m), 'i32.eq');
    }
    if (++tests > 1) out.push('i32.and');
  });
  if (!tests) out.push('i32.const 1');
  return out;
}`,
  cases: () => [
    ['((b) NOT (F -> T))', ['F', 'T']], ['((x y) eq (y x -> T))', ['a a', 'a b', '(p) (p)', '(p) (q)']],
    ['((1 2) typical (hello world -> yes))', ['hello world', 'hello there', 'bye world']],
    ['((eat until) eater (until until -> done))', ['s s', 'a s']], ['((x y) f (x y -> same))', ['a b']],
    ['((x x) f (a x -> yes))', ['a b', 'b b', 'a a']], ['((x y z) f (x a z -> yes))', ['p a q', 'p b q']]]
    .map(([d, argSets]) => ({ label: d, def: d, argSets })),
  run: (fn, c) => {
    const d = def(c.def), clause = d.clauses[0];
    const heap = testHeap();
    const sym = w => heap.intern(w) * 2 + 1;
    const out = {};
    for (const a of c.argSets) {
      const args = tree(a);
      if (!fn) { out[a] = R.selectClause({ params: d.params, clauses: [clause] }, args) ? 1 : 0; continue; }
      const code = fn(clause.matches, d.params, sym);
      if (!Array.isArray(code)) throw new Error('return an array of instruction strings');
      const locals = args.map(x => N.encodeValue(x, heap));
      const load = addr => heap.mem.get(addr);
      out[a] = runTiny(code, locals, (x, y) => R.equal(N.decodeValue(x, load, heap.syms), N.decodeValue(y, load, heap.syms)) ? 1 : 0);
    }
    return out;
  },
  ref: null
};

// Runs the few instructions compileMatch may use, and insists on exactly one result.
function runTiny(code, locals, equal) {
  const st = [];
  const need = (k, op) => { if (st.length < k) throw new Error(op + ' needs ' + k + ' value(s) on the stack'); };
  for (const line of code) {
    const [op, arg] = String(line).trim().split(/\s+/);
    if (op === 'local.get') { if (!(+arg in locals)) throw new Error('no local ' + arg); st.push(locals[+arg]); }
    else if (op === 'i32.const') st.push(+arg | 0);
    else if (op === 'i32.eq') { need(2, op); const b = st.pop(), a = st.pop(); st.push(a === b ? 1 : 0); }
    else if (op === 'i32.and') { need(2, op); const b = st.pop(), a = st.pop(); st.push(a & b); }
    else if (op === 'call' && arg === '$equal') { need(2, op); const b = st.pop(), a = st.pop(); st.push(equal(a, b)); }
    else throw new Error('unexpected instruction: ' + line);
  }
  if (st.length !== 1) throw new Error('the code should leave exactly one value on the stack (it left ' + st.length + ')');
  return st[0] ? 1 : 0;
}

/** Build the learner's function from their code. */
function load(ex, code) {
  const names = ['RatifyError', 'equal', 'show', 'tokenize', 'read', 'parseDefinition', 'applyDefinition'].filter(n => n !== ex.fn);
  const prelude = 'const { ' + names.join(', ') + ' } = Ratify;\n';
  return new Function('Ratify', prelude + code + `\n;return typeof ${ex.fn} === 'function' ? ${ex.fn} : null;`)(R);
}

/** Run every test of one exercise against the learner's code. */
function check(id, code) {
  const ex = EX[id];
  let fn;
  try { fn = load(ex, code); } catch (e) { return { compileError: e.message, results: [] }; }
  if (!fn) return { compileError: `Define a function named ${ex.fn}.`, results: [] };
  const norm = ex.norm || (x => x);
  const results = ex.cases().map(c => {
    const runOne = f => {
      try {
        const v = ex.run ? ex.run(f, c) : f === null ? ex.ref(...c.args) : f(...c.args);
        return { ok: true, value: norm(v) };
      } catch (e) { return { ok: false, error: e.message, ratify: e instanceof R.RatifyError || e.name === 'RatifyError' }; }
    };
    const want = runOne(null), got = runOne(fn);
    let pass;
    if (!want.ok) pass = !got.ok;                     // must reject the same input
    else pass = got.ok && R.equal(JSON.stringify(got.value), JSON.stringify(want.value));
    return {
      label: c.label, pass,
      want: want.ok ? JSON.stringify(want.value) : 'an error (' + want.error + ')',
      got: got.ok ? JSON.stringify(got.value) : 'error: ' + got.error
    };
  });
  return { results };
}

const api = { EX, check, load };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.RatifyExercises = api;
})(typeof self !== 'undefined' ? self : this);
