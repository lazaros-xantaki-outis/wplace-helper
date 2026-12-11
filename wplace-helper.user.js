// ==UserScript==
// @name         Wplace Helper (checkerboard + template)
// @namespace    https://github.com/lazaros-xantaki-outis
// @version      0.2.1
// @description  Places pending pixels on wplace.live: a checkerboard in a color of your choice, or a template from an image. You press Paint to submit them.
// @author       lazaros-xantaki-outis
// @match        https://wplace.live/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  // The code runs inside the page (inline script) so it can reach the MapLibre map.
  const main = function () {
    if (window.__wph) return;
    window.__wph = true;

    // ---------- Map: grab the MapLibre instance from its events ----------
    let map = null;
    try {
      Object.defineProperty(Object.prototype, 'target', {
        configurable: true,
        set(v) {
          if (!map && v && typeof v.project === 'function' && typeof v.unproject === 'function' && typeof v.getZoom === 'function') {
            map = v;
            setTimeout(onMapFound, 0);
          }
          Object.defineProperty(this, 'target', { value: v, writable: true, configurable: true, enumerable: true });
        },
      });
    } catch (e) { console.warn('[WPH] hook failed', e); }

    // ---------- Wplace palette ----------
    const PALETTE = [
      [1,'Black',[0,0,0]],[2,'Dark Gray',[60,60,60]],[3,'Gray',[120,120,120]],[4,'Light Gray',[210,210,210]],
      [5,'White',[255,255,255]],[6,'Deep Red',[96,0,24]],[7,'Red',[237,28,36]],[8,'Orange',[255,127,39]],
      [9,'Gold',[246,170,9]],[10,'Yellow',[249,221,59]],[11,'Light Yellow',[255,250,188]],[12,'Dark Green',[14,185,104]],
      [13,'Green',[19,230,123]],[14,'Light Green',[135,255,94]],[15,'Dark Teal',[12,129,110]],[16,'Teal',[16,174,166]],
      [17,'Light Teal',[19,225,190]],[18,'Dark Blue',[40,80,158]],[19,'Blue',[64,147,228]],[20,'Cyan',[96,247,242]],
      [21,'Indigo',[107,80,246]],[22,'Light Indigo',[153,177,251]],[23,'Dark Purple',[120,12,153]],[24,'Purple',[170,56,185]],
      [25,'Light Purple',[224,159,249]],[26,'Dark Pink',[203,0,122]],[27,'Pink',[236,31,128]],[28,'Light Pink',[243,141,169]],
      [29,'Dark Brown',[104,70,52]],[30,'Brown',[149,104,42]],[31,'Beige',[248,178,119]],
      [32,'Medium Gray',[170,170,170]],[33,'Dark Red',[165,14,30]],[34,'Light Red',[250,128,114]],[35,'Dark Orange',[228,92,26]],
      [36,'Light Tan',[214,181,148]],[37,'Dark Goldenrod',[156,132,49]],[38,'Goldenrod',[197,173,49]],[39,'Light Goldenrod',[232,212,95]],
      [40,'Dark Olive',[74,107,58]],[41,'Olive',[90,148,74]],[42,'Light Olive',[132,197,115]],[43,'Dark Cyan',[15,121,159]],
      [44,'Light Cyan',[187,250,242]],[45,'Light Blue',[125,199,255]],[46,'Dark Indigo',[77,49,184]],[47,'Dark Slate Blue',[74,66,132]],
      [48,'Slate Blue',[122,113,196]],[49,'Light Slate Blue',[181,174,241]],[50,'Light Brown',[219,164,99]],[51,'Dark Beige',[209,128,81]],
      [52,'Light Beige',[255,197,165]],[53,'Dark Peach',[155,82,73]],[54,'Peach',[209,128,120]],[55,'Light Peach',[250,182,164]],
      [56,'Dark Tan',[123,99,82]],[57,'Tan',[156,132,107]],[58,'Dark Slate',[51,57,65]],[59,'Slate',[109,117,141]],
      [60,'Light Slate',[179,185,209]],[61,'Dark Stone',[109,100,63]],[62,'Stone',[148,140,107]],[63,'Light Stone',[205,197,158]],
    ].map(([id, name, rgb]) => ({ id, name, rgb, premium: id >= 32 }));
    const BY_ID = new Map(PALETTE.map(c => [c.id, c]));
    const BY_RGB = new Map(PALETTE.map(c => [c.rgb.join(','), c]));

    // ---------- Coordinates: global pixel <-> lng/lat (Web Mercator, 2048×1000 pixels) ----------
    const N = 2048 * 1000;
    const llToPx = (ll) => {
      const s = Math.sin(ll.lat * Math.PI / 180);
      return [((ll.lng + 180) / 360) * N, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N];
    };
    const pxToLl = (X, Y) => {
      const n = Math.PI - (2 * Math.PI * Y) / N;
      return { lng: (X / N) * 360 - 180, lat: (Math.atan(Math.sinh(n)) * 180) / Math.PI };
    };
    const screenOf = (X, Y) => map.project(pxToLl(X, Y)); // in CSS px inside the map
    const fmt = (X, Y) => `${Math.floor(X / 1000)},${Math.floor(Y / 1000)},${X % 1000},${Y % 1000}`;
    const parseCoord = (s) => {
      const n = (s || '').match(/-?\d+/g);
      if (!n) return null;
      if (n.length >= 4) return [ +n[0] * 1000 + +n[2], +n[1] * 1000 + +n[3] ];
      if (n.length === 2) return [ +n[0], +n[1] ];
      return null;
    };
    const canvasEl = () => document.querySelector('canvas.maplibregl-canvas');
    const centerPx = () => {
      const c = canvasEl();
      const p = llToPx(map.unproject([c.clientWidth / 2, c.clientHeight / 2]));
      return [Math.floor(p[0]), Math.floor(p[1])];
    };

    // ---------- Settings (stored in localStorage) ----------
    const S = Object.assign({
      tab: 'checker', color: 9, parity: 'auto', onlyEmpty: false, A: null, B: null,
      tl: null, tplData: null, opacity: 0.5, preview: true, premium: false,
      perRound: '', delay: 25, collapsed: false,
    }, (() => { try { return JSON.parse(localStorage.getItem('wph') || '{}'); } catch { return {}; } })());
    const save = () => {
      try { localStorage.setItem('wph', JSON.stringify(S)); }
      catch { const d = S.tplData; S.tplData = null; try { localStorage.setItem('wph', JSON.stringify(S)); } catch {} S.tplData = d; }
    };

    // ---------- Tiles (current canvas state) ----------
    const tiles = new Map();
    async function tile(tx, ty) {
      const k = tx + ',' + ty;
      if (tiles.has(k)) return tiles.get(k);
      const p = (async () => {
        const r = await fetch(`https://backend.wplace.live/files/s0/tiles/${tx}/${ty}.png?t=${Date.now()}`);
        if (r.status === 404) return null; // empty tile
        if (!r.ok) throw new Error('tile ' + k + ' HTTP ' + r.status);
        const bm = await createImageBitmap(await r.blob());
        const cv = new OffscreenCanvas(1000, 1000);
        const ctx = cv.getContext('2d');
        ctx.drawImage(bm, 0, 0);
        return ctx.getImageData(0, 0, 1000, 1000).data;
      })();
      tiles.set(k, p);
      return p;
    }
    async function loadTiles(x0, y0, x1, y1) {
      const jobs = [];
      for (let ty = Math.floor(y0 / 1000); ty <= Math.floor(y1 / 1000); ty++)
        for (let tx = Math.floor(x0 / 1000); tx <= Math.floor(x1 / 1000); tx++) jobs.push(tile(tx, ty));
      if (jobs.length > 25) throw new Error('Area too large (' + jobs.length + ' tiles)');
      await Promise.all(jobs);
    }
    // returns the color id, 0 for empty, -1 for unknown
    async function colorAt(X, Y) {
      const d = await tile(Math.floor(X / 1000), Math.floor(Y / 1000));
      if (!d) return 0;
      const i = ((Y % 1000) * 1000 + (X % 1000)) * 4;
      if (d[i + 3] < 128) return 0;
      const c = BY_RGB.get(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
      return c ? c.id : -1;
    }

    // ---------- Template ----------
    let tpl = null; // {w,h,idx:Int16Array, img:HTMLCanvasElement}
    function nearest(r, g, b, allowPremium) {
      let best = null, bd = Infinity;
      for (const c of PALETTE) {
        if (c.premium && !allowPremium) continue;
        const d = (c.rgb[0] - r) ** 2 + (c.rgb[1] - g) ** 2 + (c.rgb[2] - b) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      return best.id;
    }
    function buildTemplate(dataURL) {
      return new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => {
          const w = im.naturalWidth, h = im.naturalHeight;
          if (w * h > 4_000_000) return rej(new Error('The image is too large (' + w + '×' + h + ')'));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const ctx = cv.getContext('2d');
          ctx.drawImage(im, 0, 0);
          const d = ctx.getImageData(0, 0, w, h);
          const idx = new Int16Array(w * h);
          for (let i = 0; i < w * h; i++) {
            const r = d.data[i * 4], g = d.data[i * 4 + 1], b = d.data[i * 4 + 2], a = d.data[i * 4 + 3];
            if (a < 128 || (r === 0xde && g === 0xfa && b === 0xce)) { idx[i] = -1; d.data[i * 4 + 3] = 0; continue; }
            const exact = BY_RGB.get(r + ',' + g + ',' + b);
            const id = exact && (S.premium || !exact.premium) ? exact.id : nearest(r, g, b, S.premium);
            idx[i] = id;
            const c = BY_ID.get(id).rgb;
            d.data[i * 4] = c[0]; d.data[i * 4 + 1] = c[1]; d.data[i * 4 + 2] = c[2]; d.data[i * 4 + 3] = 255;
          }
          ctx.putImageData(d, 0, 0);
          res({ w, h, idx, img: cv });
        };
        im.onerror = () => rej(new Error('Could not read the image'));
        im.src = dataURL;
      });
    }

    // ---------- Page UI: colors, charges, Paint button ----------
    function colorButton(c) {
      let b = document.getElementById('color-' + c.id);
      if (b) return b;
      const all = [...document.querySelectorAll('button')];
      const n = c.name.toLowerCase();
      b = all.find(e => {
        const a = (e.getAttribute('aria-label') || e.getAttribute('title') || '').toLowerCase().trim();
        return a === n || a.startsWith(n + ' ') || a === n + ' color';
      });
      if (b) return b;
      const rgb = `rgb(${c.rgb.join(', ')})`;
      return all.find(e => getComputedStyle(e).backgroundColor === rgb) || null;
    }
    function charges() {
      for (const b of document.querySelectorAll('button')) {
        const t = b.textContent || '';
        if (!/paint/i.test(t)) continue;
        const m = t.match(/(\d+)\s*\/\s*(\d+)/);
        if (m) return +m[1];
      }
      return null;
    }

    // ---------- Synthetic tap on the canvas ----------
    function tap(x, y) {
      const c = canvasEl();
      const r = c.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, clientX: r.left + x, clientY: r.top + y, button: 0, buttons: 1,
        pointerId: 1, pointerType: 'mouse', isPrimary: true, view: window };
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      c.dispatchEvent(new MouseEvent('mousedown', o));
      const u = Object.assign({}, o, { buttons: 0 });
      c.dispatchEvent(new PointerEvent('pointerup', u));
      c.dispatchEvent(new MouseEvent('mouseup', u));
      c.dispatchEvent(new MouseEvent('click', u));
    }
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    // pixels we placed as pending that have not been submitted yet
    const pending = new Set();
    // When the user presses Paint (POST to /s0/pixel/), clear the pending set and the cache.
    const oFetch = window.fetch;
    window.fetch = function (res, init) {
      const url = typeof res === 'string' ? res : (res && res.url) || '';
      const method = (init && init.method) || (res && res.method) || 'GET';
      const p = oFetch.apply(this, arguments);
      if (/\/s0\/pixel\//.test(url) && method.toUpperCase() === 'POST') {
        p.then(r => {
          if (r.ok) { log('✔ Submitted (' + pending.size + ' of ours).'); pending.clear(); tiles.clear(); }
          else log('✖ Submission failed (HTTP ' + r.status + ').');
        }).catch(() => {});
      }
      return p;
    };

    // ---------- Build the to-do list ----------
    async function todoChecker() {
      if (!S.A || !S.B) throw new Error('Set points A and B.');
      const x0 = Math.min(S.A[0], S.B[0]), x1 = Math.max(S.A[0], S.B[0]);
      const y0 = Math.min(S.A[1], S.B[1]), y1 = Math.max(S.A[1], S.B[1]);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 2_000_000) throw new Error('Area too large.');
      await loadTiles(x0, y0, x1, y1);
      const col = S.color;
      let par = S.parity === 'auto' ? null : +S.parity;
      if (par === null) { // vote: which parity already holds more of this color
        const v = [0, 0];
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (await colorAt(x, y) === col) v[(x + y) & 1]++;
        par = v[1] > v[0] ? 1 : 0;
        log(`Auto parity: ${par} (existing ${v[0]}/${v[1]})`);
      }
      const out = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (((x + y) & 1) !== par) continue;
        const cur = await colorAt(x, y);
        if (cur === col) continue;
        if (S.onlyEmpty && cur !== 0) continue;
        out.push([x, y, col]);
      }
      return out;
    }
    async function todoTemplate() {
      if (!tpl) throw new Error('Load a template image.');
      if (!S.tl) throw new Error('Set the top-left point.');
      const [X0, Y0] = S.tl;
      await loadTiles(X0, Y0, X0 + tpl.w - 1, Y0 + tpl.h - 1);
      const out = [];
      for (let y = 0; y < tpl.h; y++) for (let x = 0; x < tpl.w; x++) {
        const want = tpl.idx[y * tpl.w + x];
        if (want < 0) continue;
        if (await colorAt(X0 + x, Y0 + y) !== want) out.push([X0 + x, Y0 + y, want]);
      }
      return out;
    }

    let running = false, stopFlag = false;
    async function analyze() {
      if (!map) return log('Map not found yet — move the map a little.');
      try {
        tiles.clear();
        const t = S.tab === 'checker' ? await todoChecker() : await todoTemplate();
        const by = {};
        for (const [, , c] of t) by[c] = (by[c] || 0) + 1;
        log(`Remaining ${t.length}: ` + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6)
          .map(([c, n]) => `${BY_ID.get(+c).name} ${n}`).join(', '));
      } catch (e) { log('✖ ' + e.message); }
    }
    async function run() {
      if (running) return;
      if (!map) return log('Map not found yet — move the map a little.');
      running = true; stopFlag = false;
      try {
        tiles.clear();
        let list = S.tab === 'checker' ? await todoChecker() : await todoTemplate();
        list = list.filter(([x, y]) => !pending.has(x + ',' + y));
        if (!list.length) { log('Nothing left to place. 🎉'); return; }

        const c = canvasEl(), W = c.clientWidth, H = c.clientHeight;
        const a = screenOf(list[0][0], list[0][1]), b = screenOf(list[0][0] + 1, list[0][1]);
        if (b.x - a.x < 1.5) throw new Error('Zoom in more (a pixel is < 1.5px on screen).');

        const visible = [];
        let off = 0;
        for (const it of list) {
          const p = screenOf(it[0] + 0.5, it[1] + 0.5);
          if (p.x < 2 || p.y < 2 || p.x > W - 2 || p.y > H - 2) { off++; continue; }
          visible.push([it[0], it[1], it[2], p.x, p.y]);
        }
        if (!visible.length) throw new Error(`All ${off} pixels are off screen — move the map there.`);

        let limit = parseInt(S.perRound, 10);
        if (!(limit > 0)) limit = charges();
        if (!(limit > 0)) throw new Error('Could not read charges — enter a number in "Pixels/round" or open Paint.');

        // group by color (largest first), then by row within each color
        const groups = new Map();
        for (const v of visible) { if (!groups.has(v[2])) groups.set(v[2], []); groups.get(v[2]).push(v); }
        const order = [...groups.entries()].sort((p, q) => q[1].length - p[1].length);

        let done = 0;
        const warns = [];
        for (const [cid, pts] of order) {
          if (done >= limit || stopFlag) break;
          const col = BY_ID.get(cid);
          const btn = colorButton(col);
          if (!btn) { warns.push(`Color ${col.name} not found (is Paint open?)`); continue; }
          if (btn.disabled) { warns.push(`${col.name} is locked`); continue; }
          btn.click();
          await sleep(150);
          pts.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
          for (const [x, y] of pts) {
            if (done >= limit || stopFlag) break;
            // the map or layout may have shifted: recompute the position and skip anything now off screen
            const p = screenOf(x + 0.5, y + 0.5);
            if (p.x < 2 || p.y < 2 || p.x > c.clientWidth - 2 || p.y > c.clientHeight - 2) { off++; continue; }
            tap(p.x, p.y);
            pending.add(x + ',' + y);
            done++;
            if (S.delay > 0) await sleep(S.delay); else if (done % 50 === 0) await sleep(0);
          }
        }
        log(`Placed ${done} pending` + (off ? `, ${off} off screen` : '') + (done ? '. Press Paint to submit.' : '.') +
          (warns.length ? '\n⚠ ' + warns.join('\n⚠ ') : ''));
      } catch (e) { log('✖ ' + e.message); }
      finally { running = false; }
    }

    // ---------- Overlay (template preview / checkerboard outline) + crosshair ----------
    let ov = null, cross = null;
    function draw() {
      if (!map || !ov) return;
      const c = canvasEl(); if (!c) return;
      const dpr = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
      if (ov.width !== Math.round(W * dpr) || ov.height !== Math.round(H * dpr)) {
        ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr);
        ov.style.width = W + 'px'; ov.style.height = H + 'px';
      }
      const g = ov.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, ov.width, ov.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.imageSmoothingEnabled = false;
      if (!S.preview || panel.style.display === 'none') return;
      if (S.tab === 'template' && tpl && S.tl) {
        const a = screenOf(S.tl[0], S.tl[1]), b = screenOf(S.tl[0] + tpl.w, S.tl[1] + tpl.h);
        g.globalAlpha = S.opacity;
        g.drawImage(tpl.img, a.x, a.y, b.x - a.x, b.y - a.y);
        g.globalAlpha = 1;
        g.strokeStyle = '#0af'; g.lineWidth = 1.5; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      }
      if (S.tab === 'checker' && S.A && S.B) {
        const x0 = Math.min(S.A[0], S.B[0]), x1 = Math.max(S.A[0], S.B[0]) + 1;
        const y0 = Math.min(S.A[1], S.B[1]), y1 = Math.max(S.A[1], S.B[1]) + 1;
        const a = screenOf(x0, y0), b = screenOf(x1, y1);
        g.strokeStyle = '#f0f'; g.lineWidth = 2; g.setLineDash([6, 4]);
        g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); g.setLineDash([]);
      }
    }
    function placeCross() {
      const c = canvasEl(); if (!c || !cross) return;
      const r = c.getBoundingClientRect();
      cross.style.left = (r.left + c.clientWidth / 2) + 'px';
      cross.style.top = (r.top + c.clientHeight / 2) + 'px';
      cross.style.display = panel.style.display === 'none' || S.collapsed ? 'none' : 'block';
    }

    // ---------- Panel ----------
    let panel, logEl;
    function log(s) { if (logEl) logEl.textContent = s; console.log('[WPH]', s); }
    const el = (tag, attrs = {}, ...kids) => {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
      }
      for (const k of kids) e.append(k);
      return e;
    };

    function buildPanel() {
      const css = el('style', {}, `
        #wph{position:fixed;left:8px;top:64px;z-index:2147483000;width:270px;max-width:calc(100vw - 16px);
          background:#fff;color:#111;border-radius:12px;box-shadow:0 4px 18px #0004;font:13px/1.35 system-ui,sans-serif}
        #wph *{box-sizing:border-box}
        #wph .hd{display:flex;align-items:center;gap:6px;padding:7px 10px;font-weight:600;cursor:pointer;user-select:none}
        #wph .bd{padding:0 10px 10px}
        #wph .tabs{display:flex;gap:4px;margin-bottom:8px}
        #wph .tabs button{flex:1}
        #wph button{border:1px solid #ccc;background:#f4f4f4;border-radius:8px;padding:7px 6px;font:inherit;color:inherit}
        #wph button.on{background:#2563eb;color:#fff;border-color:#2563eb}
        #wph .row{display:flex;gap:6px;align-items:center;margin:5px 0}
        #wph input[type=text],#wph input[type=number],#wph select{flex:1;min-width:0;padding:6px;border:1px solid #ccc;border-radius:8px;font:inherit}
        #wph .sw{width:24px;height:24px;border-radius:6px;border:1px solid #888;flex:none}
        #wph .log{margin-top:6px;padding:6px;background:#f6f6f6;border-radius:8px;min-height:2.6em;white-space:pre-wrap}
        #wph .go{flex:1;font-weight:600}
        #wph-cross{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;pointer-events:none;z-index:2147482999}
        #wph-cross:before,#wph-cross:after{content:"";position:absolute;background:#f0f;box-shadow:0 0 0 1px #fff}
        #wph-cross:before{left:10px;top:0;width:2px;height:22px}#wph-cross:after{top:10px;left:0;height:2px;width:22px}
        @media (prefers-color-scheme:dark){#wph{background:#1f2937;color:#eee}#wph button{background:#374151;border-color:#555}
          #wph input,#wph select{background:#111827;color:#eee;border-color:#555}#wph .log{background:#111827}}
      `);
      document.head.append(css);

      const colorSel = el('select', { onchange: () => { S.color = +colorSel.value; sw.style.background = `rgb(${BY_ID.get(S.color).rgb})`; save(); } });
      for (const c of PALETTE) colorSel.append(el('option', { value: c.id }, (c.premium ? '★ ' : '') + c.name));
      colorSel.value = S.color;
      const sw = el('div', { class: 'sw', style: `background:rgb(${BY_ID.get(S.color).rgb})` });

      const parSel = el('select', { onchange: () => { S.parity = parSel.value; save(); } },
        el('option', { value: 'auto' }, 'Parity: auto'), el('option', { value: '0' }, 'Parity 0 (x+y even)'), el('option', { value: '1' }, 'Parity 1 (x+y odd)'));
      parSel.value = S.parity;

      const aIn = el('input', { type: 'text', placeholder: 'tx,ty,px,py', value: S.A ? fmt(...S.A) : '' });
      const bIn = el('input', { type: 'text', placeholder: 'tx,ty,px,py', value: S.B ? fmt(...S.B) : '' });
      aIn.addEventListener('change', () => { S.A = parseCoord(aIn.value); save(); draw(); });
      bIn.addEventListener('change', () => { S.B = parseCoord(bIn.value); save(); draw(); });
      const pick = (key, input) => () => {
        if (!map) return log('Map not found yet.');
        S[key] = centerPx(); input.value = fmt(...S[key]); save(); draw();
        log(`${key === 'tl' ? 'Top-left' : 'Point ' + (key === 'A' ? 'A' : 'B')} = ${input.value}`);
      };
      const onlyEmpty = el('input', { type: 'checkbox', onchange: () => { S.onlyEmpty = onlyEmpty.checked; save(); } });
      onlyEmpty.checked = S.onlyEmpty;

      const checker = el('div', {},
        el('div', { class: 'row' }, sw, colorSel),
        el('div', { class: 'row' }, parSel),
        el('div', { class: 'row' }, el('button', { onclick: pick('A', aIn) }, '⊕ A'), aIn),
        el('div', { class: 'row' }, el('button', { onclick: pick('B', bIn) }, '⊕ B'), bIn),
        el('label', { class: 'row' }, onlyEmpty, 'Empty pixels only'),
      );

      // Accepts an image or a .wplace file (JSON with image.dataUrl and bounds), which also keeps the position.
      const file = el('input', { type: 'file', style: 'flex:1;min-width:0' });
      file.addEventListener('change', () => {
        const f = file.files[0]; if (!f) return;
        const isImg = /^image\//.test(f.type) && !/\.(wplace|json)$/i.test(f.name);
        const fr = new FileReader();
        fr.onload = async () => {
          try {
            let place = null;
            if (isImg) S.tplData = fr.result;
            else {
              const d = JSON.parse(fr.result);
              const url = d && d.image && d.image.dataUrl, b = d && d.bounds;
              if (!url) throw new Error('The file has no image (image.dataUrl).');
              S.tplData = url;
              if (b && isFinite(b.north) && isFinite(b.west)) {
                const p = llToPx({ lat: +b.north, lng: +b.west });
                place = [Math.round(p[0]), Math.round(p[1])];
              }
              if (isFinite(d.opacity)) { S.opacity = +d.opacity; op.value = S.opacity; }
            }
            tpl = await buildTemplate(S.tplData);
            if (place) { S.tl = place; tlIn.value = fmt(...place); }
            save(); draw();
            log(`Template ${tpl.w}×${tpl.h} loaded` + (place ? ` at ${fmt(...place)}.` : '.'));
          } catch (e) { log('✖ ' + e.message); }
        };
        if (isImg) fr.readAsDataURL(f); else fr.readAsText(f);
      });
      const tlIn = el('input', { type: 'text', placeholder: 'tx,ty,px,py', value: S.tl ? fmt(...S.tl) : '' });
      tlIn.addEventListener('change', () => { S.tl = parseCoord(tlIn.value); save(); draw(); });
      const nudge = (dx, dy) => () => { if (!S.tl) return; S.tl = [S.tl[0] + dx, S.tl[1] + dy]; tlIn.value = fmt(...S.tl); save(); draw(); };
      const op = el('input', { type: 'range', min: 0, max: 1, step: 0.05, style: 'flex:1' });
      op.value = S.opacity;
      op.addEventListener('input', () => { S.opacity = +op.value; save(); draw(); });
      const prem = el('input', { type: 'checkbox', onchange: async () => {
        S.premium = prem.checked; save();
        if (S.tplData) { tpl = await buildTemplate(S.tplData); draw(); }
      } });
      prem.checked = S.premium;

      const template = el('div', {},
        el('div', { class: 'row' }, file),
        el('div', { class: 'row' }, el('button', { onclick: pick('tl', tlIn) }, '⊕ T-L'), tlIn),
        el('div', { class: 'row' }, el('button', { onclick: nudge(-1, 0) }, '←'), el('button', { onclick: nudge(1, 0) }, '→'),
          el('button', { onclick: nudge(0, -1) }, '↑'), el('button', { onclick: nudge(0, 1) }, '↓'), el('span', {}, 'nudge')),
        el('div', { class: 'row' }, el('span', {}, 'Opacity'), op),
        el('label', { class: 'row' }, prem, 'Use premium colors (★)'),
      );

      const tabC = el('button', { onclick: () => setTab('checker') }, 'Checkerboard');
      const tabT = el('button', { onclick: () => setTab('template') }, 'Template');
      function setTab(t) {
        S.tab = t; save();
        tabC.classList.toggle('on', t === 'checker'); tabT.classList.toggle('on', t === 'template');
        checker.style.display = t === 'checker' ? '' : 'none'; template.style.display = t === 'template' ? '' : 'none';
        draw();
      }

      const per = el('input', { type: 'number', min: 1, placeholder: 'auto', value: S.perRound });
      per.addEventListener('change', () => { S.perRound = per.value; save(); });
      const dl = el('input', { type: 'number', min: 0, value: S.delay });
      dl.addEventListener('change', () => { S.delay = Math.max(0, +dl.value || 0); save(); });
      const prev = el('input', { type: 'checkbox', onchange: () => { S.preview = prev.checked; save(); draw(); } });
      prev.checked = S.preview;

      logEl = el('div', { class: 'log' }, 'Waiting for the map…');
      const body = el('div', { class: 'bd' },
        el('div', { class: 'tabs' }, tabC, tabT),
        checker, template,
        el('div', { class: 'row' }, el('span', {}, 'Pixels/round'), per),
        el('div', { class: 'row' }, el('span', {}, 'Delay (ms)'), dl),
        el('label', { class: 'row' }, prev, 'Preview on the map'),
        el('div', { class: 'row' },
          el('button', { class: 'go on', onclick: run }, '▶ Place'),
          el('button', { onclick: () => { stopFlag = true; log('Stopped.'); } }, '■'),
          el('button', { onclick: analyze }, '🔍')),
        logEl,
      );
      const arrow = el('span', { style: 'margin-left:auto' }, S.collapsed ? '▸' : '▾');
      const hd = el('div', { class: 'hd', onclick: () => {
        S.collapsed = !S.collapsed; save();
        body.style.display = S.collapsed ? 'none' : ''; arrow.textContent = S.collapsed ? '▸' : '▾'; placeCross();
      } }, '🎨 Wplace Helper', arrow);
      panel = el('div', { id: 'wph' }, hd, body);
      body.style.display = S.collapsed ? 'none' : '';
      document.body.append(panel);
      cross = el('div', { id: 'wph-cross' });
      document.body.append(cross);
      setTab(S.tab);
      if (S.tplData) buildTemplate(S.tplData).then(t => { tpl = t; draw(); }).catch(() => {});
      setInterval(placeCross, 500);
    }

    function onMapFound() {
      log('Map OK. Zoom in to the area, open Paint and press ▶.');
      const cont = canvasEl() && canvasEl().parentElement;
      if (cont && !ov) {
        ov = document.createElement('canvas');
        ov.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none';
        cont.append(ov);
      }
      map.on('render', draw);
      draw(); placeCross();
    }

    const start = () => {
      buildPanel();
      if (map) return onMapFound();
      // the map only fires events when it moves: a tiny wheel event wakes it up
      const nudge = () => {
        const c = canvasEl();
        if (map || !c) return;
        const r = c.getBoundingClientRect();
        c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -1,
          clientX: r.left + c.clientWidth / 2, clientY: r.top + c.clientHeight / 2 }));
      };
      setTimeout(nudge, 1500); setTimeout(nudge, 4000);
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  };

  // Inject into the page (the wplace CSP allows inline scripts)
  const s = document.createElement('script');
  s.textContent = '(' + main.toString() + ')();';
  (document.head || document.documentElement).appendChild(s);
  s.remove();
})();
