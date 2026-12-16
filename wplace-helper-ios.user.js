// ==UserScript==
// @name         Wplace Helper iOS
// @namespace    https://github.com/dimitris-vlch
// @version      0.3.1-ios
// @description  Τοποθετεί pending pixels στο wplace.live: σκακιέρα σε χρώμα της επιλογής σου ή template από εικόνα. Την υποβολή (Paint) την πατάς εσύ.
// @author       dimitris-vlch
// @match        https://wplace.live/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  // Ο κώδικας τρέχει μέσα στη σελίδα (inline script), ώστε να βλέπει τον χάρτη MapLibre.
  const main = function () {
    if (window.__wph) return;
    window.__wph = true;

    // ---------- Χάρτης: πιάνουμε το instance του MapLibre από τα events του ----------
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

    // ---------- Παλέτα wplace ----------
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

    // ---------- Συντεταγμένες: παγκόσμιο pixel <-> lng/lat (Web Mercator, 2048×1000 pixels) ----------
    const N = 2048 * 1000;
    const llToPx = (ll) => {
      const s = Math.sin(ll.lat * Math.PI / 180);
      return [((ll.lng + 180) / 360) * N, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N];
    };
    const pxToLl = (X, Y) => {
      const n = Math.PI - (2 * Math.PI * Y) / N;
      return { lng: (X / N) * 360 - 180, lat: (Math.atan(Math.sinh(n)) * 180) / Math.PI };
    };
    const screenOf = (X, Y) => map.project(pxToLl(X, Y)); // σε CSS px μέσα στον χάρτη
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

    // ---------- Ρυθμίσεις (αποθηκεύονται στο localStorage) ----------
    const saved = (() => { try { return JSON.parse(localStorage.getItem('wph') || '{}'); } catch { return {}; } })();
    const S = Object.assign({
      tab: 'checker', color: 9, parity: 'auto', onlyEmpty: false, A: null, B: null,
      tl: null, tplData: null, tplMeta: null, opacity: 0.5, preview: true, premium: false,
      perRound: '', delay: 25, collapsed: false,
    }, saved);
    const save = () => {
      try { localStorage.setItem('wph', JSON.stringify(S)); }
      catch { const d = S.tplData; S.tplData = null; try { localStorage.setItem('wph', JSON.stringify(S)); } catch {} S.tplData = d; }
    };

    // ---------- Tiles (τρέχουσα κατάσταση καμβά) ----------
    const tiles = new Map();
    async function tile(tx, ty) {
      const k = tx + ',' + ty;
      if (tiles.has(k)) return tiles.get(k);
      const p = (async () => {
        const r = await fetch(`https://backend.wplace.live/files/s0/tiles/${tx}/${ty}.png?t=${Date.now()}`);
        if (r.status === 404) return null; // κενό tile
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
      if (jobs.length > 25) throw new Error('Πολύ μεγάλη περιοχή (' + jobs.length + ' tiles)');
      await Promise.all(jobs);
    }
    // επιστρέφει id χρώματος, 0 για κενό, -1 για άγνωστο
    async function colorAt(X, Y) {
      const d = await tile(Math.floor(X / 1000), Math.floor(Y / 1000));
      if (!d) return 0;
      const i = ((Y % 1000) * 1000 + (X % 1000)) * 4;
      if (d[i + 3] < 128) return 0;
      const c = BY_RGB.get(d[i] + ',' + d[i + 1] + ',' + d[i + 2]);
      return c ? c.id : -1;
    }

    // ---------- Template ----------
    let tpl = null; // {w,h,idx:Int16Array (id χρώματος ανά κελί ΧΑΡΤΗ, -1 = διαφανές), img, exact}
    // <CORE> Ίδια ανάγνωση με το wplace.live. Το .wplace έχει την ΑΡΧΙΚΗ εικόνα, όχι τα τελικά pixels:
    // σμίκρυνση στα κελιά των bounds (floor(i*src/dst)), alpha < 16 = διαφανές, χρώμα με το colorMetric, προαιρετικό dithering.
    const toLab = (r, g, b) => {
      const l = (v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; };
      const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
      r = l(r); g = l(g); b = l(b);
      const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
      const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    };
    const METRICS = {
      compuphase(p, q) {
        const m = (p[0] + q[0]) / 2, r = p[0] - q[0], g = p[1] - q[1], b = p[2] - q[2];
        return (2 + m / 256) * r * r + 4 * g * g + (2 + (255 - m) / 256) * b * b;
      },
      lab(p, q) { // CIE94
        const l = p[0] - q[0], a = p[1] - q[1], b = p[2] - q[2], c = Math.sqrt(p[1] * p[1] + p[2] * p[2]);
        const dc = c - Math.sqrt(q[1] * q[1] + q[2] * q[2]), dh = Math.max(0, a * a + b * b - dc * dc);
        return l * l + (dc / (1 + 0.045 * c)) ** 2 + dh / (1 + 0.015 * c) ** 2;
      },
      ciede2000(p, q) {
        const PI2 = 2 * Math.PI, rad = Math.PI / 180, K = 25 ** 7;
        const ang = (b, a) => { const h = Math.atan2(b, a); return h < 0 ? h + PI2 : h; };
        const m7 = ((Math.hypot(p[1], p[2]) + Math.hypot(q[1], q[2])) / 2) ** 7, G = 0.5 * (1 - Math.sqrt(m7 / (m7 + K)));
        const a1 = (1 + G) * p[1], a2 = (1 + G) * q[1], c1 = Math.hypot(a1, p[2]), c2 = Math.hypot(a2, q[2]), prod = c1 * c2;
        const h1 = c1 ? ang(p[2], a1) : 0, h2 = c2 ? ang(q[2], a2) : 0;
        let dh = 0; if (prod) { dh = h2 - h1; if (dh > Math.PI) dh -= PI2; else if (dh < -Math.PI) dh += PI2; }
        const dH = prod ? 2 * Math.sqrt(prod) * Math.sin(dh / 2) : 0, L = (p[0] + q[0]) / 2, C = (c1 + c2) / 2;
        let H = h1 + h2; if (prod) H = Math.abs(h1 - h2) > Math.PI ? (H < PI2 ? (H + PI2) / 2 : (H - PI2) / 2) : H / 2;
        const T = 1 - 0.17 * Math.cos(H - 30 * rad) + 0.24 * Math.cos(2 * H) + 0.32 * Math.cos(3 * H + 6 * rad) - 0.2 * Math.cos(4 * H - 63 * rad);
        const th = 30 * rad * Math.exp(-(((H - 275 * rad) / (25 * rad)) ** 2)), C7 = C ** 7;
        const R = -Math.sin(2 * th) * 2 * Math.sqrt(C7 / (C7 + K)), L5 = (L - 50) ** 2;
        const x = (q[0] - p[0]) / (1 + 0.015 * L5 / Math.sqrt(20 + L5)), y = (c2 - c1) / (1 + 0.045 * C), z = dH / (1 + 0.015 * C * T);
        return Math.max(0, x * x + y * y + z * z + R * y * z);
      },
    };
    // src: {data,width,height} RGBA → Int16Array id χρώματος ανά κελί
    function quantize(src, w, h, opt) {
      const metric = METRICS[opt.metric] ? opt.metric : 'lab', dist = METRICS[metric];
      const conv = metric === 'compuphase' ? (r, g, b) => [r, g, b] : toLab;
      const pal = PALETTE.filter(c => opt.ids.includes(c.id)).map(c => ({ id: c.id, rgb: c.rgb, v: conv(...c.rgb) }));
      const cache = new Map(), idx = new Int16Array(w * h).fill(-1), S0 = src.data, sw = src.width, sh = src.height;
      const pick = (r, g, b) => {
        const k = (r << 16) | (g << 8) | b; let best = cache.get(k);
        if (best) return best;
        const p = conv(r, g, b); let bd = Infinity;
        for (const c of pal) { const d = dist(p, c.v); if (d < bd) { bd = d; best = c; } }
        cache.set(k, best); return best;
      };
      const clamp = (v) => Math.min(255, Math.max(0, Math.round(v)));
      let cur = new Float32Array(w * 3), nxt = new Float32Array(w * 3);
      for (let y = 0; y < h; y++) {
        const sy = Math.min(Math.floor(y * sh / h), sh - 1);
        const t = cur; cur = nxt; nxt = t; nxt.fill(0);
        for (let x = 0; x < w; x++) {
          const i = (sy * sw + Math.min(Math.floor(x * sw / w), sw - 1)) * 4;
          if (S0[i + 3] < 16) continue;
          if (!opt.dither) { idx[y * w + x] = pick(S0[i], S0[i + 1], S0[i + 2]).id; continue; }
          const j = x * 3, p = [clamp(S0[i] + cur[j]), clamp(S0[i + 1] + cur[j + 1]), clamp(S0[i + 2] + cur[j + 2])];
          const c = pick(...p); idx[y * w + x] = c.id;
          for (let k = 0; k < 3; k++) {
            const e = p[k] - c.rgb[k];
            if (x + 1 < w) { cur[j + 3 + k] += 7 / 16 * e; nxt[j + 3 + k] += 1 / 16 * e; }
            if (x > 0) nxt[j - 3 + k] += 3 / 16 * e;
            nxt[j + k] += 5 / 16 * e;
          }
        }
      }
      return idx;
    }
    // Ωμά RGBA από PNG 8-bit (ο canvas αλλοιώνει τα ημιδιαφανή pixels). null αν η μορφή δεν υποστηρίζεται.
    async function decodePNG(u8) {
      const sig = [137, 80, 78, 71, 13, 10, 26, 10];
      if (typeof DecompressionStream !== 'function' || sig.some((v, i) => u8[i] !== v)) return null;
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), idat = [];
      let w = 0, h = 0, type = 0, plte = null, trns = null;
      for (let p = 8; p + 8 <= u8.length;) {
        const len = dv.getUint32(p), name = String.fromCharCode(...u8.subarray(p + 4, p + 8)), d = u8.subarray(p + 8, p + 8 + len);
        if (name === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); type = d[9]; if (d[8] !== 8 || d[12] !== 0) return null; }
        else if (name === 'PLTE') plte = d; else if (name === 'tRNS') trns = d; else if (name === 'IDAT') idat.push(d); else if (name === 'IEND') break;
        p += 12 + len;
      }
      const n = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
      if (!n || (trns && type !== 3)) return null;
      const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
      const st = w * n, px = new Uint8Array(st * h), out = new Uint8ClampedArray(w * h * 4);
      if (raw.length < (st + 1) * h) return null;
      for (let y = 0; y < h; y++) {
        const f = raw[y * (st + 1)], o = y * st;
        for (let x = 0; x < st; x++) {
          const a = x >= n ? px[o + x - n] : 0, b = y ? px[o + x - st] : 0, c = y && x >= n ? px[o + x - st - n] : 0;
          let v = 0;
          if (f === 1) v = a; else if (f === 2) v = b; else if (f === 3) v = (a + b) >> 1;
          else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
          px[o + x] = raw[y * (st + 1) + 1 + x] + v;
        }
      }
      for (let i = 0, q = 0; i < w * h; i++, q += n) {
        const c = px[q];
        out.set(type === 3 ? [plte[c * 3], plte[c * 3 + 1], plte[c * 3 + 2], trns && c < trns.length ? trns[c] : 255]
          : type < 3 ? (type === 2 ? [c, px[q + 1], px[q + 2], 255] : [c, c, c, 255])
          : type === 4 ? [c, c, c, px[q + 1]] : [c, px[q + 1], px[q + 2], px[q + 3]], i * 4);
      }
      return { data: out, width: w, height: h };
    }
    // Θέση, μέγεθος σε κελιά και ρυθμίσεις χρώματος από το JSON του .wplace
    function readMeta(d) {
      const b = d.bounds;
      if (d.canvas) throw new Error('Template για headquarters, όχι για τον χάρτη.');
      if (!b || ![b.north, b.south, b.west, b.east].every(Number.isFinite)) throw new Error('Το αρχείο δεν έχει θέση (bounds).');
      const p = llToPx({ lat: b.north, lng: b.west }).map(Math.round), q = llToPx({ lat: b.south, lng: b.east }).map(Math.round);
      const free = PALETTE.filter(c => !c.premium).map(c => c.id), t = d.templateColorIdxs;
      const mode = d.colorPaletteMode || 'all';
      return { x: p[0], y: p[1], w: q[0] - p[0], h: q[1] - p[1], metric: d.colorMetric || 'lab', dither: d.dithering === true,
        legacy: d.useLegacyColors === true, unlocked: mode === 'unlocked',
        ids: mode === 'free' ? free : mode === 'template' && t && t.length ? t : PALETTE.map(c => c.id) };
    }
    // </CORE>
    async function readImage(dataURL, legacy) {
      const u8 = Uint8Array.from(atob(dataURL.slice(dataURL.indexOf(',') + 1)), c => c.charCodeAt(0));
      if (!legacy) { const r = await decodePNG(u8).catch(() => null); if (r) return r; }
      const im = new Image();
      await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('Δεν διαβάστηκε η εικόνα')); im.src = dataURL; });
      const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
      const ctx = cv.getContext('2d'); ctx.drawImage(im, 0, 0);
      return ctx.getImageData(0, 0, cv.width, cv.height);
    }
    // meta: από readMeta() για .wplace, null για απλή εικόνα (1 pixel εικόνας = 1 κελί)
    async function buildTemplate(dataURL, meta) {
      const src = await readImage(dataURL, meta && meta.legacy);
      const w = meta ? meta.w : src.width, h = meta ? meta.h : src.height;
      if (!(w > 0 && h > 0)) throw new Error('Λάθος διαστάσεις template.');
      if (w * h > 4_000_000) throw new Error('Το template είναι πολύ μεγάλο (' + w + '×' + h + ')');
      const idx = quantize(src, w, h, meta || { metric: 'lab', dither: false, ids: PALETTE.filter(c => S.premium || !c.premium).map(c => c.id) });
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h);
      for (let i = 0; i < w * h; i++) if (idx[i] > 0) im.data.set([...BY_ID.get(idx[i]).rgb, 255], i * 4);
      ctx.putImageData(im, 0, 0);
      return { w, h, idx, img: cv, exact: !!meta };
    }

    // ---------- UI της σελίδας: χρώματα, charges, κουμπί Paint ----------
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
      const num = (s) => +s.replace(/[^\d]/g, '');
      const re = /(\d[\d,.\s]*?)\s*\/\s*(\d[\d,.]*)/;
      // ο τίτλος της σελίδας δείχνει «Wplace - 11 / 3606»· το κουμπί Paint δεν έχει πια τον αριθμό
      const tm = /wplace/i.test(document.title) && document.title.match(re);
      if (tm) return num(tm[1]);
      // παλιά διάταξη: ο αριθμός μέσα στο κουμπί Paint
      for (const b of document.querySelectorAll('button')) {
        const t = b.textContent || '';
        if (!/paint/i.test(t)) continue;
        const m = t.match(re);
        if (m) return num(m[1]);
      }
      return null;
    }

    // ---------- AutoHotkey v2 companion (Windows) ----------
    let inputMode = 'manual';
    let cancelTap = null;
    let ahk = null;
    let ahkSequence = 0;
    function waitForClick(target, accepts, timeout, failure, request = () => {}) {
      return new Promise((resolve, reject) => {
        const finish = (error, event) => {
          clearTimeout(timer);
          window.removeEventListener('click', receive, true);
          cancelTap = null;
          if (error) reject(error); else resolve(event);
        };
        const receive = (event) => {
          if (event.isTrusted && event.button === 0 && target.contains(event.target) && accepts(event)) {
            finish(null, event);
          }
        };
        const timer = setTimeout(() => finish(new Error(failure)), timeout);
        cancelTap = () => finish(new Error('Σταμάτησε η τοποθέτηση.'));
        window.addEventListener('click', receive, true);
        try {
          request();
        } catch (error) {
          finish(error);
        }
      });
    }

    async function askAHK(message, target, accepts, timeout, failure) {
      const suffix = ' [WPH-AHK ' + message + ']';
      try {
        return await waitForClick(target, accepts, timeout, failure, () => { document.title += suffix; });
      } finally {
        if (document.title.endsWith(suffix)) document.title = document.title.slice(0, -suffix.length);
      }
    }

    async function calibrateAHK() {
      if (running || cancelTap) return;
      ahk = null;
      const marker = document.createElement('div');
      marker.id = 'wph-ahk-anchor';
      marker.textContent = '+';
      marker.style.cssText = 'position:fixed;left:8px;top:8px;width:32px;height:32px;' +
        'display:grid;place-items:center;z-index:2147483647;background:#0050c8;color:white;font:24px monospace';
      document.body.append(marker);
      const token = crypto.randomUUID().replaceAll('-', '');
      const geometry = () => [screenX, screenY, outerWidth, outerHeight, devicePixelRatio].join(',');
      const view = geometry();
      log('Βάλε τον δείκτη στο κέντρο του μπλε + και πάτα F8.');
      try {
        const event = await askAHK(token + ' CAL', marker, () => document.hasFocus(), 20000,
          'Η σύνδεση AHK δεν επιβεβαιώθηκε.');
        if (view !== geometry()) throw new Error('Άλλαξε το παράθυρο. Πάτα ξανά Σύνδεση AHK.');
        ahk = { token, x: event.clientX, y: event.clientY, view, geometry };
        log('AHK συνδέθηκε. Το δοκιμαστικό κλικ έδωσε isTrusted=true.');
      } catch (e) {
        log('✖ ' + e.message);
      } finally {
        marker.remove();
      }
    }

    async function tap(x, y, tileX, tileY) {
      if (inputMode === 'ahk' && (!ahk || ahk.view !== ahk.geometry() || !document.hasFocus())) {
        throw new Error('Ενεργοποίησε το παράθυρο και πάτα Σύνδεση AHK.');
      }
      const c = canvasEl();
      const r = c.getBoundingClientRect();
      const cx = r.left + x, cy = r.top + y;
      if (document.elementFromPoint(cx, cy) !== c) throw new Error('Ο στόχος καλύπτεται από στοιχείο της σελίδας.');
      const hitsPixel = event => {
        const bounds = c.getBoundingClientRect();
        const [px, py] = llToPx(map.unproject([event.clientX - bounds.left, event.clientY - bounds.top]));
        return Math.floor(px) === tileX && Math.floor(py) === tileY;
      };
      const failure = 'Δεν καταγράφηκε κλικ isTrusted=true στον στόχο.';
      if (inputMode === 'ahk') {
        const dx = Math.round((cx - ahk.x) * devicePixelRatio);
        const dy = Math.round((cy - ahk.y) * devicePixelRatio);
        return askAHK(ahk.token + ' TAP ' + (++ahkSequence) + ' ' + dx + ' ' + dy,
          c, hitsPixel, 1500, failure);
      }
      if (inputMode === 'chrome') {
        return waitForClick(c, hitsPixel, 2000, failure + ' Ενεργοποίησε την επέκταση σε αυτή την καρτέλα.',
          () => window.postMessage({ source: 'wph-click-request', x: cx, y: cy }, location.origin));
      }

      const marker = document.createElement('div');
      marker.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' +
        'width:12px;height:12px;box-sizing:border-box;border:2px solid #f0f;' +
        'border-radius:50%;box-shadow:0 0 2px 1px white;transform:translate(-50%,-50%);' +
        'left:' + cx + 'px;top:' + cy + 'px';
      document.body.append(marker);
      try {
        return await waitForClick(c, hitsPixel, 30000, failure);
      } finally {
        marker.remove();
      }
    }
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    // pixels που έχουμε βάλει ως pending και δεν έχουν υποβληθεί ακόμα
    const pending = new Set();
    // Όταν ο χρήστης πατήσει Paint (POST στο /s0/pixel/), καθαρίζουμε pending και cache.
    const oFetch = window.fetch;
    window.fetch = function (res, init) {
      const url = typeof res === 'string' ? res : (res && res.url) || '';
      const method = (init && init.method) || (res && res.method) || 'GET';
      const p = oFetch.apply(this, arguments);
      if (/\/s0\/pixel\//.test(url) && method.toUpperCase() === 'POST') {
        p.then(r => {
          if (r.ok) { log('✔ Υποβλήθηκαν (' + pending.size + ' δικά μας).'); pending.clear(); tiles.clear(); }
          else log('✖ Η υποβολή απέτυχε (HTTP ' + r.status + ').');
        }).catch(() => {});
      }
      return p;
    };

    // ---------- Υπολογισμός λίστας εργασιών ----------
    async function todoChecker() {
      if (!S.A || !S.B) throw new Error('Όρισε σημεία Α και Β.');
      const x0 = Math.min(S.A[0], S.B[0]), x1 = Math.max(S.A[0], S.B[0]);
      const y0 = Math.min(S.A[1], S.B[1]), y1 = Math.max(S.A[1], S.B[1]);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 2_000_000) throw new Error('Πολύ μεγάλη περιοχή.');
      await loadTiles(x0, y0, x1, y1);
      const col = S.color;
      let par = S.parity === 'auto' ? null : +S.parity;
      if (par === null) { // ψήφος: σε ποια parity υπάρχει ήδη περισσότερο το χρώμα
        const v = [0, 0];
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (await colorAt(x, y) === col) v[(x + y) & 1]++;
        par = v[1] > v[0] ? 1 : 0;
        log(`Parity αυτόματα: ${par} (υπάρχοντα ${v[0]}/${v[1]})`);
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
    let premSkipped = 0;
    const premNote = () => (S.tab === 'template' && premSkipped ? `\n⚠ ${premSkipped} κελιά θέλουν premium χρώμα και παραλείπονται (τσέκαρε το ★).` : '');
    async function todoTemplate() {
      if (!tpl) throw new Error('Φόρτωσε εικόνα template.');
      if (!S.tl) throw new Error('Όρισε το πάνω-αριστερά σημείο.');
      const [X0, Y0] = S.tl;
      let skipped = 0;
      await loadTiles(X0, Y0, X0 + tpl.w - 1, Y0 + tpl.h - 1);
      const out = [];
      for (let y = 0; y < tpl.h; y++) for (let x = 0; x < tpl.w; x++) {
        const want = tpl.idx[y * tpl.w + x];
        if (want < 0) continue;
        // στα .wplace το χρώμα είναι δεδομένο: χωρίς premium το κελί παραλείπεται, δεν βάφεται με άλλο χρώμα
        if (tpl.exact && !S.premium && BY_ID.get(want).premium) { skipped++; continue; }
        if (await colorAt(X0 + x, Y0 + y) !== want) out.push([X0 + x, Y0 + y, want]);
      }
      if (skipped) console.log('[WPH] premium κελιά που παραλείφθηκαν:', skipped);
      premSkipped = skipped;
      return out;
    }

    let running = false, stopFlag = false;
    async function analyze() {
      if (!map) return log('Ο χάρτης δεν βρέθηκε ακόμα — μετακίνησε λίγο τον χάρτη.');
      try {
        tiles.clear();
        const t = S.tab === 'checker' ? await todoChecker() : await todoTemplate();
        const by = {};
        for (const [, , c] of t) by[c] = (by[c] || 0) + 1;
        log(`Απομένουν ${t.length}: ` + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6)
          .map(([c, n]) => `${BY_ID.get(+c).name} ${n}`).join(', ') + premNote());
      } catch (e) { log('✖ ' + e.message); }
    }
    async function run() {
      if (running) return;
      if (!map) return log('Ο χάρτης δεν βρέθηκε ακόμα — μετακίνησε λίγο τον χάρτη.');
      if (cancelTap) return;
      if (inputMode === 'ahk' && !ahk) { log('Πάτα Σύνδεση AHK για να ενεργοποιήσεις τα κλικ.'); return; }
      running = true; stopFlag = false;
      try {
        tiles.clear();
        let list = S.tab === 'checker' ? await todoChecker() : await todoTemplate();
        list = list.filter(([x, y]) => !pending.has(x + ',' + y));
        if (!list.length) { log('Τίποτα για τοποθέτηση. 🎉' + premNote()); return; }

        const c = canvasEl(), W = c.clientWidth, H = c.clientHeight;
        const a = screenOf(list[0][0], list[0][1]), b = screenOf(list[0][0] + 1, list[0][1]);
        if (b.x - a.x < 1.5) throw new Error('Ζούμαρε περισσότερο (το pixel είναι < 1.5px στην οθόνη).');

        const visible = [];
        let off = 0;
        for (const it of list) {
          const p = screenOf(it[0] + 0.5, it[1] + 0.5);
          if (p.x < 2 || p.y < 2 || p.x > W - 2 || p.y > H - 2) { off++; continue; }
          visible.push([it[0], it[1], it[2], p.x, p.y]);
        }
        if (!visible.length) throw new Error(`Όλα τα ${off} pixels είναι εκτός οθόνης — μετακίνησε τον χάρτη εκεί.`);

        let limit = parseInt(S.perRound, 10);
        if (!(limit > 0)) limit = charges();
        if (!(limit > 0)) throw new Error('Δεν διάβασα charges — γράψε αριθμό στο «Pixels/γύρο» ή άνοιξε το Paint.');

        // ομαδοποίηση ανά χρώμα (πιο πολυπληθές πρώτα), μέσα στο χρώμα ανά γραμμή
        const groups = new Map();
        for (const v of visible) { if (!groups.has(v[2])) groups.set(v[2], []); groups.get(v[2]).push(v); }
        const order = [...groups.entries()].sort((p, q) => q[1].length - p[1].length);

        let done = 0;
        const warns = [];
        for (const [cid, pts] of order) {
          if (done >= limit || stopFlag) break;
          const col = BY_ID.get(cid);
          const btn = colorButton(col);
          if (!btn) { warns.push(`Δεν βρήκα το χρώμα ${col.name} (είναι ανοιχτό το Paint;)`); continue; }
          if (btn.disabled) { warns.push(`Το ${col.name} είναι κλειδωμένο`); continue; }
          btn.click();
          await sleep(150);
          pts.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
          for (const [x, y] of pts) {
            if (done >= limit || stopFlag) break;
            // ο χάρτης ή η διάταξη μπορεί να μετακινήθηκε: ξαναϋπολόγισε θέση, παράλειψε ό,τι βγήκε εκτός οθόνης
            const p = screenOf(x + 0.5, y + 0.5);
            if (p.x < 2 || p.y < 2 || p.x > c.clientWidth - 2 || p.y > c.clientHeight - 2) { off++; continue; }
            if (inputMode === 'manual') log('Πάτα τον μοβ στόχο. Επιβεβαιώθηκαν ' + done + ' κλικ.');
            await tap(p.x, p.y, x, y);
            pending.add(x + ',' + y);
            done++;
            if (S.delay > 0 || inputMode === 'chrome') await sleep(Math.max(S.delay, inputMode === 'chrome' ? 16 : 0));
            else if (done % 50 === 0) await sleep(0);
          }
        }
        log(`Επιβεβαιώθηκαν ${done} κλικ (isTrusted=true)` + (off ? `, ${off} εκτός οθόνης` : '') + (done ? '. Πάτα Paint για υποβολή.' : '.') +
          (warns.length ? '\n⚠ ' + warns.join('\n⚠ ') : ''));
      } catch (e) { log('✖ ' + e.message); }
      finally { running = false; }
    }

    // ---------- Overlay (προεπισκόπηση template / περίγραμμα σκακιέρας) + σταυρόνημα ----------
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
        el('option', { value: 'auto' }, 'Parity: αυτόματα'), el('option', { value: '0' }, 'Parity 0 (x+y άρτιο)'), el('option', { value: '1' }, 'Parity 1 (x+y περιττό)'));
      parSel.value = S.parity;

      const aIn = el('input', { type: 'text', placeholder: 'tx,ty,px,py', value: S.A ? fmt(...S.A) : '' });
      const bIn = el('input', { type: 'text', placeholder: 'tx,ty,px,py', value: S.B ? fmt(...S.B) : '' });
      aIn.addEventListener('change', () => { S.A = parseCoord(aIn.value); save(); draw(); });
      bIn.addEventListener('change', () => { S.B = parseCoord(bIn.value); save(); draw(); });
      const pick = (key, input) => () => {
        if (!map) return log('Ο χάρτης δεν βρέθηκε ακόμα.');
        S[key] = centerPx(); input.value = fmt(...S[key]); save(); draw();
        log(`${key === 'tl' ? 'Πάνω-αριστερά' : 'Σημείο ' + (key === 'A' ? 'Α' : 'Β')} = ${input.value}`);
      };
      const onlyEmpty = el('input', { type: 'checkbox', onchange: () => { S.onlyEmpty = onlyEmpty.checked; save(); } });
      onlyEmpty.checked = S.onlyEmpty;

      const checker = el('div', {},
        el('div', { class: 'row' }, sw, colorSel),
        el('div', { class: 'row' }, parSel),
        el('div', { class: 'row' }, el('button', { onclick: pick('A', aIn) }, '⊕ Α'), aIn),
        el('div', { class: 'row' }, el('button', { onclick: pick('B', bIn) }, '⊕ Β'), bIn),
        el('label', { class: 'row' }, onlyEmpty, 'Μόνο σε κενά pixels'),
      );

      // Δέχεται εικόνα ή αρχείο .wplace (JSON με image.dataUrl και bounds), που κρατά και τη θέση.
      const file = el('input', { type: 'file', style: 'flex:1;min-width:0' });
      file.addEventListener('change', () => {
        const f = file.files[0]; if (!f) return;
        const isImg = /^image\//.test(f.type) && !/\.(wplace|json)$/i.test(f.name);
        const fr = new FileReader();
        fr.onload = async () => {
          try {
            let place = null;
            let data = fr.result, meta = null;
            if (!isImg) {
              const d = JSON.parse(fr.result);
              data = d && d.image && d.image.dataUrl;
              if (!data) throw new Error('Το αρχείο δεν έχει εικόνα (image.dataUrl).');
              meta = readMeta(d); place = [meta.x, meta.y];
              if (isFinite(d.opacity)) { S.opacity = +d.opacity; op.value = S.opacity; }
            }
            tpl = await buildTemplate(data, meta); S.tplData = data; S.tplMeta = meta;
            if (place) { S.tl = place; tlIn.value = fmt(...place); }
            save(); draw();
            log(`Template ${tpl.w}×${tpl.h} φορτώθηκε` + (place ? ` στο ${fmt(...place)}.` : '.') +
              (meta && meta.unlocked ? '\n⚠ Παλέτα «ξεκλείδωτα»: τα χρώματα εξαρτώνται από τον λογαριασμό, εξήγαγε το template με «όλα».' : ''));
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
        if (S.tplData) { tpl = await buildTemplate(S.tplData, S.tplMeta); draw(); }
      } });
      prem.checked = S.premium;

      const template = el('div', {},
        el('div', { class: 'row' }, file),
        el('div', { class: 'row' }, el('button', { onclick: pick('tl', tlIn) }, '⊕ Π-Α'), tlIn),
        el('div', { class: 'row' }, el('button', { onclick: nudge(-1, 0) }, '←'), el('button', { onclick: nudge(1, 0) }, '→'),
          el('button', { onclick: nudge(0, -1) }, '↑'), el('button', { onclick: nudge(0, 1) }, '↓'), el('span', {}, 'μετακίνηση')),
        el('div', { class: 'row' }, el('span', {}, 'Διαφάνεια'), op),
        el('label', { class: 'row' }, prem, 'Χρήση premium χρωμάτων (★)'),
      );

      const tabC = el('button', { onclick: () => setTab('checker') }, 'Σκακιέρα');
      const tabT = el('button', { onclick: () => setTab('template') }, 'Template');
      function setTab(t) {
        S.tab = t; save();
        tabC.classList.toggle('on', t === 'checker'); tabT.classList.toggle('on', t === 'template');
        checker.style.display = t === 'checker' ? '' : 'none'; template.style.display = t === 'template' ? '' : 'none';
        draw();
      }

      const per = el('input', { type: 'number', min: 1, placeholder: 'αυτόματα', value: S.perRound });
      per.addEventListener('change', () => { S.perRound = per.value; save(); });
      const dl = el('input', { type: 'number', min: 0, value: S.delay });
      dl.addEventListener('change', () => { S.delay = Math.max(0, +dl.value || 0); save(); });
      const prev = el('input', { type: 'checkbox', onchange: () => { S.preview = prev.checked; save(); draw(); } });
      prev.checked = S.preview;

      const mode = el('select', { 'aria-label': 'Τρόπος κλικ' },
        el('option', { value: 'manual' }, 'Χειροκίνητα'),
        el('option', { value: 'chrome' }, 'Chrome / Edge'),
        el('option', { value: 'ahk' }, 'AutoHotkey (Windows)'));
      const connectAHK = el('button', { onclick: calibrateAHK }, 'Σύνδεση AHK');
      connectAHK.hidden = true;
      mode.onchange = () => {
        if (running || cancelTap) { mode.value = inputMode; return; }
        inputMode = mode.value;
        connectAHK.hidden = inputMode !== 'ahk';
      };

      logEl = el('div', { class: 'log' }, 'Περιμένω τον χάρτη…');
      const body = el('div', { class: 'bd' },
        el('div', { class: 'tabs' }, tabC, tabT),
        checker, template,
        el('div', { class: 'row' }, el('span', {}, 'Pixels/γύρο'), per),
        el('div', { class: 'row' }, el('span', {}, 'Καθυστέρηση ms'), dl),
        el('label', { class: 'row' }, prev, 'Προεπισκόπηση στον χάρτη'),
        el('div', { class: 'row' },
          mode, connectAHK,
          el('button', { class: 'go on', onclick: run }, '▶ Τοποθέτηση'),
          el('button', { onclick: () => { stopFlag = true; cancelTap?.(); log('Στοπ.'); } }, '■'),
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
      // template αποθηκευμένο από παλιά έκδοση: δεν ξέρουμε κλίμακα/χρώματα, θέλει ξανά το αρχείο
      if (S.tplData && !('tplMeta' in saved)) { S.tplData = null; save(); setTimeout(() => log('Ξαναδιάλεξε το αρχείο .wplace (άλλαξε η ανάγνωση χρωμάτων).'), 5000); }
      if (S.tplData) buildTemplate(S.tplData, S.tplMeta).then(t => { tpl = t; draw(); }).catch(() => {});
      setInterval(placeCross, 500);
    }

    function onMapFound() {
      log('Χάρτης OK. Ζούμαρε στην περιοχή, άνοιξε το Paint και πάτα ▶.');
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
      try { buildPanel(); } catch (e) { alert('WPH σφάλμα στο πάνελ: ' + (e && e.message || e)); return; }
      if (map) return onMapFound();
      // ο χάρτης στέλνει events μόνο όταν κινείται: ένα ελάχιστο wheel για να τον «ξυπνήσουμε»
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

  // Εισαγωγή στη σελίδα (το CSP του wplace επιτρέπει inline scripts)
  window.addEventListener('error', (ev) => { if (!window.__wphPanel && !window.__wphErr) (window.__wphErr = 1, alert('WPH σφάλμα: ' + ev.message + ' (γραμμή ' + ev.lineno + ')')); });
  try {
    const s = document.createElement('script');
    s.textContent = '(' + main.toString() + ')();';
    (document.head || document.documentElement).appendChild(s);
    s.remove();
  } catch (e) { alert('WPH: δεν μπήκε στη σελίδα: ' + e.message); }
  // αν το inline script δεν έτρεξε (π.χ. μπλοκαρίστηκε), τρέξε το απευθείας
  setTimeout(() => { if (!window.__wph) { try { main(); } catch (e) { alert('WPH σφάλμα: ' + e.message); } } }, 0);
  setTimeout(() => { if (!document.getElementById('wph')) alert('WPH: το script έτρεξε αλλά δεν εμφανίστηκε πάνελ (__wph=' + !!window.__wph + ')'); else window.__wphPanel = 1; }, 8000);
})();
