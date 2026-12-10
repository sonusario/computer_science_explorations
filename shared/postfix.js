// A small postfix (stack-based, Forth-like) scripting language shared by the
// explorations. Each exploration adds its own vocabulary of words on top of
// the core words below.
//
//   Literals   42   "a string"   anything-else (an unknown word is pushed as a symbol)
//   Comments   ( like this )    \ to the end of the line
//   Quotes     [ dup cat ]      pushes a block of code to run later
//   Defining   : twice dup cat ;
(function (global) {
'use strict';

class PostfixError extends Error {
  constructor(msg, tok) { super(msg); this.tok = tok || null; }
}

function tokenize(src) {
  const toks = [];
  let i = 0, line = 1, col = 1;
  const n = src.length;
  const step = () => { if (src[i] === '\n') { line++; col = 1; } else col++; i++; };
  const ws = ch => ch === undefined || /\s/.test(ch);
  while (i < n) {
    const c = src[i];
    if (ws(c)) { step(); continue; }
    const at = { line, col, index: i };
    if (c === '\\' && ws(src[i + 1])) { while (i < n && src[i] !== '\n') step(); continue; }
    if (c === '(' && ws(src[i + 1])) {
      while (i < n && src[i] !== ')') step();
      if (i >= n) throw new PostfixError('Comment "(" is never closed with ")"', { ...at, text: '(' });
      step(); continue;
    }
    if (c === '"') {
      step();
      let s = '';
      while (i < n && src[i] !== '"') {
        if (src[i] === '\\' && i + 1 < n) { step(); s += src[i] === 'n' ? '\n' : src[i]; step(); continue; }
        s += src[i]; step();
      }
      if (i >= n) throw new PostfixError('String is never closed with "', { ...at, text: '"' });
      step();
      toks.push({ type: 'str', text: s, ...at, end: i });
      continue;
    }
    let w = '';
    while (i < n && !ws(src[i])) { w += src[i]; step(); }
    toks.push({ type: 'word', text: w, ...at, end: i });
  }
  return toks;
}

class Quote {
  constructor(body, tok) { this.body = body; this.tok = tok; }
  toString() { return '[ … ]'; }
}

// Turn tokens into a program: an array of ops. Quotations nest; definitions
// are collected separately (they are visible from their point onwards and may
// call themselves).
function compile(toks) {
  let pos = 0;
  function block(endText) {
    const ops = [];
    while (pos < toks.length) {
      const t = toks[pos];
      if (t.type === 'word' && t.text === endText) { pos++; return ops; }
      if (t.type === 'word' && (t.text === ']' || t.text === ';')) throw new PostfixError(`Unexpected "${t.text}"`, t);
      pos++;
      if (t.type === 'str') { ops.push({ op: 'lit', v: t.text, tok: t }); continue; }
      if (t.text === '[') { const body = block(']'); ops.push({ op: 'quote', v: new Quote(body, t), tok: t }); continue; }
      if (t.text === ':') {
        const nameTok = toks[pos++];
        if (!nameTok || nameTok.type !== 'word') throw new PostfixError('":" needs a name for the new word', t);
        const body = block(';');
        ops.push({ op: 'def', name: nameTok.text, body, tok: nameTok });
        continue;
      }
      ops.push({ op: 'word', name: t.text, tok: t });
    }
    if (endText) throw new PostfixError(`"${endText}" is missing`, toks[toks.length - 1]);
    return ops;
  }
  return block(null);
}

const isCanonNumber = t => /^-?\d+(\.\d+)?$/.test(t) && String(Number(t)) === t;

class VM {
  constructor(vocab, opts) {
    this.vocab = vocab;
    this.opts = opts || {};
    this.stack = [];
    this.user = Object.create(null);
    this.ops = 0;
    this.log = [];
    this.tok = null;
    this.ctx = this.opts.ctx || {};
  }
  fail(msg) { throw new PostfixError(msg, this.tok); }
  need(k, name) { if (this.stack.length < k) this.fail(`"${name || this.tok && this.tok.text}" needs ${k} item${k > 1 ? 's' : ''} on the stack, found ${this.stack.length}`); }
  push(...v) { this.stack.push(...v); }
  pop() { if (!this.stack.length) this.fail(`"${this.tok ? this.tok.text : '?'}" needs more items on the stack`); return this.stack.pop(); }
  popN(k) { this.need(k); return this.stack.splice(this.stack.length - k, k); }
  popNum() { const v = this.pop(); const x = typeof v === 'number' ? v : Number(v); if (!Number.isFinite(x)) this.fail(`Expected a number, got ${show(v)}`); return x; }
  popStr() { const v = this.pop(); if (v instanceof Quote) this.fail('Expected a symbol or string, got a [ quotation ]'); return typeof v === 'object' && v !== null && this.opts.toStr ? this.opts.toStr(v, this) : String(v); }
  popQuote() { const v = this.pop(); if (!(v instanceof Quote)) this.fail(`Expected a [ quotation ], got ${show(v)}`); return v; }
  exec(ops) {
    for (const o of ops) {
      if (++this.ops > (this.opts.maxOps || 200000)) { this.tok = o.tok; this.fail('Stopped after too many steps (is something looping forever?)'); }
      this.tok = o.tok;
      if (o.op === 'lit') this.push(o.v);
      else if (o.op === 'quote') this.push(o.v);
      else if (o.op === 'def') this.user[o.name] = o.body;
      else this.call(o.name, o.tok);
    }
  }
  call(name, tok) {
    if (this.user[name]) { const saved = this.tok; this.exec(this.user[name]); this.tok = saved; return; }
    const w = this.vocab[name];
    if (w) { this.tok = tok; w.fn(this); return; }
    if (isCanonNumber(name)) { this.push(Number(name)); return; }
    if (this.opts.onUnknown) this.opts.onUnknown(name, this); else this.push(name);
  }
  runQuote(q) { const saved = this.tok; this.exec(q.body); this.tok = saved; }
}

function show(v) {
  if (v instanceof Quote) return '[ … ]';
  if (typeof v === 'string') return v === '' ? 'ε' : JSON.stringify(v).length - 2 === v.length && !/\s/.test(v) ? v : JSON.stringify(v);
  if (typeof v === 'number') return String(v);
  if (v && typeof v.show === 'function') return v.show();
  return String(v);
}

const word = (sig, doc, fn) => ({ sig, doc, fn });

const CORE = {
  dup: word('( a -- a a )', 'Copy the top item.', vm => { vm.need(1); vm.push(vm.stack[vm.stack.length - 1]); }),
  drop: word('( a -- )', 'Throw away the top item.', vm => { vm.pop(); }),
  swap: word('( a b -- b a )', 'Swap the top two items.', vm => { const [a, b] = vm.popN(2); vm.push(b, a); }),
  over: word('( a b -- a b a )', 'Copy the second item to the top.', vm => { vm.need(2); vm.push(vm.stack[vm.stack.length - 2]); }),
  rot: word('( a b c -- b c a )', 'Bring the third item to the top.', vm => { const [a, b, c] = vm.popN(3); vm.push(b, c, a); }),
  nip: word('( a b -- b )', 'Drop the second item.', vm => { const [, b] = vm.popN(2); vm.push(b); }),
  clear: word('( ... -- )', 'Empty the stack.', vm => { vm.stack.length = 0; }),
  '+': word('( x y -- x+y )', 'Add two numbers.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a + b); }),
  '-': word('( x y -- x-y )', 'Subtract.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a - b); }),
  '*': word('( x y -- x*y )', 'Multiply.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a * b); }),
  '/': word('( x y -- x/y )', 'Divide (whole numbers round down).', vm => { const b = vm.popNum(), a = vm.popNum(); if (!b) vm.fail('Division by zero'); vm.push(Number.isInteger(a) && Number.isInteger(b) ? Math.floor(a / b) : a / b); }),
  mod: word('( x y -- r )', 'Remainder.', vm => { const b = vm.popNum(), a = vm.popNum(); if (!b) vm.fail('Division by zero'); vm.push(((a % b) + b) % b); }),
  '=': word('( a b -- flag )', '1 if equal, else 0.', vm => { const [a, b] = vm.popN(2); vm.push(String(a) === String(b) ? 1 : 0); }),
  '<': word('( x y -- flag )', '1 if x < y, else 0.', vm => { const b = vm.popNum(), a = vm.popNum(); vm.push(a < b ? 1 : 0); }),
  cat: word('( s t -- st )', 'Join two symbols or strings.', vm => { const b = vm.popStr(), a = vm.popStr(); vm.push(a + b); }),
  call: word('( [q] -- ... )', 'Run a quotation.', vm => vm.runQuote(vm.popQuote())),
  times: word('( [q] n -- ... )', 'Run a quotation n times.', vm => { const k = vm.popNum(), q = vm.popQuote(); for (let i = 0; i < k; i++) vm.runQuote(q); }),
  for: word('( [q] n -- ... )', 'Run a quotation n times, pushing the counter 0..n-1 first each time.', vm => { const k = vm.popNum(), q = vm.popQuote(); for (let i = 0; i < k; i++) { vm.push(i); vm.runQuote(q); } }),
  if: word('( flag [then] [else] -- ... )', 'Run one of two quotations.', vm => { const e = vm.popQuote(), t = vm.popQuote(), f = vm.pop(); vm.runQuote(f && f !== '0' ? t : e); }),
  '.': word('( a -- )', 'Print the top item to the log.', vm => { vm.log.push(show(vm.pop())); })
};

function run(src, vocab, opts) {
  const vm = new VM(Object.assign(Object.create(null), CORE, vocab || {}), opts);
  try {
    const prog = compile(tokenize(src));
    vm.exec(prog);
    return { ok: true, vm, stack: vm.stack, log: vm.log, ctx: vm.ctx };
  } catch (e) {
    if (!(e instanceof PostfixError)) { e = new PostfixError(e && e.message || String(e), vm.tok); }
    return { ok: false, vm, error: e, stack: vm.stack, log: vm.log, ctx: vm.ctx };
  }
}

// Quote a symbol for output if it would not read back as itself.
function lit(s, reserved) {
  s = String(s);
  if (s === '') return 'eps';
  if (/[\s"]/.test(s) || s === '[' || s === ']' || s === ':' || s === ';' || s === '(' || s === '\\' ||
      (reserved && reserved[s]) || CORE[s] || s === 'eps' || s === 'ε') return JSON.stringify(s);
  return s;
}

global.Postfix = { run, tokenize, compile, CORE, Quote, PostfixError, show, lit, word, VM };
})(typeof window !== 'undefined' ? window : globalThis);
