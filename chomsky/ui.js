// User interface for the Chomsky hierarchy explorer: tabs, the drag-and-drop
// automaton canvas, the drag-and-drop rule editor, the simulators, the
// derivation explorer, and the script panels that stay in sync with both.
(function () {
'use strict';
const MX = CH.machines, GX = CH.grammars, EX = CH.examples;
const LS = 'computer_science_explorations-chomsky-';
const $ = id => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';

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
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
}
function rc(el, ...kids) { el.replaceChildren(...kids.flat(Infinity).filter(k => k != null && k !== false)); }
const store = {
  get(k, d) { try { const v = localStorage.getItem(LS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
};
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const eps = s => s === '' ? 'ε' : s;
const LEVEL_NAMES = { 3: 'Type 3 · regular', 2: 'Type 2 · context-free', 1: 'Type 1 · context-sensitive', 0: 'Type 0 · recursively enumerable' };

// A pointer drag that shows a floating ghost; works with mouse and touch.
function dragGhost(ev, o) {
  const sx = ev.clientX, sy = ev.clientY, id = ev.pointerId;
  let ghost = null;
  const at = e => document.elementFromPoint(e.clientX, e.clientY);
  const move = e => {
    if (e.pointerId !== id) return;
    if (!ghost && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) {
      ghost = h('div', { class: 'ghost ' + (o.cls || '') }, o.label);
      document.body.append(ghost);
      o.onStart && o.onStart();
    }
    if (ghost) {
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      o.onMove && o.onMove(e, at(e));
      e.preventDefault();
    }
  };
  const end = (e, cancel) => {
    if (e.pointerId !== id) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cn);
    if (ghost) { ghost.remove(); if (!cancel) o.onDrop && o.onDrop(e, at(e)); o.onEnd && o.onEnd(); }
    else if (!cancel) o.onTap && o.onTap(e);
  };
  const up = e => end(e, false), cn = e => end(e, true);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cn);
}

// Script panels: the textarea and the visual editor edit the same thing.
function wireScript(area, msg, parse, apply) {
  const run = () => {
    const r = parse(area.value);
    if (!r.ok) {
      const t = r.error.tok;
      msg.className = 'script-msg bad';
      msg.textContent = (t ? `Line ${t.line}, col ${t.col}: ` : '') + r.error.message;
      return;
    }
    msg.className = 'script-msg' + (r.warning ? ' warn' : ' ok');
    msg.textContent = r.warning || 'In sync with the editor.';
    apply(r);
  };
  area.addEventListener('input', debounce(run, 350));
  area.addEventListener('keydown', e => {
    if (e.key === 'Tab') { e.preventDefault(); const s = area.selectionStart; area.setRangeText('  ', s, area.selectionEnd, 'end'); }
  });
}
function wordsHelp(box, vocab) {
  const row = (name, w) => h('div', { class: 'word' }, h('code', { text: name }), ' ', h('span', { class: 'dim', text: w.sig }), h('div', { class: 'muted', text: w.doc }));
  rc(box, 
    h('p', { class: 'muted' }, 'Words run left to right on a stack. Anything that is not a word is pushed as a symbol; quote it ("edge") if it clashes. ', h('code', { text: '\\' }), ' starts a comment line, ', h('code', { text: '( … )' }), ' is an inline comment, ', h('code', { text: ': name … ;' }), ' defines a word, ', h('code', { text: '[ … ]' }), ' is a quotation for ', h('code', { text: 'times' }), ', ', h('code', { text: 'for' }), ' and ', h('code', { text: 'if' }), '.'),
    h('h4', { text: 'This editor' }), ...Object.entries(vocab).map(([n, w]) => row(n, w)),
    h('h4', { text: 'Core' }), ...Object.entries(Postfix.CORE).map(([n, w]) => row(n, w)),
    h('p', { class: 'muted' }, 'Example: a chain of 5 states, each linked to the next on a:'),
    h('pre', { text: ': st "s" swap cat ;\n[ dup st swap 1 + st a edge ] 5 for' }));
}

// Example pickers with saved setups.
function fillExamples(sel, list, kind) {
  const saved = store.get('saved', []).filter(s => s.kind === kind);
  const groups = [3, 2, 1, 0].map(l => {
    const items = list.filter(x => x.level === l);
    if (!items.length) return null;
    return h('optgroup', { label: LEVEL_NAMES[l] }, items.map(x => h('option', { value: x.id, text: x.title })));
  });
  rc(sel, h('option', { value: '', text: 'Examples…' }), ...groups.filter(Boolean),
    saved.length ? h('optgroup', { label: 'Saved in this browser' }, saved.map(s => h('option', { value: 'saved:' + s.name, text: s.name }))) : null);
}
function saveBox(box, kind, getScript, getName, onSaved) {
  const btn = h('button', { class: 'btn sm', text: 'Save…', title: 'Save this setup in this browser' });
  const del = h('button', { class: 'btn sm', text: 'Delete saved', title: 'Delete the saved setup with this name' });
  const inp = h('input', { type: 'text', placeholder: 'name', class: 'save-name' });
  const ok = h('button', { class: 'btn sm pri', text: 'Save' });
  const form = h('span', { class: 'save-form', hidden: true }, inp, ok);
  const refresh = () => { const name = getName(); del.hidden = !store.get('saved', []).some(s => s.kind === kind && s.name === name); };
  btn.onclick = () => { form.hidden = !form.hidden; inp.value = getName() || ''; if (!form.hidden) inp.focus(); };
  const doSave = () => {
    const name = inp.value.trim(); if (!name) return;
    const all = store.get('saved', []).filter(s => !(s.kind === kind && s.name === name));
    all.push({ kind, name, script: getScript() });
    store.set('saved', all); form.hidden = true; onSaved(name); refresh();
  };
  ok.onclick = doSave;
  inp.onkeydown = e => { if (e.key === 'Enter') doSave(); if (e.key === 'Escape') form.hidden = true; };
  del.onclick = () => { const name = getName(); store.set('saved', store.get('saved', []).filter(s => !(s.kind === kind && s.name === name))); onSaved(null); refresh(); };
  rc(box, btn, form, del);
  return refresh;
}

// =====================================================================
// Tabs
// =====================================================================
const TABS = ['hierarchy', 'automata', 'grammars', 'regex'];
function showTab(name) {
  if (!TABS.includes(name)) name = 'hierarchy';
  for (const t of TABS) $('tab-' + t).hidden = t !== name;
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-selected', b.dataset.tab === name);
  if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  store.set('tab', name);
  if (name === 'automata') requestAnimationFrame(() => renderCanvas(true));
}
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

// =====================================================================
// Automata editor
// =====================================================================
const R = 24;
const A = {
  M: null, undo: [], redo: [], tool: 'move', sel: null, pendingFrom: null,
  sim: null, timer: null, view: null, dragging: false, name: null
};

function setMachine(M, opts) {
  opts = opts || {};
  if (!opts.noUndo && A.M) { A.undo.push(JSON.stringify(A.M)); A.redo.length = 0; }
  A.M = M; A.sel = null; A.pendingFrom = null;
  if (!opts.keepInput) $('mInput').value = M.input || '';
  afterMachineChange({ fromScript: opts.fromScript, fit: true });
}
function commitM(fn) {
  A.undo.push(JSON.stringify(A.M)); A.redo.length = 0;
  if (A.undo.length > 200) A.undo.shift();
  fn(A.M);
  afterMachineChange({});
}
function afterMachineChange(o) {
  stopRun(); A.sim = null;
  renderCanvas(!!o.fit);
  if (!o.fromScript) { $('mScript').value = MX.toScript(A.M); $('mScriptMsg').textContent = ''; $('mScriptMsg').className = 'script-msg'; }
  renderBadge(); renderSel(); renderFaTools(); renderSim(); renderPalette();
  store.set('machine', MX.toScript(A.M));
  if (A.refreshSave) A.refreshSave();
}
function undoM(redo) {
  const from = redo ? A.redo : A.undo, to = redo ? A.undo : A.redo;
  if (!from.length) return;
  to.push(JSON.stringify(A.M));
  A.M = JSON.parse(from.pop());
  afterMachineChange({});
}

function renderBadge() {
  const M = A.M, d = MX.determinism(M), fam = MX.FAMILIES[M.family];
  rc($('mBadge'), 
    h('span', { class: 'lvl l' + fam.level, text: LEVEL_NAMES[fam.level] }), ' ',
    h('b', { text: MX.kindName(M, d.det) }), ' ',
    h('span', { class: 'dim', text: M.name ? '· ' + M.name : '' }));
  const box = $('mDet');
  const why = {
    fa: 'DFAs and NFAs accept exactly the same languages (the subset construction turns any NFA into a DFA), but the DFA can need exponentially more states.',
    pda: 'Here nondeterminism matters: deterministic PDAs accept only the deterministic context-free languages (DCFL), a proper subset. Even palindromes need a guess.',
    lba: 'Whether deterministic LBAs are as powerful as nondeterministic ones is a famous open problem (the LBA problem, 1964).',
    tm: 'Deterministic and nondeterministic Turing machines recognise the same languages: a DTM can explore the NTM’s branches breadth first, as this simulator does.'
  }[M.family];
  rc(box, 
    h('p', {}, d.det ? h('span', { class: 'ok', text: '✓ Deterministic. ' }) : h('span', { class: 'warn', text: '✱ Nondeterministic. ' }),
      d.det ? 'At most one move applies in every situation.' : 'Highlighted edges can apply at the same time:'),
    d.issues.length ? h('ul', {}, d.issues.slice(0, 12).map(t => h('li', { text: t }))) : null,
    h('p', { class: 'muted', text: why }));
  $('mDetPanel').querySelector('summary').textContent = d.det ? 'Deterministic ✓' : 'Nondeterministic ✱';
}

function renderPalette() {
  const pal = $('mPalette');
  const chip = (label, title, kind) => {
    const c = h('span', { class: 'pchip pchip-' + kind, title, text: label });
    c.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      dragGhost(ev, {
        label, cls: 'ghost-' + kind,
        onMove: (e, t) => { markDrop(t && t.closest && t.closest('[data-id]')); },
        onDrop: (e, t) => {
          markDrop(null);
          const st = t && t.closest && t.closest('[data-id]');
          if (kind === 'state') {
            if (!t || !t.closest('#mCanvas')) return;
            const p = toSvg(e);
            addStateAt(p.x, p.y);
          } else if (st) {
            const id = st.dataset.id;
            if (kind === 'start') commitM(M => { M.start = id; });
            if (kind === 'accept') commitM(M => { M.accept = M.accept.includes(id) ? M.accept.filter(a => a !== id) : [...M.accept, id]; });
          }
        },
        onTap: () => {
          if (kind === 'state') { const p = freeSpot(); addStateAt(p.x, p.y); }
          else if (A.sel && A.sel.state) {
            const id = A.sel.state;
            if (kind === 'start') commitM(M => { M.start = id; });
            if (kind === 'accept') commitM(M => { M.accept = M.accept.includes(id) ? M.accept.filter(a => a !== id) : [...M.accept, id]; });
          } else hint('Drag this onto a state (or select a state first, then tap).');
        }
      });
    });
    return c;
  };
  rc(pal, chip('＋ state', 'Drag onto the canvas (or tap) to add a state', 'state'),
    chip('▸ start', 'Drag onto a state to make it the start state', 'start'),
    chip('◎ accept', 'Drag onto a state to toggle accepting', 'accept'));
}
let dropMarked = null;
function markDrop(el) { if (dropMarked) dropMarked.classList.remove('drop'); dropMarked = el; if (el) el.classList.add('drop'); }
function hint(t) { const e = $('mHint'); e.textContent = t; e.classList.add('show'); clearTimeout(hint.t); hint.t = setTimeout(() => e.classList.remove('show'), 2600); }

function nextStateId() {
  const ids = new Set(A.M.states.map(s => s.id));
  const pre = A.M.family === 'fa' ? 'q' : A.M.family === 'pda' ? 'p' : 'q';
  for (let i = 0; ; i++) if (!ids.has(pre + i)) return pre + i;
}
function addStateAt(x, y) {
  const id = nextStateId();
  commitM(M => { M.states.push({ id, x: Math.round(x), y: Math.round(y) }); if (!M.start) M.start = id; });
  A.sel = { state: id }; renderSel(); renderCanvas();
}
function freeSpot() {
  const vb = A.view || { x: 0, y: 0, w: 600, h: 340 };
  for (let k = 0; k < 60; k++) {
    const x = vb.x + 60 + (k % 6) * 100, y = vb.y + 60 + Math.floor(k / 6) * 90;
    if (A.M.states.every(s => Math.hypot(s.x - x, s.y - y) > 70)) return { x, y };
  }
  return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
}
function toSvg(e) {
  const svg = $('mCanvas'), pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const m = svg.getScreenCTM();
  return m ? pt.matrixTransform(m.inverse()) : { x: 0, y: 0 };
}

// ----- canvas rendering -----
function groups(M) {
  const g = new Map();
  M.edges.forEach((ed, i) => {
    const k = ed.from + '\u0000' + ed.to;
    if (!g.has(k)) g.set(k, { from: ed.from, to: ed.to, idx: [] });
    g.get(k).idx.push(i);
  });
  return g;
}
// Put a self-loop on the side of the state with the most room.
function loopAngle(M, s, byId) {
  const angs = [];
  for (const ed of M.edges) {
    if (ed.from === ed.to) continue;
    const o = ed.from === s.id ? byId.get(ed.to) : ed.to === s.id ? byId.get(ed.from) : null;
    if (o) angs.push(Math.atan2(o.y - s.y, o.x - s.x));
  }
  if (M.start === s.id) angs.push(Math.PI);
  const cands = [-Math.PI / 2, Math.PI / 2, 0, Math.PI];
  let best = cands[0], bestScore = -1;
  for (const c of cands) {
    const score = angs.length ? Math.min(...angs.map(a => { const d = Math.abs(((a - c + 3 * Math.PI) % (2 * Math.PI)) - Math.PI); return d; })) : 9;
    if (score > bestScore + 0.35) { best = c; bestScore = score; }
  }
  return best;
}
function fitView(M) {
  if (!M.states.length) return { x: 0, y: 0, w: 640, h: 340 };
  const xs = M.states.map(s => s.x), ys = M.states.map(s => s.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const narrow = $('mWrap').clientWidth && $('mWrap').clientWidth < 600;
  let w = Math.max(Math.max(...xs) - Math.min(...xs) + (narrow ? 120 : 190), narrow ? 380 : 640), hh = Math.max(Math.max(...ys) - Math.min(...ys) + 270, 300);
  let x0 = cx - w / 2, y0 = cy - hh / 2 + 10;
  const wrap = $('mWrap');
  const ar = wrap.clientWidth && wrap.clientHeight ? wrap.clientWidth / wrap.clientHeight : 1.8;
  if (w / hh < ar) { const nw = hh * ar; x0 -= (nw - w) / 2; w = nw; } else { const nh = w / ar; y0 -= (nh - hh) / 2; hh = nh; }
  return { x: x0, y: y0, w, h: hh };
}
function renderCanvas(fit) {
  const M = A.M, svg = $('mCanvas');
  if (!M) return;
  if (fit || !A.view) A.view = fitView(M);
  else if (!A.dragging) {
    // Grow the view if something left it.
    const v = A.view, f = fitView(M);
    const out = M.states.some(s => s.x < v.x + 30 || s.x > v.x + v.w - 30 || s.y < v.y + 60 || s.y > v.y + v.h - 30);
    if (out) A.view = f;
  }
  const v = A.view;
  svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
  const det = MX.determinism(M);
  const hl = simHighlights();
  const byId = new Map(M.states.map(s => [s.id, s]));
  const gs = groups(M);
  const edgesG = S('g', { class: 'edges' }), labelsG = S('g', { class: 'labels' }), statesG = S('g', { class: 'states' });
  for (const [k, g] of gs) {
    const a = byId.get(g.from), b = byId.get(g.to);
    if (!a || !b) continue;
    const labels = g.idx.map(i => MX.edgeLabel(M, M.edges[i]));
    const bad = g.idx.some(i => det.bad.has(i));
    const active = g.idx.some(i => hl.edges.has(i));
    const win = g.idx.some(i => hl.win.has(i));
    const sel = A.sel && A.sel.edge === k;
    let d, lx, ly, anchor = 'middle';
    let loopDir = null, labelMidY = 0;
    if (a === b) {
      const x = a.x, y = a.y, ang = loopAngle(M, a, byId);
      const P = (t, r) => [x + Math.cos(t) * r, y + Math.sin(t) * r];
      const [x1, y1] = P(ang - 0.42, R), [x2, y2] = P(ang + 0.42, R + 3), [c1x, c1y] = P(ang - 0.8, R + 58), [c2x, c2y] = P(ang + 0.8, R + 58);
      d = `M ${x1} ${y1} C ${c1x} ${c1y} ${c2x} ${c2y} ${x2} ${y2}`;
      [lx, ly] = P(ang, R + 52);
      loopDir = Math.abs(Math.cos(ang)) > 0.5 ? (Math.cos(ang) > 0 ? 'right' : 'left') : (Math.sin(ang) < 0 ? 'up' : 'down');
      if (loopDir === 'right') { anchor = 'start'; lx -= 4; } else if (loopDir === 'left') { anchor = 'end'; lx += 4; }
    } else {
      const both = gs.has(g.to + '\u0000' + g.from);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const bend = both ? 30 : 0;
      const cx = (a.x + b.x) / 2 + nx * bend, cy = (a.y + b.y) / 2 + ny * bend;
      const t1 = Math.hypot(cx - a.x, cy - a.y) || 1, t2 = Math.hypot(cx - b.x, cy - b.y) || 1;
      const sx = a.x + (cx - a.x) / t1 * R, sy = a.y + (cy - a.y) / t1 * R;
      const ex = b.x + (cx - b.x) / t2 * (R + 3), ey = b.y + (cy - b.y) / t2 * (R + 3);
      d = both ? `M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}` : `M ${sx} ${sy} L ${ex} ${ey}`;
      // Label beside the curve's midpoint, on its outer side.
      const mx = both ? (sx + 2 * cx + ex) / 4 : (sx + ex) / 2, my = both ? (sy + 2 * cy + ey) / 4 : (sy + ey) / 2;
      const off = 12;
      labelMidY = my;
      lx = mx + nx * off; ly = my + ny * off;
      if (Math.abs(nx) > 0.5) anchor = nx > 0 ? 'start' : 'end';
      if (!both && ny > 0) { lx = mx - nx * off; ly = my - ny * off; if (Math.abs(nx) > 0.5) anchor = nx > 0 ? 'end' : 'start'; }
    }
    const cls = 'edge' + (bad ? ' bad' : '') + (active ? ' active' : '') + (win ? ' win' : '') + (sel ? ' sel' : '');
    edgesG.append(S('path', { d, class: cls, 'marker-end': `url(#arr${win ? 'W' : active ? 'A' : bad ? 'B' : ''})` }),
      S('path', { d, class: 'edge-hit', 'data-edge': k }));
    const lines = M.family === 'fa' ? [labels.join(', ')] : labels;
    const lineH = 14;
    const vert = loopDir || (anchor !== 'middle' ? 'side' : ly < labelMidY ? 'up' : 'down');
    const startY = vert === 'up' ? ly - (lines.length - 1) * lineH : vert === 'down' ? ly + 8 : ly - (lines.length - 1) * lineH / 2 + 4;
    const text = S('text', { class: 'elabel' + (bad ? ' bad' : '') + (active ? ' active' : ''), x: lx, y: startY, 'text-anchor': anchor, 'data-edge': k },
      lines.map((t, i) => S('tspan', { x: lx, dy: i ? lineH : 0, text: t })));
    labelsG.append(text);
  }
  for (const s of M.states) {
    const isAcc = M.accept.includes(s.id);
    const cls = 'state' + (hl.states.has(s.id) ? ' active' : '') + (hl.winState === s.id ? ' win' : '') + (hl.dead.has(s.id) ? ' deadst' : '') +
      (A.sel && A.sel.state === s.id ? ' sel' : '') + (A.pendingFrom === s.id ? ' pending' : '');
    const g = S('g', { class: cls, 'data-id': s.id, transform: `translate(${s.x} ${s.y})` },
      S('circle', { r: R, class: 'body' }),
      isAcc ? S('circle', { r: R - 5, class: 'ring' }) : null,
      S('text', { class: 'sname', y: 4.5, 'text-anchor': 'middle', text: s.id.length > 6 ? s.id.slice(0, 5) + '…' : s.id }),
      s.note ? S('text', { class: 'snote', y: R + 14, 'text-anchor': 'middle', text: s.note.length > 22 ? s.note.slice(0, 21) + '…' : s.note }) : null,
      hl.count.get(s.id) > 1 ? S('text', { class: 'scount', x: R - 2, y: -R + 6, text: '×' + hl.count.get(s.id) }) : null);
    if (M.start === s.id) g.prepend(S('path', { class: 'start-arrow', d: `M ${-R - 30} 0 L ${-R - 3} 0`, 'marker-end': 'url(#arr)' }));
    statesG.append(g);
  }
  const defs = S('defs', {}, ['', 'A', 'B', 'W'].map(k => S('marker', { id: 'arr' + k, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
    S('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'arrow' + k }))));
  const band = S('line', { id: 'mBand', class: 'band', x1: 0, y1: 0, x2: 0, y2: 0, visibility: 'hidden' });
  rc(svg, defs, S('rect', { class: 'bg', x: v.x - 2000, y: v.y - 2000, width: v.w + 4000, height: v.h + 4000 }), edgesG, statesG, labelsG, band);
  if (!M.states.length) svg.append(S('text', { class: 'empty', x: v.x + v.w / 2, y: v.y + v.h / 2, 'text-anchor': 'middle', text: 'Empty: drag “＋ state” here, or pick the ◯ State tool and tap.' }));
}

// ----- canvas interaction -----
function setTool(t) {
  A.tool = t; A.pendingFrom = null;
  document.querySelectorAll('#mTools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('mCanvas').dataset.tool = t;
  renderCanvas();
}
document.querySelectorAll('#mTools [data-tool]').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

$('mCanvas').addEventListener('pointerdown', ev => {
  if (ev.button > 0) return;
  closePop();
  const st = ev.target.closest('[data-id]'), edgeEl = ev.target.closest('[data-edge]');
  const M = A.M;
  if (st) {
    const id = st.dataset.id, s = MX.stateById(M, id);
    if (A.tool === 'delete') { deleteState(id); return; }
    if (A.tool === 'edge') { startEdgeDrag(ev, id); return; }
    // Move (or State) tool: drag the state; a tap selects it.
    const p0 = toSvg(ev), ox = s.x - p0.x, oy = s.y - p0.y;
    const before = JSON.stringify(M);
    let moved = false;
    $('mCanvas').setPointerCapture(ev.pointerId);
    A.dragging = true;
    const move = e => {
      const p = toSvg(e);
      if (!moved && Math.hypot(p.x + ox - s.x, p.y + oy - s.y) < 3) return;
      moved = true;
      s.x = Math.round(p.x + ox); s.y = Math.round(p.y + oy);
      const g = st; g.setAttribute('transform', `translate(${s.x} ${s.y})`);
      renderCanvasSoon();
    };
    const up = () => {
      $('mCanvas').removeEventListener('pointermove', move);
      $('mCanvas').removeEventListener('pointerup', up);
      $('mCanvas').removeEventListener('pointercancel', up);
      A.dragging = false;
      if (moved) { A.undo.push(before); A.redo.length = 0; afterMachineChange({}); }
      else { A.sel = { state: id }; renderSel(); renderCanvas(); }
    };
    $('mCanvas').addEventListener('pointermove', move);
    $('mCanvas').addEventListener('pointerup', up);
    $('mCanvas').addEventListener('pointercancel', up);
    return;
  }
  if (edgeEl) {
    const k = edgeEl.dataset.edge;
    if (A.tool === 'delete') { commitM(M2 => { M2.edges = M2.edges.filter(ed => ed.from + '\u0000' + ed.to !== k); }); return; }
    A.sel = { edge: k }; renderSel(); renderCanvas();
    const [from, to] = k.split('\u0000');
    openEdgePop(from, to);
    return;
  }
  // Background
  if (A.tool === 'state') { const p = toSvg(ev); addStateAt(p.x, p.y); return; }
  if (A.pendingFrom) { A.pendingFrom = null; renderCanvas(); }
  if (A.sel) { A.sel = null; renderSel(); renderCanvas(); }
});
$('mCanvas').addEventListener('dblclick', ev => {
  const st = ev.target.closest('[data-id]');
  if (st) { const id = st.dataset.id; commitM(M => { M.accept = M.accept.includes(id) ? M.accept.filter(a => a !== id) : [...M.accept, id]; }); }
});
let rcPending = false;
function renderCanvasSoon() { if (rcPending) return; rcPending = true; requestAnimationFrame(() => { rcPending = false; renderCanvas(); }); }

function startEdgeDrag(ev, from) {
  const svg = $('mCanvas');
  svg.setPointerCapture(ev.pointerId);
  const s = MX.stateById(A.M, from);
  let moved = false;
  const band = () => $('mBand');
  const move = e => {
    const p = toSvg(e);
    if (!moved && Math.hypot(p.x - s.x, p.y - s.y) < R) return;
    moved = true;
    const b = band();
    b.setAttribute('x1', s.x); b.setAttribute('y1', s.y); b.setAttribute('x2', p.x); b.setAttribute('y2', p.y); b.setAttribute('visibility', 'visible');
    const t = document.elementFromPoint(e.clientX, e.clientY);
    markDrop(t && t.closest('[data-id]'));
  };
  const up = e => {
    svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up);
    markDrop(null);
    band().setAttribute('visibility', 'hidden');
    const t = document.elementFromPoint(e.clientX, e.clientY);
    const target = t && t.closest('[data-id]');
    if (moved) { if (target) openEdgePop(from, target.dataset.id, true); return; }
    // Tap-then-tap for touch screens.
    if (A.pendingFrom) { const f = A.pendingFrom; A.pendingFrom = null; renderCanvas(); openEdgePop(f, from, true); }
    else { A.pendingFrom = from; renderCanvas(); hint(`Now tap the state the edge from ${from} goes to.`); }
  };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
}
function deleteState(id) {
  commitM(M => {
    M.states = M.states.filter(s => s.id !== id);
    M.edges = M.edges.filter(ed => ed.from !== id && ed.to !== id);
    M.accept = M.accept.filter(a => a !== id);
    if (M.start === id) M.start = M.states[0] ? M.states[0].id : null;
  });
}

// ----- popovers -----
function closePop() { $('mPop').hidden = true; }
function placePop(x, y) {
  const pop = $('mPop'), wrap = $('mWrap');
  const svg = $('mCanvas'), m = svg.getScreenCTM(), r = wrap.getBoundingClientRect();
  let px = 10, py = 10;
  if (m) { const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; const q = pt.matrixTransform(m); px = q.x - r.left; py = q.y - r.top; }
  pop.hidden = false;
  const w = pop.offsetWidth, hh = pop.offsetHeight;
  pop.style.left = Math.max(6, Math.min(px - w / 2, wrap.clientWidth - w - 6)) + 'px';
  pop.style.top = Math.max(6, Math.min(py + 18, wrap.clientHeight - hh - 6)) + 'px';
}
const LABEL_HELP = {
  fa: 'Symbols to read, comma separated. ε (or eps) for an ε-move.',
  pda: 'One per line:  read, pop → push   (ε for nothing; push is written top first, e.g. a, Z → AZ)',
  lba: 'One per line:  read → write, move   (move is L, R or S; < and > are the end markers)',
  tm: 'One per line:  read → write, move   (move is L, R or S; _ is blank)'
};
function openEdgePop(from, to, isNew) {
  const M = A.M;
  const idx = M.edges.map((ed, i) => ed.from === from && ed.to === to ? i : -1).filter(i => i >= 0);
  const cur = idx.map(i => MX.edgeLabel(M, M.edges[i]));
  const text = M.family === 'fa' ? cur.join(', ') : cur.join('\n');
  const ta = h(M.family === 'fa' ? 'input' : 'textarea', { class: 'pop-in', rows: Math.max(2, cur.length + 1), spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
  ta.value = text || (isNew ? { fa: 'a', pda: 'a, Z → AZ', lba: 'a → a, R', tm: 'a → a, R' }[M.family] : '');
  const err = h('div', { class: 'pop-err' });
  const save = () => {
    let eds = [];
    try {
      const lines = M.family === 'fa' ? [ta.value] : ta.value.split('\n');
      for (const line of lines) { const r = MX.parseLabel(M.family, line); if (r) eds.push(...r); }
    } catch (e) { err.textContent = e.message; return; }
    commitM(M2 => {
      M2.edges = M2.edges.filter(ed => !(ed.from === from && ed.to === to));
      for (const e of eds) { const ed = Object.assign({ from, to }, e); if (!M2.edges.some(x => MX.sameEdge(x, ed))) M2.edges.push(ed); }
    });
    closePop();
  };
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (M.family === 'fa' || e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } if (e.key === 'Escape') closePop(); });
  const pop = $('mPop');
  rc(pop, 
    h('div', { class: 'pop-title', text: `${from} → ${to}` }), ta, err,
    h('div', { class: 'pop-help', text: LABEL_HELP[M.family] + (M.family !== 'fa' ? ' Ctrl+Enter saves.' : '') }),
    h('div', { class: 'pop-row' },
      idx.length ? h('button', { class: 'btn sm', text: 'Delete edge', onclick: () => { commitM(M2 => { M2.edges = M2.edges.filter(ed => !(ed.from === from && ed.to === to)); }); closePop(); } }) : null,
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn sm', text: 'Cancel', onclick: closePop }),
      h('button', { class: 'btn sm pri', text: 'Save', onclick: save })));
  const a = MX.stateById(M, from), b = MX.stateById(M, to);
  placePop((a.x + b.x) / 2, (a.y + b.y) / 2 - (a === b ? 60 : 0));
  ta.focus(); if (ta.select) ta.select();
}
function openRenamePop(id) {
  const s = MX.stateById(A.M, id);
  const inp = h('input', { class: 'pop-in', value: id, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off' });
  const note = h('input', { class: 'pop-in', value: s.note || '', placeholder: 'note (optional)' });
  const err = h('div', { class: 'pop-err' });
  const save = () => {
    const nid = inp.value.trim().replace(/\s+/g, '_');
    if (!nid) { err.textContent = 'A state needs a name.'; return; }
    if (nid !== id && MX.stateById(A.M, nid)) { err.textContent = `There is already a state called ${nid}.`; return; }
    commitM(M => {
      const st = MX.stateById(M, id); st.id = nid; st.note = note.value.trim() || undefined;
      M.edges.forEach(ed => { if (ed.from === id) ed.from = nid; if (ed.to === id) ed.to = nid; });
      M.accept = M.accept.map(a => a === id ? nid : a);
      if (M.start === id) M.start = nid;
    });
    A.sel = { state: nid }; renderSel(); closePop();
  };
  [inp, note].forEach(x => x.addEventListener('keydown', e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') closePop(); }));
  rc($('mPop'), h('div', { class: 'pop-title', text: 'Rename state' }), inp, note, err,
    h('div', { class: 'pop-row' }, h('span', { class: 'spacer' }), h('button', { class: 'btn sm', text: 'Cancel', onclick: closePop }), h('button', { class: 'btn sm pri', text: 'Save', onclick: save })));
  placePop(s.x, s.y);
  inp.focus(); inp.select();
}

function renderSel() {
  const bar = $('mSel'), M = A.M;
  if (A.sel && A.sel.state && MX.stateById(M, A.sel.state)) {
    const id = A.sel.state, acc = M.accept.includes(id);
    rc(bar, h('b', { text: id }),
      h('button', { class: 'btn sm', text: 'Rename', onclick: () => openRenamePop(id) }),
      h('button', { class: 'btn sm' + (M.start === id ? ' on' : ''), text: '▸ Start', onclick: () => commitM(M2 => { M2.start = id; }) }),
      h('button', { class: 'btn sm' + (acc ? ' on' : ''), text: '◎ Accepting', onclick: () => commitM(M2 => { M2.accept = acc ? M2.accept.filter(a => a !== id) : [...M2.accept, id]; }) }),
      h('button', { class: 'btn sm', text: '→ Edge from here', onclick: () => { setTool('edge'); A.pendingFrom = id; renderCanvas(); hint(`Tap the state the edge from ${id} goes to.`); } }),
      h('button', { class: 'btn sm', text: 'Delete', onclick: () => deleteState(id) }));
  } else {
    rc(bar, h('span', { class: 'dim', text: {
      move: 'Drag states to move them. Tap a state to select it, tap an edge to edit its labels, double-tap a state to toggle accepting.',
      state: 'Tap empty canvas to add a state.',
      edge: 'Drag from one state to another (or tap one, then the other). Drag a state onto itself for a loop: tap it twice.',
      delete: 'Tap a state or an edge to delete it.'
    }[A.tool] }));
  }
}
function renderFaTools() {
  const box = $('mFaTools');
  if (A.M.family !== 'fa') { rc(box, ); return; }
  const run = (fn, label) => () => { try { setMachine(fn(MX.clone(A.M)), { keepInput: true }); hint(label); } catch (e) { hint(e.message); } };
  rc(box, h('span', { class: 'dim', text: 'Constructions:' }),
    h('button', { class: 'btn sm', text: 'Determinize (subset construction)', onclick: run(MX.determinize, 'Each DFA state is a set of NFA states (shown under it).') }),
    h('button', { class: 'btn sm', text: 'Minimize', onclick: run(MX.minimize, 'States that no input can tell apart were merged.') }));
}

// ----- simulation -----
function simHighlights() {
  const out = { states: new Set(), edges: new Set(), win: new Set(), winState: null, dead: new Set(), count: new Map() };
  const sim = A.sim;
  if (!sim) return out;
  for (const c of sim.frontier) { out.states.add(c.state); out.count.set(c.state, (out.count.get(c.state) || 0) + 1); if (c.via >= 0) out.edges.add(c.via); }
  if (sim.status === 'accept' && sim.winner) {
    out.winState = sim.winner.state;
    for (const c of sim.path(sim.winner)) if (c.via >= 0) out.win.add(c.via);
  }
  if (sim.status === 'reject') for (const c of sim.dead) out.dead.add(c.state);
  return out;
}
function ensureSim() {
  if (A.sim) return true;
  const errs = MX.validate(A.M);
  if (errs.length) { rc($('mStatus'), h('span', { class: 'bad', text: errs[0] })); return false; }
  A.sim = new MX.Sim(A.M, $('mInput').value);
  return true;
}
function stopRun() { if (A.timer) { clearTimeout(A.timer); A.timer = null; } $('mRun').textContent = 'Run'; }
function renderSim() {
  const sim = A.sim, st = $('mStatus'), view = $('mView');
  renderCanvas();
  if (!sim) {
    rc(st, h('span', { class: 'dim', text: `Press Step or Run to feed “${eps($('mInput').value)}” to the machine.` }));
    rc(view, );
    return;
  }
  const n = sim.frontier.length;
  const msg = {
    running: [`Step ${sim.stepNo} · ${n} live branch${n === 1 ? '' : 'es'}`, ''],
    accept: [`Accepted ✓ after ${sim.stepNo} step${sim.stepNo === 1 ? '' : 's'}`, 'ok'],
    reject: [`Rejected ✗ after ${sim.stepNo} step${sim.stepNo === 1 ? '' : 's'}: every branch is stuck`, 'bad'],
    loop: ['Runs forever ∞', 'warn'],
    limit: ['Gave up (search limit)', 'warn']
  }[sim.status];
  rc(st, h('b', { class: msg[1], text: msg[0] }), sim.note ? h('div', { class: 'muted', text: sim.note }) : null);
  const M = A.M, w = sim.input;
  const shown = sim.status === 'accept' ? [sim.winner] : sim.frontier.slice(0, M.family === 'fa' ? 1 : 8);
  const parts = [];
  if (M.family === 'fa') {
    const cells = [...w].map((c, i) => h('span', { class: 'cell' + (sim.frontier.some(f => f.pos === i) && sim.status === 'running' ? ' head' : '') + (sim.frontier.some(f => f.pos > i) ? ' done' : ''), text: c }));
    if (!w.length) cells.push(h('span', { class: 'cell dim', text: 'ε' }));
    parts.push(h('div', { class: 'tape' }, cells));
    const states = [...new Set((sim.status === 'accept' ? [sim.winner] : sim.frontier).map(c => c.state))];
    parts.push(h('div', { class: 'cfg-line' }, M.family === 'fa' && !sim.det ? 'Active set: ' : 'State: ', h('b', { text: states.length ? '{' + states.join(', ') + '}' : '∅' })));
  } else if (M.family === 'pda') {
    for (const c of shown) parts.push(h('div', { class: 'cfg' + (c === sim.winner ? ' win' : '') },
      h('span', { class: 'cfg-state', text: c.state }),
      h('span', { class: 'cfg-rest', title: 'input still to read' }, h('span', { class: 'dim', text: w.slice(0, c.pos) }), h('b', { text: w.slice(c.pos) || (c.pos >= w.length ? '·' : '') })),
      h('span', { class: 'stack', title: 'stack (top on the left)' }, [...c.stack].map((x, i) => h('span', { class: 'sym' + (i === 0 ? ' top' : ''), text: x })))));
  } else {
    for (const c of shown) {
      const cells = c.tape.map((x, i) => h('span', { class: 'cell' + (i === c.head ? ' head' : '') + (x === '<' || x === '>' ? ' mark' : ''), text: x === MX.BLANK ? '·' : x }));
      parts.push(h('div', { class: 'cfg tm' + (c === sim.winner ? ' win' : '') }, h('span', { class: 'cfg-state', text: c.state }), h('div', { class: 'tape' }, cells)));
    }
  }
  if (sim.frontier.length > shown.length && sim.status === 'running' && M.family !== 'fa') parts.push(h('div', { class: 'dim', text: `…and ${sim.frontier.length - shown.length} more branch${sim.frontier.length - shown.length === 1 ? '' : 'es'}` }));
  if (sim.status === 'accept') {
    const p = sim.path(sim.winner);
    parts.push(h('div', { class: 'path' }, h('span', { class: 'dim', text: 'Accepting run: ' }), p.map((c, i) => [i ? h('span', { class: 'dim', text: ' → ' }) : null, h('span', { text: c.state })])));
    if (M.family === 'tm') parts.push(h('div', { class: 'muted' }, 'Tape left: ', h('code', { text: sim.winner.tape.join('').replace(/^_+|_+$/g, '') || 'blank' })));
  }
  rc(view, ...parts);
}
function stepSim() { if (!ensureSim()) return; A.sim.step(); renderSim(); }
$('mStep').onclick = () => { stopRun(); stepSim(); };
$('mBack').onclick = () => { stopRun(); if (A.sim) { A.sim.back(); renderSim(); } };
$('mReset').onclick = () => { stopRun(); A.sim = null; renderSim(); };
$('mEnd').onclick = () => { stopRun(); if (!ensureSim()) return; A.sim.run(A.M.family === 'tm' || A.M.family === 'lba' ? 20000 : 5000); renderSim(); };
$('mRun').onclick = () => {
  if (A.timer) { stopRun(); return; }
  if (!ensureSim()) return;
  if (A.sim.status !== 'running') { A.sim = null; ensureSim(); }
  $('mRun').textContent = 'Pause';
  const tick = () => {
    A.sim.step(); renderSim();
    if (A.sim.status !== 'running' || A.sim.stepNo > 5000) { stopRun(); if (A.sim.status === 'running') { A.sim.note = 'Paused after 5000 steps. Press ⏭ to keep going.'; renderSim(); } return; }
    const sp = +$('mSpeed').value;
    A.timer = setTimeout(tick, Math.round(1100 / (sp * sp * 0.35 + 0.5)));
  };
  tick();
};
$('mInput').addEventListener('input', () => { stopRun(); A.sim = null; A.M.input = $('mInput').value; renderSim(); store.set('machine', MX.toScript(A.M)); });
$('mInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('mEnd').click(); });
$('mBatchRun').onclick = () => {
  const lines = $('mBatch').value.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const out = lines.slice(0, 200).map(w => {
    const s = new MX.Sim(A.M, w); s.run(A.M.family === 'tm' || A.M.family === 'lba' ? 20000 : 5000);
    const icon = { accept: '✓', reject: '✗', loop: '∞', limit: '?', running: '…' }[s.status];
    return h('li', { class: s.status, title: 'Load into the simulator', onclick: () => { $('mInput').value = w; A.sim = null; renderSim(); } },
      h('span', { class: 'icon', text: icon }), h('code', { text: eps(w) }), h('span', { class: 'dim', text: ` ${s.stepNo} steps` }));
  });
  rc($('mBatchOut'), ...out);
};

// ----- script, examples, toolbar -----
wireScript($('mScript'), $('mScriptMsg'), MX.fromScript, r => {
  A.undo.push(JSON.stringify(A.M)); A.redo.length = 0;
  A.M = r.M;
  if ($('mInput').value !== r.M.input && document.activeElement !== $('mInput')) $('mInput').value = r.M.input;
  afterMachineChange({ fromScript: true, fit: false });
});
function loadMachineScript(script, name) {
  const r = MX.fromScript(script);
  if (!r.ok) { hint('Could not load: ' + r.error.message); return; }
  A.name = name || null;
  setMachine(r.M);
}
$('mExamples').addEventListener('change', e => {
  const v = e.target.value; e.target.value = '';
  if (!v) return;
  if (v.startsWith('saved:')) { const s = store.get('saved', []).find(x => x.kind === 'machine' && x.name === v.slice(6)); if (s) loadMachineScript(s.script, s.name); return; }
  const ex = EX.machines.find(x => x.id === v);
  if (ex) { loadMachineScript(ex.script); hint(ex.desc); showExampleNote(ex); }
});
function showExampleNote(ex) { $('mHint').textContent = ex.desc; $('mHint').classList.add('show'); clearTimeout(hint.t); hint.t = setTimeout(() => $('mHint').classList.remove('show'), 9000); }
$('mNew').addEventListener('change', e => {
  const f = e.target.value; e.target.value = '';
  if (!f) return;
  const M = MX.blank(f);
  M.name = '';
  M.states.push({ id: f === 'pda' ? 'p0' : 'q0', x: 120, y: 160 });
  M.start = M.states[0].id;
  A.name = null;
  setMachine(M);
  setTool('state');
  hint('Tap the canvas to add states, then use the → Edge tool.');
});
$('mUndo').onclick = () => undoM(false);
$('mRedo').onclick = () => undoM(true);
$('mLayout').onclick = () => commitM(M => MX.layout(M)) || renderCanvas(true);
A.refreshSave = saveBox($('mSaveBox'), 'machine', () => MX.toScript(A.M), () => A.name || A.M.name, name => { A.name = name; wordsHelp($('mWords'), MX.VOCAB);
wordsHelp($('gWords'), GX.VOCAB);
fillExamples($('mExamples'), EX.machines, 'machine'); });

// =====================================================================
// Grammar editor
// =====================================================================
const G = { G: null, undo: [], redo: [], sel: null, steps: null, name: null };

function setGrammar(gr, opts) {
  opts = opts || {};
  if (!opts.noUndo && G.G) { G.undo.push(JSON.stringify(G.G)); G.redo.length = 0; }
  G.G = gr; G.sel = null;
  $('gTarget').value = gr.input || '';
  afterGrammarChange({ fromScript: opts.fromScript });
}
function commitG(fn) {
  G.undo.push(JSON.stringify(G.G)); G.redo.length = 0;
  if (G.undo.length > 200) G.undo.shift();
  fn(G.G);
  afterGrammarChange({});
}
function undoG(redo) {
  const from = redo ? G.redo : G.undo, to = redo ? G.undo : G.redo;
  if (!from.length) return;
  to.push(JSON.stringify(G.G));
  G.G = JSON.parse(from.pop());
  afterGrammarChange({});
}
function afterGrammarChange(o) {
  if (!o.fromScript) { $('gScript').value = GX.toScript(G.G); $('gScriptMsg').textContent = ''; $('gScriptMsg').className = 'script-msg'; }
  G.steps = [{ form: G.G.start, move: null }];
  renderRules(); renderGClass(); renderDeriv(); renderBridge();
  rc($('gFound'), ); rc($('gWordsOut'), );
  store.set('grammar', GX.toScript(G.G));
  if (G.refreshSave) G.refreshSave();
}

const symChip = (c, extra) => h('span', { class: 'chip ' + (c === '' ? 'eps' : GX.isNT(c) ? 'nt' : 't') + (extra ? ' ' + extra : ''), text: c === '' ? 'ε' : c });
function renderRules() {
  const gr = G.G, box = $('gRules');
  const rows = gr.rules.map((r, i) => {
    const side = (which, str) => {
      const el = h('div', { class: 'rside ' + which, dataset: { i, side: which } },
        str === '' ? h('span', { class: 'chip eps ghosty', text: 'ε' }) : [...str].map((c, k) => {
          const ch = symChip(c);
          ch.dataset.i = i; ch.dataset.side = which; ch.dataset.k = k;
          ch.addEventListener('pointerdown', ev => chipDrag(ev, { from: { i, side: which, k }, sym: c }));
          return ch;
        }));
      return el;
    };
    const handle = h('span', { class: 'handle', title: 'Drag to reorder', text: '⋮⋮' });
    handle.addEventListener('pointerdown', ev => { ev.preventDefault(); ruleDrag(ev, i); });
    const row = h('div', { class: 'rule' + (G.sel === i ? ' sel' : ''), dataset: { i } }, handle, side('lhs', r.lhs), h('span', { class: 'arrow', text: '→' }), side('rhs', r.rhs),
      h('button', { class: 'x', title: 'Delete rule', text: '×', onclick: () => commitG(g => { g.rules.splice(i, 1); }) }));
    row.addEventListener('click', e => { if (e.target.closest('.x')) return; G.sel = i; document.querySelectorAll('.rule').forEach(x => x.classList.toggle('sel', +x.dataset.i === i)); });
    return row;
  });
  rc(box, ...rows, gr.rules.length ? null : h('div', { class: 'dim', text: 'No rules yet. Press + Rule, then drag symbols into it.' }));
  // Palette
  const { N, T } = GX.symbols(gr);
  const unused = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !N.includes(c));
  const pal = $('gPalette');
  const pchip = (c, title) => {
    const ch = symChip(c);
    ch.title = title || (c === '' ? 'ε (empty)' : GX.isNT(c) ? 'Nonterminal' : 'Terminal');
    ch.addEventListener('pointerdown', ev => chipDrag(ev, { from: null, sym: c }));
    return ch;
  };
  const termIn = h('input', { type: 'text', class: 'term-in', maxlength: 1, placeholder: '+', title: 'Type a character to add a terminal to the palette', spellcheck: 'false', autocapitalize: 'off' });
  termIn.addEventListener('input', () => { const c = termIn.value; if (c && !GX.isNT(c)) { G.extraT = (G.extraT || '') + c; termIn.value = ''; renderRules(); } else termIn.value = ''; });
  const extra = [...new Set([...(G.extraT || '')])].filter(c => !T.includes(c));
  rc(pal, h('span', { class: 'dim', text: 'Nonterminals' }), ...N.map(c => pchip(c)), unused ? pchip(unused, 'A new nonterminal') : null,
    h('span', { class: 'dim', text: ' Terminals' }), ...[...T, ...extra].map(c => pchip(c)), termIn, h('span', { class: 'dim', text: ' Empty' }), pchip(''));
  const st = $('gStart');
  rc(st, ...N.map(c => h('option', { value: c, text: c, selected: c === gr.start })));
}
function dropPoint(e, t) {
  // Where a dragged symbol would land: a rule side and an index in it.
  const sideEl = t && t.closest && t.closest('.rside');
  if (!sideEl) return null;
  const chips = [...sideEl.querySelectorAll('.chip:not(.ghosty)')];
  let k = chips.length;
  for (let j = 0; j < chips.length; j++) { const r = chips[j].getBoundingClientRect(); if (e.clientX < r.left + r.width / 2) { k = j; break; } }
  return { el: sideEl, i: +sideEl.dataset.i, side: sideEl.dataset.side, k, chips };
}
let caret = null;
function showCaret(dp) {
  if (caret) caret.remove(); caret = null;
  document.querySelectorAll('.rside.drop').forEach(x => x.classList.remove('drop'));
  if (!dp) return;
  dp.el.classList.add('drop');
  caret = h('span', { class: 'caret' });
  if (dp.k < dp.chips.length) dp.el.insertBefore(caret, dp.chips[dp.k]); else dp.el.append(caret);
}
function chipDrag(ev, o) {
  ev.preventDefault();
  dragGhost(ev, {
    label: symChip(o.sym),
    onMove: (e, t) => { showCaret(dropPoint(e, t)); $('gBin').classList.toggle('drop', !!(t && t.closest && (t.closest('#gBin') || t.closest('#gPalette')) && o.from)); },
    onDrop: (e, t) => {
      const dp = dropPoint(e, t);
      showCaret(null); $('gBin').classList.remove('drop');
      const toBin = t && t.closest && (t.closest('#gBin') || t.closest('#gPalette'));
      if (!dp && !(toBin && o.from)) return;
      commitG(g => {
        let target = dp ? { i: dp.i, side: dp.side, k: dp.k } : null;
        if (o.from) {
          const r = g.rules[o.from.i];
          const s = r[o.from.side];
          r[o.from.side] = s.slice(0, o.from.k) + s.slice(o.from.k + 1);
          if (target && target.i === o.from.i && target.side === o.from.side && target.k > o.from.k) target.k--;
        }
        if (target && o.sym !== '') {
          const r = g.rules[target.i];
          r[target.side] = r[target.side].slice(0, target.k) + o.sym + r[target.side].slice(target.k);
        } else if (target && o.sym === '') {
          if (target.side === 'rhs') g.rules[target.i].rhs = '';
        }
        // A left side needs a nonterminal; empty left sides are dropped with a note.
        g.rules = g.rules.filter(r => r.lhs && [...r.lhs].some(GX.isNT));
      });
    },
    onTap: () => {
      if (o.from) { G.sel = o.from.i; renderRules(); return; }
      // Tap a palette symbol: append it to the selected rule's right side.
      if (G.sel == null || !G.G.rules[G.sel]) { flashG('Select a rule first (tap it), or drag the symbol into a rule.'); return; }
      const i = G.sel;
      commitG(g => { if (o.sym === '') g.rules[i].rhs = ''; else g.rules[i].rhs += o.sym; });
      G.sel = i; renderRules();
    }
  });
}
function ruleDrag(ev, i) {
  dragGhost(ev, {
    label: h('span', { class: 'mono', text: `${G.G.rules[i].lhs} → ${eps(G.G.rules[i].rhs)}` }),
    onMove: (e, t) => { document.querySelectorAll('.rule').forEach(x => x.classList.remove('drop-above')); const row = t && t.closest && t.closest('.rule'); if (row) row.classList.add('drop-above'); },
    onDrop: (e, t) => {
      document.querySelectorAll('.rule').forEach(x => x.classList.remove('drop-above'));
      if (t && t.closest && t.closest('#gBin')) { commitG(g => { g.rules.splice(i, 1); }); return; }
      const row = t && t.closest && t.closest('.rule');
      if (!row) return;
      const j = +row.dataset.i;
      if (j === i) return;
      commitG(g => { const [r] = g.rules.splice(i, 1); g.rules.splice(j, 0, r); });
    },
    onTap: () => { G.sel = i; renderRules(); }
  });
}
function flashG(t) { const c = $('gClass'); const old = c.innerHTML; c.innerHTML = ''; c.append(h('div', { class: 'warn', text: t })); setTimeout(() => { if (c.textContent === t) renderGClass(); }, 2600); void old; }
$('gAddRule').onclick = () => {
  const lhs = G.sel != null && G.G.rules[G.sel] ? G.G.rules[G.sel].lhs : G.G.start;
  commitG(g => { g.rules.push({ lhs, rhs: '' }); });
  G.sel = G.G.rules.length - 1; renderRules();
};
$('gStart').onchange = e => commitG(g => { g.start = e.target.value; });
$('gUndo').onclick = () => undoG(false);
$('gRedo').onclick = () => undoG(true);

function renderGClass() {
  const c = GX.classify(G.G);
  rc($('gBadge'), h('span', { class: 'lvl l' + c.type, text: LEVEL_NAMES[c.type] }), ' ', h('b', { text: c.label }), ' ', h('span', { class: 'dim', text: G.G.name ? '· ' + G.G.name : '' }));
  const automaton = { 3: 'finite automaton', 2: 'pushdown automaton', 1: 'linear bounded automaton', 0: 'Turing machine' }[c.type];
  rc($('gClass'), h('ul', {}, c.why.map(t => h('li', { text: t }))),
    h('p', { class: 'muted', text: `Grammars of this form generate exactly the languages a ${automaton} accepts. The type describes the grammar as written: a language can have grammars of several types, and its class is the most restrictive one that works.` }));
}

// ----- derivation explorer -----
function formView(form, hlFrom, hlLen) {
  if (form === '') return h('span', { class: 'chip eps', text: 'ε' });
  return [...form].map((c, k) => symChip(c, hlFrom != null && k >= hlFrom && k < hlFrom + hlLen ? 'hl' : ''));
}
function renderDeriv() {
  const gr = G.G, steps = G.steps, cur = steps[steps.length - 1].form;
  const formBox = $('gForm');
  rc(formBox, ...[formView(cur)].flat());
  const leftmost = $('gLeftmost').checked && GX.classify(gr).type >= 2;
  const moves = leftmost ? GX.leftmostMoves(gr, cur) : GX.applicable(gr, cur);
  const mbox = $('gMoves');
  if (GX.firstNT(cur) < 0) rc(mbox, h('span', { class: 'ok', text: `Done: “${eps(cur)}” is a word of the language.` }));
  else if (!moves.length) rc(mbox, h('span', { class: 'bad', text: 'Stuck: no rule applies, so this branch generates nothing.' }));
  else rc(mbox, h('span', { class: 'dim', text: 'Apply: ' }), ...moves.slice(0, 40).map(m => {
    const r = gr.rules[m.rule];
    const b = h('button', { class: 'btn sm move', title: `at position ${m.pos + 1}` }, h('span', { class: 'mono', text: `${r.lhs} → ${eps(r.rhs)}` }), moves.filter(x => x.rule === m.rule).length > 1 ? h('sub', { text: '@' + (m.pos + 1) }) : null);
    b.onmouseenter = () => rc(formBox, ...[formView(cur, m.pos, r.lhs.length)].flat());
    b.onmouseleave = () => rc(formBox, ...[formView(cur)].flat());
    b.onclick = () => { G.steps.push({ form: GX.applyAt(gr, cur, m), move: m }); renderDeriv(); };
    return b;
  }));
  rc($('gDeriv'), ...steps.map((s, i) => h('li', { class: i === steps.length - 1 ? 'cur' : '', title: 'Go back to this step', onclick: () => { G.steps = steps.slice(0, i + 1); renderDeriv(); } },
    i ? h('span', { class: 'dim', text: '⇒ ' }) : null, h('span', { class: 'mono' }, ...derivForm(gr, s, steps[i - 1])),
    s.move ? h('span', { class: 'dim small', text: `  (${gr.rules[s.move.rule].lhs} → ${eps(gr.rules[s.move.rule].rhs)})` }) : null)));
}
function derivForm(gr, s) {
  // Underline what the last rule wrote.
  if (!s.move) return [eps(s.form)];
  const r = gr.rules[s.move.rule];
  const a = s.form.slice(0, s.move.pos), b = s.form.slice(s.move.pos, s.move.pos + r.rhs.length), c = s.form.slice(s.move.pos + r.rhs.length);
  if (!s.form) return ['ε'];
  return [a, h('u', { text: b || 'ε' }), c];
}
$('gLeftmost').onchange = renderDeriv;
$('gRestart').onclick = () => { G.steps = [{ form: G.G.start, move: null }]; renderDeriv(); };
$('gUndoStep').onclick = () => { if (G.steps.length > 1) G.steps.pop(); renderDeriv(); };
$('gRandom').onclick = () => { G.steps = GX.randomDerivation(G.G, 150); renderDeriv(); };

// ----- derivation search, parse trees -----
function treeSvg(root) {
  let leafX = 0;
  const place = (n, d) => {
    n.d = d;
    if (!n.kids) { n.x = leafX++; return; }
    n.kids.forEach(k => place(k, d + 1));
    n.x = (n.kids[0].x + n.kids[n.kids.length - 1].x) / 2;
  };
  place(root, 0);
  let depth = 0; const all = [];
  const walk = n => { all.push(n); depth = Math.max(depth, n.d); (n.kids || []).forEach(walk); };
  walk(root);
  const dx = 30, dy = 40, W = Math.max(1, leafX) * dx + 20, H = (depth + 1) * dy + 10;
  const X = n => 10 + n.x * dx + dx / 2, Y = n => 18 + n.d * dy;
  const lines = [], nodes = [];
  for (const n of all) {
    for (const k of n.kids || []) lines.push(S('line', { x1: X(n), y1: Y(n) + 8, x2: X(k), y2: Y(k) - 10, class: 'tl' }));
    nodes.push(S('text', { x: X(n), y: Y(n) + 4, 'text-anchor': 'middle', class: 'tn ' + (n.sym === '' ? 'eps' : GX.isNT(n.sym) ? 'nt' : 't'), text: n.sym === '' ? 'ε' : n.sym }));
  }
  return S('svg', { class: 'tree', viewBox: `0 0 ${W} ${H}`, width: W, height: H }, lines, nodes);
}
$('gFind').onclick = () => {
  const w = $('gTarget').value;
  G.G.input = w; store.set('grammar', GX.toScript(G.G)); $('gScript').value = GX.toScript(G.G);
  const out = $('gFound');
  rc(out, h('span', { class: 'dim', text: 'Searching…' }));
  setTimeout(() => {
    const r = GX.derive(G.G, w);
    const parts = [];
    if (!r.derivations.length) {
      parts.push(r.complete ? h('p', { class: 'bad', text: `✗ “${eps(w)}” is not in the language: the search ran out of possibilities.` })
        : h('p', { class: 'warn', text: `? No derivation of “${eps(w)}” found within the search limits (${r.nodes} sentential forms tried). That is not a proof it is impossible.` }));
    } else {
      const d = r.derivations[0];
      parts.push(h('p', { class: 'ok', text: `✓ Derived “${eps(w)}” in ${d.length - 1} steps${r.leftmost ? ' (leftmost derivation)' : ''}.` }));
      parts.push(h('button', { class: 'btn sm', text: 'Replay in the step-by-step panel', onclick: () => { G.steps = d; renderDeriv(); } }));
      if (r.leftmost) {
        const trees = r.derivations.map(x => treeSvg(GX.parseTree(G.G, x)));
        if (r.derivations.length > 1) parts.push(h('p', { class: 'warn', text: '✱ Ambiguous: here are two different parse trees for the same string.' }));
        parts.push(h('div', { class: 'trees' }, trees));
        if (r.derivations.length > 1) parts.push(h('button', { class: 'btn sm', text: 'Replay the second derivation', onclick: () => { G.steps = r.derivations[1]; renderDeriv(); } }));
      } else {
        parts.push(h('ol', { class: 'deriv small' }, d.map((s, i) => h('li', {}, i ? '⇒ ' : '', h('span', { class: 'mono' }, ...derivForm(G.G, s))))));
      }
    }
    rc(out, ...parts);
    renderBridge();
  }, 10);
};
$('gTarget').addEventListener('keydown', e => { if (e.key === 'Enter') $('gFind').click(); });
$('gEnum').onclick = () => {
  const n = Math.max(0, Math.min(14, +$('gLen').value || 0));
  const r = GX.enumerate(G.G, n);
  rc($('gWordsOut'), 
    h('p', { class: 'muted', text: `${r.words.length} word${r.words.length === 1 ? '' : 's'} of length ≤ ${n}` + (r.complete ? '.' : ' found (the search hit its limit, so there may be more).') }),
    h('div', { class: 'chips' }, r.words.slice(0, 300).map(w => h('button', { class: 'btn sm mono', text: eps(w), title: 'Find a derivation', onclick: () => { $('gTarget').value = w; $('gFind').click(); } }))));
};
function renderBridge() {
  const c = GX.classify(G.G), box = $('gBridge');
  const go = (fn, label) => h('button', { class: 'btn sm', text: label, onclick: () => {
    try { const M = fn(G.G); M.input = $('gTarget').value; A.name = null; setMachine(M); showTab('automata'); hint('Built from the grammar. Press Run to test the target string.'); } catch (e) { flashG(e.message); }
  } });
  rc(box, 
    c.type === 3 ? go(GX.toNFA, 'Build the equivalent NFA →') : null,
    c.type >= 2 ? go(GX.toPDA, 'Build the equivalent PDA →') : null,
    c.type < 2 ? h('p', { class: 'muted', text: c.type === 1 ? 'A context-sensitive grammar corresponds to a linear bounded automaton: the LBA tab has hand-built machines for aⁿbⁿcⁿ and a^(2ⁿ).' : 'An unrestricted grammar corresponds to a Turing machine, which can search through derivations the way Find does.' }) : null);
}

wireScript($('gScript'), $('gScriptMsg'), GX.fromScript, r => {
  G.undo.push(JSON.stringify(G.G)); G.redo.length = 0;
  G.G = r.G;
  if (document.activeElement !== $('gTarget')) $('gTarget').value = r.G.input;
  afterGrammarChange({ fromScript: true });
});
function loadGrammarScript(script, name) {
  const r = GX.fromScript(script);
  if (!r.ok) { flashG('Could not load: ' + r.error.message); return; }
  G.name = name || null;
  setGrammar(r.G);
}
$('gExamples').addEventListener('change', e => {
  const v = e.target.value; e.target.value = '';
  if (!v) return;
  if (v.startsWith('saved:')) { const s = store.get('saved', []).find(x => x.kind === 'grammar' && x.name === v.slice(6)); if (s) loadGrammarScript(s.script, s.name); return; }
  const ex = EX.grammars.find(x => x.id === v);
  if (ex) { loadGrammarScript(ex.script); $('gClass').prepend(h('p', { class: 'ex-desc', text: ex.desc })); }
});
$('gNew').onclick = () => { G.name = null; setGrammar({ name: '', start: 'S', rules: [{ lhs: 'S', rhs: '' }], input: '' }); G.sel = 0; renderRules(); };
G.refreshSave = saveBox($('gSaveBox'), 'grammar', () => GX.toScript(G.G), () => G.name || G.G.name, name => { G.name = name; fillExamples($('gExamples'), EX.grammars, 'grammar'); });

// =====================================================================
// Regex tab
// =====================================================================
function regexBuild(kind) {
  const src = $('rInput').value;
  try {
    let M = MX.regexToNFA(src);
    const n = M.states.length;
    let d = null, m = null;
    if (kind !== 'nfa') { d = MX.determinize(M); M = d; }
    if (kind === 'min') { m = MX.minimize(d); M = m; }
    M.name = { nfa: 'ε-NFA', dfa: 'DFA', min: 'Minimal DFA' }[kind] + ' for ' + src;
    $('rMsg').className = 'script-msg ok'; $('rMsg').textContent = '';
    const dd = d || MX.determinize(MX.regexToNFA(src)), mm = m || MX.minimize(dd);
    rc($('rSizes'), h('span', {}, `Thompson ε-NFA: ${n} states · subset DFA: ${dd.states.length} · minimal DFA: ${mm.states.length}`));
    A.name = null; setMachine(M); showTab('automata');
    hint('Built from the regular expression. Try inputs in the Simulate panel.');
  } catch (e) { $('rMsg').className = 'script-msg bad'; $('rMsg').textContent = e.message; }
}
$('rNfa').onclick = () => regexBuild('nfa');
$('rDfa').onclick = () => regexBuild('dfa');
$('rMin').onclick = () => regexBuild('min');
$('rInput').addEventListener('keydown', e => { if (e.key === 'Enter') regexBuild('min'); });
rc($('rExamples'), ...EX.regexes.map(x => h('button', { class: 'btn sm', title: x.note, onclick: () => { $('rInput').value = x.re; } }, h('code', { text: x.re }), h('span', { class: 'dim', text: ' ' + x.note }))));

let brCur = EX.backrefs[0];
function brRun() {
  const src = $('brInput').value;
  let re;
  try { re = new RegExp('^(?:' + src + ')$'); } catch (e) { rc($('brOut'), h('li', { class: 'reject', text: 'Not a valid pattern: ' + e.message })); return; }
  const known = EX.backrefs.find(b => b.re === src);
  rc($('brClass'), known ? h('p', {}, h('b', { text: known.cls }), ' · ', h('span', { class: 'muted', text: known.why }))
    : h('p', { class: 'muted', text: /\\[1-9]/.test(src) ? 'Uses a backreference, so the language may not be regular.' : 'No backreferences: if it only uses | * + ? ( ) and literals, it is a true regular expression.' }));
  const lines = $('brTests').value.split('\n');
  rc($('brOut'), ...lines.map(w => {
    const ok = re.test(w);
    return h('li', { class: ok ? 'accept' : 'reject' }, h('span', { class: 'icon', text: ok ? '✓' : '✗' }), h('code', { text: eps(w) }));
  }));
}
function brLoad(b) { brCur = b; $('brInput').value = b.re; $('brTests').value = b.tests; brRun(); document.querySelectorAll('#brList button').forEach(x => x.classList.toggle('on', x.dataset.re === b.re)); }
rc($('brList'), ...EX.backrefs.map(b => h('button', { class: 'btn sm', dataset: { re: b.re }, onclick: () => brLoad(b) }, h('code', { text: b.re }), h('span', { class: 'dim', text: ' ' + b.cls }))));
$('brInput').addEventListener('input', debounce(brRun, 200));
$('brTests').addEventListener('input', debounce(brRun, 200));
void brCur;

// =====================================================================
// Hierarchy tab
// =====================================================================
const BANDS = [
  { id: 'all', name: 'All languages', cls: 'lx', sub: 'Most languages have no description at all',
    info: ['There are uncountably many languages over an alphabet but only countably many programs, so almost every language cannot be recognised by any machine.', 'Example: the complement of the halting problem (“this program never halts”) is not recursively enumerable.'],
    ex: [{ t: 'co-HALT (never halts)', info: true }] },
  { id: 're', name: 'Recursively enumerable', cls: 'l0', sub: 'Type 0 · unrestricted grammars · Turing machines',
    grammar: 'α → β with any strings (α contains a nonterminal)', machine: 'Turing machine (deterministic = nondeterministic)',
    info: ['A machine answers “yes” on members but may run forever on non-members.', 'Closed under union, intersection, concatenation, star. Not closed under complement.', 'Membership is undecidable in general: the halting problem lives here.'],
    ex: [{ t: 'HALT (halting problem)', info: true }, { m: 'tm-loop' }, { m: 'tm-walk' }, { g: 'g-pow2' }] },
  { id: 'rec', name: 'Decidable (recursive)', cls: 'l0', sub: 'Turing machines that always halt',
    info: ['A machine always halts with yes or no. Closed under complement too.', 'Strictly between context-sensitive and recursively enumerable: there are decidable languages no LBA accepts.'],
    ex: [{ m: 'tm-inc' }, { m: 'tm-add' }, { m: 'tm-bb3' }, { m: 'ntm-ab' }] },
  { id: 'csl', name: 'Context-sensitive', cls: 'l1', sub: 'Type 1 · noncontracting grammars · linear bounded automata',
    grammar: 'αAβ → αγβ (equivalently: |left| ≤ |right|)', machine: 'Linear bounded automaton (TM confined to its input)',
    info: ['Membership is decidable (PSPACE-complete in general).', 'Closed under complement (Immerman–Szelepcsényi, 1988).', 'Whether deterministic LBAs are as strong as nondeterministic ones is still open.'],
    ex: [{ m: 'lba-pow2' }, { g: 'g-anbncn' }] },
  { id: 'mcs', name: 'Mildly context-sensitive', cls: 'l1', sub: 'Tree-adjoining grammars and friends',
    info: ['A family proposed for natural language syntax: a little beyond context-free (crossing dependencies like Swiss-German verb clusters) but still parsable in polynomial time, with words that grow at a steady rate.', 'Contains aⁿbⁿcⁿ and the copy language ww, but not a^(2ⁿ) (lengths jump too fast).'],
    ex: [{ m: 'lba-anbncn' }, { t: 'ww (copy language)', info: true }] },
  { id: 'cfl', name: 'Context-free', cls: 'l2', sub: 'Type 2 · context-free grammars · nondeterministic PDAs',
    grammar: 'A → γ (one nonterminal on the left)', machine: 'Pushdown automaton (nondeterministic)',
    info: ['Parsed in cubic time (CYK, Earley). Closed under union, concatenation, star; not under intersection or complement.', 'Pumping lemma: long words have two pieces that can be pumped together, so aⁿbⁿcⁿ is out.', 'Some context-free languages are inherently ambiguous: every grammar for them is ambiguous.'],
    ex: [{ m: 'pda-pal' }, { g: 'g-pal' }, { g: 'g-ambig' }] },
  { id: 'dcfl', name: 'Deterministic context-free', cls: 'l2', sub: 'Deterministic PDAs · LR(k) grammars',
    info: ['What practical parsers (LR, LALR) handle: linear time, always unambiguous.', 'Closed under complement, unlike general CFLs. Even palindromes are context-free but not deterministic.'],
    ex: [{ m: 'pda-anbn' }, { m: 'pda-parens' }, { g: 'g-anbn' }, { g: 'g-parens' }, { g: 'g-expr' }] },
  { id: 'reg', name: 'Regular', cls: 'l3', sub: 'Type 3 · right/left-linear grammars · finite automata · regular expressions',
    grammar: 'A → wB or A → w (all right-linear, or all left-linear)', machine: 'Finite automaton (DFA = NFA in power)',
    info: ['Constant memory: recognised in linear time with no extra space.', 'Closed under everything: union, intersection, complement, concatenation, star, reversal.', 'Myhill–Nerode: each regular language has a unique minimal DFA.'],
    ex: [{ m: 'fa-even-a' }, { m: 'fa-mod3' }, { m: 'nfa-third' }, { m: 'nfa-aba' }, { g: 'g-astar' }, { g: 'g-left' }, { r: '(a|b)*abb' }] },
  { id: 'fin', name: 'Finite', cls: 'l3', sub: 'Finitely many words',
    info: ['Every finite language is regular: a DFA can be a tree of all its words.'],
    ex: [{ t: '{a, ab, abb}', info: true }] }
];
function exLabel(x) {
  if (x.m) return EX.machines.find(e => e.id === x.m).title;
  if (x.g) return EX.grammars.find(e => e.id === x.g).title;
  if (x.r) return 'Regex: ' + x.r;
  return x.t;
}
function openEx(x) {
  if (x.m) { const ex = EX.machines.find(e => e.id === x.m); loadMachineScript(ex.script); showTab('automata'); showExampleNote(ex); }
  else if (x.g) { const ex = EX.grammars.find(e => e.id === x.g); loadGrammarScript(ex.script); showTab('grammars'); $('gClass').prepend(h('p', { class: 'ex-desc', text: ex.desc })); }
  else if (x.r) { $('rInput').value = x.r; showTab('regex'); }
}
function hierInfo(b) {
  rc($('hierInfo'), 
    h('h2', { class: b.cls, text: b.name }), h('p', { class: 'muted', text: b.sub }),
    b.grammar ? h('p', {}, h('b', { text: 'Grammar rules: ' }), h('code', { text: b.grammar })) : null,
    b.machine ? h('p', {}, h('b', { text: 'Machine: ' }), b.machine) : null,
    h('ul', {}, b.info.map(t => h('li', { text: t }))),
    h('div', { class: 'chips' }, b.ex.filter(x => !x.info).map(x => h('button', { class: 'btn sm', text: exLabel(x) + ' →', onclick: () => openEx(x) }))));
  document.querySelectorAll('.band').forEach(e => e.classList.toggle('sel', e.dataset.id === b.id));
}
function renderHier() {
  let inner = null;
  for (let i = BANDS.length - 1; i >= 0; i--) {
    const b = BANDS[i];
    const el = h('div', { class: 'band ' + b.cls, dataset: { id: b.id } },
      h('div', { class: 'band-head' }, h('b', { text: b.name }), h('span', { class: 'dim', text: ' ' + b.sub })),
      h('div', { class: 'chips' }, b.ex.map(x => x.info ? h('span', { class: 'chip-info', text: x.t }) : h('button', { class: 'exchip', text: exLabel(x), onclick: e => { e.stopPropagation(); openEx(x); } }))),
      inner);
    el.addEventListener('click', e => { e.stopPropagation(); hierInfo(b); });
    inner = el;
  }
  rc($('hier'), 
    h('p', { class: 'muted intro' }, 'Each ring contains the ones inside it. ', h('b', { text: 'Generators' }), ' (grammars) produce the words of a language; ', h('b', { text: 'acceptors' }), ' (automata) decide whether a word belongs. At each level of the Chomsky hierarchy the two have exactly the same power. Tap a ring to read about it, or an example to open it.'),
    inner);
  hierInfo(BANDS.find(b => b.id === 'reg'));
}

// =====================================================================
// Start up
// =====================================================================
window.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  e.preventDefault();
  if (!$('tab-automata').hidden) undoM(e.shiftKey); else if (!$('tab-grammars').hidden) undoG(e.shiftKey);
});
window.addEventListener('resize', debounce(() => { if (!$('tab-automata').hidden) renderCanvas(true); }, 150));

wordsHelp($('mWords'), MX.VOCAB);
wordsHelp($('gWords'), GX.VOCAB);
fillExamples($('mExamples'), EX.machines, 'machine');
fillExamples($('gExamples'), EX.grammars, 'grammar');
renderHier();
brLoad(EX.backrefs[1]);
{
  const saved = store.get('machine', null);
  const r = saved ? MX.fromScript(saved) : null;
  A.M = null;
  setMachine(r && r.ok && r.M.states.length ? r.M : MX.fromScript(EX.machines[0].script).M, { noUndo: true });
  const sg = store.get('grammar', null);
  const rg = sg ? GX.fromScript(sg) : null;
  setGrammar(rg && rg.ok && rg.G.rules.length ? rg.G : GX.fromScript(EX.grammars[2].script).G, { noUndo: true });
}
setTool('move');
showTab(location.hash.slice(1) || store.get('tab', 'hierarchy'));
window.CHUI = { A, G, showTab, loadMachineScript, loadGrammarScript };
})();
