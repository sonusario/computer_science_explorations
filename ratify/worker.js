// Runs learner code away from the page, so a mistake that loops forever
// can be stopped (the page terminates this worker after a few seconds).
//
// Messages in:
//   { type: 'check', id, code }                 -> { type: 'check', id, result }
//   { type: 'repl', parts: { name: code }, src } -> { type: 'repl', result, using }
//   { type: 'reset' }                           -> forgets the REPL session
importScripts('core.js', 'exercises.js');

const R = self.Ratify, X = self.RatifyExercises;
let machine = null, machineKey = '';

self.onmessage = e => {
  const m = e.data;
  if (m.type === 'check') {
    self.postMessage({ type: 'check', id: m.id, result: X.check(m.id, m.code) });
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
    self.postMessage({ type: 'repl', using, result: { ok: r.ok, stack: r.stack, error: r.error && r.error.message, steps: r.steps, defined: [...machine.defs.keys()] } });
  }
};
