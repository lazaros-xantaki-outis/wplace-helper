async function requestClick(event) {
  if (event.source !== window || event.origin !== location.origin) return;
  const { source, id, x, y } = event.data || {};
  if (source !== 'wph-click-request' || typeof id !== 'string' ||
      !Number.isFinite(x) || !Number.isFinite(y)) return;

  const report = message => window.postMessage({ source: 'wph-click-error', id, message }, location.origin);
  if (!document.hasFocus()) {
    report('Focus the Wplace tab before placing pixels.');
    return;
  }
  if (!document.elementFromPoint(x, y)?.matches('canvas.maplibregl-canvas')) {
    report('The target is no longer visible on the map.');
    return;
  }
  try {
    const reply = await chrome.runtime.sendMessage({ x, y });
    if (reply?.error) report(reply.error);
  } catch {
    report('The extension connection was lost. Refresh this Wplace tab and turn Wplace Helper ON again.');
  }
}

window.addEventListener('message', requestClick);
