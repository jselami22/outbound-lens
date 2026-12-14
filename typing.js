// Outbound Lens — typing watcher (isolated content script, every frame).
// Remembers what you type into fields and when you submit, so the panel can
// tell whether a page sent your text BEFORE you pressed submit (keystroke leak).
// Values only go to this extension's background worker, kept in session memory.
(() => {
  if (window.__outboundLensTyping) return;
  window.__outboundLensTyping = true;

  let enabled = true;
  try {
    chrome.storage.local.get('learnTyping').then(r => { enabled = r.learnTyping !== false; }).catch(() => {});
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === 'local' && c.learnTyping) enabled = c.learnTyping.newValue !== false;
    });
  } catch (_) {}

  const SKIP_TYPES = new Set(['hidden', 'checkbox', 'radio', 'file', 'range', 'color', 'submit', 'button', 'reset', 'image', 'date', 'time', 'month', 'week', 'datetime-local']);
  const keys = new WeakMap();
  let counter = 0;

  const send = msg => {
    try { chrome.runtime.sendMessage(msg).catch(() => {}); } catch (_) { /* extension reloaded */ }
  };

  function isField(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') return !SKIP_TYPES.has((el.type || 'text').toLowerCase());
    return el.isContentEditable === true;
  }

  function fieldKey(el) {
    if (!keys.has(el)) {
      const base = el.name || el.id || el.getAttribute('autocomplete') || el.type || el.tagName.toLowerCase();
      keys.set(el, `${location.pathname}#${base}#${++counter}`);
    }
    return keys.get(el);
  }

  function labelOf(el) {
    let text = el.getAttribute('aria-label') || '';
    if (!text && el.id) {
      try { text = document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent || ''; } catch (_) {}
    }
    if (!text) text = el.closest('label')?.textContent || '';
    if (!text) text = el.getAttribute('placeholder') || el.name || el.id || el.getAttribute('autocomplete') || el.type || 'text field';
    return text.replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  function kindOf(el) {
    const type = (el.type || '').toLowerCase();
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    const hint = `${type} ${ac} ${el.name || ''} ${el.id || ''}`.toLowerCase();
    if (type === 'password' || ac.includes('password')) return 'password';
    if (type === 'email' || /e-?mail/.test(hint)) return 'email';
    if (type === 'tel' || /\b(tel|phone|mobile|gsm)/.test(hint)) return 'phone';
    if (/cc-number|card.?num|cardnumber/.test(hint)) return 'card';
    if (type === 'search' || /search|query|\bq\b/.test(hint)) return 'search';
    if (/name/.test(ac) || /(first|last|full|given|family)[-_ ]?name|surname/.test(hint)) return 'name';
    return 'text';
  }

  function valueOf(el) {
    return el.isContentEditable ? (el.innerText || '') : (el.value || '');
  }

  // Throttle per field: report at most every 250 ms, always the latest value.
  const pending = new Map();
  function report(el) {
    if (!enabled) return;
    const key = fieldKey(el);
    if (pending.has(key)) return;
    pending.set(key, setTimeout(() => {
      pending.delete(key);
      const value = valueOf(el).trim();
      if (value.length < 3 || value.length > 500) return;
      send({ type: 'typed', key, label: labelOf(el), kind: kindOf(el), value, t: Date.now() });
    }, 250));
  }

  document.addEventListener('input', e => {
    const el = e.composedPath ? e.composedPath()[0] : e.target;
    if (isField(el)) report(el);
  }, true);

  // ---- submit detection ----
  function fieldsIn(root) {
    const out = [];
    if (!root) return out;
    const all = root.querySelectorAll ? root.querySelectorAll('input, textarea, [contenteditable=""], [contenteditable="true"]') : [];
    for (const el of all) if (keys.has(el)) out.push(keys.get(el));
    return out;
  }

  function submitted(keyList) {
    if (!enabled || !keyList.length) return;
    // Flush pending values first so the final text is recorded before the submit mark.
    for (const [k, timer] of pending) { clearTimeout(timer); pending.delete(k); }
    for (const el of document.querySelectorAll('input, textarea')) {
      if (keys.has(el) && keyList.includes(keys.get(el))) {
        const value = valueOf(el).trim();
        if (value.length >= 3 && value.length <= 500) {
          send({ type: 'typed', key: keys.get(el), label: labelOf(el), kind: kindOf(el), value, t: Date.now() - 1 });
        }
      }
    }
    send({ type: 'submitted', keys: keyList, t: Date.now() });
  }

  document.addEventListener('submit', e => submitted(fieldsIn(e.target)), true);

  const SUBMIT_WORDS = /sign ?in|log ?in|submit|send|search|continue|next|save|subscribe|sign ?up|register|pay|checkout|apply|giriş|gönder|ara|devam|kaydet|ileri|ödeme/i;

  document.addEventListener('click', e => {
    const btn = e.target?.closest?.('button, input[type=submit], input[type=button], [role=button]');
    if (!btn) return;
    const form = btn.form || btn.closest('form');
    const isSubmit = btn.type === 'submit' || (btn.tagName === 'INPUT' && btn.type === 'submit');
    if (form && isSubmit) return submitted(fieldsIn(form));
    const text = (btn.innerText || btn.value || btn.getAttribute('aria-label') || '').trim();
    if (SUBMIT_WORDS.test(text)) submitted(form ? fieldsIn(form) : fieldsIn(document));
  }, true);

  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const el = e.composedPath ? e.composedPath()[0] : e.target;
    if (!isField(el) || el.tagName === 'TEXTAREA') return;
    const form = el.form || el.closest('form');
    submitted(form ? fieldsIn(form) : [fieldKey(el)]);
  }, true);
})();
