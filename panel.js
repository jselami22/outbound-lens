// Outbound Lens — panel window.
// Everything shown comes from web pages, so it is only ever inserted with
// textContent (never innerHTML).

const tabId = Number(new URLSearchParams(location.search).get('tab'));
let entries = [];
let typed = {};
let pageUrl = '';
let filter = 'all';
let search = '';
let companyFilter = null;   // company key
let findingFilter = null;   // finding group id
let methodFilter = '';
let selectedId = null;
let inspTab = 'overview';

let identity = { emails: [], phones: [], names: [], custom: [] };
let needles = [];
let needleVersion = 0;
let typedSig = '';
const findingCache = new Map(); // entry id -> { v, list }

// ---------- helpers ----------
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
  return n;
}

const fmtBytes = n => !n ? '' : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;
const fmtTime = t => new Date(t).toTimeString().slice(0, 8);
const payloadSize = e => (e.body?.size || 0) + (e.querySize || 0) + (e.cookieSize || 0);
const carriesData = e => !!(e.body || (e.query && e.query.length));
const kindLabel = k => ({ json: 'JSON', form: 'Form', urlencoded: 'URL-encoded', text: 'Text', binary: 'Binary', files: 'Files', error: 'Error' }[k] || k);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function pathOf(e) {
  try { const u = new URL(e.url); return u.pathname + u.search; } catch { return e.url; }
}

function site(host) {
  if (!host) return '';
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return host;
  const p = host.split('.');
  if (p.length <= 2) return host;
  const tld = p[p.length - 1], sld = p[p.length - 2];
  const twoPart = tld.length === 2 && ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'gen', 'bel', 'k12'].includes(sld);
  return p.slice(twoPart ? -3 : -2).join('.');
}

// ---------- who is this request going to? ----------
const companyCache = new Map();
function companyOf(e) {
  const hostname = (e.host || '').replace(/:\d+$/, '').toLowerCase();
  let path = '';
  try { path = new URL(e.url).pathname; } catch (_) {}
  const ruled = OL_PATH_RULES.some(([dom, re]) => (hostname === dom || hostname.endsWith('.' + dom)) && re.test(path));
  const ck = hostname + '|' + (e.thirdParty ? 1 : 0) + (ruled ? '|' + path : '');
  if (companyCache.has(ck)) return companyCache.get(ck);
  const hit = olLookupHost(hostname, path);
  let c;
  if (hit) c = { key: 'c:' + hit.company, name: hit.company, category: hit.category, tracking: OL_TRACKING_CATEGORIES.has(hit.category), third: e.thirdParty };
  else if (!e.thirdParty) c = { key: 'self', name: 'This site', category: 'First party', tracking: false, third: false };
  else { const s = site(hostname) || hostname; c = { key: 'd:' + s, name: s, category: 'Unknown', tracking: false, third: true }; }
  companyCache.set(ck, c);
  return c;
}

// ---------- personal data findings ----------
function findingsOf(e) {
  const c = findingCache.get(e.id);
  if (c && c.v === needleVersion) return c.list;
  const list = olScanEntry(e, needles);
  findingCache.set(e.id, { v: needleVersion, list });
  return list;
}

let rebuilding = false, rebuildAgain = false;
async function rebuildNeedles() {
  if (rebuilding) { rebuildAgain = true; return; }
  rebuilding = true;
  try {
    needles = await olBuildNeedles(identity, typed);
    needleVersion++;
  } catch (err) {
    console.warn('Outbound Lens: building detectors failed', err);
  }
  rebuilding = false;
  if (rebuildAgain) { rebuildAgain = false; return rebuildNeedles(); }
  scheduleRender();
}

// ---------- data ----------
function applyLog(log) {
  entries = log?.entries || [];
  pageUrl = log?.url || pageUrl;
  const newTyped = log?.typed || {};
  const sig = JSON.stringify(newTyped);
  typed = newTyped;
  if (sig !== typedSig) { typedSig = sig; rebuildNeedles(); }
  scheduleRender();
}

chrome.storage.session.get('logs').then(({ logs }) => applyLog(logs?.[tabId]));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.logs) applyLog(changes.logs.newValue?.[tabId]);
  if (area === 'local' && changes.identity) { identity = changes.identity.newValue || identity; rebuildNeedles(); }
});

chrome.storage.local.get(['identity', 'learnTyping']).then(r => {
  if (r.identity) identity = r.identity;
  document.getElementById('learnTyping').checked = r.learnTyping !== false;
  rebuildNeedles();
}).catch(() => rebuildNeedles());

async function loadTab() {
  const title = document.getElementById('pageTitle');
  const url = document.getElementById('pageUrl');
  try {
    const t = await chrome.tabs.get(tabId);
    title.textContent = t.title || t.url || `Tab ${tabId}`;
    url.textContent = t.url || '';
    document.title = `Outbound Lens — ${t.title || ''}`;
  } catch {
    title.textContent = 'Tab closed';
    url.textContent = pageUrl;
    document.querySelector('.live').hidden = true;
  }
}
chrome.tabs.onUpdated.addListener((id, info) => { if (id === tabId && (info.title || info.url)) loadTab(); });
chrome.tabs.onRemoved.addListener(id => { if (id === tabId) loadTab(); });

// ---------- rendering ----------
let rafPending = false;
function scheduleRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => { rafPending = false; render(); });
}

function matches(e) {
  if (companyFilter && companyOf(e).key !== companyFilter) return false;
  if (findingFilter && !findingsOf(e).some(f => f.group === findingFilter)) return false;
  if (methodFilter && e.method !== methodFilter) return false;
  switch (filter) {
    case 'mine': if (!findingsOf(e).length) return false; break;
    case 'trackers': if (!companyOf(e).tracking) return false; break;
    case 'data': if (!carriesData(e)) return false; break;
    case 'third': if (!e.thirdParty) return false; break;
    case 'cookies': if (!e.cookies?.length) return false; break;
    case 'beacon': if (e.type !== 'ping' && e.type !== 'csp_report') return false; break;
    case 'socket': if (e.type !== 'websocket') return false; break;
  }
  if (search) {
    const hay = (e.url + ' ' + (e.body?.text || '') + ' ' + JSON.stringify(e.body?.fields || '') + ' ' + JSON.stringify(e.query || '') + ' ' + companyOf(e).name).toLowerCase();
    if (!hay.includes(search)) return false;
  }
  return true;
}

function render() {
  renderStats();
  renderAbout();
  renderCompanies();
  renderMethods();
  renderActiveFilter();
  renderStream();
  renderInspector();
}

function renderStats() {
  const companies = new Set(), trackers = new Set();
  let withMine = 0;
  for (const e of entries) {
    const c = companyOf(e);
    if (c.key !== 'self') companies.add(c.key);
    if (c.tracking) trackers.add(c.key);
    if (findingsOf(e).length) withMine++;
  }
  const bytes = entries.reduce((s, e) => s + payloadSize(e), 0);
  const stat = (label, value) => el('article', { class: 'stat' }, el('p', { class: 'l' }, label), el('p', { class: 'n' }, value));
  document.getElementById('stats').replaceChildren(
    stat('Requests sent', entries.length),
    stat('Carry data', entries.filter(carriesData).length),
    stat('Other companies', companies.size),
    stat('Trackers', trackers.size),
    stat('Contain your data', withMine),
    stat('Data sent (approx.)', fmtBytes(bytes) || '0 B')
  );
}

// Group every finding across all requests: one line per piece of data.
function collectGroups() {
  const groups = new Map();
  for (const e of entries) {
    const fs = findingsOf(e);
    if (!fs.length) continue;
    const c = companyOf(e);
    for (const f of fs) {
      let g = groups.get(f.group);
      if (!g) groups.set(f.group, g = { group: f.group, label: f.label, detail: f.detail, kind: f.kind, typed: f.typed, requests: new Set(), companies: new Map(), hows: new Set(), early: false, earlyCompanies: new Set(), lastT: 0 });
      g.requests.add(e.id);
      g.companies.set(c.key, c);
      g.hows.add(f.how === 'plain text' && f.where === 'base64 data' ? 'inside base64' : f.how);
      if (f.beforeSubmit) { g.early = true; g.earlyCompanies.add(c.name); }
      g.lastT = Math.max(g.lastT, e.t);
    }
  }
  const KIND_WEIGHT = { password: 5, card: 5, email: 4, phone: 3, name: 2 };
  const score = g => (g.early ? 10 : 0) + (KIND_WEIGHT[g.kind] || 0) + (g.group.startsWith('id:') ? 1 : 0) + ([...g.companies.values()].some(c => c.third) ? 1 : 0);
  return [...groups.values()].sort((a, b) => score(b) - score(a) || b.requests.size - a.requests.size);
}

const KIND_NOUN = { email: 'email', phone: 'phone number', name: 'name', password: 'password', card: 'card number', custom: 'data' };

function renderAbout() {
  const groups = collectGroups();
  const box = document.getElementById('findings');
  const headline = document.getElementById('aboutHeadline');
  document.getElementById('aboutHint').hidden = !groups.length;

  if (!groups.length) {
    const hasId = Object.values(identity).some(a => a?.length);
    headline.textContent = 'Nothing personal spotted yet.';
    box.replaceChildren(el('p', { class: 'note' }, hasId
      ? 'Your saved details haven’t appeared in any request so far. Try typing into a form on the page.'
      : 'Add your email or phone under “My data” so hashed and encoded copies can be caught too, or just start typing into a form on the page.'));
    return;
  }

  // Headline: the single most striking fact.
  const top = groups[0];
  const otherCos = [...top.companies.values()].filter(c => c.key !== 'self');
  const coText = otherCos.length ? `to ${plural(otherCos.length, 'company', 'companies')}` : 'to this site only';
  if (top.early) {
    headline.textContent = `What you typed in ${top.label.replace(/^Typed in /, '')} was sent before you submitted it, to ${[...top.earlyCompanies].join(', ')}.`;
  } else if (top.group.startsWith('id:')) {
    headline.textContent = `${top.label} left this page ${plural(top.requests.size, 'time')}, ${coText}.`;
  } else {
    headline.textContent = `${top.label}${top.detail ? ' (' + top.detail + ')' : ''} was sent ${plural(top.requests.size, 'time')}, ${coText}.`;
  }
  headline.classList.toggle('warn', top.early || top.group.startsWith('id:'));

  box.replaceChildren(...groups.slice(0, 8).map(g => {
    const cos = [...g.companies.values()];
    const masked = g.kind === 'password';
    return el('button', {
      type: 'button',
      class: 'finding' + (findingFilter === g.group ? ' on' : ''),
      on: { click: () => { findingFilter = findingFilter === g.group ? null : g.group; render(); } }
    },
      el('span', { class: 'f-what' },
        el('span', { class: 'f-label' }, g.label),
        g.detail ? el('span', { class: 'f-detail' }, masked ? '••••' : g.detail) : null),
      el('span', { class: 'f-to' }, `${plural(g.requests.size, 'request')} → ${cos.map(c => c.name).join(', ')}`),
      el('span', { class: 'f-tags' },
        g.early ? el('span', { class: 'badge warn' }, 'before you submitted') : null,
        ...[...g.hows].filter(h => h !== 'plain text').map(h => el('span', { class: 'badge' }, h)))
    );
  }), groups.length > 8 ? el('p', { class: 'note' }, `+ ${groups.length - 8} more`) : '');
}

function renderCompanies() {
  const counts = new Map();
  for (const e of entries) {
    const c = companyOf(e);
    const cur = counts.get(c.key) || { c, n: 0 };
    cur.n++;
    counts.set(c.key, cur);
  }
  const sorted = [...counts.values()].sort((a, b) => (b.c.tracking - a.c.tracking) || (b.c.third - a.c.third) || (b.n - a.n));
  const box = document.getElementById('domains');
  if (!sorted.length) { box.replaceChildren(el('span', { class: 'hint' }, 'No requests yet.')); return; }
  box.replaceChildren(...sorted.map(({ c, n }) =>
    el('button', {
      type: 'button',
      class: 'chip' + (c.third ? ' tp' : '') + (companyFilter === c.key ? ' on' : ''),
      'aria-pressed': companyFilter === c.key ? 'true' : 'false',
      title: c.category,
      on: { click: () => { companyFilter = companyFilter === c.key ? null : c.key; render(); } }
    },
      el('i', { class: 'dot ' + (c.third ? 'tp' : 'same') }),
      el('span', { class: 'chip-name' }, c.name),
      c.category !== 'Unknown' && c.key !== 'self' ? el('span', { class: 'chip-cat' }, c.category) : null,
      el('span', { class: 'c' }, n))
  ));
}

function renderMethods() {
  const counts = new Map();
  for (const e of entries) if (e.method) counts.set(e.method, (counts.get(e.method) || 0) + 1);
  const order = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'WS SEND', 'RTC SEND'];
  const methods = [...counts.keys()].sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  if (methodFilter && !counts.has(methodFilter)) methods.unshift(methodFilter);
  const sel = document.getElementById('method');
  sel.replaceChildren(
    el('option', { value: '' }, `All methods (${entries.length})`),
    ...methods.map(m => el('option', { value: m }, `${m} (${counts.get(m) || 0})`))
  );
  sel.value = methodFilter;
}

function renderActiveFilter() {
  const chip = document.getElementById('activeFilter');
  let label = null;
  if (findingFilter) {
    const g = collectGroups().find(x => x.group === findingFilter);
    label = g ? g.label + (g.detail && g.kind !== 'password' ? ' · ' + g.detail : '') : 'finding';
  } else if (companyFilter) {
    const e = entries.find(x => companyOf(x).key === companyFilter);
    label = e ? companyOf(e).name : companyFilter.slice(2);
  }
  chip.hidden = !label;
  if (label) chip.replaceChildren(el('span', null, label), el('span', { class: 'x', 'aria-hidden': 'true' }, '×'));
}

function methodClass(m) {
  return 'method ' + (m || '').split(' ')[0];
}

function renderStream() {
  const list = document.getElementById('list');
  const empty = document.getElementById('empty');
  const shown = entries.filter(matches).slice().reverse(); // newest first
  document.getElementById('streamCount').textContent = plural(shown.length, 'entry', 'entries');

  if (!shown.some(e => e.id === selectedId)) selectedId = shown[0]?.id ?? null;

  list.replaceChildren(...shown.map(e => {
    const size = payloadSize(e);
    const c = companyOf(e);
    const fs = findingsOf(e);
    const early = fs.some(f => f.beforeSubmit);
    const mine = fs.find(f => !f.typed) || fs[0];
    const mineLabel = mine ? (mine.typed ? 'what you typed' : (mine.label.startsWith('Your ') ? 'your ' + (KIND_NOUN[mine.kind] || 'data') : 'an email')) + (mine.how !== 'plain text' ? ' · ' + mine.how.replace(' hash', '') : '') : null;
    const named = c.key !== 'self' && c.category !== 'Unknown';
    return el('button', {
      type: 'button',
      class: 'row' + (e.id === selectedId ? ' sel' : ''),
      on: { click: () => { selectedId = e.id; renderStream(); renderInspector(); } }
    },
      el('div', { class: 'row-left' },
        el('span', { class: 'time' }, fmtTime(e.t)),
        el('span', { class: methodClass(e.method) }, e.method),
        el('div', { class: 'where', title: e.url },
          el('div', { class: 'h' }, named ? c.name : e.host),
          el('div', { class: 'p' }, named ? e.host + pathOf(e) : pathOf(e)))
      ),
      el('div', { class: 'row-right' },
        early ? el('span', { class: 'badge warn' }, 'typed, not submitted') : null,
        mineLabel && !early ? el('span', { class: 'badge warn' }, mineLabel) : null,
        named ? el('span', { class: 'badge' + (c.tracking ? ' tp' : '') }, c.category)
          : e.thirdParty ? el('span', { class: 'badge tp' }, '3rd party') : null,
        el('span', { class: 'size' }, fmtBytes(size))
      )
    );
  }));

  if (!entries.length) {
    empty.hidden = false;
    empty.textContent = 'Nothing captured for this tab yet. Reload the page to see everything it sends from the start.';
  } else if (!shown.length) {
    empty.hidden = false;
    empty.textContent = 'No requests match the active filters.';
  } else empty.hidden = true;
}

// ---------- inspector ----------
function kvSection(title, rows) {
  return el('div', { class: 'sec' },
    el('h3', null, title),
    el('div', { class: 'kv' }, rows.map(([k, v]) =>
      el('div', { class: 'kv-row' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v ?? '')))));
}

function note(text) { return el('p', { class: 'note' }, text); }

const HOW_EXPLAIN = {
  'SHA-256 hash': 'A SHA-256 hash. Hashing hides the value itself, but every site that hashes the same email gets the same result, so ad platforms use it to recognise you across sites.',
  'SHA-1 hash': 'A SHA-1 hash: hidden from humans, but still matches you across sites.',
  'MD5 hash': 'An MD5 hash: hidden from humans, but still matches you across sites.',
  'base64': 'Base64-encoded: not hidden at all, just scrambled-looking. Anyone can decode it.',
  'URL-encoded': 'URL-encoded: the plain value with special characters escaped.',
  'plain text': 'Sent as readable plain text.'
};

function renderInspector() {
  const e = entries.find(x => x.id === selectedId);
  document.getElementById('inspEmpty').hidden = !!e;
  document.getElementById('insp').hidden = !e;
  if (!e) return;

  const c = companyOf(e);
  const fs = findingsOf(e);
  const m = document.getElementById('inspMethod');
  m.className = methodClass(e.method);
  m.textContent = e.method;
  document.getElementById('inspHost').textContent = c.key !== 'self' && c.category !== 'Unknown' ? c.name : e.host;
  document.getElementById('inspPath').textContent = (c.key !== 'self' && c.category !== 'Unknown' ? e.host : '') + pathOf(e);

  for (const b of document.querySelectorAll('#inspTabs button')) {
    const n = { mine: fs.length, cookies: e.cookies?.length || 0, headers: e.headers?.length || 0 }[b.dataset.t] || 0;
    const label = { overview: 'Overview', mine: 'Your data', payload: 'Payload', cookies: 'Cookies', headers: 'Headers' }[b.dataset.t];
    b.replaceChildren(label, n ? el('span', { class: 'n' + (b.dataset.t === 'mine' ? ' warn' : '') }, n) : '');
  }
  moveTabLine(false);

  const body = document.getElementById('inspBody');
  const parts = [];

  if (inspTab === 'overview') {
    parts.push(kvSection('Request metadata', [
      ['Company', c.key === 'self' ? 'This site' : c.name],
      ['Category', c.category],
      ['URL', e.url],
      ['Type', e.type],
      ['Status', e.status || ''],
      ['Time', new Date(e.t).toLocaleTimeString()],
      ['Initiated by', e.initiator || '—'],
      ['Third-party', e.thirdParty ? 'Yes (external server)' : 'No (same site)'],
      ['Data sent', fmtBytes(payloadSize(e)) || '0 B']
    ]));
    if (e.query?.length) parts.push(kvSection(`Query parameters (${e.query.length})`, e.query));
    const interesting = ['referer', 'origin', 'user-agent', 'authorization', 'sec-ch-ua-platform', 'accept-language'];
    const top = (e.headers || []).filter(h => interesting.includes(h[0].toLowerCase()));
    if (top.length) parts.push(kvSection('What else it reveals', top));
  }

  else if (inspTab === 'mine') {
    if (!fs.length) {
      parts.push(note('None of your saved details or typed text were found in this request.'));
    } else {
      for (const f of fs) {
        const rows = [
          ['What', f.label + (f.detail ? ` (${f.kind === 'password' ? '••••' : f.detail})` : '')],
          ['Sent as', f.how],
          ['Found in', f.where === 'base64 data' ? 'base64 data inside the request' : 'the ' + f.where],
          ['Sent to', `${c.name}${c.category !== 'Unknown' && c.key !== 'self' ? ' (' + c.category + ')' : ''}`]
        ];
        if (f.typed) rows.push(['When', f.beforeSubmit ? 'Before you submitted the form' : 'After you submitted']);
        parts.push(el('div', { class: 'sec' + (f.beforeSubmit ? ' warn' : '') },
          el('h3', null, f.beforeSubmit ? 'Sent before you submitted' : f.label),
          el('div', { class: 'kv' }, rows.map(([k, v]) => el('div', { class: 'kv-row' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v)))),
          el('p', { class: 'explain' }, HOW_EXPLAIN[f.how] || '')));
      }
    }
  }

  else if (inspTab === 'payload') {
    const b = e.body;
    if (!b) {
      parts.push(note(e.query?.length
        ? 'No body. This request carries its data in the URL — see the query parameters below.'
        : 'This request has no body payload.'));
      if (e.query?.length) parts.push(kvSection(`Query parameters (${e.query.length})`, e.query));
    } else {
      const title = `Body — ${kindLabel(b.kind)}${b.size ? ' (' + fmtBytes(b.size) + ')' : ''}`;
      if (b.fields) parts.push(kvSection(title, b.fields));
      else parts.push(el('div', { class: 'sec' }, el('h3', null, title), el('pre', null, b.text || '')));
      if (b.files?.length) parts.push(kvSection('Uploaded files', b.files.map((f, i) => [`file ${i + 1}`, f])));
    }
  }

  else if (inspTab === 'cookies') {
    parts.push(e.cookies?.length
      ? kvSection(`Cookies sent (${e.cookies.length})`, e.cookies)
      : note('No cookies were sent with this request.'));
  }

  else if (inspTab === 'headers') {
    parts.push(e.headers?.length
      ? kvSection(`All request headers (${e.headers.length})`, e.headers)
      : note(e.type === 'websocket' ? 'WebSocket messages travel over an open connection and carry no headers of their own.' : 'No headers recorded.'));
  }

  body.replaceChildren(...parts);
}

// ---------- sliding indicators ----------
function moveSlider(containerSel, indicatorSel, activeSel, animate, underline) {
  const box = document.querySelector(containerSel);
  const ind = box?.querySelector(indicatorSel);
  const active = box?.querySelector(activeSel);
  if (!ind || !active || !active.offsetWidth) return;
  ind.classList.toggle('no-anim', !animate);
  ind.style.width = active.offsetWidth + 'px';
  if (underline) {
    ind.style.transform = `translateX(${active.offsetLeft}px)`;
  } else {
    ind.style.height = active.offsetHeight + 'px';
    ind.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop - 4}px)`;
  }
}
const movePill = animate => moveSlider('#filters', '.seg-pill', 'button.on', animate, false);
const moveTabLine = animate => moveSlider('#inspTabs', '.tab-line', 'button.on', animate, true);

window.addEventListener('resize', () => { movePill(false); moveTabLine(false); });
document.fonts?.ready.then(() => { movePill(false); moveTabLine(false); });
requestAnimationFrame(() => movePill(false));

// ---------- controls ----------
document.getElementById('filters').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  filter = b.dataset.f;
  for (const x of document.querySelectorAll('#filters button')) x.classList.toggle('on', x === b);
  movePill(true);
  render();
});

document.getElementById('inspTabs').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  inspTab = b.dataset.t;
  for (const x of document.querySelectorAll('#inspTabs button')) x.classList.toggle('on', x === b);
  renderInspector();
  moveTabLine(true);
});

document.getElementById('activeFilter').addEventListener('click', () => {
  findingFilter = null;
  companyFilter = null;
  render();
});

document.getElementById('method').addEventListener('change', ev => {
  methodFilter = ev.target.value;
  render();
});

document.getElementById('search').addEventListener('input', ev => {
  search = ev.target.value.trim().toLowerCase();
  render();
});

document.getElementById('copyUrl').addEventListener('click', async () => {
  const e = entries.find(x => x.id === selectedId);
  if (!e) return;
  const btn = document.getElementById('copyUrl');
  try {
    await navigator.clipboard.writeText(e.url);
    btn.classList.add('done');
    btn.title = 'Copied';
    setTimeout(() => { btn.classList.remove('done'); btn.title = 'Copy request URL'; }, 1200);
  } catch (_) {}
});

document.getElementById('clearBtn').addEventListener('click', () => {
  companyFilter = null;
  findingFilter = null;
  methodFilter = '';
  selectedId = null;
  chrome.runtime.sendMessage({ type: 'clear', tabId });
});

document.getElementById('exportBtn').addEventListener('click', () => {
  const report = entries.map(e => ({ ...e, company: companyOf(e).name, category: companyOf(e).category, yourData: findingsOf(e) }));
  const blob = new Blob([JSON.stringify({ page: pageUrl, exportedAt: new Date().toISOString(), entries: report }, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `outbound-${Date.now()}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
});

const preserveBox = document.getElementById('preserve');
chrome.storage.local.get('preserve').then(r => { preserveBox.checked = !!r.preserve; }).catch(() => {});
preserveBox.addEventListener('change', () => chrome.storage.local.set({ preserve: preserveBox.checked }));

// ---------- My data dialog ----------
const dlg = document.getElementById('myData');
const lines = id => document.getElementById(id).value.split(/\n|,/).map(s => s.trim()).filter(Boolean);
document.getElementById('myDataBtn').addEventListener('click', () => {
  document.getElementById('idEmails').value = (identity.emails || []).join('\n');
  document.getElementById('idPhones').value = (identity.phones || []).join('\n');
  document.getElementById('idNames').value = (identity.names || []).join('\n');
  document.getElementById('idCustom').value = (identity.custom || []).join('\n');
  dlg.showModal();
});
dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save') return;
  identity = { emails: lines('idEmails'), phones: lines('idPhones'), names: lines('idNames'), custom: lines('idCustom') };
  chrome.storage.local.set({ identity, learnTyping: document.getElementById('learnTyping').checked });
  rebuildNeedles();
});

// ---------- theme: auto (follows system) → light → dark ----------
const themeBtn = document.getElementById('themeBtn');
const themeTitles = { auto: 'Theme: follows system', light: 'Theme: light', dark: 'Theme: dark' };
function applyTheme(mode) {
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode;
  else delete document.documentElement.dataset.theme;
  themeBtn.dataset.mode = mode;
  themeBtn.title = themeTitles[mode] + ' (click to change)';
}
chrome.storage.local.get('theme').then(r => applyTheme(r.theme || 'auto')).catch(() => applyTheme('auto'));
themeBtn.addEventListener('click', () => {
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[themeBtn.dataset.mode] || 'auto';
  applyTheme(next);
  chrome.storage.local.set({ theme: next });
});

loadTab();
