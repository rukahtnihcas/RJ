/* Interior Studio — styles, procedural materials and parametric furniture.
   Every item is built from primitives at real-world size (metres), origin at floor centre,
   front facing +Z, back against -Z. */
(function () {
  const T = THREE;

  // ---------- Style palettes ----------
  const STYLES = {
    modern:     { label: 'Modern',               wall: '#ece8e1', floor: 'oak',        wood: '#8a6a4f', fabric: '#5d6168', accent: '#c9a24a', metal: '#202020', soft: '#d9d3c9', lightK: 3500, panel: '#6d5039', bath: 'tile_grey' },
    scandi:     { label: 'Scandinavian',         wall: '#f4f2ee', floor: 'ash',        wood: '#cfae84', fabric: '#d8d3ca', accent: '#7c9a8b', metal: '#2b2b2b', soft: '#efeae2', lightK: 3200, panel: '#cfae84', bath: 'tile_white' },
    japandi:    { label: 'Japandi',              wall: '#e6dfd2', floor: 'oak',        wood: '#a4805e', fabric: '#cec4b3', accent: '#3d3a35', metal: '#3a3631', soft: '#e3dccd', lightK: 2900, panel: '#8b6b4d', bath: 'tile_grey' },
    industrial: { label: 'Industrial',           wall: '#a3a19c', floor: 'concrete',   wood: '#5a3d2b', fabric: '#6b4632', accent: '#b5651d', metal: '#1c1c1c', soft: '#8d8781', lightK: 2700, panel: '#5a3d2b', bath: 'concrete' },
    midcentury: { label: 'Mid-century',          wall: '#efe7d8', floor: 'walnut',     wood: '#6b4226', fabric: '#cf8a35', accent: '#2f6f6a', metal: '#b08d57', soft: '#e7dcc6', lightK: 2900, panel: '#6b4226', bath: 'tile_white' },
    luxe:       { label: 'Modern luxe',          wall: '#eee7dc', floor: 'marble',     wood: '#3b2a20', fabric: '#2d4a3e', accent: '#c9a64b', metal: '#c9a64b', soft: '#e9e1d3', lightK: 3000, panel: '#3b2a20', bath: 'marble' },
    indian:     { label: 'Indian contemporary',  wall: '#f0e4cf', floor: 'marble',     wood: '#6e3b1f', fabric: '#9c2f2f', accent: '#d4a017', metal: '#b8892f', soft: '#ead9bb', lightK: 3000, panel: '#6e3b1f', bath: 'tile_grey' },
    boho:       { label: 'Boho',                 wall: '#efe2d0', floor: 'terracotta', wood: '#9a6b43', fabric: '#c97b4a', accent: '#5f7a4b', metal: '#8a6a3d', soft: '#e8d6bd', lightK: 2700, panel: '#9a6b43', bath: 'terracotta' },
    coastal:    { label: 'Coastal',              wall: '#f6f6f2', floor: 'ash',        wood: '#d8c3a5', fabric: '#9fb7c7', accent: '#2f5d7c', metal: '#c0c0c0', soft: '#eef1f2', lightK: 4000, panel: '#d8c3a5', bath: 'tile_white' },
    minimal:    { label: 'Minimal',              wall: '#f5f5f3', floor: 'concrete',   wood: '#bfa88a', fabric: '#e4e1dc', accent: '#111111', metal: '#151515', soft: '#f0efec', lightK: 3800, panel: '#e4e1dc', bath: 'tile_white' },
  };

  const FLOORS = {
    oak: 'Oak planks', walnut: 'Walnut planks', ash: 'Light ash planks', teak: 'Teak planks', herringbone: 'Herringbone oak',
    marble: 'White marble', granite: 'Dark granite', tile_grey: 'Grey tile', tile_white: 'White tile', terracotta: 'Terracotta tile',
    concrete: 'Polished concrete', carpet: 'Carpet', vinyl: 'Vinyl',
  };

  // ---------- Procedural textures ----------
  const texCache = {};
  function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function floorTexture(kind) {
    if (texCache[kind]) return texCache[kind];
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); const r = rnd(kind.length * 977 + 13);
    let size = 2; // metres covered by the texture
    const planks = (base, dark, n) => {
      g.fillStyle = base; g.fillRect(0, 0, 512, 512); const h = 512 / n;
      for (let i = 0; i < n; i++) {
        const off = r() * 512;
        for (let k = -1; k < 2; k++) {
          const x0 = off + k * 340;
          g.fillStyle = `rgba(${dark},${0.05 + r() * 0.12})`; g.fillRect(x0, i * h, 340, h);
          for (let l = 0; l < 7; l++) { g.strokeStyle = `rgba(${dark},${0.08 + r() * 0.12})`; g.lineWidth = 1 + r() * 1.5; g.beginPath(); const y = i * h + r() * h; g.moveTo(x0, y); g.bezierCurveTo(x0 + 110, y + (r() - .5) * 6, x0 + 220, y + (r() - .5) * 6, x0 + 340, y); g.stroke(); }
          g.fillStyle = `rgba(${dark},.35)`; g.fillRect(x0, i * h, 2, h);
        }
        g.fillStyle = `rgba(${dark},.35)`; g.fillRect(0, i * h, 512, 2);
      }
    };
    const tiles = (base, line, n, noise) => {
      g.fillStyle = base; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4000 * noise; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(r() * 512, r() * 512, 2, 2); }
      const s = 512 / n; g.strokeStyle = line; g.lineWidth = 3;
      for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke(); }
    };
    switch (kind) {
      case 'oak': planks('#b88a5c', '90,55,25', 8); break;
      case 'walnut': planks('#6e4a30', '40,22,10', 8); break;
      case 'ash': planks('#d9c09c', '140,105,65', 8); break;
      case 'teak': planks('#94612f', '70,38,10', 8); break;
      case 'vinyl': planks('#a88f74', '80,60,40', 6); break;
      case 'herringbone': {
        g.fillStyle = '#b4875a'; g.fillRect(0, 0, 512, 512); size = 1.2;
        for (let y = -64; y < 576; y += 32) for (let x = -128; x < 640; x += 64) {
          g.save(); g.translate(x + (y / 32 % 2) * 32, y); g.rotate(Math.PI / 4 * ((Math.floor(x / 64) % 2) ? 1 : -1));
          g.fillStyle = `rgba(80,45,15,${0.05 + r() * 0.2})`; g.fillRect(0, 0, 90, 22); g.strokeStyle = 'rgba(60,30,10,.4)'; g.strokeRect(0, 0, 90, 22); g.restore();
        } break;
      }
      case 'marble': case 'granite': {
        const light = kind === 'marble'; g.fillStyle = light ? '#efede9' : '#2d2c2b'; g.fillRect(0, 0, 512, 512); size = 1.2;
        for (let i = 0; i < 26; i++) { g.strokeStyle = light ? `rgba(120,115,110,${0.08 + r() * 0.25})` : `rgba(200,190,180,${0.05 + r() * 0.2})`; g.lineWidth = 0.5 + r() * 2.5; g.beginPath(); let x = r() * 512, y = r() * 512; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - .3) * 120; y += (r() - .5) * 120; g.lineTo(x, y); } g.stroke(); }
        if (!light) for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.15})`; g.fillRect(r() * 512, r() * 512, 1.5, 1.5); }
        g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.strokeRect(0, 0, 512, 512); break;
      }
      case 'tile_grey': tiles('#b9b7b2', 'rgba(70,70,70,.5)', 4, 1); size = 2.4; break;
      case 'tile_white': tiles('#efefec', 'rgba(150,150,150,.55)', 8, .4); size = 2.4; break;
      case 'terracotta': tiles('#b86a45', 'rgba(230,210,190,.8)', 6, 2); size = 1.8; break;
      case 'concrete': { g.fillStyle = '#9c9a95'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 30000; i++) { const v = r(); g.fillStyle = `rgba(${v > .5 ? '255,255,255' : '0,0,0'},${r() * 0.06})`; g.fillRect(r() * 512, r() * 512, 3, 3); } size = 3; break; }
      case 'carpet': { g.fillStyle = '#8f8678'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 40000; i++) { g.fillStyle = `rgba(${r() > .5 ? '255,255,255' : '0,0,0'},${r() * 0.08})`; g.fillRect(r() * 512, r() * 512, 1, 2); } size = 1; break; }
      default: g.fillStyle = '#999'; g.fillRect(0, 0, 512, 512);
    }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.encoding = T.sRGBEncoding; t.anisotropy = 8; t.userData = { size };
    return (texCache[kind] = t);
  }
  function fabricTexture() {
    if (texCache.fabric) return texCache.fabric;
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = rnd(7);
    g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`; g.fillRect(i, 0, 1, 128); g.fillRect(0, i, 128, 1); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(6, 6); return (texCache.fabric = t);
  }
  function rugTexture(a, b) {
    const key = 'rug' + a + b; if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
    g.fillStyle = a; g.fillRect(0, 0, 256, 256); g.strokeStyle = b; g.lineWidth = 6; g.strokeRect(14, 14, 228, 228); g.lineWidth = 2; g.strokeRect(26, 26, 204, 204);
    g.globalAlpha = .35; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(128, 128, 20 + i * 12, 0, 7); g.stroke(); } g.globalAlpha = 1;
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return (texCache[key] = t);
  }
  function artTexture(seed, accent) {
    const key = 'art' + seed + accent; if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = 256; c.height = 180; const g = c.getContext('2d'); const r = rnd(seed * 31 + 5);
    g.fillStyle = '#f3efe7'; g.fillRect(0, 0, 256, 180);
    const cols = [accent, '#2d2a26', '#c8b79e', '#8a9a8b', '#b5654a'];
    for (let i = 0; i < 5; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = .85; g.beginPath(); g.arc(40 + r() * 180, 30 + r() * 120, 15 + r() * 45, 0, 7); g.fill(); }
    g.globalAlpha = 1; const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return (texCache[key] = t);
  }

  // ---------- Materials ----------
  const matCache = {};
  function M(color, o = {}) {
    const key = color + JSON.stringify(o); if (matCache[key]) return matCache[key];
    const m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: o.r ?? 0.7, metalness: o.m ?? 0 });
    if (o.e) { m.emissive = new T.Color(o.e); m.emissiveIntensity = o.ei ?? 1; }
    if (o.op !== undefined) { m.transparent = true; m.opacity = o.op; m.depthWrite = false; }
    if (o.fab) { m.map = fabricTexture(); }
    if (o.map) m.map = o.map;
    if (o.ds) m.side = T.DoubleSide;
    return (matCache[key] = m);
  }

  // ---------- Geometry helpers ----------
  const geoCache = {};
  function rbox(w, h, d, rad) {
    const key = [w, h, d, rad].map(v => v.toFixed(3)).join(); if (geoCache[key]) return geoCache[key];
    rad = Math.min(rad, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    if (rad <= 0.004) return (geoCache[key] = new T.BoxGeometry(w, h, d));
    const s = new T.Shape(), x = -w / 2 + rad, y = -h / 2 + rad, ww = w - 2 * rad, hh = h - 2 * rad, r2 = rad * 0.5;
    s.moveTo(x, y + r2); s.lineTo(x, y + hh - r2); s.quadraticCurveTo(x, y + hh, x + r2, y + hh); s.lineTo(x + ww - r2, y + hh); s.quadraticCurveTo(x + ww, y + hh, x + ww, y + hh - r2);
    s.lineTo(x + ww, y + r2); s.quadraticCurveTo(x + ww, y, x + ww - r2, y); s.lineTo(x + r2, y); s.quadraticCurveTo(x, y, x, y + r2);
    const g = new T.ExtrudeGeometry(s, { depth: d - 2 * rad, bevelEnabled: true, bevelThickness: rad, bevelSize: rad * 0.98, bevelSegments: 3, curveSegments: 4 });
    g.translate(0, 0, -(d - 2 * rad) / 2); g.computeVertexNormals();
    return (geoCache[key] = g);
  }
  function add(g, geo, m, x, y, z, ry) { const me = new T.Mesh(geo, m); me.position.set(x, y, z); if (ry) me.rotation.y = ry; me.castShadow = true; me.receiveShadow = true; g.add(me); return me; }
  const box = (g, w, h, d, m, x, y, z, rad = 0) => add(g, rad ? rbox(w, h, d, rad) : new T.BoxGeometry(w, h, d), m, x, y + h / 2, z);
  const cyl = (g, rt, rb, h, m, x, y, z, seg = 24) => add(g, new T.CylinderGeometry(rt, rb, h, seg), m, x, y + h / 2, z);
  const rod = (g, r, len, m, x, y, z) => { const me = add(g, new T.CylinderGeometry(r, r, len, 10), m, x, y, z); me.rotation.z = Math.PI / 2; return me; }
  const sph = (g, r, m, x, y, z) => add(g, new T.SphereGeometry(r, 20, 14), m, x, y, z);
  const legs4 = (g, w, d, h, t, m, inset = 0.04, round = false) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if (round) cyl(g, t / 2, t / 2 * 0.7, h, m, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 10);
      else box(g, t, h, t, m, sx * (w / 2 - inset), 0, sz * (d / 2 - inset));
    }
  };
  function lightMat(K) { return M('#ffffff', { e: kelvin(K), ei: 2.2, r: 0.3 }); }
  function kelvin(K) { // approximate colour temperature -> hex
    const t = K / 100; let r, g, b;
    r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332); g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755); b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
    const c = v => Math.max(0, Math.min(255, Math.round(v)));
    return '#' + [r, g, b].map(v => c(v).toString(16).padStart(2, '0')).join('');
  }

  // ---------- Catalog ----------
  // role: which palette colour an item takes by default. mount: floor | wall (y offset) | ceil (hangs from ceiling) | top (sits on counter)
  const C = {};
  function def(kind, label, cat, w, d, h, o, build) { C[kind] = Object.assign({ kind, label, cat, w, d, h, mount: 'floor', y: 0, role: 'fabric', wall: false }, o, { build }); }

  // Living
  def('sofa', '3-seat sofa', 'Living', 2.2, 0.95, 0.85, { wall: true }, (g, s, c) => {
    const f = M(c.color, { fab: 1, r: .95 }), l = M(c.color2 || c.P.wood, { r: .5 });
    const { w, d, h } = s; legs4(g, w - .1, d - .1, .1, .05, l, .05, true);
    box(g, w, .28, d, f, 0, .1, 0, .05); box(g, w, h - .38, .22, f, 0, .38, -d / 2 + .11, .06);
    box(g, .2, .24, d, f, -w / 2 + .1, .38, 0, .06); box(g, .2, .24, d, f, w / 2 - .1, .38, 0, .06);
    const n = w > 1.8 ? 3 : 2, cw = (w - .4) / n; for (let i = 0; i < n; i++) box(g, cw - .02, .14, d - .3, f, -w / 2 + .2 + cw * (i + .5), .38, .06, .05);
    box(g, .45, .4, .14, M(c.P.accent, { fab: 1, r: .9 }), -w / 2 + .45, .5, -d / 2 + .3, .05).rotation.x = -.2;
  });
  def('sofa_l', 'L-shaped sectional', 'Living', 2.7, 1.7, 0.85, { wall: true }, (g, s, c) => {
    const f = M(c.color, { fab: 1, r: .95 }); const { w, d, h } = s;
    box(g, w, .38, .95, f, 0, .02, -d / 2 + .475, .05); box(g, .95, .38, d - .95, f, w / 2 - .475, .02, .475, .05);
    box(g, w, h - .38, .22, f, 0, .38, -d / 2 + .11, .06); box(g, .2, .24, .95, f, -w / 2 + .1, .38, -d / 2 + .475, .06);
    box(g, .22, h - .38, d, f, w / 2 - .11, .38, 0, .06);
    box(g, .45, .4, .14, M(c.P.accent, { fab: 1 }), -w / 2 + .5, .5, -d / 2 + .3, .05);
  });
  def('armchair', 'Armchair', 'Living', 0.85, 0.85, 0.85, { role: 'accentFabric' }, (g, s, c) => {
    const f = M(c.color, { fab: 1, r: .95 }), l = M(c.P.wood, { r: .5 }); const { w, d, h } = s;
    legs4(g, w - .1, d - .1, .14, .04, l, .05, true); box(g, w, .24, d, f, 0, .14, 0, .05);
    box(g, w, h - .38, .18, f, 0, .38, -d / 2 + .09, .06); box(g, .14, .22, d, f, -w / 2 + .07, .38, 0, .05); box(g, .14, .22, d, f, w / 2 - .07, .38, 0, .05);
  });
  def('ottoman', 'Ottoman / pouf', 'Living', 0.55, 0.55, 0.42, { role: 'accentFabric' }, (g, s, c) => { cyl(g, s.w / 2, s.w / 2, s.h, M(c.color, { fab: 1, r: .95 }), 0, 0, 0); });
  def('coffee_table', 'Coffee table', 'Living', 1.1, 0.6, 0.4, { role: 'wood' }, (g, s, c) => {
    const m = M(c.color, { r: .45 }); const { w, d, h } = s; box(g, w, .04, d, m, 0, h - .04, 0, .015); box(g, w - .08, .02, d - .08, m, 0, .1, 0); legs4(g, w, d, h - .04, .04, M(c.P.metal, { m: .6, r: .4 }), .05);
  });
  def('side_table', 'Side table', 'Living', 0.5, 0.5, 0.55, { role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); cyl(g, s.w / 2, s.w / 2, .03, m, 0, s.h - .03, 0); cyl(g, .025, .025, s.h - .03, M(c.P.metal, { m: .6, r: .4 }), 0, 0, 0, 10); cyl(g, .16, .16, .02, M(c.P.metal, { m: .6 }), 0, 0, 0); });
  def('tv_unit', 'TV unit + TV', 'Living', 1.8, 0.42, 0.5, { wall: true, role: 'wood' }, (g, s, c) => {
    const m = M(c.color, { r: .5 }); const { w, d, h } = s; box(g, w, h - .1, d, m, 0, .1, 0, .01); legs4(g, w - .1, d - .1, .1, .03, M(c.P.metal, { m: .6 }));
    for (let i = -1; i <= 1; i++) box(g, w / 3 - .02, h - .16, .005, M(c.P.soft, { r: .6 }), i * w / 3, .13, d / 2 + .001);
    const tw = Math.min(1.65, w * .85); box(g, tw, tw * .58, .04, M('#0b0b0c', { r: .2, m: .3 }), 0, h + .22, -d / 2 + .1);
    box(g, tw - .02, tw * .58 - .02, .002, M('#121417', { r: .05, m: .1, e: '#0c1220', ei: .4 }), 0, h + .23, -d / 2 + .121);
  });
  def('tv_wall', 'Wall-mounted TV', 'Appliances', 1.45, 0.06, 0.84, { wall: true, mount: 'wall', y: 0.95, role: 'metal' }, (g, s) => { box(g, s.w, s.h, s.d, M('#0b0b0c', { r: .2, m: .3 }), 0, 0, 0); box(g, s.w - .02, s.h - .02, .002, M('#121417', { r: .05, e: '#0c1220', ei: .4 }), 0, .01, s.d / 2 + .001); });
  def('accent_panel', 'Fluted wall panel', 'Finishes', 2.4, 0.04, 2.6, { wall: true, role: 'panel' }, (g, s, c) => {
    const m = M(c.color, { r: .55 }); const n = Math.max(4, Math.round(s.w / .06)); const sw = s.w / n;
    box(g, s.w, s.h, .015, m, 0, 0, -s.d / 2 + .0075); for (let i = 0; i < n; i++) box(g, sw * .7, s.h, s.d - .015, m, -s.w / 2 + sw * (i + .5), 0, .0075, sw * .3);
  });
  def('bookshelf', 'Bookshelf', 'Living', 1.0, 0.35, 2.0, { wall: true, role: 'wood' }, (g, s, c) => {
    const m = M(c.color, { r: .55 }); const { w, d, h } = s; const r = rnd(Math.round(w * 100));
    box(g, .03, h, d, m, -w / 2 + .015, 0, 0); box(g, .03, h, d, m, w / 2 - .015, 0, 0); box(g, w, h, .02, m, 0, 0, -d / 2 + .01);
    for (let i = 0; i <= 5; i++) box(g, w, .025, d, m, 0, i * (h - .025) / 5, 0);
    const bc = ['#7d2e2e', '#2e4a6b', '#c7b28b', '#3f5a40', '#d9d4c7', '#222', c.P.accent];
    for (let i = 0; i < 5; i++) { let x = -w / 2 + .05; while (x < w / 2 - .12) { const bw = .025 + r() * .04, bh = .18 + r() * .12; if (r() > .2) box(g, bw, bh, d * .7, M(bc[Math.floor(r() * bc.length)], { r: .8 }), x + bw / 2, i * (h - .025) / 5 + .025, 0); x += bw + .003; if (r() > .93) x += .15; } }
  });
  def('rug', 'Area rug', 'Decor', 2.4, 1.7, 0.012, { role: 'soft' }, (g, s, c) => { box(g, s.w, s.h, s.d, M('#ffffff', { map: rugTexture(c.color, c.color2 || c.P.accent), r: 1 }), 0, 0, 0).castShadow = false; });
  def('plant', 'Potted plant', 'Decor', 0.5, 0.5, 1.2, { role: 'accent' }, (g, s, c) => {
    cyl(g, s.w * .32, s.w * .25, .32, M(c.color2 || '#d8d0c2', { r: .6 }), 0, 0, 0); const lm = M('#3f6b3a', { r: .8 }), lm2 = M('#5a8a4c', { r: .8 }); const r = rnd(5);
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, rr = .08 + r() * .12; const m = sph(g, .12 + r() * .1, i % 2 ? lm : lm2, Math.cos(a) * rr, .32 + (s.h - .4) * (.45 + r() * .5), Math.sin(a) * rr); m.scale.set(1, 1.4, .6); m.rotation.y = a; }
    cyl(g, .015, .015, s.h * .6, M('#5b4630'), 0, .3, 0, 6);
  });
  def('wall_art', 'Wall art', 'Decor', 1.0, 0.04, 0.7, { wall: true, mount: 'wall', y: 1.35, role: 'accent' }, (g, s, c) => {
    box(g, s.w, s.h, s.d, M(c.P.metal, { r: .4, m: .3 }), 0, 0, 0); box(g, s.w - .06, s.h - .06, .005, M('#ffffff', { map: artTexture(Math.round(s.w * 10), c.color), r: .8 }), 0, .03, s.d / 2);
  });
  def('mirror', 'Mirror', 'Decor', 0.7, 0.03, 1.0, { wall: true, mount: 'wall', y: 1.1, role: 'metal' }, (g, s, c) => { box(g, s.w, s.h, s.d, M(c.color, { m: .7, r: .3 }), 0, 0, 0, .01); box(g, s.w - .05, s.h - .05, .005, M('#dfe6ea', { m: 1, r: .02 }), 0, .025, s.d / 2); });
  def('curtains', 'Curtains', 'Decor', 2.0, 0.12, 2.6, { wall: true, role: 'soft' }, (g, s, c) => {
    const f = M(c.color, { fab: 1, r: 1, ds: 1 }); const n = Math.max(6, Math.round(s.w / .1));
    rod(g, .015, s.w + .2, M(c.P.metal, { m: .7, r: .3 }), 0, s.h - .05, 0);
    for (const side of [-1, 1]) for (let i = 0; i < n / 3; i++) { const x = side * (s.w / 2 + .05 - i * .1); cyl(g, .05, .06, s.h - .08, f, x, 0, (i % 2 ? .02 : -.02), 8); }
  });
  // Dining
  def('dining_table', 'Dining table', 'Dining', 1.8, 0.9, 0.75, { role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .4 }); box(g, s.w, .05, s.d, m, 0, s.h - .05, 0, .015); legs4(g, s.w, s.d, s.h - .05, .07, m, .1); });
  def('round_table', 'Round dining table', 'Dining', 1.2, 1.2, 0.75, { role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .4 }); cyl(g, s.w / 2, s.w / 2, .04, m, 0, s.h - .04, 0, 40); cyl(g, .07, .12, s.h - .04, m, 0, 0, 0); cyl(g, .3, .3, .03, m, 0, 0, 0); });
  def('dining_chair', 'Dining chair', 'Dining', 0.46, 0.5, 0.85, { role: 'wood' }, (g, s, c) => {
    const m = M(c.color, { r: .5 }), f = M(c.color2 || c.P.fabric, { fab: 1, r: .95 }); legs4(g, s.w - .04, s.d - .04, .45, .035, m, .02, true);
    box(g, s.w, .06, s.d, f, 0, .43, 0, .02); box(g, s.w, .4, .04, m, 0, .45, -s.d / 2 + .02, .015);
  });
  def('sideboard', 'Sideboard / console', 'Dining', 1.6, 0.45, 0.8, { wall: true, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); box(g, s.w, s.h - .12, s.d, m, 0, .12, 0, .01); legs4(g, s.w - .1, s.d - .1, .12, .03, M(c.P.metal, { m: .6 })); for (let i = 0; i < 3; i++) box(g, .012, s.h - .2, .005, M('#000', { op: .2 }), -s.w / 2 + s.w / 3 * (i + .5) + s.w / 6 - .02, .16, s.d / 2); box(g, .3, .25, .2, M(c.P.accent, { r: .3, m: .2 }), s.w * .25, s.h, 0, .05); });
  // Bedroom
  const bed = (g, s, c) => {
    const f = M(c.color, { fab: 1, r: .95 }), wd = M(c.color2 || c.P.wood, { r: .5 }), sheet = M('#f4f1ea', { fab: 1, r: 1 }), thr = M(c.P.accent, { fab: 1, r: 1 });
    box(g, s.w, .3, s.d - .08, wd, 0, .05, .04, .02); box(g, s.w + .06, s.h, .1, f, 0, 0, -s.d / 2 + .05, .04);
    box(g, s.w - .06, .24, s.d - .2, sheet, 0, .35, .06, .06); box(g, s.w - .02, .05, (s.d - .2) * .4, thr, 0, .56, s.d * .25, .02);
    const np = s.w > 1.3 ? 2 : 1; for (let i = 0; i < np; i++) box(g, s.w / np - .12, .16, .36, sheet, (np === 1 ? 0 : (i - .5) * s.w / 2), .58, -s.d / 2 + .35, .07);
  };
  def('bed_king', 'King bed', 'Bedroom', 1.95, 2.15, 1.1, { wall: true }, bed);
  def('bed_queen', 'Queen bed', 'Bedroom', 1.6, 2.1, 1.05, { wall: true }, bed);
  def('bed_single', 'Single bed', 'Bedroom', 1.0, 2.0, 0.95, { wall: true }, bed);
  def('nightstand', 'Nightstand', 'Bedroom', 0.5, 0.4, 0.55, { wall: true, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); box(g, s.w, s.h - .12, s.d, m, 0, .12, 0, .01); legs4(g, s.w - .06, s.d - .06, .12, .025, M(c.P.metal, { m: .6 })); box(g, s.w - .04, .005, .005, M('#000', { op: .3 }), 0, s.h - .2, s.d / 2); });
  def('wardrobe', 'Wardrobe', 'Bedroom', 1.8, 0.6, 2.2, { wall: true, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .5 }); box(g, s.w, s.h, s.d, m, 0, 0, 0, .005); const n = Math.max(2, Math.round(s.w / .55)); for (let i = 1; i < n; i++) box(g, .006, s.h - .04, .004, M('#000', { op: .35 }), -s.w / 2 + i * s.w / n, .02, s.d / 2 + .001); for (let i = 0; i < n; i++) box(g, .015, .35, .03, M(c.P.metal, { m: .8, r: .3 }), -s.w / 2 + (i + .5) * s.w / n + (i % 2 ? -1 : 1) * (s.w / n / 2 - .06), s.h / 2 - .2, s.d / 2 + .015); });
  def('dresser', 'Dresser', 'Bedroom', 1.2, 0.5, 0.8, { wall: true, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); box(g, s.w, s.h - .1, s.d, m, 0, .1, 0, .01); legs4(g, s.w - .1, s.d - .1, .1, .03, M(c.P.metal, { m: .6 })); for (let i = 1; i < 3; i++) box(g, s.w - .04, .005, .005, M('#000', { op: .35 }), 0, .1 + i * (s.h - .1) / 3, s.d / 2); });
  def('desk', 'Desk', 'Bedroom', 1.2, 0.6, 0.75, { wall: true, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); box(g, s.w, .035, s.d, m, 0, s.h - .035, 0, .01); legs4(g, s.w, s.d, s.h - .035, .035, M(c.P.metal, { m: .6 }), .03); box(g, .4, .15, s.d - .1, m, s.w / 2 - .22, s.h - .19, 0); box(g, .5, .32, .02, M('#111', { r: .2 }), -.1, s.h + .1, -s.d / 2 + .12); });
  def('office_chair', 'Office chair', 'Bedroom', 0.6, 0.6, 1.0, { role: 'fabric' }, (g, s, c) => { const f = M(c.color, { fab: 1, r: .9 }), mt = M('#222', { m: .5, r: .4 }); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; box(g, .03, .03, .28, mt, Math.sin(a) * .14, .03, Math.cos(a) * .14).rotation.y = a; } cyl(g, .025, .025, .4, mt, 0, .05, 0, 8); box(g, .5, .08, .48, f, 0, .45, 0, .03); box(g, .46, .5, .06, f, 0, .5, -.22, .03); });
  def('table_lamp', 'Table lamp', 'Lighting', 0.3, 0.3, 0.5, { mount: 'top', y: 0.55, role: 'soft', light: 'lamp' }, (g, s, c) => { cyl(g, .07, .09, .22, M(c.P.accent, { r: .3, m: .2 }), 0, 0, 0); cyl(g, .1, .15, .22, M(c.color, { op: .92, e: kelvin(c.K), ei: .6, r: 1 }), 0, .26, 0); });
  // Kitchen
  def('counter', 'Base cabinets + counter', 'Kitchen', 1.8, 0.6, 0.9, { wall: true, role: 'wood' }, (g, s, c) => {
    const m = M(c.color, { r: .45 }); const top = M(c.color2 || '#2a2a2a', { r: .25, m: .05 });
    box(g, s.w, .1, s.d - .05, M('#1a1a1a'), 0, 0, -.025); box(g, s.w, s.h - .14, s.d - .02, m, 0, .1, 0);
    box(g, s.w + .01, .04, s.d + .02, top, 0, s.h - .04, .01);
    const n = Math.max(1, Math.round(s.w / .6)); for (let i = 1; i < n; i++) box(g, .005, s.h - .2, .004, M('#000', { op: .35 }), -s.w / 2 + i * s.w / n, .12, s.d / 2);
    for (let i = 0; i < n; i++) box(g, Math.min(.3, s.w / n - .1), .015, .02, M(c.P.metal, { m: .8, r: .3 }), -s.w / 2 + (i + .5) * s.w / n, s.h - .16, s.d / 2 + .01);
  });
  def('wall_cabinet', 'Wall cabinets', 'Kitchen', 1.8, 0.35, 0.7, { wall: true, mount: 'wall', y: 1.45, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); box(g, s.w, s.h, s.d, m, 0, 0, 0); const n = Math.max(1, Math.round(s.w / .6)); for (let i = 1; i < n; i++) box(g, .005, s.h - .04, .004, M('#000', { op: .35 }), -s.w / 2 + i * s.w / n, .02, s.d / 2); box(g, s.w - .02, .02, .02, M('#fff', { e: kelvin(3000), ei: 1.5 }), 0, -.01, s.d / 2 - .05); });
  def('sink', 'Sink + faucet', 'Kitchen', 0.8, 0.5, 0.3, { mount: 'top', y: 0.9, role: 'metal' }, (g, s) => { const st = M('#c9ccd0', { m: .9, r: .25 }); box(g, s.w * .8, .01, s.d * .75, M('#8f9396', { m: .9, r: .3 }), 0, 0, .02); cyl(g, .015, .015, .28, st, 0, 0, -s.d / 2 + .06, 10); box(g, .02, .02, .18, st, 0, .27, -s.d / 2 + .15); });
  def('hob', 'Cooktop', 'Kitchen', 0.75, 0.52, 0.02, { mount: 'top', y: 0.9, role: 'metal' }, (g, s) => { box(g, s.w, .01, s.d, M('#0c0c0c', { r: .1, m: .2 }), 0, 0, 0); for (const [x, z] of [[-.18, -.12], [.18, -.12], [-.18, .12], [.18, .12]]) cyl(g, .08, .08, .003, M('#333', { r: .4 }), x, .01, z); });
  def('hood', 'Chimney hood', 'Kitchen', 0.9, 0.5, 0.9, { wall: true, mount: 'wall', y: 1.55, role: 'metal' }, (g, s) => { const st = M('#b9bcc0', { m: .85, r: .3 }); add(g, new T.CylinderGeometry(.2, s.w * .62, .3, 4, 1), st, 0, .15, 0, Math.PI / 4).scale.set(1, 1, s.d / s.w * 1.2); box(g, .28, s.h - .3, .25, st, 0, .3, -s.d / 2 + .13); });
  def('fridge', 'Refrigerator', 'Appliances', 0.8, 0.72, 1.85, { wall: true, role: 'metal' }, (g, s) => { const st = M('#c7c9cc', { m: .7, r: .3 }); box(g, s.w, s.h, s.d, st, 0, 0, 0, .02); box(g, .004, s.h - .1, .004, M('#333'), 0, .05, s.d / 2 + .001); for (const sx of [-1, 1]) box(g, .02, .5, .03, M('#555', { m: .8 }), sx * .05, s.h * .45, s.d / 2 + .02); });
  def('oven', 'Built-in oven', 'Appliances', 0.6, 0.55, 0.6, { mount: 'wall', wall: true, y: 0.12, role: 'metal' }, (g, s) => { box(g, s.w, s.h, s.d, M('#1d1d1f', { r: .2, m: .4 }), 0, 0, 0); box(g, s.w - .08, s.h - .2, .005, M('#050505', { r: .05 }), 0, .06, s.d / 2); });
  def('microwave', 'Microwave', 'Appliances', 0.5, 0.38, 0.3, { mount: 'top', y: 0.9, role: 'metal' }, (g, s) => { box(g, s.w, s.h, s.d, M('#2a2a2c', { r: .3, m: .4 }), 0, 0, 0, .01); box(g, s.w * .65, s.h * .75, .005, M('#050505', { r: .05 }), -s.w * .1, s.h * .12, s.d / 2); });
  def('dishwasher', 'Dishwasher', 'Appliances', 0.6, 0.6, 0.85, { wall: true, role: 'metal' }, (g, s) => { box(g, s.w, s.h, s.d, M('#c7c9cc', { m: .7, r: .3 }), 0, 0, 0); box(g, s.w - .1, .02, .02, M('#444', { m: .8 }), 0, s.h - .08, s.d / 2 + .01); });
  def('washing_machine', 'Washing machine', 'Appliances', 0.6, 0.6, 0.85, { wall: true, role: 'metal' }, (g, s) => { box(g, s.w, s.h, s.d, M('#f2f2f2', { r: .3 }), 0, 0, 0, .02); cyl(g, .19, .19, .03, M('#3a4048', { r: .1, m: .4 }), 0, 0, 0).position.set(0, .4, s.d / 2); g.children[g.children.length - 1].rotation.x = Math.PI / 2; });
  def('ac_split', 'Split AC', 'Appliances', 0.95, 0.24, 0.3, { wall: true, mount: 'wall', y: 2.2, role: 'metal' }, (g, s) => { box(g, s.w, s.h, s.d, M('#f4f4f4', { r: .35 }), 0, 0, 0, .04); box(g, s.w - .1, .02, .01, M('#cfcfcf'), 0, .05, s.d / 2); });
  def('water_heater', 'Water heater', 'Appliances', 0.4, 0.4, 0.6, { wall: true, mount: 'wall', y: 1.8, role: 'metal' }, (g, s) => { cyl(g, .19, .19, s.h, M('#f1f1f1', { r: .4 }), 0, 0, 0); });
  // Bath
  def('toilet', 'Toilet (WC)', 'Bath', 0.4, 0.7, 0.8, { wall: true, role: 'white' }, (g, s) => { const p = M('#f7f7f5', { r: .15 }); box(g, .38, .38, .18, p, 0, .4, -s.d / 2 + .09, .04); const b = cyl(g, .19, .14, .4, p, 0, 0, .08); b.scale.z = 1.3; box(g, .38, .03, .48, p, 0, .4, .06, .03); });
  def('vanity', 'Vanity + basin', 'Bath', 0.9, 0.5, 0.85, { wall: true, role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .45 }); box(g, s.w, s.h - .3, s.d, m, 0, .3, 0, .01); box(g, s.w, .03, s.d, M('#efede9', { r: .2 }), 0, s.h - .03, 0); const bs = cyl(g, .2, .16, .12, M('#fbfbf9', { r: .1 }), 0, s.h, .02); bs.scale.z = .8; cyl(g, .012, .012, .25, M('#c9ccd0', { m: .9, r: .2 }), 0, s.h, -s.d / 2 + .06, 8); });
  def('shower', 'Glass shower', 'Bath', 0.95, 0.95, 2.0, { role: 'metal' }, (g, s) => { const gl = M('#cfe3ea', { op: .2, r: .05, m: .1 }); box(g, s.w, .04, s.d, M('#e9e9e6', { r: .3 }), 0, 0, 0); box(g, s.w, s.h, .01, gl, 0, .04, s.d / 2); box(g, .01, s.h, s.d, gl, s.w / 2, .04, 0); cyl(g, .12, .12, .02, M('#c9ccd0', { m: .9, r: .2 }), -s.w / 2 + .25, s.h - .05, -s.d / 2 + .25); });
  def('bathtub', 'Bathtub', 'Bath', 1.7, 0.75, 0.56, { wall: true, role: 'white' }, (g, s) => { const p = M('#fafaf8', { r: .12 }); box(g, s.w, s.h, s.d, p, 0, 0, 0, .1); box(g, s.w - .14, .02, s.d - .14, M('#dfe9ee', { r: .05 }), 0, s.h - .08, 0, .01); });
  def('towel_rail', 'Towel rail', 'Bath', 0.6, 0.08, 0.05, { wall: true, mount: 'wall', y: 1.2, role: 'soft' }, (g, s, c) => { rod(g, .012, s.w, M('#c9ccd0', { m: .9, r: .2 }), 0, 0, 0); box(g, s.w * .7, .5, .03, M(c.color, { fab: 1, r: 1 }), 0, -.5, .02); });
  // Lighting
  def('ceiling_light', 'Flush ceiling light', 'Lighting', 0.45, 0.45, 0.08, { mount: 'ceil', role: 'white', light: 'ceiling' }, (g, s, c) => { cyl(g, s.w / 2, s.w / 2, s.h, M('#f2f2f0', { r: .4 }), 0, 0, 0, 32); cyl(g, s.w / 2 - .02, s.w / 2 - .02, .005, lightMat(c.K), 0, -.004, 0, 32); });
  def('pendant', 'Pendant light', 'Lighting', 0.45, 0.45, 0.7, { mount: 'ceil', role: 'accent', light: 'pendant' }, (g, s, c) => { cyl(g, .004, .004, s.h - .2, M('#111'), 0, .2, 0, 6); add(g, new T.SphereGeometry(s.w / 2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(c.color, { r: .35, m: .5, ds: 1 }), 0, .02, 0); sph(g, .05, lightMat(c.K), 0, .04, 0); });
  def('chandelier', 'Chandelier', 'Lighting', 0.8, 0.8, 0.8, { mount: 'ceil', role: 'metal', light: 'pendant' }, (g, s, c) => { const mt = M(c.color, { m: .8, r: .3 }); cyl(g, .006, .006, s.h * .5, mt, 0, s.h * .5, 0, 6); const ring = add(g, new T.TorusGeometry(s.w / 2 - .05, .012, 8, 40), mt, 0, s.h * .35, 0); ring.rotation.x = Math.PI / 2; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; sph(g, .045, lightMat(c.K), Math.cos(a) * (s.w / 2 - .05), s.h * .35 + .06, Math.sin(a) * (s.w / 2 - .05)); } });
  def('floor_lamp', 'Floor lamp', 'Lighting', 0.4, 0.4, 1.6, { role: 'soft', light: 'lamp' }, (g, s, c) => { cyl(g, .15, .15, .03, M(c.P.metal, { m: .7, r: .3 }), 0, 0, 0); cyl(g, .012, .012, s.h - .3, M(c.P.metal, { m: .7, r: .3 }), 0, .03, 0, 8); cyl(g, .14, .2, .3, M(c.color, { op: .93, e: kelvin(c.K), ei: .6, r: 1 }), 0, s.h - .3, 0); });
  def('wall_sconce', 'Wall sconce', 'Lighting', 0.15, 0.12, 0.25, { wall: true, mount: 'wall', y: 1.8, role: 'accent', light: 'lamp' }, (g, s, c) => { box(g, .08, .2, .02, M(c.color, { m: .6, r: .3 }), 0, 0, -s.d / 2 + .01); cyl(g, .05, .07, .14, M('#fff', { e: kelvin(c.K), ei: 1, op: .95 }), 0, .05, .02); });
  def('ceiling_fan', 'Ceiling fan', 'Lighting', 1.3, 1.3, 0.45, { mount: 'ceil', role: 'wood' }, (g, s, c) => { cyl(g, .015, .015, .3, M('#222'), 0, .15, 0, 8); cyl(g, .12, .1, .12, M(c.P.metal, { m: .6, r: .3 }), 0, .04, 0); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const b = box(g, .58, .008, .12, M(c.color, { r: .5 }), Math.cos(a) * .36, .08, Math.sin(a) * .36); b.rotation.y = -a; } });
  def('cove_light', 'LED cove strip', 'Lighting', 2.0, 0.05, 0.03, { mount: 'ceil', role: 'white', light: 'cove' }, (g, s, c) => { box(g, s.w, s.h, s.d, lightMat(c.K), 0, 0, 0); });
  // Outdoor / misc
  def('lounge_chair', 'Lounge chair', 'Outdoor', 0.7, 0.75, 0.75, { role: 'wood' }, (g, s, c) => { const m = M(c.color, { r: .6 }); legs4(g, s.w - .05, s.d - .05, .35, .035, m, .03); box(g, s.w, .06, s.d, M(c.P.soft, { fab: 1 }), 0, .35, 0, .02); const b = box(g, s.w, .45, .05, M(c.P.soft, { fab: 1 }), 0, .4, -s.d / 2 + .05, .02); b.rotation.x = -.25; });
  def('stool', 'Bar stool', 'Kitchen', 0.4, 0.4, 0.75, { role: 'metal' }, (g, s, c) => { cyl(g, .18, .16, .05, M(c.P.fabric, { fab: 1 }), 0, s.h - .05, 0); for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + .78; cyl(g, .012, .015, s.h - .05, M(c.color, { m: .7, r: .3 }), Math.cos(a) * .13, 0, Math.sin(a) * .13, 6); } });
  def('shoe_cabinet', 'Shoe cabinet', 'Storage', 1.0, 0.35, 1.0, { wall: true, role: 'wood' }, (g, s, c) => { box(g, s.w, s.h - .15, s.d, M(c.color, { r: .45 }), 0, .15, 0, .01); for (let i = 1; i < 3; i++) box(g, .004, s.h - .2, .004, M('#000', { op: .35 }), -s.w / 2 + i * s.w / 3, .17, s.d / 2); });
  def('tv_console_tall', 'Storage cabinet', 'Storage', 0.9, 0.45, 1.9, { wall: true, role: 'wood' }, (g, s, c) => { box(g, s.w, s.h, s.d, M(c.color, { r: .45 }), 0, 0, 0, .005); box(g, .004, s.h - .04, .004, M('#000', { op: .35 }), 0, .02, s.d / 2); });
  def('photo', 'Photo cut-out', 'Custom', 1, 0.05, 1, { role: 'white' }, null);
  def('model', 'Imported 3D model', 'Custom', 1, 1, 1, { role: 'white' }, null);

  const ROLE = (P, role) => ({ fabric: P.fabric, accentFabric: P.accent, wood: P.wood, metal: P.metal, accent: P.accent, soft: P.soft, white: '#f4f4f2', panel: P.panel }[role] || P.fabric);

  function buildItem(it, P, ceiling) {
    const d = C[it.kind]; const g = new T.Group();
    const s = { w: it.w ?? d.w, d: it.d ?? d.d, h: it.h ?? d.h };
    const ctx = { color: it.color || ROLE(P, d.role), color2: it.color2, P, K: P.lightK };
    if (d.build) d.build(g, s, ctx);
    return g;
  }
  function mountY(it, ceiling) {
    const d = C[it.kind]; if (!d) return 0;
    if (d.mount === 'ceil') return ceiling - (it.h ?? d.h) - (it.drop || 0);
    if (it.y !== undefined && it.y !== null) return it.y;
    return d.y || 0;
  }

  window.CAT = { STYLES, FLOORS, C, M, floorTexture, buildItem, mountY, kelvin, ROLE };
})();
