// User interface for the universal gates exploration: guided steps, the trap
// list, the circuit board (drag and drop), the truth-table editor and the
// postfix script, all kept in sync. See docs/gates.md.
(function () {
'use strict';
const L = Logic, GS = GateScript, LS = GateLessons;
const $ = id => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const KEY = 'computer_science_explorations-gates';

// ------------------------------------------------------------------ helpers
function setAttrs(e, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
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
function S(tag, attrs, ...kids) {
  const e = document.createElementNS(SVGNS, tag);
  setAttrs(e, attrs);
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const rc = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const sym = (k, d) => L.sym(k, d);
const LETTERS = GS.INPUTS;
const valClass = (k, d) => d == null ? 'v-x' : k === 2 ? 'v' + d : ['v-m', 'v-0', 'v-p'][d];

// ------------------------------------------------------------------ state
const st = {
  step: null,        // the current step object
  ws: null,          // { k, constants, gates, circuits: { id: circuit }, cid, sel, tab }
  prog: { done: {}, answers: {}, known: {}, found: {}, opened: {}, hints: {} },
  saved: {},         // stepId → saved workspace
  probe: null,       // circuit table row shown on the wires
  sel: null,         // selected node on the board
  pending: null,     // tapped port waiting for its partner
  trapOpen: null,    // trap id whose details are showing
  famOpen: {},       // trap families unfolded by hand
  census: {}         // cached census results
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
    st.saved[st.step.id] = packWs(st.ws);
    localStorage.setItem(KEY, JSON.stringify({ step: st.step.id, prog: st.prog, saved: st.saved }));
  } catch (e) { /* ignore */ }
}, 300);
function packWs(ws) {
  const circuits = {};
  for (const [id, c] of Object.entries(ws.circuits)) circuits[id] = GS.write({ k: ws.k, constants: true, gates: ws.gates, circuit: c });
  return { gates: GS.write({ k: ws.k, constants: ws.constants, gates: ws.gates }), circuits, cid: ws.cid, sel: ws.sel, tab: ws.tab };
}

// ------------------------------------------------------------------ circuits
function buildGoals(step) { return step.goals.filter(g => g.type === 'build'); }
function targetOf(cid) { const g = st.step.goals.find(x => x.id === cid && x.type === 'build'); return g ? g.target : null; }
function newCircuit(nIn, nOut) {
  const c = { nIn, nodes: new Map(), outputs: new Array(nOut).fill(null), nextId: 1 };
  ensureInputs(c);
  return c;
}
function ensureInputs(c) {
  for (const nd of [...c.nodes.values()]) if (nd.kind === 'in' && nd.i >= c.nIn) removeNode(c, nd.id);
  for (let i = 0; i < c.nIn; i++) {
    if (![...c.nodes.values()].some(nd => nd.kind === 'in' && nd.i === i)) {
      const id = 'n' + c.nextId++;
      c.nodes.set(id, { id, kind: 'in', i });
    }
  }
}
function removeNode(c, id) {
  c.nodes.delete(id);
  for (const nd of c.nodes.values()) if (nd.args) nd.args = nd.args.map(a => a && a.node === id ? null : a);
  c.outputs = c.outputs.map(a => a && a.node === id ? null : a);
}
function fromRead(rc0, nOut, old) {
  const c = { nIn: rc0.nIn, nodes: rc0.nodes, outputs: rc0.outputs.slice(), nextId: rc0.nextId };
  while (c.outputs.length < nOut) c.outputs.push(null);
  ensureInputs(c);
  if (old) {  // keep positions of nodes that are structurally the same
    const ok = keysOf(old), nk = keysOf(c);
    const pos = new Map();
    for (const [id, key] of ok) { const nd = old.nodes.get(id); if (nd && nd.x != null && !pos.has(key)) pos.set(key, [nd.x, nd.y]); }
    for (const [id, key] of nk) { const p = pos.get(key); if (p) { const nd = c.nodes.get(id); nd.x = p[0]; nd.y = p[1]; } }
  }
  return c;
}
function keysOf(c) {
  const memo = new Map();
  const key = id => {
    if (memo.has(id)) return memo.get(id);
    const nd = c.nodes.get(id);
    let k = '?';
    if (nd) k = nd.kind === 'in' ? LETTERS[nd.i] : nd.kind === 'const' ? '#' + nd.d : nd.gate + '(' + nd.args.map(a => a ? key(a.node) + '.' + a.port : '?').join(',') + ')';
    memo.set(id, k);
    return k;
  };
  for (const id of c.nodes.keys()) key(id);
  return memo;
}
/** Fix circuits after the gate set changed (gate removed, renamed or resized). */
function reconcile(ws, renamed) {
  const by = byName(ws);
  for (const c of Object.values(ws.circuits)) {
    for (const nd of [...c.nodes.values()]) {
      if (nd.kind !== 'gate') continue;
      if (renamed && renamed[nd.gate]) nd.gate = renamed[nd.gate];
      const g = by[nd.gate];
      if (!g) { removeNode(c, nd.id); continue; }
      nd.args = Array.from({ length: g.n }, (_, i) => nd.args[i] || null);
    }
    const ports = ref => { if (!ref) return null; const nd = c.nodes.get(ref.node); if (!nd) return null; if (nd.kind === 'gate' && ref.port >= by[nd.gate].m) return null; return ref; };
    for (const nd of c.nodes.values()) if (nd.args) nd.args = nd.args.map(ports);
    c.outputs = c.outputs.map(ports);
  }
}
function byName(ws) { const o = Object.create(null); for (const g of ws.gates) o[g.name] = g; return o; }
function evalC(c) {
  // With constants off, constant nodes count as unconnected.
  const nodes = st.ws.constants ? c.nodes : new Map([...c.nodes].map(([id, nd]) => [id, nd.kind === 'const' ? { id, kind: 'gate', gate: '\u0000', args: [] } : nd]));
  return L.evalCircuit({ nodes, outputs: c.outputs }, byName(st.ws), st.ws.k, c.nIn);
}
function nodeValues(c, row) {
  const k = st.ws.k, by = byName(st.ws), ins = L.rowDigits(k, c.nIn, row);
  const order = L.topo(c) || [], val = new Map();
  const get = ref => { if (!ref) return null; const v = val.get(ref.node); return v ? v[ref.port] : null; };
  for (const id of order) {
    const nd = c.nodes.get(id);
    if (nd.kind === 'in') val.set(id, [ins[nd.i]]);
    else if (nd.kind === 'const') val.set(id, [st.ws.constants ? nd.d : null]);
    else { const g = by[nd.gate]; const a = nd.args.map(get); val.set(id, !g || a.some(x => x == null) ? [] : g.rows[L.rowIndex(k, a)]); }
  }
  return { val, get };
}

// ------------------------------------------------------------------ workspace
function wsFromSetup(step) {
  const r = GS.read(step.setup, { k: step.k });
  if (!r.ok) throw new Error('Bad setup for ' + step.id + ': ' + r.error.message);
  return { k: step.k, constants: r.ws.constants, gates: r.ws.gates, circuits: {}, cid: null, sel: null, tab: 'circuit' };
}
function wsFromSaved(step, s) {
  const r = GS.read(s.gates, { k: step.k });
  if (!r.ok) return null;
  const ws = { k: step.k, constants: r.ws.constants, gates: r.ws.gates, circuits: {}, cid: s.cid, sel: s.sel, tab: s.tab || 'circuit' };
  for (const [id, text] of Object.entries(s.circuits || {})) {
    const cr = GS.read(text, { k: step.k, allowConstants: true });
    if (!cr.ok) continue;
    const t = targetOf.call(null, id);
    ws.circuits[id] = fromRead(cr.ws.circuit, t ? t.m : cr.ws.circuit.outputs.length);
  }
  return ws;
}
function circuitFor(cid) {
  let c = st.ws.circuits[cid];
  if (!c) {
    const t = targetOf(cid);
    c = st.ws.circuits[cid] = newCircuit(t ? t.n : 2, t ? t.m : 1);
  }
  return c;
}
const active = () => circuitFor(st.ws.cid);

function openStep(id, fresh) {
  const step = LS.STEPS.find(s => s.id === id) || LS.STEPS[0];
  st.step = step;
  st.ws = (!fresh && st.saved[step.id] && wsFromSaved(step, st.saved[step.id])) || wsFromSetup(step);
  if (step.reveal) for (const t of step.reveal === 'all' ? L.TRAPS[step.k].map(t => t.id) : step.reveal) st.prog.known[t] = true;
  const builds = buildGoals(step);
  if (!st.ws.cid || (st.ws.cid !== 'free' && !builds.find(g => g.id === st.ws.cid))) {
    const next = builds.find(g => !isDone(g)) || builds[0];
    st.ws.cid = next ? next.id : 'free';
  }
  if (!st.ws.sel || !st.ws.gates.find(g => g.name === st.ws.sel)) { const g = st.ws.gates.find(x => x.name === 'G') || st.ws.gates[0]; st.ws.sel = g ? g.name : null; }
  st.probe = null; st.sel = null; st.pending = null; st.trapOpen = null;
  renderNav();
  setTab(st.ws.tab || 'circuit', true);
  renderAll();
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------------ goals
const gkey = g => st.step.id + '.' + g.id;
function isDone(g, step) {
  const s = step || st.step;
  if (g.impossible) { const i = s.goals.indexOf(g); const q = s.goals.slice(i + 1).find(x => x.type === 'quiz'); return !!(q && st.prog.done[s.id + '.' + q.id]); }
  return !!st.prog.done[s.id + '.' + g.id];
}
function stepDone(step) { return step.goals.length > 0 && step.goals.every(g => isDone(g, step)); }
function makeCtx() {
  const ws = st.ws;
  return {
    ws, analysis: L.analyse(ws.gates, ws.k, { constants: ws.constants }),
    known: id => !!st.prog.known[id],
    found: (key, n) => (st.prog.found[key] || []).length >= n
  };
}
function checkGoals() {
  let changed = false;
  // Remember every 2-input binary gate found that is universal alone.
  for (const g of st.ws.gates) if (g.k === 2 && g.n === 2 && g.m === 1 && L.analyse([g], 2, {}).universal) {
    const list = st.prog.found.sheffer2 = st.prog.found.sheffer2 || [];
    const t = L.tableText(g);
    if (!list.includes(t)) { list.push(t); changed = true; }
  }
  const ctx = makeCtx();
  for (const g of st.step.goals) {
    if (g.impossible || st.prog.done[gkey(g)]) continue;
    let ok = false;
    if (g.type === 'find') ok = !!g.test(ctx);
    else if (g.type === 'build') ok = buildMatches(g);
    if (ok) { st.prog.done[gkey(g)] = true; changed = true; flash(g); }
  }
  if (changed) { saveAll(); renderNav(); }
  return ctx;
}
function buildMatches(g) {
  const c = st.ws.circuits[g.id];
  if (!c || (g.needConstants && !st.ws.constants)) return false;
  const res = evalC(c);
  if (res.error || c.outputs.length !== g.target.m) return false;
  if (!res.rows.every((row, r) => row.every((d, j) => d === g.target.rows[r][j]))) return false;
  if (g.only) {
    const seen = new Set();
    const walk = ref => { if (!ref || seen.has(ref.node)) return true; seen.add(ref.node); const nd = c.nodes.get(ref.node); if (nd.kind === 'gate' && !g.only.includes(nd.gate)) return false; return (nd.args || []).every(walk); };
    if (!c.outputs.every(walk)) return false;
  }
  return true;
}
let flashed = null;
function flash(g) { flashed = gkey(g); setTimeout(() => { flashed = null; }, 1600); }

// ------------------------------------------------------------------ nav + step card
function renderNav() {
  const groups = [[2, 'Binary'], [3, 'Ternary']];
  rc($('stepsNav'), groups.map(([k, label]) => h('div', { class: 'nav-group' },
    h('span', { class: 'nav-label', text: label }),
    LS.STEPS.filter(s => s.k === k).map((s, i) => h('button', {
      class: 'sbtn' + (st.step && st.step.id === s.id ? ' on' : '') + (stepDone(s) ? ' done' : ''),
      title: s.title, onclick: () => openStep(s.id)
    }, h('span', { class: 'snum', text: stepDone(s) ? '✓' : String(i + 1) }), s.short)))));
}
function goalLabel(g) {
  if (g.label) return g.label;
  if (g.type === 'build') return `Build ${g.target.name}` + (g.impossible ? '?' : '');
  return '';
}
function renderStep(ctx) {
  const s = st.step;
  const goals = [];
  let hideAfter = null;  // questions after an impossible goal wait for "I think it's impossible"
  for (const g of s.goals) {
    if (g.type === 'quiz' && hideAfter && !st.prog.opened[hideAfter]) continue;
    if (g.impossible) hideAfter = gkey(g);
    goals.push(renderGoal(g));
  }
  const all = stepDone(s);
  const idx = LS.STEPS.indexOf(s), next = LS.STEPS[idx + 1];
  rc($('stepCard'),
    h('h2', {}, h('span', { class: 'track', text: s.k === 2 ? 'Binary' : 'Ternary' }), s.title),
    s.text.map(p => h('p', { html: p })),
    goals.length ? h('ol', { class: 'goals' }, goals) : null,
    all && s.outro ? h('p', { class: 'outro', html: s.outro }) : null,
    !all && s.outro && s.goals.every(g => g.type !== 'quiz' || isDone(g)) && s.goals.some(g => g.impossible && isDone(g)) ? h('p', { class: 'outro', html: s.outro }) : null,
    h('div', { class: 'step-foot' },
      h('button', { class: 'btn sm ghost', text: 'Reset step', title: 'Put this step back as it started', onclick: () => { delete st.saved[s.id]; openStep(s.id, true); saveAll(); } }),
      h('span', { class: 'spacer' }),
      next ? h('button', { class: 'btn' + (all ? ' pri' : ''), text: 'Next: ' + next.short + ' →', onclick: () => openStep(next.id) }) : null));
  void ctx;
}
function renderGoal(g) {
  const done = isDone(g), key = gkey(g);
  const cls = 'goal' + (done ? ' done' : '') + (g.impossible ? ' imp' : '') + (flashed === key ? ' flash' : '') + (g.type === 'build' && st.ws.cid === g.id ? ' cur' : '');
  const mark = h('span', { class: 'gmark', text: done ? (g.impossible ? '✗' : '✓') : '○', title: done ? (g.impossible ? "Can't be done, and now you know why" : 'Done') : '' });
  if (g.type === 'quiz') {
    const ans = st.prog.answers[key];
    return h('li', { class: cls + ' quiz' }, mark, h('div', { class: 'gbody' },
      h('div', { class: 'q', text: g.q }),
      h('div', { class: 'opts' }, g.options.map((o, i) => h('button', {
        class: 'opt' + (ans === i ? (o.ok ? ' right' : ' wrong') : '') , text: o.t,
        onclick: () => {
          st.prog.answers[key] = i;
          if (o.ok) { st.prog.done[key] = true; for (const t of g.reveal || []) st.prog.known[t] = true; }
          saveAll(); renderAll(); renderNav();
        }
      }))),
      ans != null ? h('div', { class: 'why ' + (g.options[ans].ok ? 'ok' : 'bad'), html: g.options[ans].why }) : null));
  }
  const kids = [h('span', { class: 'glabel', text: goalLabel(g) })];
  if (g.type === 'build' && st.ws.cid !== g.id) kids.push(h('button', { class: 'link', text: 'open', onclick: () => { st.ws.cid = g.id; st.probe = null; setTab('circuit'); renderAll(); saveAll(); } }));
  if (g.hint && !done) kids.push(h('button', { class: 'link', text: st.prog.hints[key] ? 'hide hint' : 'hint', onclick: () => { st.prog.hints[key] = !st.prog.hints[key]; renderAll(); saveAll(); } }));
  if (g.impossible && !st.prog.opened[key]) kids.push(h('button', { class: 'link strong', text: 'I think it can\'t be done', onclick: () => { st.prog.opened[key] = true; renderAll(); saveAll(); } }));
  return h('li', { class: cls, onclick: g.type === 'build' ? e => { if (e.target.closest('button')) return; st.ws.cid = g.id; st.probe = null; setTab('circuit'); renderAll(); saveAll(); } : null }, mark,
    h('div', { class: 'gbody' }, h('div', { class: 'gline' }, kids),
      g.hint && st.prog.hints[key] && !done ? h('div', { class: 'hint', html: g.hint }) : null));
}

// ------------------------------------------------------------------ traps
function renderTraps(ctx) {
  const k = st.ws.k, A = ctx.analysis;
  const stuck = A.traps.filter(t => t.stuck);
  const known = id => !!st.prog.known[id];
  const verdict = !st.ws.gates.length ? h('div', { class: 'verdict', text: 'No gates yet.' })
    : A.universal ? h('div', { class: 'verdict good' }, h('b', { text: 'Universal.' }), ' Every trap is broken by some gate', st.ws.constants ? ' or constant.' : '.')
    : h('div', { class: 'verdict stuck' }, h('b', { text: 'Not universal.' }), ` Stuck in ${stuck.length} trap${stuck.length > 1 ? 's' : ''}.`);
  const fams = [], okFams = [];
  const hiddenBroken = A.traps.filter(t => !t.stuck && !known(t.trap.id)).length;
  for (const [fid, fam] of Object.entries(L.FAMILIES)) {
    const rows = A.traps.filter(t => t.trap.fam === fid && (known(t.trap.id) || t.stuck));
    if (!rows.length) continue;
    const anyKnown = rows.some(t => known(t.trap.id));
    const anyStuck = rows.some(t => t.stuck);
    const isOpen = anyStuck || st.famOpen[fid] || rows.some(t => t.trap.id === st.trapOpen);
    if (!isOpen) {  // a family with every trap broken folds into one line
      okFams.push(h('button', { class: 'okfam', title: 'Show these traps', onclick: () => { st.famOpen[fid] = true; renderAll(); } },
        h('span', { class: 'tmark', text: '✓' }), fam.name, rows.length > 1 ? h('span', { class: 'dim', text: ' ' + rows.length }) : null));
      continue;
    }
    fams.push(h('div', { class: 'fam' },
      h('div', { class: 'fam-name' }, anyKnown ? fam.name : 'Not met yet',
        !anyStuck && st.famOpen[fid] ? h('button', { class: 'link', text: 'fold', onclick: () => { delete st.famOpen[fid]; renderAll(); } }) : null),
      h('div', { class: 'tchips' }, rows.map(t => {
        const kn = known(t.trap.id);
        return h('button', {
          class: 'tchip' + (t.stuck ? ' stuck' : ' broken') + (kn ? '' : ' unknown') + (st.trapOpen === t.trap.id ? ' open' : ''),
          title: kn ? t.trap.name : 'A trap you haven\'t met yet. Click to reveal it.',
          onclick: () => { st.prog.known[t.trap.id] = true; st.trapOpen = st.trapOpen === t.trap.id ? null : t.trap.id; saveAll(); renderAll(); }
        }, h('span', { class: 'tmark', text: t.stuck ? '●' : '✓' }), kn ? t.trap.short : '?');
      }))));
  }
  if (okFams.length) fams.push(h('div', { class: 'fam' }, h('div', { class: 'fam-name', text: fams.length ? 'Broken' : 'All broken' }), h('div', { class: 'tchips' }, okFams)));
  const open = st.trapOpen && A.traps.find(t => t.trap.id === st.trapOpen);
  rc($('trapCard'),
    h('div', { class: 'card-head' }, h('h3', { text: 'Traps' }), h('span', { class: 'dim small', text: k === 2 ? '5 for two values' : '18 for three values' })),
    verdict,
    fams,
    hiddenBroken && A.traps.some(t => known(t.trap.id)) ? h('div', { class: 'dim small', text: `${hiddenBroken} more you haven't met, all broken.` }) : null,
    hiddenBroken && !A.traps.some(t => known(t.trap.id)) && A.universal ? h('div', { class: 'dim small', text: 'There are promises a gate set can get stuck in. This set breaks all of them; you\'ll meet them in the next steps.' }) : null,
    open ? trapDetail(open) : null);
}
function trapDetail(row) {
  const t = row.trap, k = t.k;
  const kids = [h('div', { class: 'td-name', text: t.name }), h('p', { text: t.text })];
  if (row.stuck) kids.push(h('p', { class: 'td-status stuck', text: 'Every gate in your set keeps this promise' + (st.ws.constants ? ', and so do the constants.' : '.') }));
  else {
    const b = row.breakers[0];
    if (b.gate.isConst) kids.push(h('p', { class: 'td-status' }, 'Broken by the constant ', h('b', { text: sym(k, b.gate.rows[0][0]) }), '.'));
    else {
      kids.push(h('p', { class: 'td-status' }, 'Broken by ', h('b', { text: b.gate.name + (b.gate.m > 1 ? ` (output ${b.out + 1})` : '') }), '. ', witnessCaption(t)));
      kids.push(witnessTable(b, k));
    }
  }
  return h('div', { class: 'tdetail' }, kids);
}
function witnessCaption(t) {
  const P = L.sym;
  switch (t.fam) {
    case 'keep': return 'Every input is allowed, but the output isn\'t:';
    case 'order': return 'From row 1 to row 2 no input goes down, but the output does:';
    case 'shift': return t.k === 2 ? 'Row 2 flips every input of row 1, but the output doesn\'t flip:' : 'Row 2 rotates every input of row 1, but the output doesn\'t rotate the same way:';
    case 'group': return 'Each input stays in its group from row 1 to row 2, but the output changes group:';
    case 'affine': return `In every input column, row 1 − row 2 + row 3 = row 4 (mod ${t.k}), but not in the output:`;
    case 'apart': { const ids = t.id; void ids; return 'No input column has the two values facing each other, but the output does:'; }
    case 'slupecki': return 'Every input column repeats a value, but the output gives all three:';
  }
  void P; return '';
}
function witnessTable(b, k) {
  const w = b.witness, n = b.gate.n, r = w.out.length;
  return h('table', { class: 'wtable' },
    h('thead', {}, h('tr', {}, r > 1 ? h('th', {}) : null, LETTERS.slice(0, n).map(x => h('th', { text: x })), h('th', { class: 'arrow', text: '→' }), h('th', { text: b.gate.name }))),
    h('tbody', {}, Array.from({ length: r }, (_, p) => h('tr', {},
      r > 1 ? h('td', { class: 'dim', text: 'row ' + (p + 1) }) : null,
      w.cols.map(col => h('td', { class: valClass(k, col[p]), text: sym(k, col[p]) })),
      h('td', { class: 'arrow', text: '→' }),
      h('td', { class: 'out ' + valClass(k, w.out[p]), text: sym(k, w.out[p]) })))));
}

// ------------------------------------------------------------------ gate set bar
function renderSet() {
  const ws = st.ws;
  rc($('gateChips'), ws.gates.map(g => h('span', { class: 'gchip' + (ws.sel === g.name ? ' on' : ''), title: `${g.n} input${g.n > 1 ? 's' : ''}, ${g.m} output${g.m > 1 ? 's' : ''}` },
    h('button', { class: 'gname', text: g.name, onclick: () => { ws.sel = g.name; setTab('gate'); renderAll(); saveAll(); } }),
    h('button', { class: 'gx', text: '×', title: 'Remove ' + g.name, 'aria-label': 'Remove ' + g.name, onclick: () => removeGate(g.name) }))));
  $('constants').checked = !!ws.constants;
  $('constLabel').textContent = 'constants ' + L.LOGICS[ws.k].sym.map(d => d === '-' ? '−' : d).join(' ');
}
function removeGate(name) {
  st.ws.gates = st.ws.gates.filter(g => g.name !== name);
  if (st.ws.sel === name) st.ws.sel = st.ws.gates[0] ? st.ws.gates[0].name : null;
  reconcile(st.ws);
  changed();
}
function freeName(ws) {
  for (const n of ['G', 'H', 'J', 'K', 'P', 'Q', 'R', 'U', 'V', 'W']) if (!ws.gates.find(g => g.name === n)) return n;
  let i = 2; while (ws.gates.find(g => g.name === 'G' + i)) i++; return 'G' + i;
}
function renderAddMenu() {
  const ws = st.ws, have = new Set(ws.gates.map(g => g.name));
  rc($('addMenu'),
    h('button', { class: 'mitem', onclick: () => { const g = L.blankGate(freeName(ws), ws.k, 2, 1); ws.gates.push(g); ws.sel = g.name; closeMenu(); setTab('gate'); changed(); } },
      h('b', { text: 'New gate' }), h('span', { class: 'dim', text: ' blank, 2 inputs' })),
    h('div', { class: 'msep' }),
    LS.LIBRARY[ws.k].map(([name, expr, about]) => h('button', {
      class: 'mitem', disabled: have.has(name) ? true : null,
      onclick: () => { ws.gates.push(GS.gateFromExpr(name, ws.k, expr)); closeMenu(); changed(); }
    }, h('b', { text: name }), h('span', { class: 'dim', text: ' ' + about }))));
}
function closeMenu() { $('addMenu').hidden = true; }

// ------------------------------------------------------------------ board
const GW = 64, PG = 22, NW = 34, NH = 24;
function gateOf(nd) { return nd.kind === 'gate' ? byName(st.ws)[nd.gate] : null; }
function geom(nd) {
  if (nd.kind !== 'gate') return { w: NW, h: NH, ins: [], outs: [[nd.x + NW, nd.y + NH / 2]] };
  const g = gateOf(nd) || { n: nd.args.length, m: 1 };
  const hh = Math.max(g.n, g.m, 1) * PG + 10;
  const ins = Array.from({ length: g.n }, (_, i) => [nd.x, nd.y + hh * (i + 0.5) / g.n]);
  const outs = Array.from({ length: g.m }, (_, j) => [nd.x + GW, nd.y + hh * (j + 0.5) / g.m]);
  return { w: GW, h: hh, ins, outs };
}
function layout(c) {
  const depth = new Map();
  const d = id => {
    if (depth.has(id)) return depth.get(id);
    depth.set(id, 0);
    const nd = c.nodes.get(id);
    let v = 0;
    if (nd && nd.args) for (const a of nd.args) if (a && c.nodes.has(a.node)) v = Math.max(v, d(a.node) + 1);
    depth.set(id, v);
    return v;
  };
  const cols = new Map();
  for (const nd of c.nodes.values()) {
    if (nd.x != null) continue;
    const col = nd.kind === 'gate' ? d(nd.id) : 0;
    if (!cols.has(col)) cols.set(col, []);
    cols.get(col).push(nd);
  }
  for (const [col, list] of cols) {
    let y = 18;
    for (const nd of list) {
      if (nd.kind === 'in') { nd.x = 14; nd.y = 24 + nd.i * 62; continue; }
      if (nd.kind === 'const') { nd.x = 14; nd.y = 24 + c.nIn * 62 + nd.d * 40; continue; }
      while ([...c.nodes.values()].some(o => o !== nd && o.x != null && Math.abs(o.x - (110 + (col - 1) * 116)) < 40 && Math.abs(o.y - y) < 50)) y += 56;
      nd.x = 110 + (col - 1) * 116; nd.y = y; y += 70;
    }
  }
}
function outX(c) {
  let mx = 300;
  for (const nd of c.nodes.values()) mx = Math.max(mx, nd.x + geom(nd).w + 90);
  return mx;
}
function outPos(c, j) { return [outX(c), 24 + j * 62]; }
function portPos(c, ref) {
  const nd = c.nodes.get(ref.node);
  if (!nd) return null;
  return geom(nd).outs[ref.port] || null;
}
function wirePath(x1, y1, x2, y2) {
  const dx = Math.max(28, Math.abs(x2 - x1) / 2);
  return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
}
let drag = null;
function renderBoard() {
  const c = active(), k = st.ws.k;
  layout(c);
  const probe = st.probe != null ? nodeValues(c, st.probe) : null;
  const pv = ref => probe ? probe.get(ref) : undefined;
  const wires = [], nodes = [], labels = [];
  const wire = (ref, x2, y2, key, noLabel) => {
    const p = portPos(c, ref);
    if (!p) return;
    const v = pv(ref);
    wires.push(S('path', { class: 'wire' + (probe ? ' ' + valClass(k, v) : ''), d: wirePath(p[0], p[1], x2, y2), 'data-wire': key }));
    if (probe && v != null && !noLabel) labels.push(S('text', { class: 'wval ' + valClass(k, v), x: x2 - 7, y: y2 - 5, 'text-anchor': 'end', text: sym(k, v) }));
  };
  for (const nd of c.nodes.values()) {
    const G = geom(nd);
    if (nd.args) nd.args.forEach((a, i) => { if (a) wire(a, G.ins[i][0], G.ins[i][1], nd.id + ':' + i); });
  }
  c.outputs.forEach((a, j) => { if (a) { const [x, y] = outPos(c, j); wire(a, x, y + NH / 2, 'out:' + j, true); } });
  for (const nd of c.nodes.values()) {
    const G = geom(nd), sel = st.sel === nd.id;
    const g = gateOf(nd);
    const kids = [];
    if (nd.kind === 'gate') {
      kids.push(S('rect', { class: 'nbox', x: nd.x, y: nd.y, width: G.w, height: G.h, rx: 7 }));
      kids.push(S('text', { class: 'nlabel', x: nd.x + G.w / 2, y: nd.y + G.h / 2 + 4, 'text-anchor': 'middle', text: nd.gate }));
      G.ins.forEach(([x, y], i) => kids.push(S('circle', { class: 'port in' + (nd.args[i] ? ' on' : '') + (isPending('in', nd.id, i) ? ' pend' : ''), cx: x, cy: y, r: 6, dataset: { port: 'in', node: nd.id, j: i } })));
      if (g && g.m > 1) G.outs.forEach(([x, y], j) => kids.push(S('text', { class: 'pnum', x: x - 9, y: y + 3.5, 'text-anchor': 'end', text: j + 1 })));
      if (sel) kids.push(S('g', { class: 'ndel', dataset: { del: nd.id } }, S('circle', { cx: nd.x + G.w, cy: nd.y, r: 8 }), S('text', { x: nd.x + G.w, y: nd.y + 4, 'text-anchor': 'middle', text: '×' })));
    } else {
      const off = nd.kind === 'const' && !st.ws.constants;
      kids.push(S('rect', { class: 'nterm ' + nd.kind + (off ? ' off' : ''), x: nd.x, y: nd.y, width: G.w, height: G.h, rx: 12 }));
      kids.push(S('text', { class: 'tlabel', x: nd.x + G.w / 2, y: nd.y + G.h / 2 + 4, 'text-anchor': 'middle', text: nd.kind === 'in' ? LETTERS[nd.i] : sym(k, nd.d) }));
      if (probe && nd.kind === 'in') kids.push(S('text', { class: 'wval ' + valClass(k, probe.val.get(nd.id)[0]), x: nd.x - 2, y: nd.y - 4, text: '= ' + sym(k, probe.val.get(nd.id)[0]) }));
      if (sel && nd.kind === 'const') kids.push(S('g', { class: 'ndel', dataset: { del: nd.id } }, S('circle', { cx: nd.x + G.w, cy: nd.y, r: 8 }), S('text', { x: nd.x + G.w, y: nd.y + 4, 'text-anchor': 'middle', text: '×' })));
    }
    G.outs.forEach(([x, y], j) => kids.push(S('circle', { class: 'port out' + (isPending('out', nd.id, j) ? ' pend' : ''), cx: x, cy: y, r: 6, dataset: { port: 'out', node: nd.id, j } })));
    nodes.push(S('g', { class: 'node ' + nd.kind + (sel ? ' sel' : ''), dataset: { node: nd.id } }, kids));
  }
  const outs = c.outputs.map((a, j) => {
    const [x, y] = outPos(c, j);
    const v = probe && a ? pv(a) : null;
    return S('g', { class: 'node outterm' },
      S('rect', { class: 'nterm res', x, y, width: 52, height: NH, rx: 12 }),
      S('text', { class: 'tlabel', x: x + 28, y: y + NH / 2 + 4, 'text-anchor': 'middle', text: c.outputs.length > 1 ? 'out ' + (j + 1) : 'out' }),
      probe && v != null ? S('text', { class: 'wval ' + valClass(k, v), x: x + 58, y: y + NH / 2 + 4, text: '= ' + sym(k, v) }) : null,
      S('circle', { class: 'port in' + (a ? ' on' : '') + (isPending('res', null, j) ? ' pend' : ''), cx: x, cy: y + NH / 2, r: 6, dataset: { port: 'res', j } }));
  });
  let W = outX(c) + 90, H = 60;
  for (const nd of c.nodes.values()) H = Math.max(H, nd.y + geom(nd).h + 24);
  H = Math.max(H, 24 + c.outputs.length * 62);
  if (drag && drag.kind === 'move') { W = Math.max(W, drag.W || 0); H = Math.max(H, drag.H || 0); }
  const svg = $('board');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  const temp = drag && drag.kind === 'wire' && drag.moved ? S('path', { class: 'wire temp', d: drag.fromOut ? wirePath(drag.x0, drag.y0, drag.x, drag.y) : wirePath(drag.x, drag.y, drag.x0, drag.y0) }) : null;
  rc(svg, S('g', {}, wires), S('g', {}, nodes), S('g', {}, outs), S('g', {}, labels), temp);
  const used = c.nodes.size > c.nIn;
  $('boardHelp').hidden = used && !!st.prog.boardUsed;
  if (used && !st.prog.boardUsed) { st.prog.boardUsed = true; }
}
function isPending(kind, node, j) { const p = st.pending; return !!p && p.kind === kind && p.node === node && p.j === j; }
function svgPoint(e) {
  const svg = $('board'), pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const m = svg.getScreenCTM();
  return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
}
function portAt(e) {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const p = el && el.closest && el.closest('[data-port]');
  if (p) return { kind: p.dataset.port, node: p.dataset.node || null, j: Number(p.dataset.j) };
  // Be forgiving on touch screens: snap to a port within 18px.
  const pt = svgPoint(e), c = active();
  let best = null, bd = 18 * 18;
  const consider = (kind, node, j, x, y) => { const d = (x - pt.x) ** 2 + (y - pt.y) ** 2; if (d < bd) { bd = d; best = { kind, node, j }; } };
  for (const nd of c.nodes.values()) { const G = geom(nd); G.ins.forEach(([x, y], j) => consider('in', nd.id, j, x, y)); G.outs.forEach(([x, y], j) => consider('out', nd.id, j, x, y)); }
  c.outputs.forEach((_, j) => { const [x, y] = outPos(c, j); consider('res', null, j, x, y + NH / 2); });
  return best;
}
function inRef(c, p) { return p.kind === 'res' ? c.outputs[p.j] : c.nodes.get(p.node).args[p.j]; }
function setIn(c, p, ref) { if (p.kind === 'res') c.outputs[p.j] = ref; else c.nodes.get(p.node).args[p.j] = ref; }
let boardMsgT = null;
function boardMsg(t) { const el = $('boardHelp'); el.hidden = false; el.textContent = t; el.classList.add('warn'); clearTimeout(boardMsgT); boardMsgT = setTimeout(() => { el.classList.remove('warn'); el.textContent = 'Drag a gate onto the board. Drag from a dot on the right of something to a dot on the left of something else. Drag a wire\'s end away to remove it.'; renderBoard(); }, 2600); }
function connect(c, out, inp) {
  if (inp.kind === 'in' && L.wouldLoop(c, out.node, inp.node)) { boardMsg('That would feed a gate its own output: loops aren\'t allowed.'); return false; }
  setIn(c, inp, { node: out.node, port: out.j });
  return true;
}
function wireBoard() {
  const svg = $('board');
  svg.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const c = active(), pt = svgPoint(e);
    const del = e.target.closest('[data-del]');
    if (del) { removeNode(c, del.dataset.del); st.sel = null; changed(); e.preventDefault(); return; }
    const pEl = e.target.closest('[data-port]');
    if (pEl) {
      const p = { kind: pEl.dataset.port, node: pEl.dataset.node || null, j: Number(pEl.dataset.j) };
      let from = p;
      if (p.kind !== 'out') {
        const ref = inRef(c, p);
        if (ref) {  // pick up the wire's end: it follows the pointer from its source
          setIn(c, p, null);
          from = { kind: 'out', node: ref.node, j: ref.port, detached: p };
        }
      }
      const pos = from.kind === 'out' ? portPos(c, { node: from.node, port: from.j }) : p.kind === 'res' ? [outPos(c, p.j)[0], outPos(c, p.j)[1] + NH / 2] : geom(c.nodes.get(p.node)).ins[p.j];
      drag = { kind: 'wire', from, fromOut: from.kind === 'out', x0: pos[0], y0: pos[1], x: pt.x, y: pt.y, sx: e.clientX, sy: e.clientY, moved: false };
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    const nEl = e.target.closest('[data-node]');
    if (nEl) {
      const nd = c.nodes.get(nEl.dataset.node);
      const vb = svg.viewBox.baseVal;
      drag = { kind: 'move', id: nd.id, dx: pt.x - nd.x, dy: pt.y - nd.y, sx: e.clientX, sy: e.clientY, moved: false, W: vb.width, H: vb.height };
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (st.sel || st.pending) { st.sel = null; st.pending = null; renderBoard(); }
  });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
    drag.moved = true;
    const pt = svgPoint(e);
    if (drag.kind === 'move') {
      const nd = active().nodes.get(drag.id);
      nd.x = Math.max(4, Math.round(pt.x - drag.dx)); nd.y = Math.max(4, Math.round(pt.y - drag.dy));
    } else { drag.x = pt.x; drag.y = pt.y; }
    renderBoard();
  });
  const end = e => {
    if (!drag) return;
    const d = drag; drag = null;
    const c = active();
    if (d.kind === 'move') {
      if (!d.moved) st.sel = st.sel === d.id ? null : d.id;
      st.pending = null;
      if (d.moved) { saveAll(); }
      renderBoard();
      return;
    }
    if (!d.moved) {  // a tap: remember the port, connect on the second tap
      const tapped = d.from.detached || d.from;
      if (d.from.detached) { setIn(c, d.from.detached, { node: d.from.node, port: d.from.j }); }
      const p = st.pending;
      if (p && (p.kind === 'out') !== (tapped.kind === 'out')) {
        const out = p.kind === 'out' ? p : tapped, inp = p.kind === 'out' ? tapped : p;
        st.pending = null;
        if (connect(c, out, inp)) { changed(); return; }
      } else if (p && p.kind !== 'out' && tapped.kind !== 'out' && p.kind === tapped.kind && p.node === tapped.node && p.j === tapped.j && inRef(c, tapped)) {
        setIn(c, tapped, null); st.pending = null; changed(); return;  // tap an input twice to unplug it
      } else st.pending = tapped;
      renderBoard();
      return;
    }
    const target = portAt(e);
    if (target) {
      const a = d.from, b = target;
      if (a.kind === 'out' && b.kind !== 'out') connect(c, a, b);
      else if (a.kind !== 'out' && b.kind === 'out') connect(c, b, a);
    }
    st.pending = null;
    changed();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { drag = null; renderBoard(); });
}
function addNodeAt(c, nd, x, y) {
  const id = 'n' + c.nextId++;
  nd.id = id;
  if (x == null) {  // find a free spot
    x = 110; y = 18;
    const busy = (px, py) => [...c.nodes.values()].some(o => Math.abs(o.x - px) < 70 && Math.abs(o.y - py) < 60);
    outer: for (let col = 0; col < 8; col++) for (let row = 0; row < 8; row++) { if (!busy(110 + col * 116, 18 + row * 70)) { x = 110 + col * 116; y = 18 + row * 70; break outer; } }
  }
  nd.x = Math.max(4, Math.round(x)); nd.y = Math.max(4, Math.round(y));
  c.nodes.set(id, nd);
  st.sel = id;
}
function renderPalette() {
  const ws = st.ws, k = ws.k;
  const chips = ws.gates.map(g => ({ label: g.name, make: () => ({ kind: 'gate', gate: g.name, args: new Array(g.n).fill(null) }), cls: 'pg' }));
  if (ws.constants) for (let d = 0; d < k; d++) chips.push({ label: sym(k, d), make: () => ({ kind: 'const', d }), cls: 'pc', title: 'The constant ' + sym(k, d) });
  rc($('palette'), chips.length ? chips.map(ch => {
    const el = h('button', { class: 'pchip ' + ch.cls, text: ch.label, title: ch.title || `Drag ${ch.label} onto the board, or click to add it` });
    el.addEventListener('pointerdown', e => paletteDrag(e, ch));
    return el;
  }) : h('span', { class: 'dim', text: 'Add a gate with + Gate to start.' }));
}
function paletteDrag(e, ch) {
  if (e.button > 0) return;
  e.preventDefault();
  const sx = e.clientX, sy = e.clientY;
  let ghost = null;
  const move = ev => {
    if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
    if (!ghost) { ghost = h('div', { class: 'drag-ghost', text: ch.label }); document.body.append(ghost); }
    ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
  };
  const up = ev => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    const c = active();
    if (ghost) {
      ghost.remove();
      const r = $('boardWrap').getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
      const pt = svgPoint(ev);
      addNodeAt(c, ch.make(), pt.x - GW / 2, pt.y - 14);
    } else addNodeAt(c, ch.make());
    changed();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
function renderBoardHead() {
  const s = st.step, c = active(), t = targetOf(st.ws.cid);
  const builds = buildGoals(s);
  const opts = builds.map(g => h('option', { value: g.id, selected: st.ws.cid === g.id ? true : null, text: (isDone(g) ? (g.impossible ? '✗ ' : '✓ ') : '') + goalLabel(g) }));
  opts.push(h('option', { value: 'free', selected: st.ws.cid === 'free' ? true : null, text: 'Free board' }));
  const sel = h('select', { class: 'board-sel', 'aria-label': 'Board', onchange: e => { st.ws.cid = e.target.value; st.probe = null; st.sel = null; renderAll(); saveAll(); } }, opts);
  rc($('goalLine'), builds.length ? sel : h('b', { text: 'Free board' }),
    t ? h('span', { class: 'dim', text: ` ${t.n} input${t.n > 1 ? 's' : ''}, ${t.m} output${t.m > 1 ? 's' : ''}` }) : null);
  if (t) { rc($('ioCtl')); return; }
  const stepper = (label, val, min, max, set) => h('span', { class: 'stepper' }, h('span', { class: 'dim', text: label + ' ' }),
    h('button', { class: 'btn sm', text: '−', disabled: val <= min ? true : null, onclick: () => { set(val - 1); changed(); } }),
    h('b', { text: String(val) }),
    h('button', { class: 'btn sm', text: '+', disabled: val >= max ? true : null, onclick: () => { set(val + 1); changed(); } }));
  rc($('ioCtl'),
    stepper('inputs', c.nIn, 1, 3, v => { c.nIn = v; ensureInputs(c); st.probe = null; }),
    stepper('outputs', c.outputs.length, 1, 3, v => { if (v > c.outputs.length) c.outputs.push(null); else c.outputs.pop(); }));
}
function renderCircuitTable() {
  const c = active(), k = st.ws.k, t = targetOf(st.ws.cid);
  const res = evalC(c);
  if (res.error) { rc($('circuitTable'), h('div', { class: 'bad', text: res.error })); return; }
  const m = c.outputs.length;
  let good = 0;
  const rows = res.rows.map((out, r) => {
    const ins = L.rowDigits(k, c.nIn, r);
    const want = t ? t.rows[r] : null;
    const ok = want && out.length === want.length && out.every((d, j) => d === want[j]);
    if (ok) good++;
    return h('tr', { class: (st.probe === r ? 'probe' : '') + (want && !ok ? ' miss' : ''), title: 'Show this row\'s values on the wires', onclick: () => { st.probe = st.probe === r ? null : r; renderBoard(); renderCircuitTable(); } },
      ins.map(d => h('td', { class: valClass(k, d), text: sym(k, d) })),
      h('td', { class: 'arrow', text: '→' }),
      out.map(d => h('td', { class: 'out ' + valClass(k, d), text: sym(k, d) })),
      want ? [h('td', { class: 'sep' }), want.map(d => h('td', { class: 'want ' + valClass(k, d), text: sym(k, d) })), h('td', { class: ok ? 'ok' : 'bad', text: ok ? '✓' : '✗' })] : null);
  });
  rc($('circuitTable'),
    h('div', { class: 'ct-head' },
      t ? h('span', {}, good === res.rows.length ? h('b', { class: 'ok', text: `All ${good} rows match ${t.name}.` }) : h('span', {}, h('b', { text: `${good} of ${res.rows.length}` }), ` rows match ${t.name}.`)) : h('span', { class: 'dim', text: 'What your circuit computes.' }),
      h('span', { class: 'dim small', text: ' Click a row to see its values on the wires.' })),
    h('table', { class: 'ctable' },
      h('thead', {}, h('tr', {}, LETTERS.slice(0, c.nIn).map(x => h('th', { text: x })), h('th', {}),
        Array.from({ length: m }, (_, j) => h('th', { text: m > 1 ? 'out ' + (j + 1) : 'out' })),
        t ? [h('th', { class: 'sep' }), Array.from({ length: t.m }, (_, j) => h('th', { class: 'want', text: t.m > 1 ? t.name + ' ' + (j + 1) : t.name })), h('th', {})] : null)),
      h('tbody', {}, rows)));
}

// ------------------------------------------------------------------ gate editor
function selGate() { return st.ws.gates.find(g => g.name === st.ws.sel) || null; }
function replaceGate(old, g, renamed) {
  const i = st.ws.gates.indexOf(old);
  st.ws.gates[i] = g;
  st.ws.sel = g.name;
  reconcile(st.ws, renamed);
  changed();
}
function resized(g, n, m) {
  const k = g.k, rows = [];
  for (let r = 0; r < L.pow(k, n); r++) {
    const d = L.rowDigits(k, n, r);
    const old = n === g.n ? g.rows[r] : g.n < n ? g.rows[L.rowIndex(k, d.slice(n - g.n))] : g.rows[L.rowIndex(k, [...new Array(g.n - n).fill(0), ...d])];
    rows.push(Array.from({ length: m }, (_, j) => old[j] != null ? old[j] : (m === n ? d[j] : 0)));
  }
  return L.makeGate(g.name, k, n, m, rows);
}
let rowDrag = null;
function renderGateTab() {
  const pane = $('tab-gate'), g = selGate(), k = st.ws.k;
  if (!g) { rc(pane, h('p', { class: 'dim', text: 'No gate selected. Add one with + Gate.' })); return; }
  const rev = g.n === g.m;
  const nameIn = h('input', { type: 'text', class: 'gname-in', value: g.name, 'aria-label': 'Gate name', spellcheck: 'false', autocomplete: 'off' });
  const commitName = () => {
    const v = nameIn.value.trim();
    if (v === g.name) return;
    if (!GS.NAME_RE.test(v)) { nameIn.classList.add('bad'); nameIn.title = 'Start with a capital letter; letters, digits and _ only.'; return; }
    if (st.ws.gates.find(x => x.name === v)) { nameIn.classList.add('bad'); nameIn.title = 'Another gate has that name.'; return; }
    replaceGate(g, Object.assign({}, g, { name: v }), { [g.name]: v });
  };
  nameIn.addEventListener('change', commitName);
  nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') commitName(); });
  const num = (label, val, set) => h('label', { class: 'numsel' }, h('span', { class: 'dim', text: label }),
    h('select', { onchange: e => set(Number(e.target.value)) }, [1, 2, 3].map(v => h('option', { value: v, selected: v === val ? true : null, text: v }))));
  const exprIn = h('input', { type: 'text', class: 'expr-in', value: g.expr || '', placeholder: k === 2 ? 'e.g. a b and not' : 'e.g. a b max inc', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': 'Expression' });
  const exprMsg = h('span', { class: 'expr-msg' });
  const applyExpr = () => {
    try { const ng = GS.gateFromExpr(g.name, k, exprIn.value, st.ws.gates); replaceGate(g, ng); }
    catch (e) { exprMsg.textContent = e.message; exprMsg.className = 'expr-msg bad'; }
  };
  exprIn.addEventListener('keydown', e => { if (e.key === 'Enter') applyExpr(); });
  const lib = LS.LIBRARY[k].map(([name, expr]) => { try { return GS.gateFromExpr(name, k, expr); } catch (e) { return null; } }).filter(x => x && x.n === g.n && x.m === g.m && x.name !== g.name);
  const head = h('div', { class: 'ge-head' }, nameIn, num('inputs', g.n, n => replaceGate(g, resized(g, n, g.m))), num('outputs', g.m, m => replaceGate(g, resized(g, g.n, m))),
    lib.length ? h('select', { class: 'copy-sel', 'aria-label': 'Copy a table', onchange: e => { const src = lib.find(x => x.name === e.target.value); if (src) replaceGate(g, Object.assign({}, src, { name: g.name, expr: undefined })); } },
      h('option', { value: '', text: 'Copy table from…' }), lib.map(x => h('option', { value: x.name, text: x.name }))) : null);
  const exprRow = h('div', { class: 'ge-expr' }, h('span', { class: 'dim', text: 'Expression' }), exprIn, h('button', { class: 'btn sm', text: 'Set', onclick: applyExpr }), exprMsg);

  const bij = rev ? L.bijective(g) : null;
  const clash = bij && bij.clash ? new Set(bij.clash) : new Set();
  const table = h('table', { class: 'ttable' + (rev ? ' rev' : '') },
    h('thead', {}, h('tr', {}, LETTERS.slice(0, g.n).map(x => h('th', { text: x })), h('th', {}),
      Array.from({ length: g.m }, (_, j) => h('th', { text: g.m > 1 ? 'out ' + (j + 1) : 'out' })), rev ? h('th', {}) : null)),
    h('tbody', {}, g.rows.map((out, r) => h('tr', { dataset: { row: r }, class: clash.has(r) ? 'clash' : '' },
      L.rowDigits(k, g.n, r).map(d => h('td', { class: 'in ' + valClass(k, d), text: sym(k, d) })),
      h('td', { class: 'arrow', text: '→' }),
      out.map((d, j) => h('td', { class: 'cell' }, h('button', {
        class: 'vbtn ' + valClass(k, d), text: sym(k, d), title: 'Click to change',
        onclick: () => { const rows = g.rows.map(x => x.slice()); rows[r][j] = (d + 1) % k; replaceGate(g, L.makeGate(g.name, k, g.n, g.m, rows)); }
      }))),
      rev ? h('td', { class: 'grip', title: 'Drag onto another row to swap their outputs', text: '⇅', onpointerdown: e => startRowDrag(e, g, r) }) : null))));
  rc($('tab-gate'), head, exprRow, h('div', { class: 'ge-body' }, h('div', { class: 'ttable-wrap' }, table, rev ? h('div', { class: 'dim small', text: 'Drag ⇅ onto another row to swap outputs. Swapping keeps a reversible gate reversible.' }) : null), gateFacts(g)));
}
function startRowDrag(e, g, r) {
  e.preventDefault();
  rowDrag = { g, r };
  const tb = e.target.closest('tbody');
  const over = ev => { const el = document.elementFromPoint(ev.clientX, ev.clientY); const tr = el && el.closest('tr[data-row]'); tb.querySelectorAll('tr').forEach(x => x.classList.toggle('dropto', x === tr && Number(tr.dataset.row) !== r)); };
  const up = ev => {
    window.removeEventListener('pointermove', over); window.removeEventListener('pointerup', up);
    const el = document.elementFromPoint(ev.clientX, ev.clientY), tr = el && el.closest('tr[data-row]');
    rowDrag = null;
    if (!tr) { renderGateTab(); return; }
    const r2 = Number(tr.dataset.row);
    if (r2 === r) { renderGateTab(); return; }
    const rows = g.rows.map(x => x.slice());
    [rows[r], rows[r2]] = [rows[r2], rows[r]];
    replaceGate(g, L.makeGate(g.name, g.k, g.n, g.m, rows));
  };
  window.addEventListener('pointermove', over);
  window.addEventListener('pointerup', up);
}
function gateFacts(g) {
  const k = g.k, known = id => !!st.prog.known[id];
  const facts = [];
  const deps = [];
  for (let j = 0; j < g.m; j++) for (let i = 0; i < g.n; i++) if (L.dependsOn(g, j, i) && !deps.includes(LETTERS[i])) deps.push(LETTERS[i]);
  facts.push(h('div', { class: 'fact' }, h('span', { class: 'fk', text: 'Depends on' }), h('span', { text: deps.length ? deps.join(', ') : 'nothing: it is constant' })));
  const A = L.analyse([g], k, {});
  const stuck = A.traps.filter(t => t.stuck);
  facts.push(h('div', { class: 'fact' }, h('span', { class: 'fk', text: 'On its own' }), A.universal ? h('b', { class: 'ok', text: 'universal' }) :
    h('span', {}, 'stuck in ', stuck.map(t => h('span', { class: 'mini ' + (known(t.trap.id) ? '' : 'unknown'), title: known(t.trap.id) ? t.trap.name : 'not met yet', text: known(t.trap.id) ? t.trap.short : '?' })))));
  if (g.n === g.m) {
    const info = L.reversibleInfo(g);
    if (!info.reversible) facts.push(h('div', { class: 'fact' }, h('span', { class: 'fk', text: 'Reversible' }), h('span', { class: 'bad', text: `no: rows ${info.clash[0] + 1} and ${info.clash[1] + 1} give the same output` })));
    else {
      facts.push(h('div', { class: 'fact' }, h('span', { class: 'fk', text: 'Reversible' }), h('b', { class: 'ok', text: 'yes' })));
      facts.push(h('div', { class: 'fact' }, h('span', { class: 'fk', text: 'With constants' }), info.universal ? h('b', { class: 'ok', text: 'universal' }) : h('span', {}, 'not universal', info.affine && known(L.TRAPS[k].find(t => t.fam === 'affine').id) ? ' (affine)' : '')));
      facts.push(h('div', { class: 'fact' }, h('span', { class: 'fk', text: 'Also' }), h('span', { text: [info.affine ? 'affine' : 'not affine', info.conservative ? 'conservative' : 'not conservative', info.selfInverse ? 'its own inverse' : 'not its own inverse'].join(' · ') })));
    }
  }
  facts.push(censusBox(g));
  return h('div', { class: 'facts' }, facts);
}
function censusBox(g) {
  const k = g.k;
  let key = null, label = null, run = null, show = null;
  if (g.m === 1 && (k === 2 ? g.n <= 3 : g.n <= 2)) {
    key = `s${k}.${g.n}`; label = `How many ${g.n}-input gates are universal alone?`;
    run = () => L.countSheffer(k, g.n);
    show = r => `${r.universal.toLocaleString()} of ${r.total.toLocaleString()} ${g.n}-input ${k === 2 ? 'binary' : 'ternary'} gates are universal alone.`;
  } else if (g.n === g.m && ((k === 2 && g.n <= 3) || (k === 3 && g.n === 2))) {
    key = `r${k}.${g.n}`; label = `How many reversible ${g.n}-wire gates are universal?`;
    run = () => L.countReversible(k, g.n);
    show = r => `Of ${r.total.toLocaleString()} reversible ${g.n}-wire gates, ${r.universal.toLocaleString()} are universal with constants and ${r.affine.toLocaleString()} are affine.`;
  }
  if (!key) return null;
  const res = st.census[key];
  const out = h('span', { class: 'census-out', text: res ? show(res) : '' });
  return h('div', { class: 'fact census' }, h('span', { class: 'fk', text: 'Census' }),
    res ? out : h('span', {}, h('button', { class: 'btn sm', text: 'Count', title: 'Test every gate of this shape against every trap', onclick: e => {
      e.target.disabled = true; e.target.textContent = 'Counting…';
      setTimeout(() => { st.census[key] = run(); renderGateTab(); }, 30);
    } }), ' ', h('span', { class: 'dim', text: label })));
}

// ------------------------------------------------------------------ script
let scriptDirty = false;
function renderScript() {
  if (document.activeElement === $('script') && scriptDirty) return;
  $('script').value = GS.write({ k: st.ws.k, constants: st.ws.constants, gates: st.ws.gates, circuit: active() });
  $('scriptMsg').textContent = ''; $('scriptMsg').className = 'script-msg';
}
function renderWords() {
  const k = st.ws.k;
  rc($('words'),
    h('p', { class: 'dim', html: 'Read left to right. Each word takes what it needs from the stack and pushes its result. Inside a gate\'s <code>[ … ]</code> words compute values; outside, they wire the circuit, and only your own gates (capitalised) and constants are allowed. Full reference: <a href="https://github.com/sonusario/computer_science_explorations/blob/main/docs/gates.md" target="_blank" rel="noopener">docs/gates.md</a>.' }),
    h('table', { class: 'wtab' }, h('tbody', {}, GS.wordsFor(k).map(([w, sig, doc]) => h('tr', {}, h('td', {}, h('code', { text: w })), h('td', { class: 'dim' }, h('code', { text: sig })), h('td', { text: doc }))))));
}
const onScript = debounce(() => {
  const text = $('script').value;
  const r = GS.read(text, { k: st.ws.k });
  const msg = $('scriptMsg');
  if (!r.ok) {
    const t = r.error.tok;
    msg.textContent = (t ? `Line ${t.line}, column ${t.col}: ` : '') + r.error.message;
    msg.className = 'script-msg bad';
    return;
  }
  if (r.ws.k !== st.step.k) { msg.textContent = `This step is ${st.step.k === 2 ? 'binary' : 'ternary'}. Use the ${st.step.k === 2 ? 'binary' : 'ternary'} playground to switch.`; msg.className = 'script-msg bad'; return; }
  const t = targetOf(st.ws.cid);
  if (t && r.ws.circuit.nIn !== t.n) { msg.textContent = `This goal's circuit has ${t.n} input${t.n > 1 ? 's' : ''}; write "${t.n} inputs".`; msg.className = 'script-msg bad'; return; }
  st.ws.gates = r.ws.gates;
  st.ws.constants = r.ws.constants;
  if (st.ws.sel && !st.ws.gates.find(g => g.name === st.ws.sel)) st.ws.sel = st.ws.gates[0] ? st.ws.gates[0].name : null;
  st.ws.circuits[st.ws.cid] = fromRead(r.ws.circuit, t ? t.m : r.ws.circuit.outputs.length, active());
  reconcile(st.ws);
  msg.textContent = 'Up to date.'; msg.className = 'script-msg ok';
  scriptDirty = false;
  changed({ keepScript: true });
}, 450);

// ------------------------------------------------------------------ tabs + render
function setTab(tab, quiet) {
  st.ws.tab = tab;
  document.querySelectorAll('.tab').forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  for (const t of ['circuit', 'gate', 'script']) $('tab-' + t).hidden = t !== tab;
  if (!quiet) renderAll();
}
function changed(opts) {
  st.probe = st.probe != null && st.probe < L.pow(st.ws.k, active().nIn) ? st.probe : null;
  saveAll();
  renderAll(opts);
}
function renderAll(opts) {
  const ctx = checkGoals();
  renderStep(ctx);
  renderTraps(ctx);
  renderSet();
  renderBoardHead();
  renderPalette();
  renderBoard();
  renderCircuitTable();
  if (st.ws.tab === 'gate') renderGateTab();
  if (st.ws.tab === 'script') { if (!(opts && opts.keepScript)) renderScript(); renderWords(); }
}

// ------------------------------------------------------------------ start
function init() {
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('constants').addEventListener('change', e => { st.ws.constants = e.target.checked; changed(); });
  $('addGate').addEventListener('click', e => { e.stopPropagation(); const m = $('addMenu'); if (m.hidden) { renderAddMenu(); m.hidden = false; } else m.hidden = true; });
  document.addEventListener('click', e => { if (!e.target.closest('.add-wrap')) closeMenu(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeMenu(); st.pending = null; st.sel = null; renderBoard(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && st.sel && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      const nd = active().nodes.get(st.sel);
      if (nd && nd.kind !== 'in') { removeNode(active(), st.sel); st.sel = null; changed(); e.preventDefault(); }
    }
  });
  $('script').addEventListener('input', () => { scriptDirty = true; onScript(); });
  $('script').addEventListener('blur', () => { if (!scriptDirty) renderScript(); });
  wireBoard();
  const last = loadAll();
  openStep(last || LS.STEPS[0].id);
}
init();
})();
