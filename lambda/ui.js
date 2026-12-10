// User interface for the lambda cube: lessons, the clickable cube, and a term
// editor with three synced views (text, drag-and-drop blocks, postfix).
(function () {
'use strict';
const P = PTS;
const $ = id => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const KEY = 'computer_science_explorations-lambda';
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
function setAttrs(e, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.setAttribute('class', v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
}
function rc(el, ...kids) { el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false)); }
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const AXIS_COLOR = { poly: '#6ee7a0', oper: '#7cc4ff', dep: '#c49bff' };

const st = {
  lesson: null, axes: [], ctxText: '', term: P.Hole(), termText: '', expectText: '',
  entries: [], ctxRes: null, view: 'text', sel: null
};
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ lesson: st.lesson, axes: st.axes, ctx: st.ctxText, term: P.showAscii(st.term), expect: st.expectText, view: st.view })); } catch (e) { /* ignore */ }
}
function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

// ---------------------------------------------------------------- lessons
function renderLessons() {
  rc($('lessons'), LESSONS.map(L => h('button', { class: 'lbtn' + (st.lesson === L.id ? ' on' : ''), onclick: () => openLesson(L.id) },
    done().has(L.id) ? h('span', { class: 'ok', text: '✓ ' }) : null, L.title)));
}
function openLesson(id, keep) {
  const L = LESSONS.find(x => x.id === id) || LESSONS[0];
  st.lesson = L.id;
  st.sel = null;
  if (!keep) {
    st.axes = P.CORNERS.find(c => c.id === L.corner).axes.slice();
    st.ctxText = L.context;
    const T = L.terms[0];
    st.term = P.parse(T.term); st.expectText = T.expect || '';
  }
  rc($('lessonText'), h('h2', {}, h('span', { class: 'lc big', text: L.corner }), ' ', L.title),
    L.text.map(p => h('p', { html: p })));
  rc($('termChips'), L.terms.map(T => h('button', { class: 'btn sm', text: T.label, title: T.term, onclick: () => { st.term = P.parse(T.term); st.expectText = T.expect || ''; st.sel = null; syncAll(); } })));
  $('ctx').value = st.ctxText;
  renderExercise(L);
  renderLessons();
  syncAll();
}
const DONE_KEY = KEY + '-done';
function done() { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch (e) { return new Set(); } }
function markDone(id) { const d = done(); if (d.has(id)) return; d.add(id); try { localStorage.setItem(DONE_KEY, JSON.stringify([...d])); } catch (e) { /* ignore */ } renderLessons(); }
function renderExercise(L) {
  const box = $('exercise'), ex = L.exercise;
  if (!ex) { box.hidden = true; return; }
  box.hidden = false;
  const sol = h('div', { class: 'ex-sol', hidden: true }, h('code', { text: ex.solution }), ' ',
    h('button', { class: 'btn sm', text: 'Use it', onclick: () => { st.term = P.parse(ex.solution); syncAll(); } }));
  rc(box, h('div', { class: 'ex-head' }, h('b', { text: 'Exercise' }), h('span', { class: 'ex-status', id: 'exStatus' })),
    h('p', { text: ex.prompt }),
    ex.expect ? h('p', { class: 'muted' }, 'Target type: ', h('code', { text: P.show(P.parse(ex.expect)) })) : null,
    h('div', { class: 'ex-actions' },
      h('button', { class: 'btn sm pri', text: 'Start', title: 'Clear the term and set the target type', onclick: () => { st.term = P.Hole(); st.expectText = ex.expect || ''; st.sel = []; syncAll(); } }),
      h('button', { class: 'btn sm', text: 'Show a solution', onclick: () => { sol.hidden = !sol.hidden; } })),
    sol);
}
// Is the current term a solution of the lesson's exercise?
function exerciseSolved(r, ctx) {
  const L = LESSONS.find(x => x.id === st.lesson), ex = L && L.exercise;
  if (!ex || !r.ok) return false;
  if (ex.kind === 'box') return r.type.t === 'sort' && r.type.s === P.BOX;
  try { return P.convertible(r.type, P.parse(ex.expect), defsMap(ctx)); } catch (e) { return false; }
}

// ---------------------------------------------------------------- the cube
const POS = { 'λ→': [70, 240], 'λP': [270, 240], 'λ2': [70, 100], 'λP2': [270, 100], 'λω̲': [160, 185], 'λPω̲': [360, 185], 'λω': [160, 45], 'λC': [360, 45] };
function renderCube(need) {
  const svg = $('cube');
  const cur = P.cornerOf(st.axes);
  const kids = [];
  const corners = P.CORNERS;
  for (let i = 0; i < corners.length; i++) for (let j = i + 1; j < corners.length; j++) {
    const a = corners[i], b = corners[j];
    const diff = [...a.axes.filter(x => !b.axes.includes(x)), ...b.axes.filter(x => !a.axes.includes(x))];
    if (diff.length !== 1) continue;
    const back = a.axes.includes('oper') && b.axes.includes('oper') || (diff[0] === 'oper' && false);
    const [x1, y1] = POS[a.id], [x2, y2] = POS[b.id];
    const hidden = (a.id === 'λω̲' || b.id === 'λω̲');
    kids.push(S('line', { x1, y1, x2, y2, stroke: AXIS_COLOR[diff[0]], 'stroke-width': 2.2, 'stroke-dasharray': hidden ? '5 4' : null, opacity: 0.75 }));
    void back;
  }
  for (const c of corners) {
    const [x, y] = POS[c.id];
    const isCur = c === cur, isNeed = need && c === need;
    const g = S('g', { class: 'vtx' + (isCur ? ' cur' : '') + (isNeed ? ' need' : ''), transform: `translate(${x} ${y})`, tabindex: 0, role: 'button', 'aria-label': `${c.id}: ${c.name}` },
      S('title', { text: `${c.id}: ${c.name}` }),
      isNeed ? S('circle', { r: 27, class: 'need-ring' }) : null,
      S('circle', { r: 21, class: 'vdot' }),
      S('text', { y: 5, 'text-anchor': 'middle', class: 'vlabel', text: c.id }));
    g.addEventListener('click', () => { st.axes = c.axes.slice(); syncAll(); });
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st.axes = c.axes.slice(); syncAll(); } });
    kids.push(g);
  }
  rc(svg, kids);
  rc($('axes'), P.AXES.map(a => h('label', { class: 'axis', style: `--c:${AXIS_COLOR[a.key]}` },
    h('input', { type: 'checkbox', checked: st.axes.includes(a.key) ? true : null, onchange: e => { st.axes = e.target.checked ? [...st.axes, a.key] : st.axes.filter(x => x !== a.key); syncAll(); } }),
    h('b', { text: a.sym }), ' ', a.name, h('span', { class: 'dim', text: ': ' + a.desc }))));
  rc($('cornerNote'), h('span', {}, h('b', { class: 'lc', text: cur.id }), ' ', cur.name));
}

// ---------------------------------------------------------------- editors
function parseCtx() {
  try { st.entries = P.parseContext(st.ctxText); return null; } catch (e) { st.entries = []; return e.message; }
}
function validPath(t, path) { for (const k of path) { if (!t || !(P.KIDS[t.t] || []).includes(k)) return false; t = t[k]; } return !!t; }
function syncAll(from) {
  if (st.sel && !validPath(st.term, st.sel)) st.sel = null;
  // Text views follow the model unless they are the source of the change.
  if (from !== 'text') $('termText').value = P.showAscii(st.term);
  if (from !== 'expect') $('expect').value = st.expectText;
  if (from !== 'ctx') $('ctx').value = st.ctxText;
  const ctxErr = parseCtx();
  let expected = null, expErr = null;
  if (st.expectText.trim()) { try { expected = P.parse(st.expectText); } catch (e) { expErr = e.message; } }
  if (from !== 'postfix') $('postfix').value = P.setupToPostfix(st.entries, st.term, expected);
  renderBlocks();
  check(ctxErr, expected, expErr);
  save();
}
function check(ctxErr, expected, expErr) {
  const status = $('ctxStatus'), res = $('result');
  let ctxRes = null;
  if (ctxErr) rc(status, h('div', { class: 'bad', text: ctxErr }));
  else {
    ctxRes = P.checkContext(st.entries, st.axes);
    const bad = ctxRes.results.find(r => !r.ok);
    rc(status, bad ? [h('div', { class: 'bad', text: `Line ${bad.line + 1} (${bad.n}): ${bad.error}` }), fixButton(bad.hint)]
      : h('div', { class: 'ok', text: `✓ ${ctxRes.results.length} declaration${ctxRes.results.length === 1 ? '' : 's'} checked` }));
  }
  st.ctxRes = ctxRes;
  const ctx = ctxRes ? ctxRes.ctx : [];
  const r = P.check(st.term, ctx, st.axes, expErr ? null : expected);
  const mc = P.minimalCorner(st.term, st.entries, expErr ? null : expected);
  renderCube(mc && mc.corner);
  const parts = [];
  if (r.ok) {
    parts.push(h('div', { class: 'judg' }, h('span', { class: 'ok', text: '✓ ' }), h('code', { class: 'tm', text: P.show(st.term) }), h('span', { class: 'colon', text: ' : ' }), h('code', { class: 'ty', text: P.show(r.type) })));
    const defs = defsMap(ctx);
    try {
      const nty = P.nf(r.type, defs);
      if (!P.alphaEq(nty, r.type)) parts.push(h('div', { class: 'muted' }, 'Type, fully reduced: ', h('code', { text: P.show(nty) })));
    } catch (e) { /* too big to normalise */ }
    if (expected) parts.push(r.matches ? h('div', { class: 'ok', text: `✓ Has the expected type ${P.show(expected)} (up to conversion).` }) : h('div', { class: 'bad', text: `✗ Does not have the expected type ${P.show(expected)}.` }));
    try {
      const n = P.nf(st.term, defs);
      parts.push(h('div', { class: 'muted' }, 'Normal form: ', h('code', { text: P.show(n) })));
    } catch (e) { parts.push(h('div', { class: 'warn', text: e.message })); }
  } else {
    const failed = ctxRes && !ctxRes.ok ? ctxRes.results.find(x => !x.ok) : null;
    if (failed) parts.push(h('div', { class: 'warn', text: `The context stops at line ${failed.line + 1} (${failed.n}) in this corner, so the names after it are missing.` }));
    parts.push(h('div', { class: 'bad' }, '✗ ', r.error));
    if (r.at && r.at !== st.term) parts.push(h('div', { class: 'muted' }, 'At: ', h('code', { text: P.show(r.at) })));
    parts.push(fixButton(r.hint));
  }
  if (expErr) parts.push(h('div', { class: 'bad', text: 'Expected type: ' + expErr }));
  if (mc) {
    const need = mc.corner;
    const cur = P.cornerOf(st.axes);
    parts.push(h('div', { class: 'need' }, 'Smallest corner for this term and context: ', h('b', { class: 'lc', text: need.id }), ` (${need.name})`,
      need !== cur && !need.axes.every(a => st.axes.includes(a)) ? h('button', { class: 'btn sm', text: `Go to ${need.id}`, onclick: () => { st.axes = need.axes.slice(); syncAll(); } }) : null,
      mc.termOnly !== need ? h('div', { class: 'dim small', text: `The term alone needs ${mc.termOnly.id}; the context pushes it to ${need.id}.` }) : null));
  }
  rc(res, parts);
  const exs = $('exStatus');
  if (exs) {
    const ok = exerciseSolved(r, ctx);
    rc(exs, ok ? h('span', { class: 'ok', text: '✓ Solved' }) : null);
    if (ok) markDone(st.lesson);
  }
  renderEval(r.ok, ctx);
  rc($('deriv'), r.ok ? derivTree(r.tree, 0) : h('div', { class: 'dim', text: 'Fix the term to see its derivation.' }));
}
function fixButton(axis) {
  if (!axis) return null;
  const a = P.AXES.find(x => x.key === axis);
  return h('button', { class: 'btn sm', text: `Turn on ${a.sym} ${a.name.toLowerCase()}`, onclick: () => { st.axes = [...new Set([...st.axes, axis])]; syncAll(); } });
}
function defsMap(ctx) { const m = new Map(); for (const e of ctx) if (e.def) m.set(e.n, e.def); return m; }
function renderEval(ok, ctx) {
  const list = $('steps');
  if (!ok) { rc(list, h('li', { class: 'dim', text: 'Only well-typed terms are evaluated here.' })); return; }
  const ev = P.evaluate(st.term, defsMap(ctx), { unfold: $('unfold').checked, max: 120 });
  rc(list, ev.steps.map((s, i) => h('li', {}, s.kind ? h('span', { class: 'tag ' + (s.kind === 'β' ? 'beta' : 'delta'), text: s.kind === 'δ' ? 'δ ' + s.what : 'β' }) : h('span', { class: 'tag', text: 'start' }), ' ', h('code', { text: P.show(s.t) }))),
    ev.done ? h('li', { class: 'ok', text: '✓ Normal form reached.' }) : h('li', { class: 'warn', text: 'Stopped after 120 steps.' }));
}
$('unfold').onchange = () => syncAll();
function derivTree(n, depth) {
  const ctxPart = n.ctxNew.length ? n.ctxNew.map(e => e.n + ':' + P.show(e.type)).join(', ') + ' ' : '';
  const line = h('span', { class: 'dline' }, h('span', { class: 'dctx', text: (ctxPart ? 'Γ, ' + ctxPart : 'Γ ') + '⊢ ' }), h('code', { text: P.show(n.term) }), ' : ', h('code', { class: 'ty', text: P.show(n.type) }),
    h('span', { class: 'drule', text: `  ${n.rule}${n.note ? ' ' + n.note : ''}` }));
  if (!n.kids.length) return h('div', { class: 'dleaf' }, line);
  const d = h('details', { class: 'dnode', open: depth < 2 ? true : null }, h('summary', {}, line), n.kids.map(k => derivTree(k, depth + 1)));
  return d;
}

// Text views
$('termText').addEventListener('input', debounce(() => {
  try { st.term = P.parse($('termText').value); msg(''); st.sel = null; syncAll('text'); } catch (e) { msg(e.message, true); }
}, 300));
$('ctx').addEventListener('input', debounce(() => { st.ctxText = $('ctx').value; syncAll('ctx'); }, 350));
$('expect').addEventListener('input', debounce(() => { st.expectText = $('expect').value; syncAll('expect'); }, 350));
$('postfix').addEventListener('input', debounce(() => {
  const r = P.setupFromPostfix($('postfix').value);
  if (!r.ok) { const t = r.error.tok; msg((t ? `Line ${t.line}, col ${t.col}: ` : '') + r.error.message, true); return; }
  msg('');
  st.term = r.term; st.ctxText = P.contextToText(r.entries); st.expectText = r.expected ? P.showAscii(r.expected) : '';
  syncAll('postfix');
}, 400));
function msg(t, bad) { const m = $('parseMsg'); m.textContent = t; m.className = 'parse-msg' + (bad ? ' bad' : ''); }

document.querySelectorAll('.vbtn').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
function setView(v) {
  st.view = v;
  for (const k of ['text', 'blocks', 'postfix']) $('view-' + k).hidden = k !== v;
  document.querySelectorAll('.vbtn').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  save();
}

// ---------------------------------------------------------------- blocks
// Drag with a floating ghost (mouse and touch).
function dragGhost(ev, o) {
  const sx = ev.clientX, sy = ev.clientY, id = ev.pointerId;
  let ghost = null;
  const at = e => document.elementFromPoint(e.clientX, e.clientY);
  const move = e => {
    if (e.pointerId !== id) return;
    if (!ghost && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) { ghost = h('div', { class: 'ghost' }, o.label); document.body.append(ghost); }
    if (ghost) { ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; o.onMove && o.onMove(e, at(e)); e.preventDefault(); }
  };
  const end = (e, cancel) => {
    if (e.pointerId !== id) return;
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cn);
    if (ghost) { ghost.remove(); if (!cancel) o.onDrop && o.onDrop(e, at(e)); }
    else if (!cancel) o.onTap && o.onTap(e);
  };
  const up = e => end(e, false), cn = e => end(e, true);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cn);
}
const pathKey = p => p.join('.');
const samePath = (a, b) => a && b && pathKey(a) === pathKey(b);
const isPrefix = (a, b) => a.length <= b.length && a.every((k, i) => b[i] === k);
function block(t, path) {
  const kids = [];
  const sub = k => block(t[k], [...path, k]);
  const name = () => {
    const n = h('span', { class: 'bname', text: t.x, title: 'Tap to rename' });
    n.addEventListener('pointerdown', e => e.stopPropagation());
    n.addEventListener('click', e => { e.stopPropagation(); renameAt(path, n); });
    return n;
  };
  switch (t.t) {
    case 'sort': kids.push(h('span', { class: 'btok', text: t.s })); break;
    case 'var': kids.push(h('span', { class: 'btok', text: t.n })); break;
    case 'hole': kids.push(h('span', { class: 'btok', text: '?' })); break;
    case 'lam': kids.push(h('span', { class: 'kw', text: 'λ' }), name(), h('span', { class: 'kw', text: ':' }), sub('A'), h('span', { class: 'kw', text: '.' }), sub('b')); break;
    case 'pi':
      if (t.x === '_' || !P.occurs(t.x, t.B)) kids.push(sub('A'), h('span', { class: 'kw', text: '→' }), sub('B'));
      else kids.push(h('span', { class: 'kw', text: 'Π' }), name(), h('span', { class: 'kw', text: ':' }), sub('A'), h('span', { class: 'kw', text: '.' }), sub('B'));
      break;
    case 'app': kids.push(sub('f'), sub('a')); break;
  }
  const el = h('div', { class: `blk b-${t.t}` + (t.t === 'pi' && (t.x === '_' || !P.occurs(t.x, t.B)) ? ' b-arrow' : '') + (samePath(st.sel, path) ? ' sel' : ''), dataset: { path: pathKey(path) } }, kids);
  el.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.blk') !== el) return;
    ev.preventDefault(); ev.stopPropagation();
    dragGhost(ev, {
      label: h('code', { text: P.show(t) }),
      onMove: (e, tg) => markTarget(tg),
      onDrop: (e, tg) => {
        markTarget(null);
        if (tg && tg.closest && tg.closest('#bBin')) { if (path.length || st.term.t !== 'hole') { st.term = P.setAt(st.term, path, P.Hole()); st.sel = null; syncAll(); } return; }
        const dst = targetPath(tg);
        if (!dst || isPrefix(path, dst)) return;
        let next = P.setAt(st.term, path, P.Hole());
        next = P.setAt(next, dst, t);
        st.term = next; st.sel = dst; syncAll();
      },
      onTap: () => { st.sel = samePath(st.sel, path) ? null : path; renderBlocks(); }
    });
  });
  return el;
}
function targetPath(el) {
  const b = el && el.closest && el.closest('.blk');
  if (!b || !$('blocks').contains(b)) return null;
  return b.dataset.path ? b.dataset.path.split('.') : [];
}
let marked = null;
function markTarget(el) {
  if (marked) marked.classList.remove('drop');
  marked = el && el.closest && (el.closest('#blocks .blk') || el.closest('#bBin'));
  if (marked) marked.classList.add('drop');
}
function renameAt(path, span) {
  const t = P.getAt(st.term, path);
  const inp = h('input', { class: 'bname-in', value: t.x, size: Math.max(2, t.x.length + 1), spellcheck: 'false', autocapitalize: 'off' });
  const done = ok => {
    const n = inp.value.trim();
    if (ok && /^[A-Za-z_0-9][A-Za-z_0-9']*$/.test(n) && n !== t.x) {
      const key = t.t === 'lam' ? 'b' : 'B';
      const body = t.x === '_' ? t[key] : P.subst(t[key], t.x, P.Var(n));
      st.term = P.setAt(st.term, path, Object.assign({}, t, { x: n, [key]: body }));
    }
    syncAll();
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
  inp.addEventListener('blur', () => done(true));
  span.replaceWith(inp); inp.focus(); inp.select();
}
function paletteItems() {
  const H = P.Hole;
  const items = [
    { label: 'λx:?. ?', make: () => P.Lam(freshName('x'), H(), H()), cls: 'b-lam', title: 'Function (abstraction)' },
    { label: 'Πx:?. ?', make: () => P.Pi(freshName('x'), H(), H()), cls: 'b-pi', title: 'Dependent function type' },
    { label: '? → ?', make: () => P.Pi('_', H(), H()), cls: 'b-pi', title: 'Function type' },
    { label: '? ?', make: () => P.App(H(), H()), cls: 'b-app', title: 'Application' },
    { label: '*', make: () => P.Sort(P.STAR), cls: 'b-sort', title: 'The sort of types' },
    { label: '□', make: () => P.Sort(P.BOX), cls: 'b-sort', title: 'The sort of kinds' },
    { label: '?', make: () => H(), cls: 'b-hole', title: 'A hole' }
  ];
  const names = new Set();
  for (const e of st.entries) names.add(e.n);
  const scope = st.sel ? P.scopeAt(st.term, st.sel) : binderNames(st.term);
  for (const n of scope) names.add(n);
  for (const n of names) items.push({ label: n, make: () => P.Var(n), cls: 'b-var', title: 'Variable' });
  return items;
}
function binderNames(t, acc) {
  acc = acc || [];
  if (t.t === 'lam' || t.t === 'pi') { if (t.x !== '_' && !acc.includes(t.x)) acc.push(t.x); binderNames(t.A, acc); binderNames(t.t === 'lam' ? t.b : t.B, acc); }
  else if (t.t === 'app') { binderNames(t.f, acc); binderNames(t.a, acc); }
  return acc;
}
function freshName(base) {
  const used = new Set([...st.entries.map(e => e.n), ...binderNames(st.term)]);
  const cands = base === 'x' ? ['x', 'y', 'z', 'A', 'B', 'f', 'g', 'n', 'm'] : [base];
  for (const c of cands) if (!used.has(c)) return c;
  let k = 1; while (used.has(base + k)) k++; return base + k;
}
function firstHole(t, path) {
  path = path || [];
  if (t.t === 'hole') return path;
  for (const k of P.KIDS[t.t] || []) { const r = firstHole(t[k], [...path, k]); if (r) return r; }
  return null;
}
function renderBlocks() {
  rc($('bPalette'), paletteItems().map(it => {
    const el = h('span', { class: 'pblk ' + it.cls, title: it.title, text: it.label });
    el.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      dragGhost(ev, {
        label: h('code', { text: it.label }),
        onMove: (e, tg) => markTarget(tg),
        onDrop: (e, tg) => { markTarget(null); const dst = targetPath(tg); if (dst) place(dst, it.make()); },
        onTap: () => {
          const dst = st.sel || firstHole(st.term);
          if (!dst) { $('bHint').textContent = 'Tap a part of the term first (or a ? hole), then tap a palette block to put it there.'; return; }
          place(dst, it.make());
        }
      });
    });
    return el;
  }));
  rc($('blocks'), block(st.term, []));
}
function place(path, node) {
  st.term = P.setAt(st.term, path, node);
  // Continue at the next hole, if any.
  st.sel = firstHole(st.term);
  syncAll();
}
window.addEventListener('keydown', e => {
  if (st.view !== 'blocks' || !st.sel) return;
  if (/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); st.term = P.setAt(st.term, st.sel, P.Hole()); syncAll(); }
});

// ---------------------------------------------------------------- start
const saved = load();
if (saved && LESSONS.some(l => l.id === saved.lesson)) {
  st.lesson = saved.lesson; st.axes = saved.axes || []; st.ctxText = saved.ctx || '';
  try { st.term = P.parse(saved.term || '?'); } catch (e) { st.term = P.Hole(); }
  st.expectText = saved.expect || '';
  setView(saved.view || 'text');
  openLesson(saved.lesson, true);
} else {
  setView('text');
  openLesson(LESSONS[0].id);
}
window.LAMUI = { st, openLesson, setView };
})();
