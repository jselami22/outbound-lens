// Runs in the page's own JavaScript world at document_start.
// webRequest can't see individual WebSocket / WebRTC messages, so we wrap send()
// and hand a copy of each outgoing message to relay.js.
(() => {
  if (window.__outboundLensInstalled) return;
  Object.defineProperty(window, '__outboundLensInstalled', { value: true });

  const MAX = 8192;
  const post = data => {
    try { window.postMessage({ __outboundLens: true, ...data }, '*'); } catch (_) {}
  };

  const toHex = bytes => {
    const n = Math.min(bytes.length, 256);
    let s = '';
    for (let i = 0; i < n; i++) s += bytes[i].toString(16).padStart(2, '0') + (i % 16 === 15 ? '\n' : ' ');
    if (bytes.length > n) s += `\n… ${bytes.length - n} more bytes`;
    return s;
  };

  const describe = d => {
    if (typeof d === 'string') return { text: d.length > MAX ? d.slice(0, MAX) + '…[truncated]' : d, size: d.length, binary: false };
    if (d instanceof ArrayBuffer) return { text: toHex(new Uint8Array(d)), size: d.byteLength, binary: true };
    if (ArrayBuffer.isView(d)) return { text: toHex(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)), size: d.byteLength, binary: true };
    if (typeof Blob !== 'undefined' && d instanceof Blob) return { text: `[Blob ${d.size} bytes, ${d.type || 'unknown type'}]`, size: d.size, binary: true };
    return { text: String(d), size: String(d).length, binary: false };
  };

  const wrap = (proto, channel, getUrl) => {
    if (!proto || !proto.send) return;
    const orig = proto.send;
    proto.send = function (data) {
      try { post({ channel, url: getUrl(this), frameUrl: location.href, ...describe(data) }); } catch (_) {}
      return orig.apply(this, arguments);
    };
  };

  if (window.WebSocket) wrap(WebSocket.prototype, 'websocket', ws => ws.url);
  if (window.RTCDataChannel) wrap(RTCDataChannel.prototype, 'webrtc', ch => 'webrtc-datachannel:' + (ch.label || '(unnamed)'));
})();
