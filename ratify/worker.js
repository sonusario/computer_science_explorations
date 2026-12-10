// Runs learner code away from the page, so a mistake that loops forever
// can be stopped (the page terminates this worker after a few seconds).
//
// Messages in:
//   { type: 'check', id, code }                 -> { type: 'check', id, result }
//   { type: 'repl', parts: { name: code }, src } -> { type: 'repl', result, using }
//   { type: 'reset' }                           -> forgets the REPL session
//   { type: 'native', src }                     -> compile to WebAssembly and run it (plus the interpreter, to compare)
//   { type: 'bench', src, engines }             -> time each engine on the program
importScripts('core.js', 'native.js', 'exercises.js');

const R = self.Ratify, X = self.RatifyExercises, N = self.RatifyNative;
let machine = null, machineKey = '';

self.onmessage = e => {
  const m = e.data;
  handle(m, msg => self.postMessage(Object.assign(msg, { rid: m.rid })));   // answers carry the request id
};
function handle(m, reply) {
  if (m.type === 'check') {
    reply({ type: 'check', id: m.id, result: X.check(m.id, m.code) });
  } else if (m.type === 'native') {
    reply({ type: 'native', result: native(m.src) });
  } else if (m.type === 'bench') {
    reply({ type: 'bench', rows: bench(m.src, m.engines) });
  } else if (m.type === 'reset') {
    machine = null;
  } else if (m.type === 'repl') {
    const parts = {}, using = {};
    for (const [name, code] of Object.entries(m.parts || {})) {
      try { const f = X.load(X.EX[name], code); if (f) { parts[name] = f; using[name] = 'yours'; } }
      catch (err) { using[name] = 'reference (yours did not load: ' + err.message + ')'; }
    }
    // The interpreter only knows tokenize/read/evaluate/parseDefinition/selectClause/instantiate.
    const key = Object.keys(parts).sort().join(',') + '|' + Object.values(m.parts || {}).join('\u0000');
    if (!machine || key !== machineKey) { machine = new R.Machine({ parts, maxSteps: 200000 }); machineKey = key; }
    const r = machine.run(m.src);
    reply({ type: 'repl', using, result: { ok: r.ok, stack: r.stack, error: r.error && r.error.message, steps: r.steps, defined: [...machine.defs.keys()] } });
  }
}

function native(src) {
  const interp = R.runWith('interpreter', src, 400000);
  let c;
  const t0 = performance.now();
  try { c = N.compileNative(src); } catch (e) { return { compileError: e.message, interp: plain(interp) }; }
  const codegenMs = performance.now() - t0;
  const t1 = performance.now();
  const module = new WebAssembly.Module(c.bytes);
  const engineMs = performance.now() - t1;
  const r = N.runNative(c, { module, fuel: 400000, keepMemory: true });
  return {
    ok: r.ok, error: r.error && r.error.message, stack: r.stack, raw: r.raw, sp: r.sp, hp: r.hp, heapBytes: r.heapBytes,
    layout: c.layout, symbols: c.symbols, size: c.bytes.length, codegenMs, engineMs, instantiateMs: r.instantiateMs, runMs: r.runMs,
    interp: plain(interp), same: r.ok && interp.ok && R.equal(r.stack, interp.stack)
  };
}
const plain = r => ({ ok: r.ok, stack: r.stack, error: r.error && r.error.message, ms: r.ms });

function bench(src, engines) {
  const rows = [];
  let base = null;
  for (const e of engines) {
    const row = { e };
    let t = 0, n = 0, last;
    if (e === 'native') {
      let c, module;
      const t0 = performance.now();
      try { c = N.compileNative(src); module = new WebAssembly.Module(c.bytes); }
      catch (err) { row.err = err.message; rows.push(row); continue; }
      row.compileMs = performance.now() - t0;
      row.work = c.bytes.length.toLocaleString('en-US') + ' bytes';
      while ((t < 250 && n < 2000) || n < 2) {
        const r = N.runNative(c, { module, fuel: 400000 });
        t += r.instantiateMs + r.runMs; n++;
        last = { ok: r.ok, stack: r.stack, error: r.error };
        if (!r.ok) break;
      }
    } else {
      while ((t < 250 && n < 500) || n < 2) { last = R.runWith(e, src, 400000); t += last.ms; n++; if (!last.ok) break; }
      row.work = last.work;
    }
    if (!base) base = last;
    row.ms = t / n;
    row.same = last.ok && base.ok && R.equal(last.stack, base.stack);
    if (!last.ok) row.err = last.error.message;
    rows.push(row);
  }
  return rows;
}
