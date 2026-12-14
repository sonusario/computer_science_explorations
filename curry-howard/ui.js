// User interface for the Curry–Howard–Lambek exploration: guided steps, and
// a workspace that shows one typed term as a proof tree (drag rules and
// hypotheses onto goals), a program (rendered, as text, or as a postfix
// script) and an arrow (with the equations that simplify it, and a box to
// write one). Pointing at a part of any view lights up the same part in the
// other two. See docs/curry-howard.md.
(function () {
'use strict';
const C = CHL, LS = CHLLessons;
const $ = id => document.getElementById(id);
const KEY = 'computer_science_explorations-curry-howard';

// ------------------------------------------------------------------ helpers
function setAttrs(e, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'value') e.value = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
}
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  setAttrs(e, attrs);
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}
const rc = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const L = T => C.showTy(T, 'logic');
const seqKey = (hyps, goal) => C.showSequent(hyps, goal, 'ascii');
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3800);
}

// ------------------------------------------------------------------ state
const st = {
  step: null,
  hyps: [], goal: null, raw: C.Hole(),
  e: null,                // elaboration of raw: { root, holes, complete }
  sel: null,              // selected hole number, or a node id (a finished step)
  ask: null,              // an elimination waiting for its extra type: { rule, hole }
  undo: [],
  tab: 'term', seqMode: false, rawArrow: false,
  prog: { done: {}, answers: {}, hints: {}, found: {}, sol: {} },
  saved: {},
  textDirty: false, scriptDirty: false
};
function loadAll() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) {
      Object.assign(st.prog, s.prog || {}); st.saved = s.saved || {};
      st.tab = s.tab || 'term'; st.seqMode = !!s.seqMode; st.rawArrow = !!s.rawArrow;
      return s.step;
    }
  } catch (e) { /* ignore */ }
  return null;
}
const saveAll = debounce(() => {
  try {
    st.saved[st.step.id] = { seq: seqKey(st.hyps, st.goal), term: C.showTerm(st.e ? C.toRaw(st.e.root) : st.raw) };
    localStorage.setItem(KEY, JSON.stringify({ step: st.step.id, prog: st.prog, saved: st.saved, tab: st.tab, seqMode: st.seqMode, rawArrow: st.rawArrow }));
  } catch (e) { /* ignore */ }
}, 250);

// ------------------------------------------------------------------ steps and goals
const gkey = g => st.step.id + ':' + g.id;
const isDone = g => !!st.prog.done[gkey(g)];
const stepDone = s => s.goals.every(g => st.prog.done[s.id + ':' + g.id]);
let flashed = null;

function openStep(id, fresh) {
  st.step = LS.STEPS.find(s => s.id === id) || LS.STEPS[0];
  const sv = !fresh && st.saved[st.step.id];
  let ok = false;
  if (sv) {
    try { setWorkspace(C.parseSequent(sv.seq), C.parseTerm(sv.term), true); ok = !!st.e; } catch (e) { ok = false; }
  }
  if (!ok) setWorkspace(C.parseSequent(st.step.seq), st.step.term ? C.parseTerm(st.step.term) : C.Hole(), true);
  st.undo = [];
  $('arrowIn').value = '';
  renderNav(); renderStep(); renderWork();
  saveAll();
}
function startGoal(g) {
  pushUndo();
  setWorkspace(C.parseSequent(g.seq || st.step.seq), C.Hole());
  renderWork(); saveAll();
}
const onGoalSeq = g => { const s = C.parseSequent(g.seq || st.step.seq); return seqKey(s.hyps, s.goal) === seqKey(st.hyps, st.goal); };
function checkGoals() {
  let newly = null;
  if (!st.e) return;
  const complete = st.e.complete;
  let tidy = null;
  const getTidy = () => tidy || (tidy = C.tidy(C.toRaw(st.e.root), st.hyps, st.goal));
  for (const g of st.step.goals) {
    const k = gkey(g);
    if (!onGoalSeq(g) || !complete) continue;
    if (g.type === 'prove' && !st.prog.done[k]) {
      if (!g.test || g.test(getTidy()) === true) { st.prog.done[k] = true; newly = newly || k; }
    } else if (g.type === 'distinct') {
      const f = st.prog.found[k] = st.prog.found[k] || [];
      const key = C.termKey(getTidy());
      if (!f.includes(key)) { f.push(key); if (!st.prog.done[k]) newly = newly || k; }
      if (f.length >= g.count) st.prog.done[k] = true;
    } else if (g.type === 'normal' && !st.prog.done[k] && C.countRedexes(C.toRaw(st.e.root)) === 0) {
      st.prog.done[k] = true; newly = newly || k;
    }
  }
  if (newly) { flashed = newly; renderNav(); }
}
function renderNav() {
  let i = 0;
  rc($('stepsNav'), LS.GROUPS.map(([gid, label]) => h('div', { class: 'nav-group' },
    h('span', { class: 'nav-label', text: label }),
    LS.STEPS.filter(s => s.group === gid).map(s => {
      i++;
      const d = s.goals.length && stepDone(s);
      return h('button', { class: 'sbtn' + (st.step && st.step.id === s.id ? ' on' : '') + (d ? ' done' : ''), title: s.title, onclick: () => openStep(s.id) },
        h('span', { class: 'snum', text: d ? '✓' : String(i) }), s.short);
    }))));
  const on = $('stepsNav').querySelector('.sbtn.on');
  if (on) { const n = $('stepsNav'); n.scrollTop = Math.max(0, on.offsetTop - n.offsetTop - n.clientHeight / 3); }
}
function renderStep() {
  const s = st.step;
  const all = s.goals.length && stepDone(s);
  const idx = LS.STEPS.indexOf(s), next = LS.STEPS[idx + 1];
  const group = LS.GROUPS.find(g => g[0] === s.group)[1];
  rc($('stepCard'),
    h('h2', {}, h('span', { class: 'track', text: group }), s.title),
    s.text.map(p => h('p', { html: p })),
    s.goals.length ? h('ol', { class: 'goals' }, s.goals.map(renderGoal)) : null,
    all && s.outro ? h('p', { class: 'outro', html: s.outro }) : null,
    h('div', { class: 'step-foot' },
      h('button', { class: 'btn sm ghost', text: 'Reset step', title: 'Put this step\'s workspace back as it started', onclick: () => { delete st.saved[s.id]; openStep(s.id, true); } }),
      h('span', { class: 'spacer' }),
      next ? h('button', { class: 'btn' + (all ? ' pri' : ''), text: 'Next: ' + next.short + ' →', onclick: () => openStep(next.id) }) : null));
  flashed = null;
}
function renderGoal(g) {
  const key = gkey(g), done = isDone(g);
  const cls = 'goal' + (done ? ' done' : '') + (flashed === key ? ' flash' : '');
  const mark = h('span', { class: 'gmark', text: done ? '✓' : '○' });
  if (g.type === 'quiz') {
    const ans = st.prog.answers[key];
    return h('li', { class: cls + ' quiz' }, mark, h('div', { class: 'gbody' },
      h('div', { class: 'q', html: g.q }),
      h('div', { class: 'opts' }, g.options.map((o, i) => h('button', {
        class: 'opt' + (ans === i ? (o.ok ? ' right' : ' wrong') : ''), html: o.t,
        onclick: () => { st.prog.answers[key] = i; if (o.ok) st.prog.done[key] = true; saveAll(); renderNav(); renderStep(); renderWork(); }
      }))),
      ans != null ? h('div', { class: 'why' + (g.options[ans].ok ? ' ok' : ''), html: g.options[ans].why }) : null));
  }
  const line = [h('span', { class: 'glabel', text: g.label })];
  if (!done && !onGoalSeq(g)) line.push(h('button', { class: 'link', text: 'start', title: 'Set the workspace to this goal', onclick: () => startGoal(g) }));
  if (g.hint && !done) line.push(h('button', { class: 'link', text: st.prog.hints[key] ? 'hide hint' : 'hint', onclick: () => { st.prog.hints[key] = !st.prog.hints[key]; saveAll(); renderStep(); } }));
  if (g.solution && !done) line.push(h('button', { class: 'link', text: st.prog.sol[key] ? 'hide solution' : 'solution', onclick: () => { st.prog.sol[key] = !st.prog.sol[key]; saveAll(); renderStep(); } }));
  let now = null;
  if (g.type === 'distinct') {
    const f = (st.prog.found[key] || []).length;
    now = h('div', { class: 'now small', text: `Found ${Math.min(f, g.count)} of ${g.count}` + (f && !done ? '. Clear the proof and find another.' : '') });
  }
  const sol = g.solution && st.prog.sol[key] && !done ? h('div', { class: 'sol' }, h('code', { text: g.solution }), ' ',
    h('button', { class: 'btn sm', text: 'Use it', onclick: () => useSolution(g) })) : null;
  return h('li', { class: cls }, mark, h('div', { class: 'gbody' }, h('div', { class: 'gline' }, line), now,
    g.hint && st.prog.hints[key] && !done ? h('div', { class: 'hint', html: g.hint }) : null, sol));
}
function useSolution(g) {
  if (!onGoalSeq(g)) { pushUndo(); setWorkspace(C.parseSequent(g.seq || st.step.seq), C.Hole()); }
  if (g.type === 'arrow') { $('arrowIn').value = g.solution; renderWork(); $('arrowIn').focus(); return; }
  try { commit(C.parseTerm(g.solution)); } catch (e) { toast(e.message); }
}

// ------------------------------------------------------------------ the workspace model
function setWorkspace(seq, raw, quiet) {
  st.hyps = seq.hyps; st.goal = seq.goal;
  st.ask = null; st.sel = null;
  try { st.e = C.elaborate(raw, st.hyps, st.goal); st.raw = C.toRaw(st.e.root); }
  catch (e) { st.e = C.elaborate(C.Hole(), st.hyps, st.goal); st.raw = C.Hole(); if (!quiet) toast(e.message); }
  st.textDirty = st.scriptDirty = false;
  st.lastNorm = null;
  const am = document.getElementById('arrowMsg');
  if (am) { am.textContent = ''; am.className = 'msg'; }
  autoSelect();
}
function pushUndo() { st.undo.push({ seq: seqKey(st.hyps, st.goal), raw: st.raw }); if (st.undo.length > 100) st.undo.shift(); }
// Replace the whole term (already checked or not). Returns false on a type error.
function commit(raw, from) {
  let e;
  try { e = C.elaborate(raw, st.hyps, st.goal); } catch (err) { toast(err.message); return false; }
  pushUndo();
  st.e = e; st.raw = C.toRaw(e.root); st.ask = null;
  if (from !== 'text') st.textDirty = false;
  if (from !== 'script') st.scriptDirty = false;
  autoSelect(from);
  checkGoals();
  renderStep(); renderWork(from); saveAll();
  return true;
}
// Fill the hole number n with a raw term.
function fillHole(n, raw) {
  const hole = st.e.holes.find(x => x.n === n);
  if (!hole) return false;
  const before = st.e.holes.map(x => x.path.join('.'));
  const ok = commit(C.setAt(st.raw, hole.path, raw));
  if (ok) {
    // select the first new goal inside what was just placed, else the first open goal
    const fresh = st.e.holes.find(x => x.path.join('.').startsWith(hole.path.join('.')) && !before.includes(x.path.join('.')) || x.path.join('.') === hole.path.join('.'));
    st.sel = fresh ? fresh.n : (st.e.holes[0] ? st.e.holes[0].n : null);
    renderWork();
  }
  return ok;
}
function autoSelect() {
  if (!st.e) return;
  if (typeof st.sel === 'number' && st.e.holes.some(x => x.n === st.sel)) return;
  if (typeof st.sel === 'string' && findNode(st.sel)) return;
  st.sel = st.e.holes.length ? st.e.holes[0].n : null;
}
function findNode(id, n) {
  n = n || (st.e && st.e.root);
  if (!n) return null;
  if (n.id === id) return n;
  for (const k of C.KIDS[n.k] || []) { const r = findNode(id, n[k]); if (r) return r; }
  return null;
}
function applyToHole(n, payload) {
  const hole = st.e.holes.find(x => x.n === n);
  if (!hole) return;
  st.sel = n;
  try {
    if (payload.hyp) { fillHole(n, C.useHyp(payload.hyp, hole)); return; }
    const R = C.RULES.find(r => r.id === payload.rule);
    if (R.ask) { st.ask = { rule: R.id, n }; renderWork(); const i = $('askIn'); if (i) i.focus(); return; }
    fillHole(n, C.applyRule(R.id, hole));
  } catch (e) { toast(e.message); renderWork(); }
}

// Can each open goal still be proved? (cached by sequent)
const provable = new Map();
function canProve(hole) {
  const k = seqKey(hole.ctx, hole.ty);
  if (!provable.has(k)) {
    const r = C.search(hole.ctx, hole.ty, 6000);
    provable.set(k, r.unknown ? null : !!r.term);
  }
  return provable.get(k);
}
function dot(hole) {
  const p = canProve(hole);
  return h('span', { class: 'dot' + (p === true ? ' yes' : p === false ? ' no' : ''),
    title: p === true ? 'This goal can still be proved' : p === false ? 'This goal can\'t be proved from its hypotheses: clear a step and choose differently' : 'Not sure (the search gave up)' });
}

// ------------------------------------------------------------------ rendering the workspace
function hidden(panel) {
  const s = st.step;
  if (!s.hide || !s.hide.includes(panel) || !s.predict) return false;
  return st.prog.answers[s.id + ':' + s.predict] == null;
}
function renderWork(from) {
  rc($('seq'), C.showSequent(st.hyps, st.goal, 'logic'));
  $('undoBtn').disabled = !st.undo.length;
  $('seqMode').checked = st.seqMode;
  $('rawArrow').checked = st.rawArrow;
  renderProof();
  renderGoalBar();
  for (const b of document.querySelectorAll('.segb[data-tab]')) b.classList.toggle('on', b.dataset.tab === st.tab);
  for (const t of ['term', 'text', 'script']) $('pane-' + t).hidden = st.tab !== t;
  const hp = hidden('program'), ha = hidden('arrow');
  $('progVeil').hidden = !hp; $('progBody').hidden = hp;
  $('arrowVeil').hidden = !ha; $('arrowBody').hidden = ha;
  renderTerm();
  if (from !== 'text' && !st.textDirty) { $('termText').value = C.showTerm(C.toRaw(st.e.root)).replace(/\?\d+/g, '?'); $('textMsg').textContent = ''; $('textMsg').className = 'msg'; }
  if (from !== 'script' && !st.scriptDirty) { $('script').value = C.toScript(st.hyps, st.goal, C.toRaw(st.e.root)); $('scriptMsg').textContent = ''; $('scriptMsg').className = 'msg'; }
  renderArrow();
}

// --- proof tree (Gentzen style: assumptions at the leaves)
const RULE_NAME = { lam: '→I', app: '→E', pair: '∧I', fst: '∧E₁', snd: '∧E₂', inl: '∨I₁', inr: '∨I₂', case: '∨E', absurd: '⊥E', unit: '⊤I' };
const PREMS = { lam: ['body'], app: ['f', 'a'], pair: ['a', 'b'], fst: ['t'], snd: ['t'], inl: ['t'], inr: ['t'], absurd: ['t'], case: ['t', 'u', 'v'], unit: [] };
function ctxSpan(ctx) {
  if (!st.seqMode) return null;
  return h('span', { class: 'ctx', text: (ctx.length ? ctx.map(c => c.x + ':' + L(c.ty)).join(', ') + ' ' : '') + '⊢ ' });
}
function proofEl(n) {
  if (n.k === 'hole') {
    const g = h('span', { class: 'pt-goal' + (st.sel === n.n ? ' sel' : ''), dataset: { nid: n.id, hole: n.n }, title: 'Goal ?' + n.n + ': drop a rule or a hypothesis here, or tap to select',
      onclick: () => { st.sel = n.n; st.ask = null; renderWork(); } },
    dot(n), ctxSpan(n.ctx), L(n.ty), h('span', { class: 'gnum', text: '?' + n.n }));
    return h('div', { class: 'pt' }, g);
  }
  if (n.k === 'var') {
    let i = n.ctx.length - 1; while (n.ctx[i].x !== n.x) i--;
    const bound = i >= st.hyps.length;
    if (!st.seqMode) {
      return h('div', { class: 'pt' }, h('span', { class: 'pt-leaf' + (bound ? ' bound' : '') + (st.sel === n.id ? ' sel' : ''), dataset: { nid: n.id },
        title: bound ? `Assumption ${n.x}, discharged below` : `Hypothesis ${n.x}`, onclick: () => selectNode(n) },
      bound ? '[' + L(n.ty) + ']' : L(n.ty), h('sup', { text: n.x })));
    }
  }
  const kids = (PREMS[n.k] || []).map(k => proofEl(n[k]));
  let rule = RULE_NAME[n.k] || 'hyp';
  const sup = n.k === 'lam' ? n.x : n.k === 'case' ? n.x + ',' + n.y : n.k === 'var' ? n.x : null;
  return h('div', { class: 'pt' },
    h('div', { class: 'pt-prems' }, kids),
    h('div', { class: 'pt-bar' }, h('span', { class: 'pt-rule' }, rule, sup ? h('sup', { text: sup }) : null)),
    h('span', { class: 'pt-concl' + (st.sel === n.id ? ' sel' : ''), dataset: { nid: n.id }, title: 'Tap to select this step', onclick: () => selectNode(n) }, ctxSpan(n.ctx), L(n.ty)));
}
function selectNode(n) { st.sel = n.id; st.ask = null; renderWork(); }
function renderProof() {
  rc($('proof'), proofEl(st.e.root));
}

// --- the goal bar: what you can do to the selected goal (or step)
function renderGoalBar() {
  const bar = $('goalBar');
  if (st.e.complete && typeof st.sel !== 'string') {
    rc(bar, h('div', { class: 'done-msg', text: '✓ Proof complete: no goals left.' }));
    return;
  }
  if (typeof st.sel === 'string') {
    const n = findNode(st.sel);
    if (!n) { st.sel = null; return renderGoalBar(); }
    rc(bar, h('div', { class: 'gb-line' },
      h('span', { class: 'gb-lbl', text: 'Step' }),
      h('span', { class: 'mono', text: (RULE_NAME[n.k] || 'hypothesis ' + n.x) + ' proving ' + L(n.ty) }),
      h('button', { class: 'btn sm', text: 'Clear this step', onclick: () => { const ok = commit(C.setAt(st.raw, n.path, C.Hole())); if (ok) { const h0 = st.e.holes.find(x => x.path.join('.') === n.path.join('.')); st.sel = h0 ? h0.n : null; renderWork(); } } }),
      h('button', { class: 'btn sm ghost', text: 'Back to goals', onclick: () => { st.sel = null; autoSelect(); renderWork(); } })));
    return;
  }
  const hole = st.e.holes.find(x => x.n === st.sel) || st.e.holes[0];
  if (!hole) { rc(bar); return; }
  st.sel = hole.n;
  const lines = [];
  const p = canProve(hole);
  lines.push(h('div', { class: 'gb-line' }, h('span', { class: 'gb-lbl', text: 'Goal ?' + hole.n }),
    h('span', { class: 'mono' }, C.showSequent(hole.ctx, hole.ty, 'logic')), dot(hole),
    p === false ? h('span', { class: 'bad small', text: 'can\'t be proved from here' }) : null));
  lines.push(h('div', { class: 'gb-line' }, h('span', { class: 'gb-lbl', text: 'Rules' }),
    C.RULES.map(R => {
      const off = R.fits && !R.fits(hole.ty);
      const s = C.RULE_SCHEMA[R.id];
      const chip = h('button', { class: 'chip rule' + (off ? ' off' : ''), text: R.name, title: `${R.name}: ${R.logic}. ${s[0] ? s[0] + '  ⟹  ' : ''}${s[1]}. In the program: ${R.term}` });
      chip.addEventListener('pointerdown', e => startDrag(e, { rule: R.id, label: R.name }));
      chip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyToHole(hole.n, { rule: R.id }); } });
      return chip;
    })));
  if (hole.ctx.length) {
    const seen = new Set();
    const hyps = hole.ctx.slice().reverse().filter(c => !seen.has(c.x) && seen.add(c.x)).reverse();
    lines.push(h('div', { class: 'gb-line' }, h('span', { class: 'gb-lbl', text: 'Use' }),
      hyps.map(c => {
        const chip = h('button', { class: 'chip hyp', text: c.x + ' : ' + L(c.ty), title: `Use ${c.x} on the goal: directly, or by applying, projecting or splitting it` });
        chip.addEventListener('pointerdown', e => startDrag(e, { hyp: c.x, label: c.x }));
        chip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyToHole(hole.n, { hyp: c.x }); } });
        return chip;
      })));
  }
  if (st.ask && st.ask.n === hole.n) lines.push(renderAsk(hole));
  const fillIn = h('input', { type: 'text', id: 'fillIn', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', placeholder: 'or type a program for ?' + hole.n, 'aria-label': 'Fill the goal with a program' });
  const fill = () => {
    if (!fillIn.value.trim()) return;
    try { if (fillHole(hole.n, C.parseTerm(fillIn.value))) fillIn.value = ''; } catch (e) { toast(e.message); }
  };
  fillIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fill(); } });
  lines.push(h('div', { class: 'fill' }, h('span', { class: 'gb-lbl', text: 'Program' }), fillIn, h('button', { class: 'btn sm', text: 'Fill', onclick: fill })));
  rc(bar, lines);
}
const ASK_TEXT = {
  impE: ['→E: which premise A will you prove (with A → goal)?', 'A'],
  andE1: ['∧E₁: the goal is the left part of which conjunction? Give the right part B.', 'B'],
  andE2: ['∧E₂: the goal is the right part of which conjunction? Give the left part A.', 'A'],
  orE: ['∨E: which disjunction do you split into cases?', 'A \\/ B']
};
function renderAsk(hole) {
  const [q, ph] = ASK_TEXT[st.ask.rule];
  const inp = h('input', { type: 'text', id: 'askIn', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', placeholder: ph });
  const go = T => {
    try { fillHole(hole.n, C.applyRule(st.ask.rule, hole, T)); } catch (e) { toast(e.message); }
  };
  const submit = () => { try { go(C.parseType(inp.value)); } catch (e) { toast(e.message); } };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } if (e.key === 'Escape') { st.ask = null; renderWork(); } });
  const sug = C.suggest(st.ask.rule, hole);
  return h('div', { class: 'ask' }, h('span', { text: q }),
    sug.map(T => h('button', { class: 'sugg', text: L(T), title: 'Use ' + L(T), onclick: () => go(T) })),
    inp, h('button', { class: 'btn sm pri', text: 'OK', onclick: submit }),
    h('button', { class: 'btn sm ghost', text: 'Cancel', onclick: () => { st.ask = null; renderWork(); } }));
}

// --- the program
function partsEl(p) {
  if (typeof p === 'string') return p;
  const kids = p.kids.map(partsEl);
  if (p.hole) {
    const n = p.hole;
    return h('span', { class: 'hole-chip' + (st.sel === n ? ' sel' : ''), dataset: { nid: p.id, hole: n }, title: 'Goal ?' + n, onclick: () => { st.sel = n; st.ask = null; renderWork(); } }, kids);
  }
  return p.id ? h('span', { dataset: { nid: p.id }, title: p.tip || null }, kids) : h('span', {}, kids);
}
function renderTerm() {
  rc($('term'), partsEl(C.termParts(st.e.root, 0)));
  const raw = C.toRaw(st.e.root), k = C.countRedexes(raw);
  const norm = $('norm');
  if (k) {
    rc(norm, h('span', { text: `${k} detour${k > 1 ? 's' : ''} (β-redex${k > 1 ? 'es' : ''}) left.` }),
      h('button', { class: 'btn sm pri', text: 'Step', title: 'Remove one detour: run the program one step', onclick: () => normStep(false) }),
      h('button', { class: 'btn sm', text: 'Normalise', title: 'Remove every detour', onclick: () => normStep(true) }),
      st.lastNorm ? h('span', { class: 'last', text: 'Last step: ' + st.lastNorm }) : null);
  } else {
    rc(norm, st.lastNorm ? h('span', { class: 'last', text: 'Last step: ' + st.lastNorm + '. No detours left: this proof is normal.' }) : null);
  }
}
function normStep(all) {
  const raw = C.toRaw(st.e.root);
  let t = raw, last = null;
  do { const s = C.step(t); if (!s) break; t = s.term; last = s.rule; } while (all);
  if (!last) return;
  st.lastNorm = C.RULE_TEXT[last];
  commit(t);
}

// --- the arrow
function renderArrow() {
  const root = st.e.root;
  const closedLam = !st.hyps.length && root.k === 'lam';
  const main = closedLam ? C.toArrow(root.body) : C.toArrow(root);
  const dom = closedLam ? root.A : C.ctxObj(st.hyps), cod = closedLam ? root.ty.b : st.goal;
  const simp = C.simplify(main);
  const shown = st.rawArrow ? main : simp.m;
  rc($('arrowSig'), h('b', { text: C.showTy(dom, 'object') }), ' → ', h('b', { text: C.showTy(cod, 'object') }),
    h('span', { class: 'dim', text: closedLam ? '   (the proof of ' + L(st.goal) + ', uncurried)' : st.hyps.length ? '   (hypotheses → goal)' : '   (a point: an arrow out of 1)' }));
  rc($('arrow'), partsEl(arrowTips(C.arrowParts(shown))));
  const more = [];
  if (closedLam) {
    const pt = C.simplify(C.toArrow(root));
    more.push(h('div', { class: 'more' }, 'As a point 1 → ', h('code', { text: C.showTy(st.goal, 'object') }), ': ',
      partsEl(arrowTips(C.arrowParts(st.rawArrow ? C.toArrow(root) : pt.m)))));
  }
  if (!st.rawArrow && simp.steps.length) {
    const counts = new Map();
    for (const s of simp.steps) counts.set(s.law, (counts.get(s.law) || 0) + 1);
    more.push(h('details', { class: 'more' }, h('summary', { text: `Simplified by ${simp.steps.length} equation${simp.steps.length > 1 ? 's' : ''} of the category` }),
      h('ul', { class: 'laws' }, [...counts].map(([law, n]) => h('li', {}, h('code', { text: C.LAWS[law][0] }), ' ', h('span', { class: 'dim', text: C.LAWS[law][1] + (n > 1 ? ' ×' + n : '') }))))));
  }
  rc($('arrowMore'), more);
}
function arrowTips(p) {
  if (typeof p === 'string') return p;
  return Object.assign({}, p, { kids: p.kids.map(arrowTips), tip: p.tip });
}
const KEYS = [['π₁', 'π₁'], ['π₂', 'π₂'], ['∘', ' ∘ '], ['⟨ , ⟩', '⟨,⟩'], ['[ , ]', '[,]'], ['Λ( )', 'Λ()'], ['ev', 'ev'], ['id', 'id'], ['!', '!'], ['ι₁', 'ι₁'], ['ι₂', 'ι₂'], ['¡', '¡'], ['dist', 'dist']];
function renderKeys() {
  rc($('arrowKeys'), KEYS.map(([label, ins]) => h('button', { class: 'key', type: 'button', text: label, title: 'Insert ' + label.replace(/ /g, ''),
    onclick: () => {
      const i = $('arrowIn'), a = i.selectionStart ?? i.value.length, b = i.selectionEnd ?? a;
      const inner = ins.length > 2 && /^[⟨[Λ]/.test(ins) ? ins.indexOf(ins[0] === 'Λ' ? '(' : ins[0]) + 1 : ins.length;
      i.value = i.value.slice(0, a) + ins + i.value.slice(b);
      i.focus(); i.setSelectionRange(a + inner, a + inner);
    } })));
}
function submitArrow() {
  const text = $('arrowIn').value.trim(), msg = $('arrowMsg');
  if (!text) return;
  let r;
  try { r = C.arrowToTerm(text, st.hyps, st.goal); }
  catch (e) { msg.className = 'msg bad'; msg.textContent = e.message; return; }
  if (!commit(r.term)) return;
  msg.className = 'msg ok';
  msg.textContent = `Read as the program ${C.showTerm(r.term)}` + (r.how === 'uncurried' ? ` (as an arrow ${C.showTy(r.dom, 'object')} → ${C.showTy(r.cod, 'object')})` : '');
  let newly = false;
  for (const g of st.step.goals) {
    if (g.type !== 'arrow' || !onGoalSeq(g)) continue;
    if (g.test && !g.test(r)) {
      msg.textContent += g.id === 'a1' && st.step.id === 'points' ? '. That is the arrow A → A; this goal asks for the point 1 → (A ⇒ A).' : '';
      continue;
    }
    if (!st.prog.done[gkey(g)]) { st.prog.done[gkey(g)] = true; flashed = gkey(g); newly = true; }
  }
  if (newly) { renderNav(); renderStep(); saveAll(); }
}

// ------------------------------------------------------------------ text and script
const onText = debounce(() => {
  const msg = $('textMsg');
  let raw;
  try { raw = C.parseTerm($('termText').value); } catch (e) { msg.className = 'msg bad'; msg.textContent = e.message; return; }
  try { C.elaborate(raw, st.hyps, st.goal); } catch (e) { msg.className = 'msg bad'; msg.textContent = e.message; return; }
  msg.className = 'msg ok'; msg.textContent = 'Checks.';
  if (C.termKey(raw) === C.termKey(st.raw)) return;
  commit(raw, 'text');
}, 350);
const onScript = debounce(() => {
  const msg = $('scriptMsg');
  const r = C.fromScript($('script').value);
  if (!r.ok) { msg.className = 'msg bad'; msg.textContent = r.error + (r.tok ? ` (line ${r.tok.line})` : ''); return; }
  try { C.elaborate(r.term, r.hyps, r.goal); } catch (e) { msg.className = 'msg bad'; msg.textContent = e.message; return; }
  msg.className = 'msg ok'; msg.textContent = 'Checks.';
  const same = seqKey(r.hyps, r.goal) === seqKey(st.hyps, st.goal);
  if (same && C.termKey(r.term) === C.termKey(st.raw)) return;
  if (!same) { pushUndo(); st.hyps = r.hyps; st.goal = r.goal; st.sel = null; }
  commit(r.term, 'script');
}, 450);
function renderWords() {
  rc($('words'), h('table', { class: 'wtab' }, Object.entries(C.VOCAB).map(([n, w]) =>
    h('tr', {}, h('td', {}, h('code', { text: n })), h('td', { class: 'dim mono', text: w.sig }), h('td', { text: w.doc })))),
  h('p', { class: 'dim small' }, 'Unknown words are names (hypotheses, type variables). Core words like dup and swap also work. ', h('a', { href: '../reference/#chl-script', text: 'Full reference' })));
}

// ------------------------------------------------------------------ drag and drop
let drag = null;
function startDrag(e, payload) {
  if (e.button != null && e.button !== 0) return;
  drag = { payload, x: e.clientX, y: e.clientY, moved: false, ghost: null, over: null };
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd, { once: true });
  window.addEventListener('pointercancel', cancelDrag, { once: true });
}
function targetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return el && el.closest('[data-hole]');
}
function onDragMove(e) {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
  if (!drag.moved) { drag.moved = true; drag.ghost = h('div', { class: 'drag-ghost', text: drag.payload.label }); document.body.append(drag.ghost); }
  e.preventDefault();
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
  const t = targetAt(e.clientX, e.clientY);
  if (drag.over && drag.over !== t) drag.over.classList.remove('drop');
  if (t) t.classList.add('drop');
  drag.over = t;
}
function onDragEnd(e) {
  window.removeEventListener('pointermove', onDragMove);
  const d = drag; drag = null;
  if (!d) return;
  if (d.ghost) d.ghost.remove();
  if (d.over) d.over.classList.remove('drop');
  if (!d.moved) { if (typeof st.sel === 'number') applyToHole(st.sel, d.payload); return; }
  const t = targetAt(e.clientX, e.clientY);
  if (t) applyToHole(Number(t.dataset.hole), d.payload);
}
function cancelDrag() {
  window.removeEventListener('pointermove', onDragMove);
  if (drag && drag.ghost) drag.ghost.remove();
  if (drag && drag.over) drag.over.classList.remove('drop');
  drag = null;
}

// ------------------------------------------------------------------ linked highlighting
let lit = null;
function highlight(id) {
  if (id === lit) return;
  for (const el of document.querySelectorAll('[data-nid].hl')) el.classList.remove('hl');
  lit = id;
  if (id) for (const el of document.querySelectorAll(`#work [data-nid="${id}"]`)) el.classList.add('hl');
}

// ------------------------------------------------------------------ wiring
function init() {
  const first = loadAll();
  renderKeys(); renderWords();
  $('work').addEventListener('pointerover', e => { const t = e.target.closest('[data-nid]'); highlight(t ? t.dataset.nid : null); });
  $('work').addEventListener('pointerleave', () => highlight(null));
  document.querySelectorAll('.segb[data-tab]').forEach(b => b.addEventListener('click', () => { st.tab = b.dataset.tab; saveAll(); renderWork(); }));
  $('seqMode').addEventListener('change', e => { st.seqMode = e.target.checked; saveAll(); renderWork(); });
  $('rawArrow').addEventListener('change', e => { st.rawArrow = e.target.checked; saveAll(); renderWork(); });
  $('termText').addEventListener('input', () => { st.textDirty = true; onText(); });
  $('termText').addEventListener('blur', () => { st.textDirty = false; });
  $('script').addEventListener('input', () => { st.scriptDirty = true; onScript(); });
  $('script').addEventListener('blur', () => { st.scriptDirty = false; });
  $('arrowForm').addEventListener('submit', e => { e.preventDefault(); submitArrow(); });
  $('undoBtn').addEventListener('click', () => {
    const u = st.undo.pop(); if (!u) return;
    setWorkspace(C.parseSequent(u.seq), u.raw, true);
    renderStep(); renderWork(); saveAll();
  });
  $('clearBtn').addEventListener('click', () => { st.lastNorm = null; commit(C.Hole()); });
  $('goalBtn').addEventListener('click', () => {
    $('goalEdit').hidden = !$('goalEdit').hidden;
    $('goalIn').value = seqKey(st.hyps, st.goal);
    $('goalErr').textContent = '';
    if (!$('goalEdit').hidden) $('goalIn').focus();
  });
  $('goalCancel').addEventListener('click', () => { $('goalEdit').hidden = true; });
  $('goalEdit').addEventListener('submit', e => {
    e.preventDefault();
    let s;
    try { s = C.parseSequent($('goalIn').value); } catch (err) { $('goalErr').textContent = err.message; return; }
    pushUndo(); st.lastNorm = null;
    setWorkspace(s, C.Hole());
    $('goalEdit').hidden = true;
    renderStep(); renderWork(); saveAll();
  });
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undoBtn').click(); }
  });
  openStep(first || LS.STEPS[0].id);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
