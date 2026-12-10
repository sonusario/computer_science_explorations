// Page logic for the Ratify exploration: the step list, lesson text, the
// explorer for each step and the "Your turn" exercise panel.
// Depends on core.js (Ratify), exercises.js (RatifyExercises), lessons.js (RatifyLessons).
(() => {
'use strict';
const R = window.Ratify, X = window.RatifyExercises, L = window.RatifyLessons;
const { STEPS, EXAMPLES } = L;

// ---------------------------------------------------------------- helpers
const $ = id => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
};
const store = {
  get(k, d) { try { const v = localStorage.getItem('ratify-' + k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ratify-' + k, v); } catch (e) {} }
};
const isLive = (w, depth) => (w === '@' || w === '$' || w === '->') ? depth === 0 : w === '/@' ? depth < 2 : false;
const SPECIAL = new Set(['@', '/@', '$', '->']);

/** Draw a stack or list of Exprs as chips; lists nest, coloured by depth. */
function exprs(items, depth, opts) {
  opts = opts || {};
  const row = h('span', { class: 'xs' });
  items.forEach((x, i) => row.append(expr(x, depth, opts, i)));
  return row;
}
function expr(x, depth, opts, i) {
  if (Array.isArray(x)) {
    const d = Math.min(depth + 1, 3);
    const box = h('span', { class: 'xl d' + d + (i !== undefined && opts.mark === i ? ' mark' : '') });
    box.append(h('span', { class: 'par', text: '(' }));
    x.forEach(y => box.append(expr(y, depth + 1, {})));
    box.append(h('span', { class: 'par', text: ')' }));
    return box;
  }
  let cls = 'xw';
  if (SPECIAL.has(x)) cls += isLive(x, depth) ? ' sp live' : ' sp inert';
  if (i !== undefined && opts.mark === i) cls += ' mark';
  if (opts.sub && opts.sub.has(i)) cls += ' sub';
  return h('span', { class: cls, text: x });
}
function stackView(stack, empty) {
  return stack.length ? exprs(stack, 0) : h('span', { class: 'dim', text: empty || 'empty' });
}
function textarea(value, rows, onInput) {
  const t = h('textarea', { rows, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', class: 'src' });
  t.value = value;
  if (onInput) t.addEventListener('input', onInput);
  t.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      const s = t.selectionStart;
      t.setRangeText('  ', s, t.selectionEnd, 'end');
      t.dispatchEvent(new Event('input'));
    }
  });
  return t;
}
function onRunKey(t, fn) { t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); fn(); } }); }
function examplePicker(keys, onPick) {
  if (!keys || !keys.length) return null;
  const sel = h('select', { 'aria-label': 'Example' }, h('option', { value: '', text: 'Examples…' }),
    keys.map(k => h('option', { value: k, text: EXAMPLES[k].title })));
  sel.addEventListener('change', () => { if (sel.value) onPick(EXAMPLES[sel.value].src); sel.value = ''; });
  return sel;
}
function section(title, ...kids) { return h('div', { class: 'sec' }, title ? h('div', { class: 'sec-h', text: title }) : null, ...kids); }
const fmt = n => n.toLocaleString();

// ---------------------------------------------------------------- explorers
const EXPLORERS = {};

EXPLORERS.repl = (opt, step) => {
  const m = new R.Machine({ maxSteps: 300000 });
  const first = opt.examples && opt.examples[0];
  const src = textarea(store.get('repl-' + step.id, first ? EXAMPLES[first].src : ''), 7);
  const stackBox = h('div', { class: 'stackbox' }), status = h('div', { class: 'status' }), defsBox = h('div', { class: 'defs' });
  const show = r => {
    stackBox.replaceChildren(stackView(m.stack));
    status.className = 'status ' + (r ? (r.ok ? 'ok' : 'bad') : '');
    status.textContent = r ? (r.ok ? `Ran in ${fmt(r.steps)} steps.` : r.error.message) : 'Write some Ratify and press Run (Ctrl+Enter).';
    defsBox.replaceChildren(...(m.defs.size ? [h('span', { class: 'dim', text: 'Defined: ' })] : []),
      ...[...m.defs.values()].map(d => h('code', { class: 'defname', title: '(' + R.show(d.source) + ')', text: d.name })));
  };
  const run = () => { store.set('repl-' + step.id, src.value); show(m.run(src.value)); };
  onRunKey(src, run);
  show(null);
  return h('div', { class: 'ex repl' },
    h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; }), h('span', { class: 'spacer' }),
      h('button', { class: 'btn', onclick: () => { m.stack = []; show(null); }, text: 'Clear stack' }),
      h('button', { class: 'btn', onclick: () => { m.stack = []; m.defs.clear(); show(null); }, text: 'Forget all' }),
      h('button', { class: 'btn pri', onclick: run, text: 'Run' })),
    src, section('Stack', stackBox), status, defsBox);
};

EXPLORERS.tokens = () => {
  const src = textarea(store.get('tok', '((x y) eq (y x -> T) (-> F)) $\napple apple eq @\na@b x/@y 1+1 \'quoted\''), 4);
  const out = h('div', { class: 'toks' }), info = h('div', { class: 'dim small' });
  const upd = () => {
    store.set('tok', src.value);
    const toks = R.tokenizeSpans(src.value);
    out.replaceChildren(...toks.map(t => h('span', {
      class: 'tok ' + (t.text === '(' || t.text === ')' ? 'paren' : SPECIAL.has(t.text) ? 'special' : 'word'),
      title: `characters ${t.start}–${t.end - 1}`, text: t.text })));
    info.textContent = `${toks.length} tokens: ${toks.filter(t => !SPECIAL.has(t.text) && t.text !== '(' && t.text !== ')').length} words, ` +
      `${toks.filter(t => t.text === '(' || t.text === ')').length} brackets, ${toks.filter(t => SPECIAL.has(t.text)).length} specials. Hover a token for its position.`;
  };
  src.addEventListener('input', upd); upd();
  return h('div', { class: 'ex' }, h('div', { class: 'hint', text: 'Type below; the tokens update as you go.' }), src, section('Tokens', out), info,
    h('div', { class: 'legend' }, h('span', { class: 'tok word', text: 'word' }), h('span', { class: 'tok special', text: 'special' }), h('span', { class: 'tok paren', text: 'bracket' })));
};

EXPLORERS.tree = () => {
  const src = textarea(store.get('tree', 'a (b @ (c /@ (d /@))) @\n((x) f (-> x x)) $'), 4);
  const out = h('div', { class: 'treebox' }), err = h('div', { class: 'status bad' });
  const upd = () => {
    store.set('tree', src.value);
    try { const t = R.read(R.tokenize(src.value)); out.replaceChildren(t.length ? exprs(t, 0) : h('span', { class: 'dim', text: 'nothing yet' })); err.textContent = ''; }
    catch (e) { err.textContent = e.message; }
  };
  src.addEventListener('input', upd); upd();
  return h('div', { class: 'ex' }, src, section('Tree', out), err,
    h('div', { class: 'legend' }, h('span', { class: 'xl d1', text: 'depth 1' }), h('span', { class: 'xl d2', text: 'depth 2' }), h('span', { class: 'xl d3', text: 'depth 3+' }),
      h('span', { class: 'xw sp live', text: '@ live' }), h('span', { class: 'xw sp inert', text: '@ inert' })));
};

EXPLORERS.trace = (opt) => {
  const src = textarea(store.get('trace', EXAMPLES.lazyNot.src), 6);
  let snaps = [], k = 0, result = null;
  const view = h('div', { class: 'trace' }), note = h('div', { class: 'note' }), pos = h('span', { class: 'dim small' });
  const slider = h('input', { type: 'range', min: 0, max: 0, value: 0, 'aria-label': 'Step' });
  const draw = () => {
    const s = snaps[k];
    if (!s) { view.replaceChildren(h('span', { class: 'dim', text: 'Press Trace to run the program one step at a time.' })); note.textContent = ''; pos.textContent = ''; return; }
    slider.max = snaps.length - 1; slider.value = k;
    pos.textContent = `step ${k} of ${snaps.length - 1}`;
    view.replaceChildren(...s.frames.map((f, fi) => {
      const top = fi === s.frames.length - 1;
      return h('div', { class: 'frame' + (top ? ' top' : '') },
        h('div', { class: 'frame-h', text: f.depth === 0 ? 'top level' : `inside a list · depth ${f.depth}` }),
        h('div', { class: 'row' }, h('span', { class: 'lab', text: 'stack' }), stackView(f.stack)),
        h('div', { class: 'row' }, h('span', { class: 'lab', text: 'input' }),
          f.input.length ? exprsDepth(f.input, f.depth, top && !s.done ? 0 : -1) : h('span', { class: 'dim', text: 'done' })));
    }));
    const prev = k > 0 ? snaps[k - 1] : null;
    note.textContent = s.done ? (result && result.ok ? 'Finished.' : '') : prev ? 'Last step: ' + describe(prev) : 'Start: the whole program is the input.';
    if (s.done && result && !result.ok) note.textContent = 'Stopped: ' + result.error.message;
  };
  // the input of a frame at depth d holds items at depth d
  const exprsDepth = (items, d, mark) => { const r = h('span', { class: 'xs' }); items.forEach((x, i) => r.append(expr(x, d, { mark }, i))); return r; };
  const describe = s => {
    if (s.note) return s.note;
    const f = s.frames[s.frames.length - 1], x = f.input[0];
    if (Array.isArray(x)) return 'entered a list (one level deeper)';
    if ((x === '@' || x === '/@') && isLive(x, f.depth) && !f.stack.length) return `${x} with an empty stack does nothing`;
    return SPECIAL.has(x) ? `pushed an inert ${x} (depth ${f.depth})` : `pushed ${x}`;
  };
  const run = () => {
    store.set('trace', src.value);
    const m = new R.Machine({ maxSteps: 20000 });
    result = m.run(src.value, { trace: 4000 });
    snaps = result.trace || [];
    if (!result.ok) snaps.push({ frames: snaps.length ? snaps[snaps.length - 1].frames : [{ depth: 0, stack: [], input: [] }], done: true });
    k = 0; draw();
  };
  const go = d => { if (!snaps.length) return; k = Math.max(0, Math.min(snaps.length - 1, k + d)); draw(); };
  slider.addEventListener('input', () => { k = +slider.value; draw(); });
  onRunKey(src, run);
  const wrap = h('div', { class: 'ex' },
    h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Trace' })),
    src,
    h('div', { class: 'bar' },
      h('button', { class: 'btn sm', title: 'First step', onclick: () => go(-1e9), text: '⏮' }),
      h('button', { class: 'btn sm', title: 'Back (←)', onclick: () => go(-1), text: '◀' }),
      h('button', { class: 'btn sm', title: 'Forward (→)', onclick: () => go(1), text: '▶' }),
      h('button', { class: 'btn sm', title: 'Last step', onclick: () => go(1e9), text: '⏭' }), slider, pos),
    note, view);
  wrap.tabIndex = -1;
  wrap.addEventListener('keydown', e => { if (e.target.tagName === 'TEXTAREA') return; if (e.key === 'ArrowRight') { go(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { go(-1); e.preventDefault(); } });
  run();
  return wrap;
};

const DEF_PRESETS = {
  structure: [['((x y) eq (y x -> T) (-> F))', ''], ['((b) NOT (F -> T) (T -> F))', ''], ['((x) f (-> a -> b))', ''], ['((x y) f (x -> y))', ''], ['(x f (-> y))', ''], ['((x) f (@ -> y))', '']],
  match: [['((x y) eq (y x -> T) (-> F))', 'apple apple'], ['((x y) eq (y x -> T) (-> F))', 'apple pear'], ['((b) NOT (F -> T) (T -> F))', 'maybe'],
    ['((1 2) typical (hello world -> 2 , 1 there) (-> goodbye))', 'hello world'], ['((eat until) eater (until until ->) (-> until eater @))', 'STOP STOP'], ['((x y) f (a b -> yes))', 'a']],
  output: [['((b) NOT (-> F T b @))', 'T'], ['((item lst) prepend (-> (item lst /@)))', 'a (b c)'], ['((x y) swap (-> y x))', '1'],
    ['((1 2) typical (hello world -> 2 , 1 there) (-> goodbye))', 'hello world'], ['((n m) rot (1 m -> 0 ((m /@ /@ raw /@)) rot @))', '1 (q)']]
};

EXPLORERS.def = (opt) => {
  const presets = DEF_PRESETS[opt.focus];
  const dsrc = textarea(store.get('def-' + opt.focus, presets[0][0]), 3);
  const asrc = h('input', { type: 'text', class: 'src', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', placeholder: 'e.g. apple apple' });
  asrc.value = store.get('defargs-' + opt.focus, presets[0][1]);
  const out = h('div', { class: 'defview' });
  const upd = () => {
    store.set('def-' + opt.focus, dsrc.value); store.set('defargs-' + opt.focus, asrc.value);
    out.replaceChildren();
    let d;
    try {
      const t = R.read(R.tokenize(dsrc.value.replace(/\$\s*$/, '')));
      if (t.length !== 1) throw new R.RatifyError(t.length ? 'Write one definition list (it is the single item before $).' : 'Write a definition list.');
      d = R.parseDefinition(t[0]);
    } catch (e) { out.append(h('div', { class: 'status bad', text: e.message })); return; }
    // structure
    out.append(section('Structure', h('div', { class: 'anat' },
      h('div', {}, h('span', { class: 'lab', text: 'parameters' }), h('span', { class: 'd-par', text: d.params.length ? d.params.join(' ') : '(none: takes no inputs)' })),
      h('div', {}, h('span', { class: 'lab', text: 'name' }), h('span', { class: 'd-name', text: d.name })),
      ...d.clauses.map((c, i) => h('div', {}, h('span', { class: 'lab', text: 'clause ' + (i + 1) }),
        h('span', { class: 'd-cond', text: c.matches.length ? R.show(c.matches) : '(always)' }), h('span', { class: 'dim', text: ' → ' }),
        c.outputs.length ? h('span', { class: 'd-out' }, exprs(c.outputs, 0)) : h('span', { class: 'dim', text: 'nothing' }))))));
    let args;
    try { args = R.read(R.tokenize(asrc.value)); } catch (e) { out.append(h('div', { class: 'status bad', text: 'Inputs: ' + e.message })); return; }
    if (opt.focus === 'structure' && !asrc.value.trim()) return;
    const taken = args.slice(Math.max(0, args.length - d.params.length));
    const bindings = R.bind(d.params, taken);
    out.append(section('Inputs → bindings', h('div', { class: 'binds' },
      taken.length < args.length ? h('div', { class: 'dim small', text: `${d.name} takes ${d.params.length}, so only the last ${taken.length} of these are used.` }) : null,
      d.params.length ? d.params.map((p, i) => h('div', {}, h('code', { class: 'd-par', text: p }), ' = ',
        i < taken.length ? (bindings.get(p) === taken[i] ? expr(taken[i], 0, {}) : h('span', { class: 'dim', text: '(overridden by a later input with the same name)' })) : h('span', { class: 'dim', text: 'no input (unbound)' })))
        : h('span', { class: 'dim', text: 'no parameters' }))));
    const hit = R.selectClause(d, taken);
    out.append(section('Matching', h('div', { class: 'matches' }, d.clauses.map((c, ci) => {
      const tried = !hit || ci <= hit.index;
      const row = h('div', { class: 'mrow' + (hit && ci === hit.index ? ' hit' : '') + (tried ? '' : ' untried') }, h('span', { class: 'lab', text: 'clause ' + (ci + 1) }));
      if (!c.matches.length) row.append(h('span', { text: 'no conditions, so it matches' }));
      else c.matches.forEach((w, i) => {
        const want = bindings.has(w) ? bindings.get(w) : w, got = i < taken.length ? taken[i] : '';
        const ok = R.equal(want, got);
        row.append(h('span', { class: 'mtest ' + (ok ? 'ok' : 'no') },
          bindings.has(w) ? h('span', {}, h('code', { class: 'd-par', text: w }), '=') : null, expr(want, 0, {}), ok ? ' = ' : ' ≠ ',
          got === '' ? h('span', { class: 'dim', text: 'missing' }) : expr(got, 0, {})));
      });
      if (!tried) row.append(h('span', { class: 'dim', text: '  (not tried)' }));
      return row;
    }), hit ? null : h('div', { class: 'status bad', text: 'No clause matches, so the call puts back nothing.' }))));
    if (hit) {
      const c = d.clauses[hit.index];
      const filled = R.instantiate(c.outputs, hit.bindings, d.params);
      const subs = new Set(); let j = 0;
      c.outputs.forEach(o => { if (!Array.isArray(o) && hit.bindings.has(o)) subs.add(j); if (Array.isArray(o) || hit.bindings.has(o) || !d.params.includes(o)) j++; });
      out.append(section('Output', h('div', { class: 'binds' },
        h('div', {}, h('span', { class: 'lab', text: 'template' }), c.outputs.length ? exprs(c.outputs, 0) : h('span', { class: 'dim', text: 'nothing' })),
        h('div', {}, h('span', { class: 'lab', text: 'filled' }), filled.length ? exprs(filled, 0, { sub: subs }) : h('span', { class: 'dim', text: 'nothing' })),
        h('p', { class: 'dim small', text: 'The filled output goes back on the front of the input and is read next.' }))));
    }
  };
  dsrc.addEventListener('input', upd); asrc.addEventListener('input', upd);
  const chips = h('div', { class: 'presets' }, presets.map(([d, a]) => h('button', { class: 'btn sm', title: d + (a ? '  on  ' + a : ''),
    onclick: () => { dsrc.value = d; asrc.value = a; upd(); }, text: (R.read(R.tokenize(d))[0] || [])[1] + (a ? ' · ' + a : '') })));
  upd();
  return h('div', { class: 'ex' }, h('div', { class: 'hint', text: 'Try:' }), chips,
    h('label', { class: 'lab2', text: 'Definition (the list before $)' }), dsrc,
    h('label', { class: 'lab2', text: 'Inputs on the stack (last one on top)' }), asrc, out);
};

EXPLORERS.profile = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 9);
  const out = h('div', {});
  const run = () => {
    const m = new R.Machine({ maxSteps: 400000 });
    const r = m.run(src.value, { profile: true });
    if (!r.ok) { out.replaceChildren(h('div', { class: 'status bad', text: r.error.message })); return; }
    const rows = Object.entries(r.profile).sort((a, b) => b[1].calls - a[1].calls);
    const tests = rows.reduce((s, [, p]) => s + p.clauseTests, 0);
    out.replaceChildren(
      h('div', { class: 'kpis' },
        kpi(fmt(r.steps), 'steps (items read)'), kpi(fmt(r.calls), 'calls'), kpi(fmt(tests), 'clauses tried'), kpi(pct(r.inList, r.steps), 'of steps spent re-reading list contents')),
      h('table', { class: 'tbl num' }, h('tr', {}, h('th', { text: 'function' }), h('th', { text: 'calls' }), h('th', { text: 'clauses tried' }), h('th', { text: 'per call' }), h('th', { text: 'items put back' })),
        rows.map(([n, p]) => h('tr', {}, h('td', {}, h('code', { text: n })), h('td', { text: fmt(p.calls) }), h('td', { text: fmt(p.clauseTests) }),
          h('td', { text: (p.clauseTests / p.calls).toFixed(1) }), h('td', { text: fmt(p.outputs) })))),
      h('p', { class: 'dim small', text: 'Every clause tried means building bindings and walking conditions again; every item put back is read again. A compiler can do the input-independent part of that once.' }));
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Profile' })), src, out);
};
const kpi = (v, l) => h('div', { class: 'kpi' }, h('b', { text: v }), h('span', { text: l }));
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '0%';

EXPLORERS.bytecode = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 6);
  let fold = !!opt.fold;
  const foldBtn = h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: fold || null, onchange: e => { fold = e.target.checked; run(); } }), ' fold constant lists');
  const dis = h('pre', { class: 'code dis' }), out = h('div', {});
  const runOnce = f => {
    const code = R.compileCode(R.read(R.tokenize(src.value)), 0, { fold: f });
    const vm = R.runVM(code, { defs: new Map(), fold: f, maxSteps: 400000 });
    return { code, vm };
  };
  const run = () => {
    try {
      const a = runOnce(fold);
      dis.textContent = R.disassemble(a.code).join('\n') || '(empty)';
      let other = null; try { other = runOnce(!fold).vm.stats; } catch (e) {}
      out.replaceChildren(section('Result', h('div', { class: 'stackbox' }, stackView(a.vm.stack))),
        h('div', { class: 'kpis' }, kpi(fmt(a.vm.stats.ops), 'instructions run'), kpi(fmt(a.vm.stats.runtimeCompiles), 'outputs compiled at run time'),
          other ? kpi(fmt(other.ops), (fold ? 'without' : 'with') + ' folding') : null));
    } catch (e) { dis.textContent = ''; out.replaceChildren(h('div', { class: 'status bad', text: e.message })); }
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' },
    h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), foldBtn, h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Compile and run' })),
    src, section('Bytecode for the program (top level)', dis), out);
};

EXPLORERS.codegen = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 9);
  const out = h('div', {});
  const run = () => {
    const m = new R.Machine({ maxSteps: 400000 });
    const r = m.run(src.value);
    const items = [];
    if (!r.ok) items.push(h('div', { class: 'status bad', text: r.error.message }));
    if (!m.defs.size) items.push(h('div', { class: 'dim', text: 'No definitions yet. Each $ definition is compiled to its own function.' }));
    for (const d of m.defs.values()) {
      const g = R.compileDefinition(d);
      items.push(h('details', { class: 'gen', open: true }, h('summary', {}, h('code', { text: d.name }), h('span', { class: 'dim', text: `  ${d.params.length} input(s), ${d.clauses.length} clause(s)` })),
        h('pre', { class: 'code js', text: g.source + (g.consts.length ? '\n// K = ' + JSON.stringify(g.consts) : '') })));
    }
    if (r.ok) {
      const c = R.runWith('compiled', src.value, 400000);
      items.unshift(h('div', { class: 'status ' + (c.ok && R.equal(c.stack, r.stack) ? 'ok' : 'bad'),
        text: c.ok && R.equal(c.stack, r.stack) ? 'Running with the compiled functions gives the same stack as the interpreter.' : 'The compiled run differs from the interpreter!' }));
    }
    out.replaceChildren(...items);
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Compile' })), src, out);
};

EXPLORERS.bench = (opt) => {
  const src = opt.srcEl || textarea(EXAMPLES[opt.examples[0]].src, 9);
  const out = h('div', {});
  const btn = h('button', { class: 'btn pri', text: 'Run the bench' });
  const ENGINES = opt.engines || ['interpreter', 'bytecode', 'compiled', 'optimized'];
  const NAMES = { interpreter: 'interpreter', bytecode: 'bytecode', compiled: 'compiled', optimized: 'optimised', native: 'native (WebAssembly)' };
  const draw = rows => h('table', { class: 'tbl num' },
    h('tr', {}, h('th', { text: 'engine' }), h('th', { text: 'ms / run' }), h('th', { text: 'speed-up' }), h('th', { text: 'steps / size' }), h('th', { text: 'same result' })),
    rows.map(r => h('tr', {}, h('td', { text: NAMES[r.e] }), h('td', { text: r.ms == null ? '' : r.ms.toFixed(r.ms < 1 ? 3 : 1) }),
      h('td', { text: r.ms == null || !rows[0].ms ? '' : (rows[0].ms / r.ms).toFixed(1) + '×' }), h('td', { text: r.work == null ? '' : typeof r.work === 'number' ? fmt(r.work) : r.work }),
      h('td', { class: r.same ? 'okc' : 'badc', text: r.same == null ? '✗ ' + (r.err || '') : r.same ? '✓' : '✗ ' + (r.err || 'differs') }))));
  const run = () => {
    btn.disabled = true;
    out.replaceChildren(h('div', { class: 'dim', text: 'Timing ' + ENGINES.length + ' engines…' }));
    worker.request({ type: 'bench', src: src.value, engines: ENGINES }, 30000).then(msg => {
      const nat = msg.rows.find(r => r.e === 'native');
      out.replaceChildren(draw(msg.rows), h('div', { class: 'dim small', text: 'Each engine runs the program repeatedly for about a quarter of a second, off the page in a worker.' +
        (nat && nat.compileMs != null ? ` Native time includes setting up a fresh instance each run; compiling to WebAssembly took ${nat.compileMs.toFixed(1)} ms once.` : '') }));
    }, err => out.replaceChildren(h('div', { class: 'status bad', text: String(err) }))).then(() => { btn.disabled = false; });
  };
  btn.addEventListener('click', run);
  if (opt.srcEl) return h('div', { class: 'ex' }, h('div', { class: 'bar' }, h('span', { class: 'dim small', text: 'Times the program above with three engines.' }), h('span', { class: 'spacer' }), btn), out);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; }), h('span', { class: 'spacer' }), btn), src, out);
};

// ---------------------------------------------------------------- Part 3: native code
const NV = window.RatifyNative;
const hex2 = b => b.toString(16).padStart(2, '0');
const hex8 = v => (v >>> 0).toString(16).padStart(8, '0');
function compileOrError(src) {
  try { return { c: NV.compileNative(src) }; } catch (e) { return { error: e.message }; }
}

EXPLORERS.wasm = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 6);
  const out = h('div', {});
  const SEC_NOTE = { header: 'magic “\\0asm” and version 1', type: 'function signatures', import: 'functions supplied by the page (fail)',
    function: 'which signature each function has', table: 'slots for functions called indirectly', memory: 'linear memory size, in 64 KiB pages',
    global: 'sp, fp, hp, fuel', export: 'names the page can use', element: 'what goes in the table slots', code: 'the instructions', data: 'constant lists, copied into memory at start' };
  const run = () => {
    const { c, error } = compileOrError(src.value);
    if (error) { out.replaceChildren(h('div', { class: 'status bad', text: error })); return; }
    const secs = [{ name: 'header', size: 8 }, ...c.sections];
    const dump = NV.hexDump(c.bytes, c.sections);
    out.replaceChildren(
      h('div', { class: 'kpis' }, kpi(fmt(c.bytes.length), 'bytes in the module'), kpi(String(c.stats.functions), 'compiled functions'), kpi(String(c.symbols.length), 'distinct words')),
      h('table', { class: 'tbl num secs' }, h('tr', {}, h('th', { text: 'section' }), h('th', { text: 'bytes' }), h('th', { text: 'holds' })),
        secs.map(sc => h('tr', {}, h('td', {}, h('span', { class: 'sw s-' + sc.name }), sc.name), h('td', { text: fmt(sc.size) }), h('td', { class: 'left', text: SEC_NOTE[sc.name] || '' })))),
      section('The module, byte by byte', h('pre', { class: 'code hex' }, dump.slice(0, 160).map(l => h('div', {},
        h('span', { class: 'dim', text: l.offset.toString(16).padStart(5, '0') + '  ' }),
        ...l.bytes.map(x => h('span', { class: 's-' + x.sec, title: x.sec, text: hex2(x.b) + ' ' })))),
        dump.length > 160 ? h('div', { class: 'dim', text: `… ${fmt(c.bytes.length - 160 * 16)} more bytes` }) : null)));
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Compile' })), src, out);
};

EXPLORERS.memory = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 6);
  const out = h('div', {});
  const run = () => {
    out.replaceChildren(h('div', { class: 'dim', text: 'Running…' }));
    worker.request({ type: 'native', src: src.value }, 8000).then(({ result: r }) => {
      if (r.compileError) { out.replaceChildren(h('div', { class: 'status bad', text: r.compileError })); return; }
      if (!r.ok) { out.replaceChildren(h('div', { class: 'status bad', text: r.error })); return; }
      const L = r.layout, sym = v => r.symbols[v >>> 1];
      const heap = r.raw.heap, H = L.HEAP;
      const at = a => (a >= H && (a - H) / 4 < heap.length) ? heap[(a - H) / 4] : null;
      const meaning = v => (v & 1) ? `word “${sym(v)}”` : `list at ${v}` + (v >= H ? '' : v >= L.DATA ? ' (data)' : '');
      const blocks = [];
      for (let a = H; a < Math.min(r.hp, H + 4 * heap.length) && blocks.length < 40; ) {
        const n = at(a); if (n == null) break;
        const items = []; for (let i = 1; i <= n; i++) items.push(at(a + 4 * i));
        blocks.push(h('tr', {}, h('td', { text: String(a) }), h('td', { text: String(n) }),
          h('td', { class: 'left mono', text: items.slice(0, 8).map(v => v == null ? '?' : (v & 1) ? sym(v) : '@' + v).join(' ') + (n > 8 ? ' …' : '') })));
        a += 4 * (n + 1);
      }
      out.replaceChildren(
        section('Stack, decoded', h('div', { class: 'stackbox' }, stackView(r.stack))),
        section(`Stack in memory (from address ${L.STACK})`, h('table', { class: 'tbl mem' },
          h('tr', {}, h('th', { text: 'address' }), h('th', { text: 'i32 (hex)' }), h('th', { text: 'low bit' }), h('th', { text: 'means' })),
          r.raw.stackWords.slice(0, 24).map((v, i) => h('tr', {}, h('td', { text: String(L.STACK + 4 * i) }), h('td', { class: 'mono', text: hex8(v) }),
            h('td', { text: String(v & 1) }), h('td', { class: 'left', text: meaning(v) }))))),
        section(`Heap blocks (from address ${H}; ${fmt(r.heapBytes)} bytes used, never freed)`, blocks.length ? h('table', { class: 'tbl mem' },
          h('tr', {}, h('th', { text: 'address' }), h('th', { text: 'length' }), h('th', { text: 'items (@n = list at n)' })), blocks) : h('div', { class: 'dim', text: 'No lists were built at run time.' })),
        h('div', { class: 'dim small', text: `Memory map: dispatch table at ${L.DISPATCH}, value stack ${L.STACK}–${L.STACK_END}, constant lists ${L.DATA}–${L.DATA_END}, heap from ${H}.` }));
    }, err => out.replaceChildren(h('div', { class: 'status bad', text: String(err) })));
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Compile and run' })), src, out);
};

EXPLORERS.wat = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 7);
  const out = h('div', {});
  const run = () => {
    const { c, error } = compileOrError(src.value);
    if (error) { out.replaceChildren(h('div', { class: 'status bad', text: error })); return; }
    const mine = c.functions.filter(f => !f.runtime && !/^\$get_/.test(f.name)), rt = c.functions.filter(f => f.runtime);
    out.replaceChildren(
      h('div', { class: 'dim small', text: `${mine.length} functions compiled from this program, plus ${rt.length} runtime functions every program includes. Shown as WebAssembly text; the module holds the same thing as bytes.` }),
      ...mine.map((f, i) => h('details', { class: 'gen', open: i < 3 || null }, h('summary', {}, h('code', { text: f.name }), h('span', { class: 'dim', text: `  ${f.size} bytes  ` + (f.note ? '· ' + clipText(f.note, 60) : '') })),
        h('pre', { class: 'code js', text: f.wat }))),
      h('details', { class: 'gen' }, h('summary', {}, h('b', { text: 'Runtime' }), h('span', { class: 'dim', text: ` · ${rt.length} functions` })),
        ...rt.map(f => h('details', { class: 'gen sub' }, h('summary', {}, h('code', { text: f.name }), h('span', { class: 'dim', text: '  ' + f.note })), h('pre', { class: 'code js', text: f.wat })))));
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Compile' })), src, out);
};
const clipText = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;

EXPLORERS.native = (opt) => {
  const src = textarea(EXAMPLES[opt.examples[0]].src, 9);
  const out = h('div', {});
  const run = () => {
    out.replaceChildren(h('div', { class: 'dim', text: 'Compiling and running…' }));
    worker.request({ type: 'native', src: src.value }, 8000).then(({ result: r }) => {
      if (r.compileError) { out.replaceChildren(h('div', { class: 'status bad', text: 'Not compiled: ' + r.compileError })); return; }
      out.replaceChildren(
        section('Native result', h('div', { class: 'stackbox' }, r.ok ? stackView(r.stack) : h('span', { class: 'bad', text: r.error }))),
        h('div', { class: 'status ' + (r.same ? 'ok' : (r.ok || r.interp.ok) ? 'bad' : '') }, r.same ? 'Same stack as the interpreter.' :
          !r.ok && !r.interp.ok ? 'Both the interpreter and the native code stopped with an error.' : 'Differs from the interpreter: ' + (r.interp.ok ? R.show(r.interp.stack) : r.interp.error)),
        h('div', { class: 'kpis' }, kpi(fmt(r.size), 'bytes of WebAssembly'), kpi(r.codegenMs.toFixed(1) + ' ms', 'our compiler'), kpi(r.engineMs.toFixed(1) + ' ms', "the engine's compiler"),
          kpi(r.runMs.toFixed(2) + ' ms', 'running'), kpi(fmt(r.heapBytes), 'heap bytes used')));
    }, err => out.replaceChildren(h('div', { class: 'status bad', text: String(err) })));
  };
  onRunKey(src, run);
  setTimeout(run);
  return h('div', { class: 'ex' }, h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; run(); }), h('span', { class: 'spacer' }), h('button', { class: 'btn pri', onclick: run, text: 'Compile and run' })), src, out,
    opt.bench ? h('div', { class: 'sec' }, h('div', { class: 'sec-h', text: 'Bench' }), EXPLORERS.bench({ examples: opt.examples, srcEl: src, engines: ['interpreter', 'optimized', 'native'] })) : null);
};

// The learner's own interpreter, run in a worker.
const PARTS = ['tokenize', 'read', 'evaluate', 'parseDefinition', 'selectClause', 'instantiate'];
EXPLORERS.yours = (opt, step) => {
  const src = textarea(store.get('yours', EXAMPLES[opt.examples[0]].src), 7);
  const parts = h('div', { class: 'parts' });
  const stackBox = h('div', { class: 'stackbox' }), status = h('div', { class: 'status' });
  const mine = () => { const o = {}; for (const p of PARTS) if (store.get('pass-' + p) === '1') o[p] = store.get('code-' + p, ''); return o; };
  const drawParts = using => parts.replaceChildren(...PARTS.map(p => {
    const yours = using ? using[p] === 'yours' : store.get('pass-' + p) === '1';
    return h('span', { class: 'part ' + (yours ? 'yours' : 'ref'), title: yours ? 'your code' : 'reference (pass the tests in its step to use yours)' }, yours ? '✓ ' : '', p);
  }));
  const run = () => {
    store.set('yours', src.value);
    status.className = 'status'; status.textContent = 'Running…';
    worker.request({ type: 'repl', parts: mine(), src: src.value }, 4000).then(msg => {
      const r = msg.result;
      drawParts(msg.using);
      stackBox.replaceChildren(stackView(r.stack));
      status.className = 'status ' + (r.ok ? 'ok' : 'bad');
      status.textContent = r.ok ? `Ran in ${fmt(r.steps)} steps.` + (r.defined.length ? ' Defined: ' + r.defined.join(', ') : '') : r.error;
    }, err => { status.className = 'status bad'; status.textContent = err + ' The session was reset.'; });
  };
  onRunKey(src, run);
  drawParts(null);
  return h('div', { class: 'ex' }, section('Running on', parts),
    h('div', { class: 'bar' }, examplePicker(opt.examples, s => { src.value = s; }), h('span', { class: 'spacer' }),
      h('button', { class: 'btn', onclick: () => { worker.post({ type: 'reset' }); stackBox.replaceChildren(stackView([])); status.textContent = 'Session reset.'; }, text: 'Reset session' }),
      h('button', { class: 'btn pri', onclick: run, text: 'Run' })),
    src, section('Stack', stackBox), status);
};

// ---------------------------------------------------------------- worker
const worker = {
  w: null, pending: null, seq: 0,
  start() {
    this.w = new Worker('worker.js');
    this.w.onmessage = e => {
      const p = this.pending;
      if (!p || e.data.rid !== p.rid) return;          // an answer to a request that was replaced
      this.pending = null; clearTimeout(p.timer); p.resolve(e.data);
    };
    this.w.onerror = e => { const p = this.pending; this.pending = null; if (p) { clearTimeout(p.timer); p.reject('Error: ' + (e.message || 'worker failed')); } e.preventDefault(); };
  },
  post(msg) { if (!this.w) this.start(); this.w.postMessage(msg); },
  request(msg, ms) {
    if (!this.w) this.start();
    if (this.pending) { this.pending.reject('Interrupted.'); clearTimeout(this.pending.timer); this.pending = null; }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null; this.w.terminate(); this.w = null;
        reject(`Stopped after ${ms / 1000} seconds (an endless loop?).`);
      }, ms);
      const rid = ++this.seq;
      this.pending = { resolve, reject, timer, rid };
      this.w.postMessage(Object.assign({ rid }, msg));
    });
  }
};

// ---------------------------------------------------------------- exercise panel
function exercisePanel(id, onPass) {
  const ex = X.EX[id];
  const code = textarea(store.get('code-' + id, ex.starter), 18, () => store.set('code-' + id, code.value));
  code.classList.add('codeedit');
  const results = h('div', { class: 'results' }), badge = h('span', { class: 'badge' });
  const sol = h('div', { class: 'solution', hidden: true },
    h('div', { class: 'bar' }, h('span', { class: 'dim', text: 'One way to write it' }), h('span', { class: 'spacer' }),
      h('button', { class: 'btn sm', onclick: () => { code.value = ex.solution; store.set('code-' + id, code.value); check(); }, text: 'Use this' })),
    h('pre', { class: 'code js', text: ex.solution }));
  const solBtn = h('button', { class: 'btn', onclick: () => { sol.hidden = !sol.hidden; solBtn.textContent = sol.hidden ? 'Show a solution' : 'Hide the solution'; }, text: 'Show a solution' });
  const setBadge = () => {
    const p = store.get('pass-' + id) === '1';
    badge.className = 'badge' + (p ? ' ok' : '');
    badge.textContent = p ? '✓ passing' : 'not passing yet';
  };
  const check = () => {
    results.replaceChildren(h('div', { class: 'dim', text: 'Running tests…' }));
    worker.request({ type: 'check', id, code: code.value }, 3000).then(msg => {
      const r = msg.result;
      if (r.compileError) { results.replaceChildren(h('div', { class: 'status bad', text: r.compileError })); store.set('pass-' + id, '0'); setBadge(); onPass(); return; }
      const n = r.results.filter(t => t.pass).length, all = n === r.results.length;
      store.set('pass-' + id, all ? '1' : '0'); setBadge(); onPass();
      results.replaceChildren(
        h('div', { class: 'status ' + (all ? 'ok' : 'bad'), text: all ? `All ${n} tests pass.` + (id in PART_SET ? ' Your version now runs in step 7, “Your interpreter”.' : '') : `${n} of ${r.results.length} tests pass.` }),
        h('ul', { class: 'tests' }, r.results.map(t => h('li', { class: t.pass ? 'pass' : 'fail' },
          h('span', { class: 'mark', text: t.pass ? '✓' : '✗' }), h('code', { text: t.label }),
          t.pass ? null : h('div', { class: 'diff' }, h('div', {}, h('span', { class: 'lab', text: 'expected' }), h('code', { text: t.want })),
            h('div', {}, h('span', { class: 'lab', text: 'got' }), h('code', { text: t.got })))))));
    }, err => { results.replaceChildren(h('div', { class: 'status bad', text: String(err) })); });
  };
  onRunKey(code, check);
  setBadge();
  return h('div', { class: 'ex exercise' },
    h('div', { class: 'bar' }, h('code', { class: 'sig', text: ex.sig }), h('span', { class: 'spacer' }), badge),
    h('div', { class: 'hint', text: 'Fill in the function, then run the tests (Ctrl+Enter). The tests compare your answers with the reference implementation.' }),
    code,
    h('div', { class: 'bar' }, h('button', { class: 'btn pri', onclick: check, text: 'Run tests' }), solBtn, h('span', { class: 'spacer' }),
      h('button', { class: 'btn', onclick: () => { if (code.value === ex.starter || confirmReset()) { code.value = ex.starter; store.set('code-' + id, code.value); results.replaceChildren(); } }, text: 'Start over' })),
    sol, results);
}
const PART_SET = Object.fromEntries(PARTS.map(p => [p, 1]));
let resetArmed = 0;
function confirmReset() {
  // A second click within 3 s confirms, instead of a blocking dialog.
  const now = Date.now();
  if (now - resetArmed < 3000) { resetArmed = 0; return true; }
  resetArmed = now;
  toast('Click “Start over” again to replace your code with the starter.');
  return false;
}
function toast(t) {
  const el = h('div', { class: 'toast', text: t });
  document.body.append(el); setTimeout(() => el.remove(), 3000);
}

// ---------------------------------------------------------------- page
const nav = $('steps'), lesson = $('lesson'), exploreBox = $('explore'), exBox = $('exercise'), tabs = $('workTabs');
const navToggle = $('stepsToggle');
let current = 0, tab = 'explore';

const PART_NAMES = { Interpreter: 'Part 1 · Interpreter', Compiler: 'Part 2 · Compiler', Native: 'Part 3 · Native code' };
function passed(s) { return s.exercise && store.get('pass-' + s.exercise) === '1'; }
function drawNav() {
  const groups = [];
  let last = null;
  STEPS.forEach((s, i) => {
    if (s.part !== last) { groups.push(h('div', { class: 'part-h', text: PART_NAMES[s.part] || s.part })); last = s.part; }
    groups.push(h('a', { href: '#' + s.id, class: 'step' + (i === current ? ' on' : ''), 'aria-current': i === current ? 'step' : null },
      h('span', { class: 'n', text: String(i) }), h('span', { class: 't', text: s.title }),
      s.exercise ? h('span', { class: 'chk' + (passed(s) ? ' ok' : ''), title: passed(s) ? 'exercise passed' : 'has an exercise', text: passed(s) ? '✓' : '○' }) : null));
  });
  nav.replaceChildren(...groups);
  navToggle.textContent = `Step ${current} of ${STEPS.length - 1}: ${STEPS[current].title} ▾`;
}

function show(i, focusTop) {
  current = Math.max(0, Math.min(STEPS.length - 1, i));
  const s = STEPS[current];
  document.title = `${s.title} · Ratify · CS Explorations`;
  lesson.replaceChildren(
    h('div', { class: 'kicker', text: PART_NAMES[s.part] ? `${PART_NAMES[s.part]} · step ${current}` : `Step ${current}` }),
    h('h1', { text: s.title }),
    h('div', { class: 'body', html: s.body }),
    h('div', { class: 'pager' },
      current > 0 ? h('a', { class: 'btn', href: '#' + STEPS[current - 1].id, text: '← ' + STEPS[current - 1].title }) : h('span'),
      current < STEPS.length - 1 ? h('a', { class: 'btn pri', href: '#' + STEPS[current + 1].id, text: STEPS[current + 1].title + ' →' }) : h('span')));
  exploreBox.replaceChildren(s.explore ? EXPLORERS[s.explore.kind](s.explore, s) : h('div'));
  exBox.replaceChildren(s.exercise ? exercisePanel(s.exercise, drawNav) : h('div'));
  tabs.hidden = !s.exercise;
  setTab(s.exercise && tab === 'ex' ? 'ex' : 'explore');
  drawNav();
  nav.classList.remove('open');
  store.set('step', s.id);
  if (focusTop) { window.scrollTo(0, 0); lesson.scrollTop = 0; }
}
function setTab(t) {
  tab = t;
  exploreBox.hidden = t !== 'explore';
  exBox.hidden = t !== 'ex';
  tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
}
tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
navToggle.addEventListener('click', () => nav.classList.toggle('open'));

function fromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  const i = STEPS.findIndex(s => s.id === id);
  return i >= 0 ? i : -1;
}
window.addEventListener('hashchange', () => { const i = fromHash(); if (i >= 0 && i !== current) show(i, true); });
const start = fromHash();
show(start >= 0 ? start : Math.max(0, STEPS.findIndex(s => s.id === store.get('step', 'meet'))), false);
})();
