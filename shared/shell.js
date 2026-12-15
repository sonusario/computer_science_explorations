// Shared app shell for every page of Computer Science Explorations:
// the About panel (repo + hub links, live change log), Check for update and
// Reload buttons, and offline support through the site-wide service worker.
//
// A page opts in with a button: <button class="about-btn" data-about>About</button>
// and optionally <body data-about-title="..." data-about-text="...">.
(() => {
'use strict';
const APP_BUILD = '1.9 (2026.12.15)';
const REPO = 'sonusario/computer_science_explorations';
const CACHE_PREFIX = 'computer_science_explorations-';
const SELF = document.currentScript ? document.currentScript.src : location.href;
const ROOT = new URL('../', SELF).href;  // the site root (where sw.js lives)

const el = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'onclick') e.onclick = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  e.append(...kids.filter(k => k != null));
  return e;
};

function buildDialog() {
  const b = document.body.dataset;
  const title = b.aboutTitle || 'Computer Science Explorations';
  const dlg = el('dialog', { id: 'aboutDlg', class: 'about-dlg', 'aria-labelledby': 'aboutTitle' },
    el('h2', { id: 'aboutTitle', text: 'About ' + title }),
    el('p', { text: b.aboutText || 'Interactive explorations of ideas from computer science. Everything runs in this browser; nothing is uploaded.' }),
    el('p', {},
      el('a', { href: 'https://github.com/' + REPO, target: '_blank', rel: 'noopener', text: 'Source on GitHub' }), ' · ',
      el('a', { href: ROOT, text: 'All explorations' }), ' · ',
      el('a', { href: 'https://sonusario.github.io/', text: 'More projects' }), ' · Build ',
      el('span', { text: APP_BUILD })),
    el('div', { class: 'upd-row' },
      el('button', { class: 'btn', id: 'updCheck', text: 'Check for update' }),
      el('button', { class: 'btn', id: 'updReload', title: 'Fetch the latest files and reload', text: 'Reload' }),
      el('span', { id: 'updMsg', role: 'status' })),
    el('h3', { text: 'Changes' }),
    el('ul', { class: 'about-log', id: 'aboutLog' }, el('li', { text: 'Loading changes…' })),
    el('div', { class: 'dlg-row' }, el('button', { class: 'btn', id: 'aboutClose', text: 'Close', onclick: () => dlg.close() })));
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', e => e.stopPropagation());
  document.body.append(dlg);
  return dlg;
}

// The change log is read live from main, following first parents from the
// tip so each merged pull request is one line.
let logLoaded = false;
function loadLog() {
  if (logLoaded) return;
  logLoaded = true;
  const log = document.getElementById('aboutLog');
  fetch(`https://api.github.com/repos/${REPO}/commits?sha=main&per_page=100`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(commits => {
      const bySha = new Map(commits.map(c => [c.sha, c]));
      const items = [];
      for (let c = commits[0]; c; c = c.parents[0] && bySha.get(c.parents[0].sha)) {
        const lines = c.commit.message.split('\n');
        const merged = /^Merge pull request #\d+/.test(lines[0]);
        const text = (merged && lines.slice(1).find(l => l.trim())) || lines[0];
        items.push(el('li', {}, el('time', { text: c.commit.committer.date.slice(0, 10) }),
          el('a', { href: c.html_url, target: '_blank', rel: 'noopener', text: text.trim() })));
      }
      log.replaceChildren(...items);
    })
    .catch(() => {
      logLoaded = false;
      log.replaceChildren(el('li', {}, "Couldn't load the change log. ",
        el('a', { href: `https://github.com/${REPO}/commits/main`, target: '_blank', rel: 'noopener', text: 'See the history on GitHub.' })));
    });
}

// Check for update compares the live shell.js build with the running one.
// Reload fetches this app's own cached files fresh, lets a new service
// worker take over, then reloads. Offline, both leave the working copy alone.
function wireUpdateButtons() {
  const check = document.getElementById('updCheck'), reload = document.getElementById('updReload'), msg = document.getElementById('updMsg');
  const web = /^https?:$/.test(location.protocol);
  const sw = web && 'serviceWorker' in navigator && window.isSecureContext;
  const say = t => { msg.textContent = t; };
  const reg = () => sw ? navigator.serviceWorker.getRegistration(ROOT).catch(() => null) : Promise.resolve(null);
  const offer = on => { reload.classList.toggle('pri', on); reload.textContent = on ? 'Reload to update' : 'Reload'; };
  check.addEventListener('click', async () => {
    if (!web) { say('Opened from a file: Reload picks up any changes.'); return; }
    check.disabled = true; say('Checking…');
    try {
      const r = await reg();
      if (r) await r.update().catch(() => {});
      const res = await fetch(SELF, { cache: 'reload' });
      if (!res.ok) throw new Error(res.status);
      const m = /APP_BUILD = ['"]([^'"]*)['"]/.exec(await res.text());
      const newer = !!(r && (r.installing || r.waiting)) || (m && m[1] !== APP_BUILD);
      if (newer) { say(`Version ${m ? m[1] : ''} is ready. Reload to start using it.`); offer(true); }
      else { say(`Up to date · version ${APP_BUILD}.`); offer(false); }
    } catch (e) { say("Couldn't reach the site. Try again when online."); }
    check.disabled = false;
  });
  reload.addEventListener('click', async () => {
    if (!web) { location.reload(); return; }
    reload.disabled = check.disabled = true; say('Fetching the latest copy…');
    try {
      const res = await fetch(location.href.split('#')[0], { cache: 'reload' });
      if (!res.ok) throw new Error(res.status);
      const r = await reg();
      if (r) {
        await r.update().catch(() => {});
        const next = r.installing || r.waiting;
        if (next) await new Promise(done => {
          navigator.serviceWorker.addEventListener('controllerchange', done, { once: true });
          next.addEventListener('statechange', () => { if (next.state === 'activated') done(); });
          setTimeout(done, 8000);
        });
      }
      // Only this app's caches: every app on this site shares one Cache Storage.
      if ('caches' in window) {
        for (const n of (await caches.keys()).filter(k => k.startsWith(CACHE_PREFIX))) {
          const c = await caches.open(n), keys = await c.keys();
          const fresh = await Promise.all(keys.map(k => fetch(k.url, { cache: 'reload' }).catch(() => null)));
          await Promise.all(keys.map((k, i) => fresh[i] && fresh[i].ok ? c.put(k, fresh[i]) : null));
        }
      }
      say('Reloading…');
      location.reload();
    } catch (e) {
      say("Couldn't reach the site, so nothing changed. Try again when online.");
      reload.disabled = check.disabled = false;
    }
  });
}

function init() {
  const dlg = buildDialog();
  wireUpdateButtons();
  document.querySelectorAll('[data-about]').forEach(b => b.addEventListener('click', () => { dlg.showModal(); loadLog(); }));
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.addEventListener('message', e => {
      if (!e.data || e.data.type !== 'update-ready' || !e.data.build || e.data.build === APP_BUILD) return;
      if (document.querySelector('.update-bar')) return;
      document.body.append(el('div', { class: 'update-bar' }, 'A newer version is ready.',
        el('button', { class: 'btn pri', onclick: () => location.reload(), text: 'Reload' })));
    });
    navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT }).catch(() => {});
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
window.CSX_BUILD = APP_BUILD;
})();
