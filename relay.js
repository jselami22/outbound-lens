// Isolated-world content script: forwards socket messages seen by inject-main.js
// to the background worker (the page world can't call chrome.runtime directly).
window.addEventListener('message', e => {
  if (e.source !== window || !e.data || e.data.__outboundLens !== true) return;
  const { channel, url, frameUrl, text, size, binary } = e.data;
  try {
    chrome.runtime.sendMessage({ type: 'socket-send', channel, url, frameUrl, text, size, binary })
      .catch(() => {});
  } catch (_) { /* extension reloaded */ }
});
