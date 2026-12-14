// User interface for the time and space complexity exploration: guided
// steps, the block editor (drag and drop), the postfix script, and the
// results (verdicts, chart, table, single runs), all kept in sync.
// See docs/complexity.md.
(function () {
'use strict';
const C = Complexity, LS = ComplexityLessons;
const $ = id => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const KEY = 'computer_science_explorations-complexity';

// ------------------------------------------------------------------ helpers
function setAttrs(e, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
}
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  setAttrs(e, attrs);
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}
function S(tag, attrs, ...kids) {
  const e = document.createElementNS(SVGNS, tag);
  setAttrs(e, attrs);
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const rc = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const num = x => Number.isFinite(x) ? Math.round(x).toLocaleString('en-US') : String(x);
const theta = c => c.id === '?' ? '?' : c.id === 'other' ? c.label : 'Θ(' + c.label + ')';
const BLUE = '#7cc4ff', ORANGE = '#ffb86b';

// ------------------------------------------------------------------ state
const st = {
  step: null,
  ws: null,        // { script, kind, tab, chart, log, runN }
  prog: { done: {}, answers: {}, hints: {}, shown: {}, witness: {} },
  saved: {},
  blocks: null,    // the script as blocks, or null if it is not block-shaped
  m: null, mb: null, // measurements of the workspace program and the comparison
  scriptDirty: false
};
function loadAll() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) { Object.assign(st.prog, s.prog || {}); st.saved = s.saved || {}; return s.step; }
  } catch (e) { /* ignore */ }
  return null;
}
const saveAll = debounce(() => {
  try {
    st.saved[st.step.id] = st.ws;
    localStorage.setItem(KEY, JSON.stringify({ step: st.step.id, prog: st.prog, saved: st.saved }));
  } catch (e) { /* ignore */ }
}, 300);

function openStep(id, fresh) {
  const s = LS.STEPS.find(x => x.id === id) || LS.STEPS[0];
  st.step = s;
  const def = { script: s.setup, kind: s.kind || 'random', tab: s.tab || 'blocks', chart: s.chart || 'time', log: s.id === 'const', runN: 10 };
  st.ws = Object.assign(def, (!fresh && st.saved[s.id]) || {});
  if (s.lockKind) st.ws.kind = s.kind;
  st.blocks = C.scriptToBlocks(st.ws.script);
  if (!st.blocks && st.ws.tab === 'blocks') st.ws.tab = 'script';
  st.scriptDirty = false;
  renderNav();
  setTab(st.ws.tab, true);
  $('script').value = st.ws.script;
  $('scriptMsg').textContent = '';
  renderExamples();
  renderKind();
  remeasure();
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------------ measuring
let mbCache = {};
function remeasure() {
  const s = st.step;
  st.m = C.measure(st.ws.script, { kind: st.ws.kind });
  if (s.compare) {
    const k = s.id + '|' + st.ws.kind;
    st.mb = mbCache[k] || (mbCache[k] = C.measure(s.compare.script, { kind: st.ws.kind }));
  } else st.mb = null;
  checkGoals();
  renderAll();
}
const verdict = m => m && m.ok ? { time: C.classify(m.points, 'time'), space: C.classify(m.points, 'space') } : null;

// ------------------------------------------------------------------ goals
const gkey = g => st.step.id + '.' + g.id;
const isDone = (g, s) => !!st.prog.done[(s || st.step).id + '.' + g.id];
const stepDone = s => s.goals.length > 0 && s.goals.every(g => isDone(g, s));
function expectFails(g) {
  if (!g.expect) return null;
  const p = C.prepare(st.ws.script);
  if (!p.ok) return { n: 1, got: 'an error' };
  for (let n = 1; n <= 64; n++) {
    const r = C.runOnce(p.prog, n, { kind: st.ws.kind });
    const got = r.ok ? r.stack[r.stack.length - 1] : undefined;
    if (!r.ok || got !== g.expect(n)) return { n, got: r.ok ? (got === undefined ? 'an empty stack' : got) : 'an error', want: g.expect(n) };
  }
  return null;
}
function buildState(g) {
  const v = verdict(st.m);
  if (!v) return { ok: false, v: null };
  const okT = !g.time || v.time.id === g.time, okS = !g.space || v.space.id === g.space;
  const shapeOk = !g.shape || g.shape(st.blocks, st.ws.script);
  const exp = okT && okS && shapeOk ? expectFails(g) : null;
  return { ok: okT && okS && shapeOk && !exp, v, okT, okS, shapeOk, exp };
}
let flashed = null;
function checkGoals() {
  let changed = false;
  const v = verdict(st.m);
  for (const g of st.step.goals) {
    if (isDone(g)) continue;
    let ok = false;
    if (g.type === 'build') ok = buildState(g).ok;
    else if (g.type === 'find') ok = !!v && !!g.test({ kind: st.ws.kind, time: v.time.id, space: v.space.id });
    if (ok) { st.prog.done[gkey(g)] = true; changed = true; flashed = gkey(g); setTimeout(() => { flashed = null; }, 1600); }
  }
  if (changed) { saveAll(); renderNav(); }
}

// ------------------------------------------------------------------ nav + step card
function renderNav() {
  let i = 0;
  rc($('stepsNav'), LS.GROUPS.map(([gid, label]) => h('div', { class: 'nav-group' },
    h('span', { class: 'nav-label', text: label }),
    LS.STEPS.filter(s => s.group === gid).map(s => {
      i++;
      return h('button', {
        class: 'sbtn' + (st.step && st.step.id === s.id ? ' on' : '') + (stepDone(s) ? ' done' : ''),
        title: s.title, onclick: () => openStep(s.id)
      }, h('span', { class: 'snum', text: stepDone(s) ? '✓' : String(i) }), s.short);
    }))));
  const on = $('stepsNav').querySelector('.sbtn.on');
  if (on) { const n = $('stepsNav'); n.scrollTop = Math.max(0, on.offsetTop - n.offsetTop - n.clientHeight / 3); }
}
function renderStep() {
  const s = st.step;
  const all = stepDone(s);
  const idx = LS.STEPS.indexOf(s), next = LS.STEPS[idx + 1];
  const group = LS.GROUPS.find(g => g[0] === s.group)[1];
  rc($('stepCard'),
    h('h2', {}, h('span', { class: 'track', text: group }), s.title),
    s.text.map(p => h('p', { html: p })),
    s.goals.length ? h('ol', { class: 'goals' }, s.goals.map(renderGoal)) : null,
    all && s.outro ? h('p', { class: 'outro', html: s.outro }) : null,
    h('div', { class: 'step-foot' },
      h('button', { class: 'btn sm ghost', text: 'Reset step', title: 'Put this step\'s program back as it started', onclick: () => { delete st.saved[s.id]; openStep(s.id, true); saveAll(); } }),
      h('span', { class: 'spacer' }),
      next ? h('button', { class: 'btn' + (all ? ' pri' : ''), text: 'Next: ' + next.short + ' →', onclick: () => openStep(next.id) }) : null));
}
function renderGoal(g) {
  const key = gkey(g), done = isDone(g);
  const cls = 'goal' + (done ? ' done' : '') + (flashed === key ? ' flash' : '');
  const mark = h('span', { class: 'gmark', text: done ? '✓' : '○' });
  if (g.type === 'quiz') {
    const ans = st.prog.answers[key];
    return h('li', { class: cls + ' quiz' }, mark, h('div', { class: 'gbody' },
      h('div', { class: 'q', text: g.q }),
      h('div', { class: 'opts' }, g.options.map((o, i) => h('button', {
        class: 'opt' + (ans === i ? (o.ok ? ' right' : ' wrong') : ''), text: o.t,
        onclick: () => {
          st.prog.answers[key] = i;
          if (o.ok) st.prog.done[key] = true;
          saveAll(); renderNav(); renderAll();
        }
      }))),
      ans != null ? h('div', { class: 'why' + (g.options[ans].ok ? ' ok' : ''), html: g.options[ans].why }) : null));
  }
  if (g.type === 'witness') return renderWitness(g, cls, mark, done);
  const line = [h('span', { class: 'glabel', text: g.label })];
  if (g.hint && !done) line.push(h('button', { class: 'link', text: st.prog.hints[key] ? 'hide hint' : 'hint', onclick: () => { st.prog.hints[key] = !st.prog.hints[key]; saveAll(); renderStep(); } }));
  let now = null;
  if (g.type === 'build' && !done) {
    const b = buildState(g);
    if (b.v) {
      const parts = [];
      if (g.time) parts.push(h('span', { class: b.okT ? 'ok' : '' }, 'time ', theta(b.v.time)));
      if (g.space) parts.push(h('span', { class: b.okS ? 'ok' : '' }, 'memory ', theta(b.v.space)));
      now = h('div', { class: 'now small' }, 'Now: ', parts.reduce((a, p, i) => i ? a.concat(' · ', p) : [p], []),
        b.okT && b.okS && !b.shapeOk ? h('span', {}, ' · the growth is right, but not built the way this goal asks') : null,
        b.exp ? h('span', { class: 'bad' }, ` · but at n = ${b.exp.n} it leaves ${typeof b.exp.got === 'string' ? b.exp.got : num(b.exp.got)}, not ${num(b.exp.want)}`) : null);
    } else if (st.m && !st.m.ok) now = h('div', { class: 'now small bad', text: 'Now: the program stops with an error' });
  }
  return h('li', { class: cls }, mark, h('div', { class: 'gbody' }, h('div', { class: 'gline' }, line), now,
    g.hint && st.prog.hints[key] && !done ? h('div', { class: 'hint', html: g.hint }) : null));
}
function renderWitness(g, cls, mark, done) {
  const key = gkey(g);
  const w = st.prog.witness[key] = st.prog.witness[key] || { c: '', n0: '' };
  const cIn = h('input', { type: 'number', min: '0', step: 'any', value: w.c, class: 'wnum', 'aria-label': 'c', oninput: e => { w.c = e.target.value; saveAll(); } });
  const nIn = h('input', { type: 'number', min: '1', step: '1', value: w.n0, class: 'wnum', 'aria-label': 'n0', oninput: e => { w.n0 = e.target.value; saveAll(); } });
  const msg = h('div', { class: 'why' + (done ? ' ok' : ''), html: w.msg || '' });
  const check = () => {
    const c = Number(w.c), n0 = Number(w.n0);
    if (!(c > 0) || !Number.isInteger(n0) || n0 < 1) { w.msg = 'Pick a positive c and a whole n₀ ≥ 1.'; }
    else {
      let bad = null;
      for (let n = n0; n <= 100000; n++) if (g.f(n) > c * g.g(n) + 1e-9) { bad = n; break; }
      if (bad != null) w.msg = `Not yet: at n = ${num(bad)}, ${g.fText} = ${num(g.f(bad))} but c · ${g.gText} = ${num(c * g.g(bad))}.`;
      else { w.msg = `Yes: ${g.fText} ≤ ${c} · ${g.gText} for every n ≥ ${n0} (checked up to 100,000, and the gap only grows). Many other pairs work too: a bigger c needs a smaller n₀.`; st.prog.done[key] = true; }
    }
    saveAll(); renderNav(); renderStep();
  };
  return h('li', { class: cls }, mark, h('div', { class: 'gbody' },
    h('div', { class: 'glabel', text: g.label }),
    h('div', { class: 'wrow' }, h('span', { class: 'mono', text: g.fText + ' ≤ ' }), h('label', {}, 'c = ', cIn), h('span', { class: 'mono', text: ' · ' + g.gText }), h('label', {}, ' for n ≥ ', nIn),
      h('button', { class: 'btn sm', text: 'Check', onclick: check })),
    msg));
}

// ------------------------------------------------------------------ blocks
const PALETTE = [
  { label: 'work', make: () => ({ t: 'work' }), title: 'One step of work (tick)' },
  { label: 'repeat', make: () => ({ t: 'loop', mode: 'times', count: 'n', body: [] }), title: 'Run the blocks inside a number of times' },
  { label: 'for i', make: () => ({ t: 'loop', mode: 'for', count: 'n', body: [] }), title: 'Run the blocks inside for i = 0, 1, … count−1' },
  { label: 'halving', make: () => ({ t: 'loop', mode: 'halving', count: 'n', body: [] }), title: 'Run the blocks inside for i = count, count/2, … 1' },
  { label: 'allocate', make: () => ({ t: 'alloc', count: 'n' }), title: 'Make an array of that many cells' }
];
function renderPalette() {
  rc($('palette'), PALETTE.map(p => {
    const chip = h('button', { class: 'pchip pc-' + p.make().t, text: p.label, title: p.title });
    chip.addEventListener('pointerdown', e => startDrag(e, { kind: 'new', make: p.make, label: p.label }));
    chip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st.blocks.push(p.make()); commitBlocks(); } });
    return chip;
  }));
}
const listAt = path => { let l = st.blocks; for (const i of path) l = l[i].body; return l; };
function scopeAt(path) { const vars = []; let l = st.blocks; for (const i of path) { const b = l[i]; if (b.v) vars.push(b.v); l = b.body; } return vars; }
function countSelect(b, scope) {
  const opts = C.COUNTS.map(c => [c.id, c.label]).concat(scope.map(v => [v, v]));
  const sel = h('select', { class: 'csel', 'aria-label': 'count' }, opts.map(([id, label]) => h('option', { value: id, text: label })));
  sel.value = b.count;
  sel.addEventListener('change', () => { b.count = sel.value; commitBlocks(); });
  return sel;
}
function blockEl(b, path) {
  const scope = scopeAt(path.slice(0, -1));
  const grip = h('span', { class: 'grip', text: '⠿', title: 'Drag to move; drag out to remove' });
  grip.addEventListener('pointerdown', e => startDrag(e, { kind: 'move', path, label: b.t === 'loop' ? b.mode : b.t }));
  const x = h('button', { class: 'bx', title: 'Remove', text: '×', onclick: () => { listAt(path.slice(0, -1)).splice(path[path.length - 1], 1); commitBlocks(); } });
  let head;
  if (b.t === 'work') head = [h('span', { class: 'bk', text: 'work' }), h('span', { class: 'dim', text: 'one step' })];
  else if (b.t === 'alloc') head = [h('span', { class: 'bk', text: 'allocate' }), countSelect(b, scope), h('span', { class: 'dim', text: 'cells' })];
  else if (b.mode === 'times') head = [h('span', { class: 'bk', text: 'repeat' }), countSelect(b, scope), h('span', { text: 'times' })];
  else if (b.mode === 'for') head = [h('span', { class: 'bk', text: 'for' }), h('b', { class: 'var', text: b.v }), h('span', { text: '= 0 …' }), countSelect(b, scope), h('span', { text: '− 1' })];
  else head = [h('span', { class: 'bk', text: 'halving' }), h('b', { class: 'var', text: b.v }), h('span', { text: '=' }), countSelect(b, scope), h('span', { text: '÷ 2 … 1' })];
  const el = h('div', { class: 'blk b-' + (b.t === 'loop' ? b.mode : b.t) },
    h('div', { class: 'bhead' }, grip, head, h('span', { class: 'spacer' }), x),
    b.t === 'loop' ? listEl(b.body, path) : null);
  el.dataset.path = JSON.stringify(path);
  return el;
}
function listEl(list, path) {
  const el = h('div', { class: 'blist' + (list.length ? '' : ' empty') },
    list.length ? list.map((b, i) => blockEl(b, path.concat(i))) : h('div', { class: 'bempty', text: path.length ? 'drop blocks here' : 'empty program: drag blocks here' }));
  el.dataset.path = JSON.stringify(path);
  return el;
}
function renderBlocks() {
  if (!st.blocks) {
    rc($('blocks'), h('div', { class: 'noblocks' },
      h('p', { text: 'This program uses words that blocks can\'t show. Edit it in the Script tab, or start again from blocks.' }),
      h('button', { class: 'btn sm', text: 'Start over with blocks', onclick: () => { st.blocks = []; commitBlocks(); } })));
    $('palette').hidden = true; $('blocksHelp').hidden = true;
    return;
  }
  $('palette').hidden = false; $('blocksHelp').hidden = false;
  rc($('blocks'), listEl(st.blocks, []));
}
function commitBlocks() {
  C.tidyBlocks(st.blocks);
  st.ws.script = C.blocksToScript(st.blocks);
  $('script').value = st.ws.script;
  saveAll();
  remeasure();
}

// Drag and drop with pointer events (works with mouse and touch).
let drag = null;
function startDrag(e, payload) {
  if (e.button !== undefined && e.button !== 0) return;
  e.preventDefault();
  drag = { payload, x0: e.clientX, y0: e.clientY, active: false, ghost: null, target: null };
  document.addEventListener('pointermove', onDragMove);
  document.addEventListener('pointerup', onDragEnd);
  document.addEventListener('pointercancel', cancelDrag);
}
function draggedEl() { return drag && drag.payload.kind === 'move' ? document.querySelector(`.blk[data-path='${JSON.stringify(drag.payload.path)}']`) : null; }
function onDragMove(e) {
  if (!drag) return;
  if (!drag.active) {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
    drag.active = true;
    drag.ghost = h('div', { class: 'drag-ghost', text: drag.payload.label });
    document.body.append(drag.ghost);
    const d = draggedEl(); if (d) d.classList.add('dragging');
  }
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
  drag.target = dropTarget(e.clientX, e.clientY);
  const line = $('dropLine');
  if (!drag.target) { line.hidden = true; return; }
  const { list, index } = drag.target;
  const kids = [...list.children].filter(c => c.classList.contains('blk'));
  const lr = list.getBoundingClientRect();
  let y;
  if (!kids.length) y = lr.top + lr.height / 2;
  else if (index < kids.length) y = kids[index].getBoundingClientRect().top - 2;
  else y = kids[kids.length - 1].getBoundingClientRect().bottom + 2;
  Object.assign(line.style, { left: lr.left + 'px', width: lr.width + 'px', top: (y - 1) + 'px' });
  line.hidden = false;
}
function dropTarget(x, y) {
  const el = document.elementFromPoint(x, y);
  const list = el && el.closest('#blocks .blist');
  if (!list) return null;
  const d = draggedEl();
  if (d && d.contains(list)) return null;  // not into itself
  const kids = [...list.children].filter(c => c.classList.contains('blk'));
  let index = kids.length;
  for (let i = 0; i < kids.length; i++) { const r = kids[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { index = i; break; } }
  return { list, index, path: JSON.parse(list.dataset.path) };
}
function onDragEnd(e) {
  if (!drag) return;
  const { payload, active, target } = drag;
  cancelDrag();
  if (!active) { if (payload.kind === 'new') { st.blocks.push(payload.make()); commitBlocks(); } return; }
  if (payload.kind === 'new') {
    if (!target) return;
    listAt(target.path).splice(target.index, 0, payload.make());
    commitBlocks();
    return;
  }
  const from = payload.path, fromList = listAt(from.slice(0, -1)), fromIdx = from[from.length - 1];
  if (!target) {
    const wrap = $('blocksWrap').getBoundingClientRect();
    const inside = e.clientX >= wrap.left && e.clientX <= wrap.right && e.clientY >= wrap.top && e.clientY <= wrap.bottom;
    if (!inside) { fromList.splice(fromIdx, 1); commitBlocks(); }
    return;
  }
  const toList = listAt(target.path);
  let idx = target.index;
  const [b] = fromList.splice(fromIdx, 1);
  if (toList === fromList && fromIdx < idx) idx--;
  toList.splice(idx, 0, b);
  commitBlocks();
}
function cancelDrag() {
  if (drag && drag.ghost) drag.ghost.remove();
  document.querySelectorAll('.blk.dragging').forEach(x => x.classList.remove('dragging'));
  $('dropLine').hidden = true;
  drag = null;
  document.removeEventListener('pointermove', onDragMove);
  document.removeEventListener('pointerup', onDragEnd);
  document.removeEventListener('pointercancel', cancelDrag);
}

// ------------------------------------------------------------------ script
const onScript = debounce(() => {
  const text = $('script').value;
  st.ws.script = text;
  st.blocks = C.scriptToBlocks(text);
  st.scriptDirty = false;
  saveAll();
  remeasure();
}, 450);
function renderScriptMsg() {
  const msg = $('scriptMsg');
  const m = st.m;
  if (m && !m.ok) {
    const t = m.error.tok;
    msg.textContent = (t ? `Line ${t.line}, column ${t.col}: ` : '') + m.error.message + (m.at ? ` (at n = ${m.at})` : '');
    msg.className = 'script-msg bad';
  } else { msg.textContent = st.blocks ? 'Up to date. This program can also be edited as blocks.' : 'Up to date.'; msg.className = 'script-msg ok'; }
}
function renderWords() {
  if ($('words').childElementCount) return;
  const row = (w, sig, doc) => h('tr', {}, h('td', {}, h('code', { text: w })), h('td', { class: 'dim' }, h('code', { text: sig })), h('td', { text: doc }));
  rc($('words'),
    h('p', { class: 'dim', html: 'Read left to right. Each word takes what it needs from the stack and pushes its result. <code>( … )</code> is a comment, <code>: name … ;</code> defines a word, <code>[ … ]</code> is a quotation run later. Full reference: <a href="../reference/#complexity">Reference</a>.' }),
    h('table', { class: 'wtab' }, h('tbody', {},
      C.wordsList().map(r => row(...r)),
      Object.entries(C.CORE).filter(([k]) => !C.VOCAB[k]).map(([k, w]) => row(k, w.sig, w.doc)))));
}
function renderExamples() {
  const sel = $('examples');
  sel.hidden = !st.step.playground;
  if (sel.hidden) return;
  rc(sel, h('option', { value: '', text: 'Load an example…' }), LS.EXAMPLES.map(([name], i) => h('option', { value: String(i), text: name })));
  sel.value = '';
}

// ------------------------------------------------------------------ results
function renderKind() {
  const sel = $('kind');
  rc(sel, Object.entries(C.INPUT_KINDS).map(([k, label]) => h('option', { value: k, text: label })));
  sel.value = st.ws.kind;
  sel.disabled = !!st.step.lockKind;
  sel.title = st.step.lockKind ? 'Binary search needs sorted input' : 'The order of the numbers the input word gives';
}
function renderResults() {
  document.querySelectorAll('.segb').forEach(b => b.classList.toggle('on', b.dataset.chart === st.ws.chart));
  $('logScale').checked = !!st.ws.log;
  const s = st.step;
  const pq = s.predict && s.goals.find(g => g.id === s.predict);
  if (pq && st.prog.answers[gkey(pq)] == null && !st.prog.shown[s.id]) {
    rc($('resBody'), h('div', { class: 'gate' },
      h('p', { text: 'Make your prediction on the left first. Then the measurements appear here.' }),
      h('button', { class: 'link', text: 'Show them anyway', onclick: () => { st.prog.shown[s.id] = true; saveAll(); renderResults(); } })));
    return;
  }
  const m = st.m, mb = st.mb;
  const kids = [];
  if (!m.ok) {
    const t = m.error.tok;
    kids.push(h('div', { class: 'err' }, h('b', { text: 'Error' + (m.at ? ` at n = ${m.at}` : '') + ': ' }), m.error.message, t ? ` (line ${t.line}, column ${t.col})` : ''));
  }
  const series = [];
  const vA = verdict(m), vB = verdict(mb);
  const vline = (name, color, v, mm) => h('div', { class: 'vline' },
    h('span', { class: 'swatch', style: `background:${color}` }), h('span', { class: 'vname', text: name }),
    v ? [h('span', {}, 'time ', h('b', { text: theta(v.time) })), h('span', {}, 'memory ', h('b', { text: theta(v.space) }))] : h('span', { class: 'dim', text: 'no result' }),
    mm && mm.stoppedAt && mm.points.length ? h('span', { class: 'dim small', text: `measured up to n = ${mm.points[mm.points.length - 1].n}; bigger sizes need over 1.5M steps` }) : null);
  if (m.points.length) series.push({ pts: m.points, color: BLUE, v: vA });
  if (mb && mb.ok) series.push({ pts: mb.points, color: ORANGE, v: vB });
  kids.push(vline(s.compare ? 'yours' : 'program', BLUE, vA, m));
  if (mb) kids.push(vline(s.compare.label, ORANGE, vB, mb));
  if (series.length) kids.push(chart(series, st.ws.chart, st.ws.log));
  if (m.points.length) kids.push(table(m, mb));
  kids.push(runOnce());
  rc($('resBody'), kids);
}
function ticks(lo, hi, log) {
  if (log) { const out = []; for (let e = Math.floor(Math.log10(lo)); Math.pow(10, e) <= hi * 1.0001; e++) if (Math.pow(10, e) >= lo * 0.9999) out.push(Math.pow(10, e)); return out; }
  const span = hi - lo, step0 = Math.pow(10, Math.floor(Math.log10(span / 4 || 1)));
  const step = [1, 2, 5, 10].map(k => k * step0).find(s => span / s <= 5);
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}
const short = v => v >= 1e6 ? (v / 1e6) + 'M' : v >= 1e4 ? (v / 1e3) + 'k' : v >= 1e3 && v % 1000 === 0 ? (v / 1e3) + 'k' : String(v);
function chart(series, key, log) {
  const W = Math.max(340, Math.min(640, window.innerWidth - 60)), H = W < 500 ? 240 : 220, L = 50, R = 14, T = 22, B = 30;
  const all = series.flatMap(sr => sr.pts);
  const xs = all.map(p => p.n), ys = all.map(p => p[key]);
  const x0 = log ? 1 : 0, x1 = Math.max(...xs, 2);
  const y0 = log ? Math.max(1, Math.min(...ys.filter(y => y > 0), 1)) : 0, y1 = Math.max(...ys, 1);
  const fx = log ? x => L + (Math.log(Math.max(x, 1) / x0) / Math.log(x1 / x0)) * (W - L - R) : x => L + (x - x0) / (x1 - x0) * (W - L - R);
  const fy = log ? y => H - B - (Math.log(Math.max(y, y0) / y0) / Math.log(Math.max(y1 / y0, 2))) * (H - T - B) : y => H - B - (y - y0) / (y1 - y0) * (H - T - B);
  const g = [];
  const xt = log ? [1, 4, 16, 64, 256, 1024].filter(v => v <= x1) : ticks(0, x1, false);
  for (const v of xt) g.push(S('line', { x1: fx(v), x2: fx(v), y1: T, y2: H - B, class: 'grid' }), S('text', { x: fx(v), y: H - B + 15, class: 'axt', 'text-anchor': 'middle' }, short(v)));
  for (const v of ticks(y0, y1, log)) g.push(S('line', { x1: L, x2: W - R, y1: fy(v), y2: fy(v), class: 'grid' }), S('text', { x: L - 6, y: fy(v) + 4, class: 'axt', 'text-anchor': 'end' }, short(v)));
  g.push(S('text', { x: W - R, y: H - 4, class: 'axl', 'text-anchor': 'end' }, 'n →'));
  g.push(S('text', { x: 4, y: 11, class: 'axl' }, key === 'time' ? 'steps' : 'cells'));
  for (const sr of series) {
    const v = sr.v && sr.v[key], last = sr.pts[sr.pts.length - 1];
    const cl = v && C.classById(v.id);
    if (cl && (cl.f || v.base) && last[key] > 0) {   // the fitted class, scaled through the last point
      const f = cl.f || (n => Math.pow(v.base, n));
      const c = last[key] / f(last.n);
      if (Number.isFinite(c) && c > 0) {
        const pts = [];
        for (let i = 0; i <= 80; i++) { const n = log ? Math.pow(last.n, i / 80) : 1 + (last.n - 1) * i / 80; const y = c * f(n); if (Number.isFinite(y) && y > 0) pts.push(fx(n).toFixed(1) + ',' + fy(Math.min(y, y1)).toFixed(1)); }
        g.push(S('polyline', { points: pts.join(' '), class: 'fit', stroke: sr.color }));
      }
    }
    g.push(S('polyline', { points: sr.pts.map(p => fx(p.n).toFixed(1) + ',' + fy(p[key]).toFixed(1)).join(' '), class: 'ser', stroke: sr.color }));
    for (const p of sr.pts) g.push(S('circle', { cx: fx(p.n), cy: fy(p[key]), r: 2.6, fill: sr.color }, S('title', {}, `n = ${p.n}: ${num(p[key])} ${key === 'time' ? 'steps' : 'cells'}`)));
  }
  return h('div', { class: 'chart-wrap' }, S('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': (key === 'time' ? 'Steps' : 'Memory') + ' against n' }, g),
    h('div', { class: 'dim small cap', text: 'Dots: measured. Dashed: the named growth class, scaled to the last dot.' }));
}
function table(m, mb) {
  const bBy = new Map(mb && mb.ok ? mb.points.map(p => [p.n, p]) : []);
  const rows = m.points.map(p => {
    const half = m.points.find(q => q.n * 2 === p.n), one = m.points.find(q => q.n + 1 === p.n && (p.n & (p.n - 1)) !== 0);
    const ref = half || one;
    const ratio = ref && ref.time > 0 ? '×' + (p.time / ref.time).toFixed(2) + (half ? '' : ' (n+1)') : '';
    const b = bBy.get(p.n);
    return h('tr', {}, h('td', { text: num(p.n) }), h('td', { text: num(p.time) }), h('td', { class: 'dim', text: ratio }), h('td', { text: num(p.space) }),
      mb ? h('td', { class: 'bcol', text: b ? num(b.time) : '' }) : null, mb ? h('td', { class: 'bcol', text: b ? num(b.space) : '' }) : null);
  });
  return h('details', { class: 'tbl', open: st.step.predict ? true : null }, h('summary', { text: 'Table' }),
    h('div', { class: 'tscroll' }, h('table', { class: 'rtab' },
      h('thead', {}, h('tr', {}, h('th', { text: 'n' }), h('th', { text: 'steps' }), h('th', { text: '×', title: 'Steps divided by the steps at half the size' }), h('th', { text: 'memory' }),
        mb ? h('th', { class: 'bcol', text: 'steps' }) : null, mb ? h('th', { class: 'bcol', text: 'memory' }) : null)),
      h('tbody', {}, rows))));
}
function runOnce() {
  const inp = h('input', { type: 'number', min: '0', max: '4096', value: st.ws.runN, class: 'wnum', 'aria-label': 'n' });
  const out = h('div', { class: 'once-out' });
  const go = () => {
    const n = Math.max(0, Math.min(4096, Math.floor(Number(inp.value) || 0)));
    st.ws.runN = n; saveAll();
    const r = C.run(st.ws.script, n, { kind: st.ws.kind, maxOps: 2e7 });
    rc(out,
      h('span', {}, 'steps ', h('b', { text: num(r.time) })), ' · ', h('span', {}, 'memory ', h('b', { text: num(r.space) })), ' · ',
      h('span', {}, 'stack ', h('code', { text: r.stack.length ? r.stack.map(Postfix.show).join(' ') : '(empty)' })),
      r.log.length ? h('div', {}, 'printed ', h('code', { text: r.log.join(' ') })) : null,
      !r.ok ? h('div', { class: 'bad' }, r.error.message) : null);
  };
  inp.addEventListener('change', go);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  const row = h('div', { class: 'once' }, h('span', { class: 'label', text: 'Run once' }), h('label', {}, 'n = ', inp), h('button', { class: 'btn sm', text: 'Run', onclick: go }), out);
  setTimeout(go, 0);
  return row;
}

// ------------------------------------------------------------------ tabs + render
function setTab(tab, quiet) {
  st.ws.tab = tab;
  document.querySelectorAll('.tab').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  for (const t of ['blocks', 'script']) $('tab-' + t).hidden = t !== tab;
  if (tab === 'script') { renderWords(); if (document.activeElement !== $('script')) $('script').value = st.ws.script; }
  if (!quiet) { saveAll(); renderAll(); }
}
function renderAll() {
  renderStep();
  renderPalette();
  renderBlocks();
  renderScriptMsg();
  renderResults();
}

// ------------------------------------------------------------------ start
function init() {
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('script').addEventListener('input', () => { st.scriptDirty = true; onScript(); });
  $('kind').addEventListener('change', e => { st.ws.kind = e.target.value; saveAll(); remeasure(); });
  document.querySelectorAll('.segb').forEach(b => b.addEventListener('click', () => { st.ws.chart = b.dataset.chart; saveAll(); renderResults(); }));
  $('logScale').addEventListener('change', e => { st.ws.log = e.target.checked; saveAll(); renderResults(); });
  $('examples').addEventListener('change', e => {
    const ex = LS.EXAMPLES[Number(e.target.value)];
    if (!ex) return;
    st.ws.script = ex[1]; $('script').value = ex[1];
    st.blocks = C.scriptToBlocks(ex[1]);
    if (!st.blocks && st.ws.tab === 'blocks') setTab('script', true);
    saveAll(); remeasure(); e.target.value = '';
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drag) cancelDrag(); });
  const last = loadAll();
  openStep(last || LS.STEPS[0].id);
}
init();
})();
