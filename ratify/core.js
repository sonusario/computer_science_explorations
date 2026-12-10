// Ratify: reference interpreter and compiler.
//
// This file is the reference implementation that every lesson of the Ratify
// exploration builds up piece by piece. It implements the 2020 dialect of
// Ratify, as written up in sonusario/The-Sterling-Python-Archive,
// The-Archive/ratify/ratify_py/ (README.md and ratify.py), and matches that
// interpreter's results except for the aliasing quirk noted in reference.html.
//
// Pipeline
//   interpreter:  source --tokenize--> tokens --read--> tree --evaluate--> stack
//   compiler:     tree --compileCode--> bytecode --runVM--> stack
//                 definition --compileDefinition--> JavaScript function
//
// Data shapes
//   Expr        a word (string) or a list (array of Expr)
//   Definition  { name, params: string[], clauses: Clause[], source: Expr[] }
//   Clause      { matches: string[], outputs: Expr[] }
//   Op          ['push', word] | ['list', Op[]] | ['const', Expr[]] | ['def'] | ['call', '@' | '/@'] | ['error', message]
//
// Every function here is pure apart from evaluate/runVM, which change only the
// environment they are given. Nothing mutates an Expr after it is built, so
// lists can be shared freely.
(function (root) {
'use strict';

/** An error in a Ratify program (not in this file). `pos` is a source offset when known. */
class RatifyError extends Error {
  constructor(message, pos) { super(message); this.name = 'RatifyError'; this.pos = pos; }
}

/** The six special tokens. Every other run of non-space characters is a word. */
const SPECIALS = ['(', ')', '/@', '@', '$', '->'];

// ---------------------------------------------------------------- 1. tokens

/**
 * Split source text into tokens with their positions.
 * Specials split words even without spaces ("a@b" is a, @, b); "/@" is tried
 * before "@" so the longer token wins. Quotes are ordinary characters.
 * @param {string} src
 * @returns {{text: string, start: number, end: number}[]}
 */
function tokenizeSpans(src) {
  const out = [];
  let i = 0, word = -1;
  const endWord = at => { if (word >= 0) { out.push({ text: src.slice(word, at), start: word, end: at }); word = -1; } };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { endWord(i); i++; continue; }
    const sp = SPECIALS.find(s => src.startsWith(s, i));
    if (sp) { endWord(i); out.push({ text: sp, start: i, end: i + sp.length }); i += sp.length; continue; }
    if (word < 0) word = i;
    i++;
  }
  endWord(i);
  return out;
}

/** @param {string} src @returns {string[]} */
function tokenize(src) { return tokenizeSpans(src).map(t => t.text); }

// ---------------------------------------------------------------- 2. reading

/**
 * Build the tree: "(" ... ")" becomes a nested array, everything else stays a word.
 * Reading never runs anything, so it can be done once, up front.
 * @param {string[]} tokens
 * @returns {Expr[]}
 */
function read(tokens) {
  const top = [], open = [top];
  for (const t of tokens) {
    if (t === '(') { const list = []; open[open.length - 1].push(list); open.push(list); }
    else if (t === ')') {
      if (open.length === 1) throw new RatifyError("Unexpected ')'.");
      open.pop();
    } else open[open.length - 1].push(t);
  }
  if (open.length > 1) throw new RatifyError(`Unexpected end of input: expected ${open.length - 1} more ')'.`);
  return top;
}

/** Source text back from a tree, the way the original printed its stack. */
function show(items) {
  return items.map(x => Array.isArray(x) ? '(' + show(x) + ')' : x).join(' ');
}

/** Structural equality of two Exprs (words by text, lists item by item). */
function equal(a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i])) return false;
  return true;
}

const isSpecial = w => w === '$' || w === '@' || w === '/@' || w === '->';

// ---------------------------------------------------------------- 4. definitions

/**
 * Check a definition list and pull it apart:
 *   ( (params...) name (matches... -> outputs...) (...) )
 * Throws a RatifyError describing the first problem found.
 * @param {Expr} list
 * @returns {Definition}
 */
function parseDefinition(list) {
  if (!Array.isArray(list) || list.length === 0) throw new RatifyError(`Expected a definition list, found '${showOne(list)}'.`);
  const [params, name, ...rest] = list;
  if (!Array.isArray(params)) throw new RatifyError(`Expected a parameter list, found '${showOne(params)}'.`);
  for (const p of params) if (Array.isArray(p) || isSpecial(p)) throw new RatifyError(`Expected a parameter name, found '${showOne(p)}'.`);
  if (name === undefined) throw new RatifyError('Expected a function name, found nothing.');
  if (Array.isArray(name) || isSpecial(name)) throw new RatifyError(`Expected a function name, found '${showOne(name)}'.`);
  if (rest.length === 0) throw new RatifyError(`'${name}' needs at least one (conditions -> outputs) list.`);
  const clauses = rest.map(c => {
    if (!Array.isArray(c)) throw new RatifyError(`Expected a (conditions -> outputs) list, found '${showOne(c)}'.`);
    const arrow = c.indexOf('->');
    if (arrow < 0) throw new RatifyError(`(${show(c)}) has no '->'.`);
    const matches = c.slice(0, arrow), outputs = c.slice(arrow + 1);
    for (const m of matches) if (Array.isArray(m) || isSpecial(m)) throw new RatifyError(`Conditions must be words; found '${showOne(m)}' before '->'.`);
    if (matches.length && matches.length !== params.length)
      throw new RatifyError(`(${show(c)}) has ${matches.length} condition(s) but '${name}' takes ${params.length} input(s).`);
    return { matches, outputs };
  });
  return { name, params: params.slice(), clauses, source: list };
}

function showOne(x) { return x === undefined ? '' : Array.isArray(x) ? '(' + show(x) + ')' : String(x); }

// ---------------------------------------------------------------- 5. matching

/**
 * Bind inputs to parameter names, left to right (a repeated name keeps its last input).
 * There may be fewer inputs than parameters when the stack ran short.
 */
function bind(params, args) {
  const b = new Map();
  for (let i = 0; i < args.length; i++) b.set(params[i], args[i]);
  return b;
}

/**
 * Pick the first clause whose conditions hold.
 * A condition word that names a bound parameter stands for that input's value;
 * any other word must equal the input in that position. Missing inputs compare
 * as '' (so they never match). A clause with no conditions always matches.
 * @returns {{index: number, bindings: Map<string, Expr>} | null}
 */
function selectClause(def, args) {
  const bindings = bind(def.params, args);
  for (let index = 0; index < def.clauses.length; index++) {
    const m = def.clauses[index].matches;
    let ok = true;
    for (let i = 0; i < m.length && ok; i++) {
      const want = bindings.has(m[i]) ? bindings.get(m[i]) : m[i];
      const got = i < args.length ? args[i] : '';
      ok = equal(want, got);
    }
    if (ok) return { index, bindings };
  }
  return null;
}

// ---------------------------------------------------------------- 6. output

/**
 * Fill an output template: bound parameter names become their inputs (at any
 * depth of nesting), unbound parameter names vanish, everything else is copied.
 * @returns {Expr[]}
 */
function instantiate(outputs, bindings, params) {
  const out = [];
  for (const o of outputs) {
    if (Array.isArray(o)) out.push(instantiate(o, bindings, params));
    else if (bindings.has(o)) out.push(bindings.get(o));
    else if (params.includes(o)) continue;
    else out.push(o);
  }
  return out;
}

/** Run one definition on its inputs: the words it puts back in front of the input. */
function applyDefinition(def, args, parts) {
  const P = parts || REF;
  const hit = P.selectClause(def, args);
  return hit ? P.instantiate(def.clauses[hit.index].outputs, hit.bindings, def.params) : [];
}

// ---------------------------------------------------------------- 3. evaluation

/**
 * The stack machine. Items are taken from the front of the input one at a time:
 *   list                  -> evaluate its contents one level deeper, push the result
 *   $   at depth 0        -> pop a list and define it
 *   @   at depth 0,
 *   /@  at depth 0 or 1   -> pop a value and call it; its outputs go back on the
 *                            FRONT of the input, so they are read next
 *   ->  at depth 0        -> error
 *   anything else         -> push it (this is how @ $ -> become inert inside lists)
 * @ or /@ with an empty stack does nothing.
 *
 * env.call(value, stack)  pops the inputs it needs and returns the outputs
 * env.define(value)       records a definition
 * env.tick(frame, item)   counts a step (and may record a trace); throws past the budget
 * @returns {Expr[]} the stack
 */
function evaluate(items, depth, env, parent) {
  const stack = [];
  const input = items.slice();            // the front of the input is input[0]
  const frame = { depth, stack, input, parent: parent || null };
  while (input.length) {
    env.tick(frame);
    const item = input.shift();
    if (Array.isArray(item)) { stack.push(evaluate(item, depth + 1, env, frame)); continue; }
    if (item === '$' && depth === 0) {
      if (!stack.length) throw new RatifyError("'$' needs a definition list before it.");
      env.define(stack.pop());
      continue;
    }
    if ((item === '@' && depth === 0) || (item === '/@' && depth < 2)) {
      if (!stack.length) continue;
      const outputs = env.call(stack.pop(), stack);
      input.unshift(...outputs);
      continue;
    }
    if (item === '->' && depth === 0) throw new RatifyError("Unexpected '->' outside a definition.");
    stack.push(item);
  }
  return stack;
}

/**
 * What calling a value does:
 *   a list           -> its items (so "(a b c) @" spills a b c back into the input)
 *   a defined name   -> take that many inputs off the stack and apply the definition
 *   any other word   -> itself (the word is simply pushed again)
 */
function callValue(value, stack, defs, apply) {
  if (Array.isArray(value)) return value.slice();
  const def = defs.get(value);
  if (!def) return [value];
  const n = def.params.length;
  const args = n ? stack.splice(Math.max(0, stack.length - n)) : [];
  return apply(def, args);
}

const REF = { tokenize, read, evaluate, parseDefinition, selectClause, instantiate };

/**
 * A Ratify session: definitions and the stack persist between runs, just like
 * the original REPL. Each run re-reads the old stack in front of the new
 * input, so lists left on the stack are evaluated again (one level deep).
 */
class Machine {
  constructor(opts) {
    opts = opts || {};
    this.defs = new Map();
    this.stack = [];
    this.parts = Object.assign({}, REF, opts.parts || {});
    this.maxSteps = opts.maxSteps || 2e6;
    this.compiled = null;                  // set by useCompiledDefinitions()
  }

  /** Make env for one run. Trace snapshots are kept when opts.trace is a number (max snapshots). */
  env(stats, trace, profile) {
    const self = this, P = this.parts;
    return {
      defs: this.defs,
      tick(frame) {
        if (profile && frame) { if (frame.depth > 0) stats.inList++; if (Array.isArray(frame.input[0])) stats.listsRead++; }
        if (++stats.steps > self.maxSteps) throw new RatifyError(`Stopped after ${self.maxSteps.toLocaleString()} steps (an endless loop?).`);
        if (trace) { trace.cur = trace.snaps.length < trace.max ? snapshot(frame) : null; if (trace.cur) trace.snaps.push(trace.cur); }
      },
      define(value) {
        const def = P.parseDefinition(value);
        self.defs.set(def.name, def);
        if (self.compiled) self.compiled.set(def.name, compileDefinitionFn(def));
        stats.defined.push(def.name);
        if (trace && trace.cur) trace.cur.note = `defined ${def.name}`;
      },
      call(value, stack) {
        stats.calls++;
        if (stats.calls > self.maxSteps) throw new RatifyError(`Stopped after ${self.maxSteps.toLocaleString()} calls (an endless loop?).`);
        if (profile && !Array.isArray(value) && self.defs.has(value)) {
          const d = self.defs.get(value);
          const prof = stats.profile[value] || (stats.profile[value] = { calls: 0, clauseTests: 0, outputs: 0 });
          const args = stack.slice(Math.max(0, stack.length - d.params.length));
          const hit = REF.selectClause(d, args);
          prof.calls++;
          prof.clauseTests += hit ? hit.index + 1 : d.clauses.length;
        }
        const out = callValue(value, stack, self.defs, (def, args) => {
          const fast = self.compiled && self.compiled.get(def.name);
          const res = fast ? fast(args) : applyDefinition(def, args, P);
          if (trace && trace.cur) {
            const hit = P.selectClause(def, args);
            trace.cur.note = `${def.name} took ${args.length ? show(args) : 'no inputs'}` +
              (hit ? `; clause ${hit.index + 1} matched` : '; no clause matched') +
              (res.length ? `; puts back ${show(res)}` : '; puts back nothing');
          }
          return res;
        });
        if (trace && trace.cur && (Array.isArray(value) || !self.defs.has(value)))
          trace.cur.note = Array.isArray(value) ? `spilled (${show(value)})` : `${value} is not defined, so it stays a word`;
        if (profile && !Array.isArray(value) && stats.profile[value]) stats.profile[value].outputs += out.length;
        return out;
      }
    };
  }

  /**
   * Run source text. Returns { ok, stack, error, steps, calls, defined, profile, trace }.
   * opts.trace: keep up to this many snapshots; opts.profile: count work per function.
   * On error the stack is left as it was before the run (definitions made so far stay).
   */
  run(src, opts) {
    opts = opts || {};
    const stats = { steps: 0, calls: 0, defined: [], profile: {}, inList: 0, listsRead: 0 };
    const trace = opts.trace ? { snaps: [], max: opts.trace, cur: null } : null;
    try {
      const items = this.parts.read(this.parts.tokenize(src));
      const env = this.env(stats, trace, !!opts.profile);
      const stack = this.parts.evaluate(this.stack.concat(items), 0, env);
      if (trace) trace.snaps.push({ frames: [{ depth: 0, stack: stack.slice(), input: [] }], done: true });
      this.stack = stack;
      return Object.assign({ ok: true, stack }, stats, { trace: trace && trace.snaps });
    } catch (error) {
      if (!(error instanceof RatifyError)) error = new RatifyError('Internal error: ' + error.message);
      return Object.assign({ ok: false, stack: this.stack, error }, stats, { trace: trace && trace.snaps });
    }
  }

  /** Switch this machine to JavaScript-compiled definitions (lesson 10). */
  useCompiledDefinitions() {
    this.compiled = new Map();
    for (const [name, def] of this.defs) this.compiled.set(name, compileDefinitionFn(def));
    return this;
  }
}

function snapshot(frame) {
  const frames = [];
  for (let f = frame; f; f = f.parent) frames.unshift({ depth: f.depth, stack: f.stack.slice(), input: f.input.slice() });
  return { frames };
}

// ================================================================ compiler

/**
 * Is evaluating this list (at the given depth) guaranteed to give back an equal
 * list? Below depth 1 nothing is live, so always; at depth 1 only a '/@' sitting
 * directly in the list can run. Lists never change, so the answer for a given
 * list object is cached.
 */
const inertCache = new WeakMap();
function isInert(list, depth) {
  if (depth >= 2) return true;
  let v = inertCache.get(list);
  if (v === undefined) { v = !list.includes('/@'); inertCache.set(list, v); }
  return v;
}

/**
 * Compile a list of items at a known depth to bytecode. The depth rules are
 * static, so the compiler decides once whether each @ / $ -> is live or inert.
 * With opts.fold, lists that are provably inert become constants (lesson 11).
 * @returns {Op[]}
 */
function compileCode(items, depth, opts) {
  const code = [], fold = opts && opts.fold;
  for (const item of items) {
    if (Array.isArray(item)) code.push(fold && isInert(item, depth + 1) ? ['const', item] : ['list', compileCode(item, depth + 1, opts)]);
    else if (item === '$' && depth === 0) code.push(['def']);
    else if ((item === '@' && depth === 0) || (item === '/@' && depth < 2)) code.push(['call', item]);
    else if (item === '->' && depth === 0) code.push(['error', "Unexpected '->' outside a definition."]);
    else code.push(['push', item]);
  }
  return code;
}

/** Human-readable listing of bytecode. */
function disassemble(code, indent) {
  indent = indent || '';
  const lines = [];
  code.forEach((op, i) => {
    const at = indent + String(i).padStart(3, ' ') + '  ';
    if (op[0] === 'list') { lines.push(at + 'LIST {'); lines.push(...disassemble(op[1], indent + '     ')); lines.push(indent + '     }'); }
    else if (op[0] === 'push') lines.push(at + 'PUSH ' + op[1]);
    else if (op[0] === 'const') lines.push(at + 'CONST (' + clip(show(op[1]), 48) + ')');
    else if (op[0] === 'call') lines.push(at + (op[1] === '@' ? 'CALL' : 'CALL/'));
    else if (op[0] === 'def') lines.push(at + 'DEFINE');
    else lines.push(at + 'ERROR ' + JSON.stringify(op[1]));
  });
  return lines;
}

const clip = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

/**
 * Run bytecode without recursion. Each frame is one list being built; inside a
 * frame, a stack of code segments lets a call's outputs run before the rest.
 * Call outputs are only known at run time, so they are compiled on the spot:
 * the compiler is part of the runtime.
 * opts: { defs, compiled?: Map<name, fn>, fold?: boolean, maxSteps }
 * @returns {{stack: Expr[], stats: object}}
 */
function runVM(code, opts) {
  const defs = opts.defs, compiled = opts.compiled, maxSteps = opts.maxSteps || 2e6;
  const copts = { fold: !!opts.fold };
  const stats = { ops: 0, calls: 0, runtimeCompiles: 0, defined: [] };
  let frame = { depth: 0, stack: [], segs: [{ code, pc: 0 }], parent: null };
  for (;;) {
    const seg = frame.segs[frame.segs.length - 1];
    if (!seg) {                                       // frame finished: it becomes a list
      if (!frame.parent) return { stack: frame.stack, stats };
      frame.parent.stack.push(frame.stack);
      frame = frame.parent;
      continue;
    }
    if (seg.pc >= seg.code.length) { frame.segs.pop(); continue; }
    if (++stats.ops > maxSteps) throw new RatifyError(`Stopped after ${maxSteps.toLocaleString()} steps (an endless loop?).`);
    const op = seg.code[seg.pc++];
    switch (op[0]) {
      case 'push': case 'const': frame.stack.push(op[1]); break;
      case 'list': frame = { depth: frame.depth + 1, stack: [], segs: [{ code: op[1], pc: 0 }], parent: frame }; break;
      case 'def': {
        if (!frame.stack.length) throw new RatifyError("'$' needs a definition list before it.");
        const def = parseDefinition(frame.stack.pop());
        defs.set(def.name, def);
        if (compiled) compiled.set(def.name, compileDefinitionFn(def));
        stats.defined.push(def.name);
        break;
      }
      case 'call': {
        if (!frame.stack.length) break;
        stats.calls++;
        const outputs = callValue(frame.stack.pop(), frame.stack, defs,
          (def, args) => { const f = compiled && compiled.get(def.name); return f ? f(args) : applyDefinition(def, args); });
        if (outputs.length) {
          stats.runtimeCompiles++;
          frame.segs.push({ code: compileCode(outputs, frame.depth, copts), pc: 0 });
        }
        break;
      }
      case 'error': throw new RatifyError(op[1]);
    }
  }
}

/**
 * Generate JavaScript source for one definition. The generated function takes
 * the inputs and returns the outputs, like applyDefinition:
 *   - fast path when all inputs are present (the usual case), with
 *     conditions unrolled into if-tests and outputs as array literals;
 *   - literal conditions compare with === (a list is never equal to a word);
 *   - clauses after one with no conditions can never run, so they are dropped;
 *   - output lists that contain no parameter are built once (hoisted constants);
 *   - any other case (missing inputs) falls back to the interpreter: slow(args).
 * @returns {string} source of `function (args) { ... }` expecting eq, slow and K in scope
 */
function compileDefinition(def) {
  const n = def.params.length;
  const slot = new Map();                       // parameter name -> input index (last one wins)
  def.params.forEach((p, i) => slot.set(p, i));
  const consts = [];
  const lit = w => JSON.stringify(w);
  const hasParam = x => Array.isArray(x) ? x.some(hasParam) : slot.has(x);
  const build = x => {
    if (Array.isArray(x)) {
      if (!hasParam(x)) { consts.push(x); return `K[${consts.length - 1}]`; }
      return '[' + x.map(build).join(', ') + ']';
    }
    return slot.has(x) ? `a${slot.get(x)}` : lit(x);
  };
  const lines = [];
  lines.push(`if (args.length !== ${n}) return slow(args);`);
  for (let i = 0; i < n; i++) lines.push(`const a${i} = args[${i}];  // ${def.params[i]}`);
  for (let ci = 0; ci < def.clauses.length; ci++) {
    const c = def.clauses[ci];
    const out = 'return [' + c.outputs.map(build).join(', ') + '];';
    const comment = `  // (${show(c.matches.concat(['->'], c.outputs))})`;
    if (!c.matches.length) {
      lines.push(out + comment);
      if (ci < def.clauses.length - 1) lines.push(`// clauses ${ci + 2}..${def.clauses.length} can never be reached`);
      break;
    }
    const tests = c.matches.map((m, i) => slot.has(m)
      ? (slot.get(m) === i ? null : `eq(a${slot.get(m)}, a${i})`)
      : `a${i} === ${lit(m)}`).filter(Boolean);
    lines.push(tests.length ? `if (${tests.join(' && ')}) ${out}${comment}` : out + comment);
    if (!tests.length) { if (ci < def.clauses.length - 1) lines.push(`// clauses ${ci + 2}..${def.clauses.length} can never be reached`); break; }
    if (ci === def.clauses.length - 1) lines.push('return [];');
  }
  const header = `// ${def.name}: compiled from (${show(def.source)})`;
  const src = `function ${safeName(def.name)}(args) {\n  ${lines.join('\n  ')}\n}`;
  return { source: header + '\n' + src, consts };
}

function safeName(name) {
  const s = 'r_' + Array.from(name).map(ch => /[A-Za-z0-9_]/.test(ch) ? ch : '$' + ch.codePointAt(0).toString(16)).join('');
  return s;
}

/** Turn compileDefinition's source into a callable function. */
function compileDefinitionFn(def) {
  const { source, consts } = compileDefinition(def);
  const make = new Function('eq', 'slow', 'K', `return (${source.replace(/^\/\/.*\n/, '')});`);
  return make(equal, args => applyDefinition(def, args), consts);
}

// ---------------------------------------------------------------- engines

/**
 * Run a whole program on a fresh session with one of the engines:
 *   interpreter  the tree-walking evaluate()
 *   bytecode     compileCode + runVM, definitions interpreted
 *   compiled     bytecode + definitions compiled to JavaScript
 *   optimized    compiled + constant (inert) lists folded
 */
function runWith(engine, src, maxSteps) {
  const t0 = now();
  if (engine === 'interpreter') {
    const m = new Machine({ maxSteps });
    const r = m.run(src);
    return { ms: now() - t0, ok: r.ok, stack: r.stack, error: r.error, work: r.steps };
  }
  const defs = new Map(), compiled = engine === 'compiled' || engine === 'optimized' ? new Map() : null;
  const fold = engine === 'optimized';
  try {
    const code = compileCode(read(tokenize(src)), 0, { fold });
    const r = runVM(code, { defs, compiled, fold, maxSteps });
    return { ms: now() - t0, ok: true, stack: r.stack, work: r.stats.ops, runtimeCompiles: r.stats.runtimeCompiles };
  } catch (error) {
    return { ms: now() - t0, ok: false, stack: [], error, work: 0 };
  }
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

const api = {
  RatifyError, SPECIALS, tokenizeSpans, tokenize, read, show, equal, parseDefinition, bind,
  selectClause, instantiate, applyDefinition, evaluate, callValue, Machine,
  isInert, compileCode, disassemble, runVM, compileDefinition, compileDefinitionFn, runWith, REF
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.Ratify = api;
})(typeof self !== 'undefined' ? self : this);
