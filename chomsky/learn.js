// The Learn tab: a guided path of lessons. A lesson opens its setup in the
// right editor and shows a card above it with the explanation and a task:
// predict what the machine does, answer a question, or build something that
// is checked against every string up to some length.
(function () {
'use strict';
const MX = CH.machines, GX = CH.grammars, EX = CH.examples, LS = CH.lessons;
const { h, rc, store } = CHUI;
const $ = id => document.getElementById(id);
const LEVEL = { 3: 'Type 3 · regular', 2: 'Type 2 · context-free', 1: 'Type 1 · context-sensitive', 0: 'Type 0 · recursively enumerable' };
const done = () => new Set(store.get('lessons-done', []));
const markDone = id => { const d = done(); d.add(id); store.set('lessons-done', [...d]); renderLearn(); };
let current = null;
let collapsed = false;

function renderLearn() {
  const d = done();
  const groups = [3, 2, 1, 0].map(l => {
    const items = LS.filter(x => x.level === l);
    return h('div', { class: 'path-group' },
      h('h3', { class: 'lvl-head l' + l, text: LEVEL[l] }),
      h('ol', { class: 'path' }, items.map(x => h('li', {},
        h('button', { class: 'path-item' + (d.has(x.id) ? ' done' : '') + (current && current.id === x.id ? ' cur' : ''), onclick: () => open(x.id) },
          h('span', { class: 'tick', text: d.has(x.id) ? '✓' : String(LS.indexOf(x) + 1) }),
          h('span', { text: x.title }),
          h('span', { class: 'kind dim', text: x.challenge ? 'build' : x.quiz ? (x.quiz.kind === 'predict' ? 'predict' : 'question') : '' }))))));
  });
  const next = LS.find(x => !d.has(x.id));
  rc($('learn'),
    h('div', { class: 'learn-intro' },
      h('h2', { text: 'From finite automata to Turing machines' }),
      h('p', {}, 'Each level of the Chomsky hierarchy pairs a kind of ', h('b', { text: 'grammar' }), ' (which generates the words of a language) with a kind of ', h('b', { text: 'machine' }), ' (which decides whether a word belongs). Going up a level adds one kind of memory and lets you describe strictly more languages.'),
      h('p', {}, 'Want to know why each level really is bigger? ', h('a', { href: 'proofs.html', text: 'Proving the hierarchy' }), ' builds the proofs step by step from basic logic and counting.'),
      h('p', { class: 'muted', text: `${d.size} of ${LS.length} done. Each lesson opens a setup in the editor and gives you something to do. Builds are checked against every string up to a length.` }),
      next ? h('button', { class: 'btn pri', text: d.size ? `Continue: ${next.title} →` : 'Start →', onclick: () => open(next.id) }) : h('p', { class: 'ok', text: '✓ All lessons done. The editors are yours.' })),
    h('div', { class: 'path-cols' }, groups));
}

function open(id) {
  const L = LS.find(x => x.id === id);
  if (!L) return;
  current = L; collapsed = false;
  store.set('lesson', id);
  if (L.tab === 'automata') {
    const script = L.script || EX.machines.find(e => e.id === L.example).script;
    CHUI.loadMachineScript(script);
    CHUI.showExampleNote(null);
  } else if (L.tab === 'grammars') {
    const script = L.script || EX.grammars.find(e => e.id === L.example).script;
    CHUI.loadGrammarScript(script);
    $('gAbout').textContent = '';
  }
  CHUI.showTab(L.tab);
  renderCard();
  renderLearn();
  window.scrollTo(0, 0);
}
function close() { current = null; store.set('lesson', null); $('lessonCard').hidden = true; renderLearn(); }

function placeCard(tab) {
  const card = $('lessonCard');
  if (!current || tab === 'learn' || (current.tab !== tab)) { card.hidden = true; return; }
  const sec = $('tab-' + tab);
  sec.prepend(card);
  card.hidden = false;
}

function renderCard() {
  const L = current, card = $('lessonCard');
  if (!L) { card.hidden = true; return; }
  const i = LS.indexOf(L), prev = LS[i - 1], next = LS[i + 1];
  const isDone = done().has(L.id);
  const head = h('div', { class: 'lc-head' },
    h('span', { class: 'lvl l' + L.level, text: `${i + 1} / ${LS.length}` }),
    h('b', { class: 'lc-title', text: L.title }),
    isDone ? h('span', { class: 'ok', text: '✓' }) : null,
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn sm', text: collapsed ? 'Show' : 'Hide', onclick: () => { collapsed = !collapsed; renderCard(); } }),
    h('button', { class: 'btn sm', text: 'Path', title: 'All lessons', onclick: () => CHUI.showTab('learn') }),
    h('button', { class: 'btn sm', text: '✕', title: 'Leave the lesson', onclick: close }));
  if (collapsed) { rc(card, head); card.classList.add('collapsed'); placeCard(L.tab); return; }
  card.classList.remove('collapsed');
  const body = h('div', { class: 'lc-body' }, L.text.map(t => h('p', { html: t })));
  const task = h('div', { class: 'lc-task' });
  if (L.quiz && L.quiz.kind === 'predict') renderPredict(task, L);
  else if (L.quiz) renderChoice(task, L);
  else if (L.challenge) renderChallenge(task, L);
  const take = h('div', { class: 'lc-take' + (isDone ? '' : ' hidden-take'), id: 'lcTake' }, h('b', { text: 'Takeaway: ' }), L.takeaway);
  const nav = h('div', { class: 'lc-nav' },
    prev ? h('button', { class: 'btn sm', text: '← ' + (i), onclick: () => open(prev.id) }) : null,
    h('span', { class: 'spacer' }),
    next ? h('button', { class: 'btn sm' + (isDone ? ' pri' : ''), text: `Next: ${next.title} →`, onclick: () => open(next.id) }) : h('button', { class: 'btn sm', text: 'Back to the path', onclick: () => { close(); CHUI.showTab('learn'); } }));
  rc(card, head, body, task, take, nav);
  placeCard(L.tab);
}
function reveal() { const t = $('lcTake'); if (t) t.classList.remove('hidden-take'); }
function complete(L) { if (!done().has(L.id)) markDone(L.id); reveal(); const n = document.querySelector('.lc-nav .btn:last-child'); if (n) n.classList.add('pri'); }

// ----- predict: say accept or reject before the machine runs -----
function renderPredict(box, L) {
  const answers = new Map();
  const rows = L.quiz.inputs.map(w => {
    const res = h('span', { class: 'pres' });
    const pick = guess => {
      if (answers.has(w)) return;
      const s = new MX.Sim(CHUI.A.M, w); s.run(5000);
      const truth = s.status === 'accept';
      answers.set(w, guess === truth);
      rc(res, h('span', { class: guess === truth ? 'ok' : 'bad', text: guess === truth ? '✓ right' : '✗ no' }), ` · it ${truth ? 'accepts' : 'rejects'} `,
        h('button', { class: 'linkish', text: 'watch it', onclick: () => { $('mInput').value = w; CHUI.A.sim = null; CHUI.renderSim(); $('mRun').click(); } }));
      row.querySelectorAll('.pbtn').forEach(b => { b.disabled = true; });
      if (answers.size === L.quiz.inputs.length) {
        const right = [...answers.values()].filter(Boolean).length;
        summary.textContent = right === answers.size ? `All ${right} right.` : `${right} of ${answers.size} right. Use “watch it” to see where your prediction went wrong.`;
        complete(L);
      }
    };
    const row = h('div', { class: 'prow' }, h('code', { class: 'pw', text: w === '' ? 'ε' : w }),
      h('button', { class: 'btn sm pbtn', text: 'accept', onclick: () => pick(true) }),
      h('button', { class: 'btn sm pbtn', text: 'reject', onclick: () => pick(false) }), res);
    return row;
  });
  const summary = h('div', { class: 'muted' });
  rc(box, h('div', { class: 'lc-q', text: 'Predict first: will the machine accept each input?' }), rows, summary);
}

// ----- multiple choice -----
function renderChoice(box, L) {
  const q = L.quiz;
  const fb = h('div', { class: 'qfb' });
  const btns = q.options.map((o, k) => h('button', { class: 'btn sm qopt', text: o, onclick: e => {
    const right = k === q.answer;
    e.target.classList.add(right ? 'right' : 'wrong');
    rc(fb, h('span', { class: right ? 'ok' : 'bad', text: right ? '✓ Yes. ' : '✗ Not that one. ' }), right ? q.explain : 'Try again.');
    if (right) { box.querySelectorAll('.qopt').forEach(b => { b.disabled = true; }); complete(L); }
  } }));
  rc(box, h('div', { class: 'lc-q', text: q.q }), h('div', { class: 'qopts' }, btns), fb);
}

// ----- build challenges, checked exhaustively up to a length -----
function allStrings(sigma, maxLen) {
  const out = [''];
  let layer = [''];
  for (let l = 1; l <= maxLen; l++) { layer = layer.flatMap(w => [...sigma].map(c => w + c)); out.push(...layer); }
  return out;
}
const q = w => `“${w === '' ? 'ε' : w}”`;
function check(ch) {
  const words = allStrings(ch.sigma, ch.maxLen);
  const n = words.length, sig = `{${[...ch.sigma].join(', ')}}`;
  if (ch.kind === 'machine') {
    const M = CHUI.A.M;
    if (M.family !== ch.family) return { ok: false, msg: `This task needs a ${MX.FAMILIES[ch.family].label.toLowerCase()}; the editor holds a ${MX.FAMILIES[M.family].label.toLowerCase()}.` };
    const errs = MX.validate(M);
    if (errs.length) return { ok: false, msg: errs[0] };
    for (const w of words) {
      const s = new MX.Sim(M, w); s.run(ch.family === 'tm' || ch.family === 'lba' ? 6000 : 3000);
      const want = ch.pred(w), got = s.status === 'accept';
      if (want && !got) return { ok: false, w, msg: s.status === 'reject' ? `It rejects ${q(w)}, which should be accepted.` : `It does not accept ${q(w)} (it ${s.status === 'loop' ? 'loops forever' : 'did not halt within the step limit'}), but it should.` };
      if (!want && got) return { ok: false, w, msg: `It accepts ${q(w)}, which should be rejected.` };
    }
    return { ok: true, msg: `Correct on all ${n} strings over ${sig} up to length ${ch.maxLen}.` };
  }
  const r = GX.enumerate(CHUI.G.G, ch.maxLen, 200000);
  const set = new Set(r.words);
  for (const w of words) {
    const want = ch.pred(w), got = set.has(w);
    if (!want && got) return { ok: false, w, msg: `It generates ${q(w)}, which should not be in the language.` };
    if (want && !got) return { ok: false, w, msg: r.complete ? `It cannot generate ${q(w)}, which should be in the language.` : `No derivation of ${q(w)} turned up within the search limit; it should be in the language.` };
  }
  const extra = r.words.find(w => [...w].some(c => !ch.sigma.includes(c)));
  if (extra) return { ok: false, w: extra, msg: `It generates ${q(extra)}, which uses symbols outside ${sig}.` };
  return { ok: true, msg: `Correct on all ${n} strings over ${sig} up to length ${ch.maxLen}.` };
}
function renderChallenge(box, L) {
  const ch = L.challenge;
  const fb = h('div', { class: 'qfb' });
  const hintBox = h('div', { class: 'muted', hidden: true, text: L.hint });
  const run = () => {
    const r = check(ch);
    rc(fb, h('span', { class: r.ok ? 'ok' : 'bad', text: r.ok ? '✓ ' : '✗ Not yet. ' }), r.msg,
      !r.ok && r.w !== undefined && ch.kind === 'machine' ? h('button', { class: 'linkish', text: ` Try ${q(r.w)} in the simulator`, onclick: () => { $('mInput').value = r.w; CHUI.A.sim = null; CHUI.renderSim(); } }) : null,
      !r.ok && r.w !== undefined && ch.kind === 'grammar' ? h('button', { class: 'linkish', text: ` Search for ${q(r.w)}`, onclick: () => { $('gTarget').value = r.w; $('gFind').click(); } }) : null);
    if (r.ok) complete(L);
  };
  rc(box, h('div', { class: 'lc-q' }, h('b', { text: 'Your turn: ' }), `make the ${ch.kind === 'machine' ? 'machine' : 'grammar'} produce exactly ${ch.describe}.`),
    h('div', { class: 'lc-actions' }, h('button', { class: 'btn sm pri', text: 'Check', onclick: run }),
      L.hint ? h('button', { class: 'btn sm', text: 'Hint', onclick: () => { hintBox.hidden = !hintBox.hidden; } }) : null,
      h('button', { class: 'btn sm', text: 'Start over', onclick: () => open(L.id) })),
    hintBox, fb);
}

window.CHL = { open, placeCard, renderLearn };
renderLearn();
const last = store.get('lesson', null);
if (last && LS.some(x => x.id === last)) { current = LS.find(x => x.id === last); renderCard(); renderLearn(); }
placeCard(location.hash.slice(1) || store.get('tab', 'learn'));
})();
