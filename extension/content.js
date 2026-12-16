window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin) return;
  const { source, x, y } = event.data || {};
  if (source !== 'wph-click-request' || !document.hasFocus() ||
      !Number.isFinite(x) || !Number.isFinite(y)) return;
  const canvas = document.elementFromPoint(x, y);
  if (!canvas?.matches('.maplibregl-canvas, .mapboxgl-canvas')) return;
  chrome.runtime.sendMessage({ x, y }).catch(() => {});
});
