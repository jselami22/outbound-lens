// Outbound Lens — personal-data detector (runs in the panel only).
//
// Builds "needles" from (a) identifiers you saved under "My data" and
// (b) what you typed on the page, in every form trackers commonly send them:
// plain, URL-encoded, base64, and SHA-256 / SHA-1 / MD5 hashes of the
// normalised value. Then scans each outgoing request for those needles.

// ---------- hashing ----------
async function olDigestHex(algo, text) {
  const buf = await crypto.subtle.digest(algo, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

// Compact MD5 (WebCrypto has no MD5, but some ad networks still use it).
function olMd5(str) {
  const bytes = new TextEncoder().encode(str);
  const K = new Int32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0;
  const len = bytes.length, nBlocks = ((len + 8) >> 6) + 1;
  const words = new Int32Array(nBlocks * 16);
  for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
  words[len >> 2] |= 0x80 << ((len % 4) * 8);
  words[nBlocks * 16 - 2] = (len * 8) | 0;
  words[nBlocks * 16 - 1] = Math.floor(len / 0x20000000);
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  for (let blk = 0; blk < nBlocks; blk++) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const tmp = d;
      d = c;
      c = b;
      const x = (a + f + K[i] + words[blk * 16 + g]) | 0;
      const s = S[(i >> 4) * 4 + (i % 4)];
      b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
      a = tmp;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + b) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  return [a0, b0, c0, d0].map(n => {
    let h = '';
    for (let i = 0; i < 4; i++) h += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    return h;
  }).join('');
}

async function olHashes(text) {
  return {
    'SHA-256 hash': await olDigestHex('SHA-256', text),
    'SHA-1 hash': await olDigestHex('SHA-1', text),
    'MD5 hash': olMd5(text)
  };
}

// ---------- encodings ----------
function olBase64(text) {
  const bin = Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join('');
  const b64 = btoa(bin);
  return { std: b64.replace(/=+$/, ''), url: b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') };
}

const OL_EMAIL_RE = /[a-z0-9._%+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;

// ---------- needle building ----------
// identity: { emails: [], phones: [], names: [], custom: [] }
// typed:    log.typed  (key -> { label, kind, firstAt, submittedAt, values: [{v, t}] })
async function olBuildNeedles(identity, typed) {
  const needles = [];
  const add = (group, label, kind, how, text, extra = {}) => {
    if (!text || text.length < 4) return;
    needles.push({ group, label, kind, how, text, lower: text.toLowerCase(), cs: how === 'base64', ...extra });
  };
  const addEncodings = (group, label, kind, value, extra) => {
    add(group, label, kind, 'plain text', value, extra);
    const enc = encodeURIComponent(value);
    if (enc !== value) add(group, label, kind, 'URL-encoded', enc, extra);
    if (value.length >= 4) {
      const b = olBase64(value);
      add(group, label, kind, 'base64', b.std, extra);
      if (b.url !== b.std) add(group, label, kind, 'base64', b.url, extra);
    }
  };
  const addHashes = async (group, label, kind, normalised, extra) => {
    const h = await olHashes(normalised);
    for (const [how, hex] of Object.entries(h)) add(group, label, kind, how, hex, extra);
  };

  const id = identity || {};
  for (const raw of id.emails || []) {
    const e = raw.trim().toLowerCase();
    if (!e) continue;
    const g = 'id:email:' + e;
    addEncodings(g, 'Your email', 'email', e);
    await addHashes(g, 'Your email', 'email', e);
  }
  for (const raw of id.phones || []) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7) continue;
    const g = 'id:phone:' + digits;
    const forms = new Set([digits, digits.slice(-10), '0' + digits.slice(-10)]);
    for (const f of forms) add(g, 'Your phone number', 'phone', 'plain text', f);
    await addHashes(g, 'Your phone number', 'phone', digits);
    await addHashes(g, 'Your phone number', 'phone', '+' + digits);
  }
  for (const raw of id.names || []) {
    const n = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (n.length < 3) continue;
    const g = 'id:name:' + n;
    if (n.includes(' ')) addEncodings(g, 'Your name', 'name', n);
    for (const part of n.split(' ')) if (part.length >= 3) await addHashes(g, 'Your name', 'name', part);
    if (!n.includes(' ')) await addHashes(g, 'Your name', 'name', n);
  }
  for (const raw of id.custom || []) {
    const c = raw.trim();
    if (c.length < 4) continue;
    addEncodings('id:custom:' + c.toLowerCase(), `"${c.length > 24 ? c.slice(0, 24) + '…' : c}"`, 'custom', c);
  }

  // What you typed on this page.
  for (const [key, f] of Object.entries(typed || {})) {
    const g = 'typed:' + key;
    const label = `Typed in "${f.label || 'a field'}"`;
    const values = [...(f.values || [])].filter(x => x.v && x.v.length >= 4).sort((a, b) => a.v.length - b.v.length);
    const extra = { field: key, submittedAt: f.submittedAt || null };
    for (const { v, t } of values) add(g, label, f.kind, 'plain text', v, { ...extra, typedAt: t, chain: true });
    // Encodings only for the latest few values (keeps scanning fast).
    for (const { v, t } of values.slice(-3)) {
      const enc = encodeURIComponent(v);
      if (enc !== v) add(g, label, f.kind, 'URL-encoded', enc, { ...extra, typedAt: t });
      const b = olBase64(v);
      add(g, label, f.kind, 'base64', b.std, { ...extra, typedAt: t });
    }
    // A typed email is hashed too: that's what "advanced matching" pixels send.
    const last = values[values.length - 1];
    if (last && (f.kind === 'email' || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(last.v))) {
      const h = await olHashes(last.v.trim().toLowerCase());
      for (const [how, hex] of Object.entries(h)) add(g, label, f.kind, how, hex, { ...extra, typedAt: last.t });
    }
  }
  return needles;
}

// ---------- scanning ----------
function olDecodeBase64Tokens(text, limit = 40) {
  const out = [];
  const re = /[A-Za-z0-9+/_-]{16,}={0,2}/g;
  let m, n = 0;
  while ((m = re.exec(text)) && n < limit) {
    n++;
    let tok = m[0].replace(/-/g, '+').replace(/_/g, '/');
    tok = tok.replace(/=+$/, '');
    tok += '='.repeat((4 - (tok.length % 4)) % 4);
    try {
      const bin = atob(tok);
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      const s = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      let ok = 0;
      for (const ch of s) if (ch >= ' ' && ch <= '~' || ch > ' ') ok++;
      if (s.length >= 6 && ok / s.length > 0.85) out.push(s);
    } catch (_) {}
  }
  return out.join('\n');
}

function olEntryParts(e) {
  const parts = [];
  let url = e.url || '';
  try { url += '\n' + decodeURIComponent(e.url.replace(/\+/g, ' ')); } catch (_) {}
  parts.push({ where: 'URL', text: url });
  if (e.body && e.body.kind !== 'binary') {
    const bodyText = e.body.fields ? e.body.fields.map(([k, v]) => `${k}=${v}`).join('\n') : (e.body.text || '');
    if (bodyText) parts.push({ where: 'body', text: bodyText });
  }
  if (e.cookies?.length) parts.push({ where: 'cookie', text: e.cookies.map(c => c[1]).join('\n') });
  const decoded = olDecodeBase64Tokens(parts.map(p => p.text).join('\n'));
  if (decoded) parts.push({ where: 'base64 data', text: decoded });
  for (const p of parts) p.lower = p.text.toLowerCase();
  return parts;
}

// Returns [{ group, label, kind, how, where, beforeSubmit, typed }]
function olScanEntry(e, needles) {
  const parts = olEntryParts(e);
  const found = new Map();      // group|how -> finding
  const failedChains = new Map(); // group -> [plain values that were not found]

  for (const n of needles) {
    const key = n.group + '|' + n.how;
    if (found.has(key)) continue;
    // Typed values must have been typed before this request went out.
    if (n.typedAt && e.t < n.typedAt - 500) continue;
    // Prefix pruning: if "john" wasn't sent, "john@x.com" can't have been either.
    if (n.chain) {
      const failed = failedChains.get(n.group);
      if (failed && failed.some(f => n.lower.startsWith(f))) continue;
    }
    let where = null;
    for (const p of parts) {
      if (n.cs ? p.text.includes(n.text) : p.lower.includes(n.lower)) { where = p.where; break; }
    }
    if (!where) {
      if (n.chain) {
        if (!failedChains.has(n.group)) failedChains.set(n.group, []);
        failedChains.get(n.group).push(n.lower);
      }
      continue;
    }
    const typed = n.group.startsWith('typed:');
    found.set(key, {
      group: n.group,
      label: n.label,
      kind: n.kind,
      how: n.how,
      where,
      typed,
      beforeSubmit: typed ? (!n.submittedAt || e.t < n.submittedAt - 20) : false
    });
  }

  // Any email address at all, even if you haven't saved yours.
  const knownEmails = new Set(needles.filter(n => n.kind === 'email' && n.how === 'plain text').map(n => n.lower));
  for (const p of parts) {
    if (p.where === 'cookie') continue;
    for (const m of p.text.matchAll(OL_EMAIL_RE)) {
      const addr = m[0].toLowerCase();
      if (knownEmails.has(addr) || /\.(png|jpe?g|gif|svg|webp|js|css)$/.test(addr) || /@\d+x\b/.test(addr)) continue;
      const key = 'any:' + addr + '|plain text';
      if (!found.has(key)) found.set(key, { group: 'any:' + addr, label: 'An email address', detail: addr, kind: 'email', how: 'plain text', where: p.where, typed: false, beforeSubmit: false });
    }
  }
  return [...found.values()];
}
