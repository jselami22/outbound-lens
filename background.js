// Outbound Lens — background service worker.
// Captures every outgoing request per tab (URL, query, body, cookies, headers)
// and keeps the log in chrome.storage.session so the panel window can show it live.

const MAX_ENTRIES = 1000;   // per tab
const MAX_TEXT = 8192;      // chars kept per body / value

let logs = {};              // tabId -> { url, entries: [] }
let preserve = false;       // keep log across navigations
const byReq = new Map();    // requestId -> entry (to attach headers/status later)

// "No SW" errors: Chrome rejects pending extension API calls when the service
// worker is stopped or reloaded mid-call (e.g. you hit Reload in chrome://extensions).
// They're harmless, so every startup call falls back instead of throwing.
const ready = Promise.all([
  chrome.storage.session.get('logs').then(r => { logs = r.logs || {}; }).catch(() => {}),
  chrome.storage.local.get('preserve').then(r => { preserve = !!r.preserve; }).catch(() => {})
]);

self.addEventListener('unhandledrejection', ev => {
  if (String(ev.reason?.message || ev.reason).includes('No SW')) ev.preventDefault();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.preserve) preserve = !!changes.preserve.newValue;
});

// ---------- persistence ----------
let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      await chrome.storage.session.set({ logs });
    } catch (e) {
      // Over quota: drop the older half of every tab's log and retry.
      for (const k of Object.keys(logs)) {
        const list = logs[k].entries;
        logs[k].entries = list.slice(Math.floor(list.length / 2));
      }
      try { await chrome.storage.session.set({ logs }); } catch (_) {}
    }
  }, 250);
}

function getLog(tabId) {
  if (!logs[tabId]) logs[tabId] = { url: '', entries: [] };
  return logs[tabId];
}

function pushEntry(tabId, entry) {
  const log = getLog(tabId);
  log.entries.push(entry);
  if (log.entries.length > MAX_ENTRIES) log.entries.splice(0, log.entries.length - MAX_ENTRIES);
  scheduleSave();
}

// ---------- helpers ----------
const clip = (s, n = MAX_TEXT) => (typeof s === 'string' && s.length > n ? s.slice(0, n) + '…[truncated]' : s);

function hostOf(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

// Rough "registrable domain" so sub.example.com and example.com count as the same site.
function site(host) {
  if (!host) return '';
  if (/^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[')) return host;
  const p = host.split('.');
  if (p.length <= 2) return host;
  const tld = p[p.length - 1], sld = p[p.length - 2];
  const twoPart = tld.length === 2 && ['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'gen', 'bel', 'k12'].includes(sld);
  return p.slice(twoPart ? -3 : -2).join('.');
}

function looksBinary(bytes) {
  const n = Math.min(bytes.length, 512);
  if (!n) return false;
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b < 9 || (b > 13 && b < 32) || b === 127) bad++;
  }
  return bad / n > 0.05;
}

function hexPreview(bytes, max = 256) {
  const out = [];
  for (let i = 0; i < Math.min(bytes.length, max); i += 16) {
    const row = bytes.subarray(i, Math.min(i + 16, bytes.length, max));
    const hex = Array.from(row, b => b.toString(16).padStart(2, '0')).join(' ');
    const asc = Array.from(row, b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
    out.push(i.toString(16).padStart(6, '0') + '  ' + hex.padEnd(48) + '  ' + asc);
  }
  if (bytes.length > max) out.push(`… ${bytes.length - max} more bytes`);
  return out.join('\n');
}

// Classify a text payload: JSON, url-encoded form, or plain text.
function classifyText(text, size, extra = {}) {
  const trimmed = text.trim();
  if ((trimmed.startsWith('{') || trimmed.startsWith('[')) && trimmed.length < 2_000_000) {
    try {
      const obj = JSON.parse(trimmed);
      return { kind: 'json', text: clip(JSON.stringify(obj, null, 2), MAX_TEXT * 2), size, ...extra };
    } catch (_) {}
  }
  if (/^[^=&\s]+=[^&\s]*(&[^=&\s]+=[^&\s]*)*$/.test(trimmed) && trimmed.length < 200_000) {
    const fields = [...new URLSearchParams(trimmed)].slice(0, 300).map(([k, v]) => [k, clip(v, 2000)]);
    return { kind: 'urlencoded', fields, size, ...extra };
  }
  return { kind: 'text', text: clip(text), size, ...extra };
}

function decodeBody(rb) {
  if (!rb) return null;
  if (rb.error) return { kind: 'error', text: rb.error, size: 0 };

  if (rb.formData) {
    const fields = [];
    let size = 0;
    for (const [k, vals] of Object.entries(rb.formData)) {
      for (const v of vals) {
        fields.push([k, clip(String(v), 2000)]);
        size += k.length + String(v).length + 2;
      }
    }
    return { kind: 'form', fields, size };
  }

  if (rb.raw) {
    const chunks = [];
    const files = [];
    let size = 0;
    for (const part of rb.raw) {
      if (part.bytes) { chunks.push(new Uint8Array(part.bytes)); size += part.bytes.byteLength; }
      else if (part.file) files.push(part.file);
    }
    const all = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { all.set(c, off); off += c.length; }

    if (!size) return files.length ? { kind: 'files', files, size: 0 } : null;
    if (looksBinary(all)) return { kind: 'binary', text: hexPreview(all), size, files };
    const text = new TextDecoder('utf-8', { fatal: false }).decode(all);
    return classifyText(text, size, files.length ? { files } : {});
  }
  return null;
}

// ---------- capture: HTTP(S) requests ----------
chrome.webRequest.onBeforeRequest.addListener(
  d => { handleRequest(d); },
  { urls: ['<all_urls>'] },
  ['requestBody']
);

async function handleRequest(d) {
  if (d.tabId < 0) return; // not tied to a tab (e.g. other extensions, service workers)
  await ready;

  let u;
  try { u = new URL(d.url); } catch { return; }

  if (d.type === 'main_frame') {
    if (!preserve || !logs[d.tabId]) logs[d.tabId] = { url: d.url, entries: [] };
    else logs[d.tabId].url = d.url;
  }

  const log = getLog(d.tabId);
  if (!log.url) {
    try { const t = await chrome.tabs.get(d.tabId); log.url = t.url || ''; } catch (_) {}
  }
  const pageSite = site(hostOf(log.url));

  const entry = {
    id: d.requestId + ':' + d.timeStamp,
    t: d.timeStamp,
    method: d.method,
    url: clip(d.url, 4000),
    host: u.host,
    type: d.type,
    initiator: d.initiator || '',
    frame: d.frameId,
    thirdParty: !!pageSite && site(u.hostname) !== pageSite,
    query: [...u.searchParams].slice(0, 300).map(([k, v]) => [k, clip(v, 2000)]),
    querySize: u.search.length,
    body: decodeBody(d.requestBody),
    cookies: [],
    headers: [],
    status: 'pending'
  };
  byReq.set(d.requestId, entry);
  pushEntry(d.tabId, entry);
}

// onSendHeaders shows the headers as actually sent; "extraHeaders" is needed to see Cookie.
chrome.webRequest.onSendHeaders.addListener(
  d => { handleHeaders(d); },
  { urls: ['<all_urls>'] },
  ['requestHeaders', 'extraHeaders']
);

async function handleHeaders(d) {
  if (d.tabId < 0) return;
  await ready;
  const e = byReq.get(d.requestId);
  if (!e) return;
  e.headers = (d.requestHeaders || []).map(h => [h.name, clip(h.value ?? '[binary]', 2000)]);
  const cookie = e.headers.find(h => h[0].toLowerCase() === 'cookie');
  e.cookies = cookie
    ? cookie[1].split(/;\s*/).filter(Boolean).map(s => {
        const i = s.indexOf('=');
        return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
      })
    : [];
  e.cookieSize = cookie ? cookie[1].length : 0;
  scheduleSave();
}

function setStatus(d, status) {
  if (d.tabId < 0) return;
  ready.then(() => {
    const e = byReq.get(d.requestId);
    if (!e) return;
    e.status = status;
    scheduleSave();
  });
}

chrome.webRequest.onBeforeRedirect.addListener(
  d => setStatus(d, `${d.statusCode} → redirect`),
  { urls: ['<all_urls>'] }
);
chrome.webRequest.onCompleted.addListener(
  d => { setStatus(d, String(d.statusCode)); setTimeout(() => byReq.delete(d.requestId), 1000); },
  { urls: ['<all_urls>'] }
);
chrome.webRequest.onErrorOccurred.addListener(
  d => { setStatus(d, d.error); setTimeout(() => byReq.delete(d.requestId), 1000); },
  { urls: ['<all_urls>'] }
);

// ---------- capture: WebSocket / WebRTC messages (from content script) ----------
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === 'socket-send' && sender.tab) {
    ready.then(() => {
      let host = '';
      try { host = new URL(msg.url).host; } catch (_) { host = msg.url || ''; }
      const log = getLog(sender.tab.id);
      const pageSite = site(hostOf(log.url || sender.tab.url || ''));
      const text = typeof msg.text === 'string' ? msg.text : '';
      pushEntry(sender.tab.id, {
        id: 'ws:' + Date.now() + ':' + Math.random().toString(36).slice(2, 8),
        t: Date.now(),
        method: msg.channel === 'webrtc' ? 'RTC SEND' : 'WS SEND',
        url: clip(msg.url || '', 4000),
        host,
        type: 'websocket',
        initiator: msg.frameUrl || '',
        thirdParty: !!pageSite && !!host && site(host.split(':')[0]) !== pageSite,
        query: [],
        querySize: 0,
        body: msg.binary
          ? { kind: 'binary', text: text, size: msg.size || 0 }
          : classifyText(text, msg.size || text.length),
        cookies: [],
        headers: [],
        status: 'sent'
      });
    });
  } else if (msg && msg.type === 'typed' && sender.tab && typeof msg.value === 'string') {
    // Typing watcher: remember snapshots of what was typed into each field.
    ready.then(() => {
      const log = getLog(sender.tab.id);
      log.typed = log.typed || {};
      const key = (sender.frameId || 0) + ':' + String(msg.key).slice(0, 300);
      const f = log.typed[key] || (log.typed[key] = {
        label: String(msg.label || '').slice(0, 80),
        kind: String(msg.kind || 'text'),
        firstAt: msg.t || Date.now(),
        submittedAt: null,
        values: []
      });
      const v = msg.value.slice(0, 500);
      if (!f.values.some(x => x.v === v)) {
        f.values.push({ v, t: msg.t || Date.now() });
        if (f.values.length > 60) f.values.splice(0, f.values.length - 60);
      }
      if (Object.keys(log.typed).length > 200) delete log.typed[Object.keys(log.typed)[0]];
      scheduleSave();
    });
  } else if (msg && msg.type === 'submitted' && sender.tab && Array.isArray(msg.keys)) {
    ready.then(() => {
      const log = getLog(sender.tab.id);
      if (!log.typed) return;
      for (const k of msg.keys) {
        const f = log.typed[(sender.frameId || 0) + ':' + k];
        if (f && !f.submittedAt) f.submittedAt = msg.t || Date.now();
      }
      scheduleSave();
    });
  } else if (msg && msg.type === 'clear') {
    ready.then(() => {
      logs[msg.tabId] = { url: logs[msg.tabId]?.url || '', entries: [], typed: {} };
      scheduleSave();
    });
  }
});

chrome.tabs.onRemoved.addListener(tabId => {
  ready.then(() => { delete logs[tabId]; scheduleSave(); });
});

// ---------- toolbar button: open (or focus) the panel window for this tab ----------
chrome.action.onClicked.addListener(tab => { openPanel(tab).catch(() => {}); });

async function openPanel(tab) {
  const target = chrome.runtime.getURL('panel.html') + '?tab=' + tab.id;
  const all = await chrome.tabs.query({});
  const existing = all.find(t => t.url === target);
  if (existing) {
    await chrome.windows.update(existing.windowId, { focused: true });
    return;
  }
  await chrome.windows.create({ url: target, type: 'popup', width: 1280, height: 860 });
}
