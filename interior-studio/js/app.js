/* Interior Studio — app engine. Units: metres. Plan axes: x → right, z ↓ down (top of plan = z 0). */
{
const T = THREE, { STYLES, FLOORS, C, M, floorTexture, buildItem, mountY, kelvin, ROLE } = CAT;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const HT = 0.06; // half wall thickness (each room owns the inner half of its walls)
const sn = (v, st = 0.05) => Math.round(v / st) * st;
const r2 = v => Math.round(v * 100) / 100;
const uid = p => p + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------- State, undo, persistence ----------------
const blank = () => ({ v: 1, ceiling: 2.85, style: 'modern', taste: '', plan: { ppm: 50, ox: 0, oy: 0, op: .55, has: false, iw: 0, ih: 0 }, rooms: [], openings: [], items: [], assets: [], light: { tod: 16, K: 3000, lint: 1, on: false }, quality: 'high' });
let S = blank();
const BLOBS = {}; // key -> dataURL (plan image, photos, glb models); kept out of the undo history
let hist = [], fut = [];
let sel = null; // {t:'item'|'room'|'opening', id}
const snap = () => JSON.stringify(S);
function commit(msg) {
  hist.push(snap()); if (hist.length > 80) hist.shift(); fut = [];
  persist(); refresh(); if (msg) status(msg);
}
function undo() { if (hist.length < 2) return; fut.push(hist.pop()); S = JSON.parse(hist[hist.length - 1]); validateSel(); persist(); refresh(); status('Undone'); }
function redo() { if (!fut.length) return; const s = fut.pop(); hist.push(s); S = JSON.parse(s); validateSel(); persist(); refresh(); status('Redone'); }
function validateSel() { if (sel && !getSel()) sel = null; }
let persistT;
function persist() { clearTimeout(persistT); persistT = setTimeout(() => { try { localStorage.setItem('is.project', snap()); localStorage.setItem('is.blobs', JSON.stringify(BLOBS)); } catch (e) { try { localStorage.setItem('is.project', snap()); } catch (_) {} } }, 400); }
function restore() {
  try { if (0) {} const p = localStorage.getItem('is.project'); if (p) { S = Object.assign(blank(), JSON.parse(p)); } const b = localStorage.getItem('is.blobs'); if (b) Object.assign(BLOBS, JSON.parse(b)); } catch (e) {}
  if (S.plan.has && !BLOBS.plan) S.plan.has = false;
}
const P = () => STYLES[S.style] || STYLES.modern;
const room = id => S.rooms.find(r => r.id === id);
const item = id => S.items.find(i => i.id === id);
const opening = id => S.openings.find(o => o.id === id);
function getSel() { if (!sel) return null; return sel.t === 'item' ? item(sel.id) : sel.t === 'room' ? room(sel.id) : opening(sel.id); }

// ---------------- Room helpers ----------------
function roomType(name) {
  const n = (name || '').toLowerCase();
  const map = [['studio', /studio/], ['living', /living|lounge|family|hall|drawing/], ['kitchen', /kitchen|pantry/], ['dining', /dining/], ['bath', /bath|toilet|wc|powder|wash/], ['bedroom', /bed|master|guest|kid|child/], ['study', /study|office|library|work/], ['balcony', /balcony|terrace|deck|patio|veranda|sit ?out/], ['utility', /utility|laundry|store|wash area/], ['foyer', /foyer|entry|entrance|lobby/], ['passage', /passage|corridor|hallway|lobby/], ['pooja', /pooja|puja|prayer|mandir/]];
  for (const [t, re] of map) if (re.test(n)) return t; return 'other';
}
const TYPES = ['living', 'studio', 'bedroom', 'kitchen', 'dining', 'bath', 'study', 'balcony', 'utility', 'foyer', 'passage', 'pooja', 'other'];
function sides(r) {
  return [
    { s: 'N', ax: 'x', c: r.z, a: r.x, b: r.x + r.w, n: [0, 1], rot: 0 },
    { s: 'S', ax: 'x', c: r.z + r.d, a: r.x, b: r.x + r.w, n: [0, -1], rot: Math.PI },
    { s: 'W', ax: 'z', c: r.x, a: r.z, b: r.z + r.d, n: [1, 0], rot: Math.PI / 2 },
    { s: 'E', ax: 'z', c: r.x + r.w, a: r.z, b: r.z + r.d, n: [-1, 0], rot: -Math.PI / 2 }];
}
const along = (o) => o.axis === 'x' ? o.x : o.z;
const perp = (o) => o.axis === 'x' ? o.z : o.x;
function opsOn(sd) { return S.openings.filter(o => o.axis === sd.ax && Math.abs(perp(o) - sd.c) < 0.2 && along(o) > sd.a - 0.05 && along(o) < sd.b + 0.05); }
function roomsOfOpening(o) { return S.rooms.filter(r => sides(r).some(sd => opsOn(sd).includes(o))); }
function roomAt(x, z) { return S.rooms.find(r => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d); }
const OPD = { door: { w: .9, h: 2.1, sill: 0 }, window: { w: 1.5, h: 1.2, sill: .9 }, slider: { w: 1.8, h: 2.1, sill: 0 }, opening: { w: 1.2, h: 2.1, sill: 0 } };
function bounds() {
  if (!S.rooms.length) return S.plan.has ? { x0: S.plan.ox, z0: S.plan.oy, x1: S.plan.ox + S.plan.iw / S.plan.ppm, z1: S.plan.oy + S.plan.ih / S.plan.ppm } : { x0: 0, z0: 0, x1: 10, z1: 8 };
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const r of S.rooms) { x0 = Math.min(x0, r.x); z0 = Math.min(z0, r.z); x1 = Math.max(x1, r.x + r.w); z1 = Math.max(z1, r.z + r.d); }
  return { x0, z0, x1, z1 };
}

// ---------------- 3D scene ----------------
const glc = $('#gl'), view = $('#view');
const renderer = new T.WebGLRenderer({ canvas: glc, antialias: true, preserveDrawingBuffer: false });
renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(50, 1, 0.05, 300);
camera.position.set(8, 14, 16);
const controls = new T.OrbitControls(camera, glc); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 1.5; controls.maxDistance = 80;
const pmrem = new T.PMREMGenerator(renderer); const envTex = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
const hemi = new T.HemisphereLight('#dfe9f5', '#6b5a48', .5); scene.add(hemi);
const amb = new T.AmbientLight('#ffffff', .12); scene.add(amb);
const sun = new T.DirectionalLight('#fff4e0', 1.5); sun.castShadow = true; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
const ground = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshStandardMaterial({ color: '#0e0e0e', roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
const house = new T.Group(); scene.add(house);
let gWalls, gFloors, gCeil, gItems, gLights;
const selBox = new T.BoxHelper(undefined, '#f2c230'); selBox.visible = false; scene.add(selBox);
let mode = 'plan', cutaway = false, recording = false, framed = false;
const glbCache = {}; // blob key -> parsed scene

function disposeGroup(g) { g.traverse(o => { if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose(); }); }
const floorMatCache = {};
function floorMat(kind, w, d) {
  const key = kind + w.toFixed(2) + d.toFixed(2); if (floorMatCache[key]) return floorMatCache[key];
  const base = floorTexture(kind); const t = base.clone(); t.needsUpdate = true; const sz = base.userData.size; t.repeat.set(w / sz, d / sz);
  const glossy = /marble|granite|tile|concrete/.test(kind);
  return (floorMatCache[key] = new T.MeshStandardMaterial({ map: t, roughness: glossy ? .28 : .62, metalness: 0, envMap: glossy ? envTex : null, envMapIntensity: .35 }));
}
const wallMats = {};
const wallMat = c => wallMats[c] || (wallMats[c] = new T.MeshStandardMaterial({ color: c, roughness: .92 }));
const frameMat = () => M('#2a2a2a', { r: .5, m: .3 });

function addBox(g, w, h, d, m, x, y, z, shadow = true) { const me = new T.Mesh(new T.BoxGeometry(w, h, d), m); me.position.set(x, y, z); me.castShadow = shadow; me.receiveShadow = true; g.add(me); return me; }
function slab(g, sd, u0, u1, y0, y1, thick, inset, m) {
  if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
  const mid = (u0 + u1) / 2, off = sd.c + (sd.ax === 'x' ? sd.n[1] : sd.n[0]) * (inset + thick / 2);
  if (sd.ax === 'x') addBox(g, u1 - u0, y1 - y0, thick, m, mid, (y0 + y1) / 2, off);
  else addBox(g, thick, y1 - y0, u1 - u0, m, off, (y0 + y1) / 2, mid);
}
function buildWalls() {
  const H = cutaway ? Math.min(1.15, S.ceiling) : S.ceiling; const g = new T.Group();
  const skirt = M('#3b3530', { r: .6 });
  for (const r of S.rooms) {
    const wm = wallMat(r.wall || P().wall);
    for (const sd of sides(r)) {
      const ops = opsOn(sd).map(o => ({ o, u0: Math.max(sd.a, along(o) - o.w / 2), u1: Math.min(sd.b, along(o) + o.w / 2) })).sort((a, b) => a.u0 - b.u0);
      let u = sd.a;
      for (const { o, u0, u1 } of ops) {
        slab(g, sd, u, u0, 0, H, HT, 0, wm); if (u0 > u) slab(g, sd, u, u0, 0, .08, .012, HT, skirt);
        if (o.sill > 0) { slab(g, sd, u0, u1, 0, Math.min(o.sill, H), HT, 0, wm); slab(g, sd, u0, u1, 0, .08, .012, HT, skirt); }
        if (o.sill + o.h < H) slab(g, sd, u0, u1, o.sill + o.h, H, HT, 0, wm);
        u = Math.max(u, u1);
      }
      slab(g, sd, u, sd.b, 0, H, HT, 0, wm); slab(g, sd, u, sd.b, 0, .08, .012, HT, skirt);
    }
  }
  // door leaves, frames, glazing — once per opening
  for (const o of S.openings) {
    const top = Math.min(o.sill + o.h, H), fm = frameMat(); const ax = o.axis === 'x';
    const put = (w, h, d, m, a, y, p, shadow) => ax ? addBox(g, w, h, d, m, a, y, p, shadow) : addBox(g, d, h, w, m, p, y, a, shadow);
    const A = along(o), Pp = perp(o), t = HT * 2 + .02;
    if (o.type === 'opening') { put(o.w, .03, t, fm, A, top - .015, Pp); continue; }
    put(.05, top - o.sill, t, fm, A - o.w / 2 + .025, o.sill + (top - o.sill) / 2, Pp); put(.05, top - o.sill, t, fm, A + o.w / 2 - .025, o.sill + (top - o.sill) / 2, Pp);
    if (top >= o.sill + o.h - .001) put(o.w, .05, t, fm, A, top - .025, Pp);
    if (o.type === 'window' || o.type === 'slider') {
      if (o.sill > 0) put(o.w + .06, .03, t + .06, M('#d9d4cb', { r: .4 }), A, o.sill + .015, Pp);
      const glass = M('#bcd6e0', { op: .18, r: .03, m: .1 });
      put(o.w - .1, top - o.sill - .06, .012, glass, A, o.sill + (top - o.sill) / 2, Pp, false);
      put(.04, top - o.sill, .05, fm, A, o.sill + (top - o.sill) / 2, Pp);
    }
    if (o.type === 'door') {
      const lw = o.w - .08, lh = Math.min(o.h - .04, H); const leaf = new T.Group(); const lm = M(P().wood, { r: .5 });
      addBox(leaf, lw, lh, .04, lm, lw / 2, lh / 2, 0); addBox(leaf, .12, .02, .05, M(P().metal, { m: .8, r: .3 }), lw - .1, 1.0, .04);
      const rs = roomsOfOpening(o); let sgn = 1; if (rs[0]) { const sd = sides(rs[0]).find(s => opsOn(s).includes(o)); sgn = sd ? (ax ? sd.n[1] : sd.n[0]) : 1; }
      if (ax) { leaf.position.set(A - o.w / 2 + .04, 0, Pp + sgn * HT); leaf.rotation.y = -sgn * Math.PI / 2 * .92; }
      else { leaf.position.set(Pp + sgn * HT, 0, A - o.w / 2 + .04); leaf.rotation.y = sgn > 0 ? -.13 : Math.PI + .13; }
      g.add(leaf);
    }
  }
  return g;
}
function buildFloors() {
  const g = new T.Group(), c = new T.Group();
  for (const r of S.rooms) {
    const f = new T.Mesh(new T.PlaneGeometry(r.w, r.d), floorMat(r.floor || P().floor, r.w, r.d)); f.rotation.x = -Math.PI / 2; f.position.set(r.x + r.w / 2, 0.001, r.z + r.d / 2); f.receiveShadow = true; f.userData.room = r.id; g.add(f);
    const ce = new T.Mesh(new T.PlaneGeometry(r.w, r.d), M('#f6f5f2', { r: .95 })); ce.rotation.x = Math.PI / 2; ce.position.set(r.x + r.w / 2, S.ceiling, r.z + r.d / 2); ce.castShadow = true; c.add(ce);
    if (r.cove) {
      const fc = M('#f6f5f2', { r: .95 }), b = .45, dr = .22, y = S.ceiling - dr;
      for (const sd of sides(r)) slab(c, sd, sd.a, sd.b, y, S.ceiling, b, HT, fc);
      const strip = M('#ffffff', { e: kelvin(S.light.K), ei: 2.4 });
      for (const sd of sides(r)) slab(c, sd, sd.a + HT + b, sd.b - HT - b, y + .02, y + .05, .02, HT + b, strip);
    }
  }
  return [g, c];
}
function itemObject(it) {
  const d = C[it.kind]; let g;
  if (it.kind === 'photo') {
    g = new T.Group(); const tex = photoTex(it.photo);
    const pl = new T.Mesh(new T.PlaneGeometry(it.w, it.h), new T.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: .5, side: T.DoubleSide, roughness: .8 }));
    pl.position.y = it.h / 2; g.add(pl);
    const sh = new T.Mesh(new T.CircleGeometry(.5, 24), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .25, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.scale.set(it.w * .9, it.d * 1.6 + .2, 1); sh.position.y = .003; g.add(sh);
  } else if (it.kind === 'model') {
    g = new T.Group(); const src = glbCache[it.src];
    if (src) { const m = src.clone(true); const bb = new T.Box3().setFromObject(m), sz = bb.getSize(new T.Vector3()), ct = bb.getCenter(new T.Vector3());
      m.position.set(-ct.x, -bb.min.y, -ct.z); const holder = new T.Group(); holder.add(m); holder.scale.set(it.w / (sz.x || 1), it.h / (sz.y || 1), it.d / (sz.z || 1)); g.add(holder);
      m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    } else { addBox(g, it.w, it.h, it.d, M('#777', { op: .4 }), 0, it.h / 2, 0); loadGLB(it.src); }
  } else g = buildItem(it, P(), S.ceiling);
  g.position.set(it.x, mountY(it, S.ceiling), it.z); g.rotation.y = it.rot || 0; g.userData.id = it.id;
  if (cutaway && d && (d.mount === 'wall' || d.mount === 'ceil') && g.position.y > 1.1) g.visible = false;
  g.traverse(o => { if (o.isMesh) { o.userData.id = it.id; if (o.material.metalness > .3 && !o.material.envMap) { o.material.envMap = envTex; o.material.envMapIntensity = .8; } } });
  return g;
}
const photoTexCache = {};
function photoTex(key) { if (photoTexCache[key]) return photoTexCache[key]; const t = new T.TextureLoader().load(BLOBS[key] || ''); t.encoding = T.sRGBEncoding; return (photoTexCache[key] = t); }
const glbLoading = {};
function loadGLB(key) {
  if (glbCache[key] || glbLoading[key] || !BLOBS[key]) return Promise.resolve(glbCache[key]);
  return (glbLoading[key] = dataBlob(BLOBS[key]).arrayBuffer().then(buf => new Promise((res, rej) => new T.GLTFLoader().parse(buf, '', g => { glbCache[key] = g.scene; res(g.scene); rebuild3D(); }, rej))).catch(e => { toast('Could not read that 3D model'); }));
}
function buildLights() {
  const g = new T.Group(), L = S.light, on = L.on || L.tod < 7 || L.tod > 17.5; if (!on) return g;
  const col = new T.Color(kelvin(L.K)); let n = 0;
  for (const r of S.rooms) {
    if (n >= 12) break; const diag = Math.hypot(r.w, r.d);
    const pl = new T.PointLight(col, 1.1 * L.lint * clamp(r.w * r.d / 14, .55, 1.5), diag * 1.1 + 1.5, 1.4); pl.position.set(r.x + r.w / 2, S.ceiling - .35, r.z + r.d / 2); g.add(pl); n++;
  }
  for (const it of S.items) { if (n >= 18) break; const d = C[it.kind]; if (d && d.light === 'lamp') { const pl = new T.PointLight(col, .45 * L.lint, 3.2, 1.6); pl.position.set(it.x, mountY(it, S.ceiling) + (it.h ?? d.h) * .8, it.z); g.add(pl); n++; } }
  return g;
}
function applyEnvironment() {
  const L = S.light, b = bounds(), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, span = Math.max(b.x1 - b.x0, b.z1 - b.z0, 6);
  const t = (L.tod - 6) / 12; const elev = Math.sin(clamp(t, 0, 1) * Math.PI); const day = L.tod > 6 && L.tod < 18.5;
  const az = (L.tod / 24) * Math.PI * 2 + Math.PI;
  sun.position.set(cx + Math.cos(az) * span, Math.max(.5, elev * span * 1.2), cz + Math.sin(az) * span * .6); sun.target.position.set(cx, 0, cz);
  sun.intensity = day ? 0.4 + elev * 1.4 : 0; sun.color.set(elev < .35 ? '#ffc58a' : '#fff4e0');
  const sc = sun.shadow.camera; const e = span * .9; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = .5; sc.far = span * 4; sc.updateProjectionMatrix();
  const q = S.quality; sun.castShadow = q !== 'draft'; const ms = q === 'ultra' ? 4096 : 2048; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  hemi.intensity = day ? .25 + elev * .4 : .08; amb.intensity = day ? .1 : .05;
  const sky = !day ? '#0b1022' : elev < .3 ? '#e2a36c' : '#bcd4e8';
  scene.background = new T.Color(mode === 'walk' || recording ? sky : '#0a0a0a');
  renderer.toneMappingExposure = day ? 1.05 : 1.25;
  renderer.setPixelRatio(q === 'draft' ? 1 : Math.min(2, devicePixelRatio * (q === 'ultra' ? 1.5 : 1)));
}
function rebuild3D() {
  for (const g of [gWalls, gFloors, gCeil, gItems, gLights]) if (g) { house.remove(g); disposeGroup(g); }
  gWalls = buildWalls(); [gFloors, gCeil] = buildFloors(); gItems = new T.Group(); for (const it of S.items) { try { gItems.add(itemObject(it)); } catch (e) { console.warn('item', it, e); } }
  gLights = buildLights(); house.add(gWalls, gFloors, gCeil, gItems, gLights);
  gCeil.visible = mode === 'walk' || recording;
  applyEnvironment(); updateSelBox();
}
function updateSelBox() {
  const o = sel && sel.t === 'item' && gItems && gItems.children.find(c => c.userData.id === sel.id);
  if (o && mode === '3d' && !recording) { selBox.setFromObject(o); selBox.visible = true; } else selBox.visible = false;
}
function resize() {
  if (recording) return; const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); drawPlan();
}
new ResizeObserver(resize).observe(view);

// ---------------- Walk mode ----------------
const walk = { yaw: 0, pitch: 0, keys: {}, on: false };
function enterWalk() {
  const b = bounds(); let start = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 };
  const main = mainDoor(); if (main) { const r = roomsOfOpening(main)[0]; if (r) start = { x: r.x + r.w / 2, z: r.z + r.d / 2 }; } else if (S.rooms[0]) start = { x: S.rooms[0].x + S.rooms[0].w / 2, z: S.rooms[0].z + S.rooms[0].d / 2 };
  walk.yaw = main ? yawOf(new T.Vector3(start.x - main.x, 0, start.z - main.z)) : 0; walk.pitch = 0; controls.enabled = false;
  if (main) { start = { x: main.x + (start.x - main.x) * .25, z: main.z + (start.z - main.z) * .25 }; } camera.position.set(start.x, 1.6, start.z);
}
function walkStep(dt) {
  const k = walk.keys, sp = (k.shift ? 2.6 : 1.4) * dt; let f = 0, s = 0;
  if (k.w || k.arrowup) f += 1; if (k.s || k.arrowdown) f -= 1; if (k.a || k.arrowleft) s -= 1; if (k.d || k.arrowright) s += 1;
  if (k.q) walk.yaw += dt * 1.5; if (k.e) walk.yaw -= dt * 1.5;
  const dx = -Math.sin(walk.yaw) * f + Math.cos(walk.yaw) * s, dz = -Math.cos(walk.yaw) * f - Math.sin(walk.yaw) * s;
  if (f || s) { const nx = camera.position.x + dx * sp, nz = camera.position.z + dz * sp; if (canStand(nx, nz)) camera.position.set(nx, 1.6, nz); }
  camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ');
}
function canStand(x, z) { // stay inside rooms; cross walls only through doors/openings
  const r = roomAt(x, z); if (!r) return false; const px = camera.position.x, pz = camera.position.z; const r0 = roomAt(px, pz); if (!r0 || r0 === r) return true;
  return S.openings.some(o => o.type !== 'window' && Math.hypot(along(o) - (o.axis === 'x' ? x : z), 0) < o.w / 2 - .15 && Math.abs(perp(o) - (o.axis === 'x' ? z : x)) < .6);
}

// ---------------- 2D plan editor ----------------
const pc = $('#plan'), pg = pc.getContext('2d');
let V = { s: 50, ox: 60, oy: 60 }, tool = 'select', drag = null, calibPts = [];
const W2S = (x, z) => [V.ox + x * V.s, V.oy + z * V.s], S2W = (X, Y) => [(X - V.ox) / V.s, (Y - V.oy) / V.s];
let planImg = null;
function setPlanImage(url) { planImg = null; if (!url) { drawPlan(); return; } const im = new Image(); im.onload = () => { planImg = im; drawPlan(); }; im.src = url; }
function fitPlan() {
  const b = bounds(), w = pc.clientWidth, h = pc.clientHeight; const bw = b.x1 - b.x0 + 2, bh = b.z1 - b.z0 + 2;
  V.s = Math.min(w / bw, (h - 60) / bh); V.ox = w / 2 - (b.x0 + b.x1) / 2 * V.s; V.oy = (h + 30) / 2 - (b.z0 + b.z1) / 2 * V.s; drawPlan();
}
const TYPECOL = { living: '#2a2414', studio: '#2a2414', bedroom: '#1b2230', kitchen: '#2a1d16', dining: '#262012', bath: '#14262a', study: '#1f1a2a', balcony: '#16261a', utility: '#202020', foyer: '#232323', passage: '#1c1c1c', pooja: '#2a1a1a', other: '#202020' };
function drawPlan() {
  const dpr = devicePixelRatio || 1, w = pc.clientWidth, h = pc.clientHeight; if (!w) return;
  if (pc.width !== Math.round(w * dpr)) { pc.width = Math.round(w * dpr); pc.height = Math.round(h * dpr); }
  const g = pg; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h);
  // grid
  const step = V.s > 30 ? .5 : 1; g.lineWidth = 1;
  const [gx0, gz0] = S2W(0, 0), [gx1, gz1] = S2W(w, h);
  for (let x = Math.floor(gx0 / step) * step; x < gx1; x += step) { const [X] = W2S(x, 0); g.strokeStyle = Math.abs(x % 1) < .01 ? '#1c1c1c' : '#141414'; g.beginPath(); g.moveTo(X + .5, 0); g.lineTo(X + .5, h); g.stroke(); }
  for (let z = Math.floor(gz0 / step) * step; z < gz1; z += step) { const [, Y] = W2S(0, z); g.strokeStyle = Math.abs(z % 1) < .01 ? '#1c1c1c' : '#141414'; g.beginPath(); g.moveTo(0, Y + .5); g.lineTo(w, Y + .5); g.stroke(); }
  if (planImg && S.plan.has) { g.globalAlpha = S.plan.op; const [X, Y] = W2S(S.plan.ox, S.plan.oy); g.drawImage(planImg, X, Y, planImg.width / S.plan.ppm * V.s, planImg.height / S.plan.ppm * V.s); g.globalAlpha = 1; }
  // rooms
  for (const r of S.rooms) { const [X, Y] = W2S(r.x, r.z); g.fillStyle = TYPECOL[r.type] || '#202020'; g.globalAlpha = .85; g.fillRect(X, Y, r.w * V.s, r.d * V.s); g.globalAlpha = 1; }
  // items
  for (const it of S.items) {
    const d = C[it.kind]; if (!d) continue; const [X, Y] = W2S(it.x, it.z); g.save(); g.translate(X, Y); g.rotate(-(it.rot || 0)); // canvas y-down = plan z-down, so a 3D yaw θ is a canvas rotation of -θ
    const ww = it.w * V.s, dd = it.d * V.s; const isSel = sel && sel.t === 'item' && sel.id === it.id;
    const lowAlpha = d.mount === 'ceil' || it.kind === 'rug' ? .25 : d.mount === 'wall' && (it.y || d.y) > 1 ? .35 : .7;
    g.fillStyle = it.kind === 'rug' ? 'rgba(242,194,48,.08)' : `rgba(240,236,228,${lowAlpha * .35})`; g.strokeStyle = isSel ? '#f2c230' : `rgba(255,255,255,${lowAlpha})`; g.lineWidth = isSel ? 2 : 1;
    if (d.mount === 'ceil' && it.kind !== 'cove_light') { g.beginPath(); g.arc(0, 0, Math.max(4, ww / 2), 0, 7); g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); }
    else { g.fillRect(-ww / 2, -dd / 2, ww, dd); g.strokeRect(-ww / 2, -dd / 2, ww, dd); g.beginPath(); g.moveTo(-ww / 2 + 2, dd / 2 - 2); g.lineTo(ww / 2 - 2, dd / 2 - 2); g.strokeStyle = isSel ? '#f2c230' : 'rgba(242,194,48,.55)'; g.stroke(); }
    if (V.s > 45 && ww > 48 && dd > 14 && d.mount !== 'ceil' && !(d.mount === 'wall' && (it.y ?? d.y) > 1)) { g.rotate(it.rot || 0); g.fillStyle = 'rgba(255,255,255,.75)'; g.font = '10px Inter,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((it.name || d.label).slice(0, 18), 0, 0); }
    g.restore();
  }
  // walls
  g.strokeStyle = '#f2f2f2'; g.lineCap = 'square'; g.lineWidth = Math.max(2, HT * 2 * V.s);
  for (const r of S.rooms) { const [X, Y] = W2S(r.x, r.z); g.strokeRect(X, Y, r.w * V.s, r.d * V.s); }
  // openings
  for (const o of S.openings) {
    const ax = o.axis === 'x', A = along(o), Pp = perp(o); const isSel = sel && sel.t === 'opening' && sel.id === o.id;
    const p0 = ax ? W2S(A - o.w / 2, Pp) : W2S(Pp, A - o.w / 2), p1 = ax ? W2S(A + o.w / 2, Pp) : W2S(Pp, A + o.w / 2);
    g.strokeStyle = '#0b0b0b'; g.lineWidth = Math.max(3, HT * 2 * V.s + 2); g.lineCap = 'butt'; g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke();
    g.strokeStyle = isSel ? '#f2c230' : o.type === 'window' ? '#8fd0ff' : '#f2c230'; g.lineWidth = isSel ? 3 : 1.5;
    if (o.type === 'window' || o.type === 'slider') { const off = HT * V.s * .6; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(p0[0] + (ax ? 0 : k * off), p0[1] + (ax ? k * off : 0)); g.lineTo(p1[0] + (ax ? 0 : k * off), p1[1] + (ax ? k * off : 0)); g.stroke(); } }
    else if (o.type === 'door') { const rs = roomsOfOpening(o); let sgn = 1; if (rs[0]) { const sd = sides(rs[0]).find(s => opsOn(s).includes(o)); if (sd) sgn = ax ? sd.n[1] : sd.n[0]; } const R = o.w * V.s; g.beginPath(); if (ax) { g.moveTo(p0[0], p0[1]); g.lineTo(p0[0], p0[1] + sgn * R); g.arc(p0[0], p0[1], R, sgn > 0 ? Math.PI / 2 : -Math.PI / 2, 0, sgn > 0); } else { g.moveTo(p0[0], p0[1]); g.lineTo(p0[0] + sgn * R, p0[1]); g.arc(p0[0], p0[1], R, sgn > 0 ? 0 : Math.PI, Math.PI / 2, sgn > 0 ? false : true); } g.stroke(); }
    else { g.setLineDash([4, 3]); g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke(); g.setLineDash([]); }
  }
  // labels + selection
  for (const r of S.rooms) {
    const [X, Y] = W2S(r.x + r.w / 2, r.z + r.d / 2), isSel = sel && sel.t === 'room' && sel.id === r.id;
    if (isSel) { const [x0, y0] = W2S(r.x, r.z); g.strokeStyle = '#f2c230'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(x0 - 3, y0 - 3, r.w * V.s + 6, r.d * V.s + 6); g.setLineDash([]); g.fillStyle = '#f2c230'; for (const [cx, cz] of corners(r)) { const [a, b] = W2S(cx, cz); g.fillRect(a - 5, b - 5, 10, 10); } }
    if (r.w * V.s > 50) { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = isSel ? '#ffd95a' : '#ffffff'; g.font = '600 13px Outfit,Inter,sans-serif'; g.fillText(r.name, X, Y - 9); g.fillStyle = '#a8a8a8'; g.font = '11px Inter,sans-serif'; g.fillText(`${r.w.toFixed(2)} × ${r.d.toFixed(2)} m · ${(r.w * r.d).toFixed(1)} m²`, X, Y + 8); }
  }
  if (drag && drag.t === 'new') { const [a, b] = W2S(Math.min(drag.x0, drag.x1), Math.min(drag.z0, drag.z1)); g.strokeStyle = '#f2c230'; g.lineWidth = 2; g.strokeRect(a, b, Math.abs(drag.x1 - drag.x0) * V.s, Math.abs(drag.z1 - drag.z0) * V.s); g.fillStyle = '#f2c230'; g.font = '12px Inter'; g.fillText(`${Math.abs(drag.x1 - drag.x0).toFixed(2)} × ${Math.abs(drag.z1 - drag.z0).toFixed(2)} m`, a + 6, b - 8); }
  for (const p of calibPts) { const [a, b] = W2S(p[0], p[1]); g.fillStyle = '#f2c230'; g.beginPath(); g.arc(a, b, 5, 0, 7); g.fill(); }
  if (calibPts.length === 2) { g.strokeStyle = '#f2c230'; g.lineWidth = 2; g.beginPath(); g.moveTo(...W2S(...calibPts[0])); g.lineTo(...W2S(...calibPts[1])); g.stroke(); }
  // scale bar
  g.fillStyle = '#fff'; g.fillRect(w - 20 - V.s, h - 18, V.s, 3); g.font = '11px Inter'; g.textAlign = 'right'; g.fillText('1 m', w - 20, h - 26);
  $('#empty').style.display = (S.rooms.length || S.plan.has) ? 'none' : '';
}
const corners = r => [[r.x, r.z], [r.x + r.w, r.z], [r.x, r.z + r.d], [r.x + r.w, r.z + r.d]];
function footprint(it) { const c = Math.abs(Math.cos(it.rot || 0)), s = Math.abs(Math.sin(it.rot || 0)); return { hw: (it.w * c + it.d * s) / 2, hd: (it.w * s + it.d * c) / 2 }; }
function hitItem(x, z) {
  for (let i = S.items.length - 1; i >= 0; i--) { const it = S.items[i], d = C[it.kind]; if (!d) continue; const dx = x - it.x, dz = z - it.z; const c = Math.cos(it.rot || 0), s = Math.sin(it.rot || 0);
    const lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) <= it.w / 2 + .03 && Math.abs(lz) <= it.d / 2 + .03) { if (it.kind === 'rug' && S.items.some(o => o !== it && Math.abs(o.x - x) < o.w / 2 && Math.abs(o.z - z) < o.d / 2 && o.kind !== 'rug')) continue; return it; } }
  for (let i = S.items.length - 1; i >= 0; i--) { const it = S.items[i]; if (it.kind === 'rug' && Math.abs(x - it.x) < it.w / 2 && Math.abs(z - it.z) < it.d / 2) return it; }
  return null;
}
function hitOpening(x, z) { return S.openings.find(o => Math.abs(perp(o) - (o.axis === 'x' ? z : x)) < .25 && Math.abs(along(o) - (o.axis === 'x' ? x : z)) < o.w / 2); }
function nearestSide(x, z, maxD = .45) {
  let best = null; for (const r of S.rooms) for (const sd of sides(r)) { const u = sd.ax === 'x' ? x : z, p = sd.ax === 'x' ? z : x; if (u < sd.a || u > sd.b) continue; const dd = Math.abs(p - sd.c); if (dd < maxD && (!best || dd < best.dd)) best = { sd, r, dd, u }; } return best;
}
function snapEdge(v, axis, excl) { let best = v, bd = .18; for (const r of S.rooms) { if (r === excl) continue; for (const e of axis === 'x' ? [r.x, r.x + r.w] : [r.z, r.z + r.d]) { const d = Math.abs(e - v); if (d < bd) { bd = d; best = e; } } } return bd < .18 ? best : sn(v); }
function evW(e) { const b = pc.getBoundingClientRect(); return S2W(e.clientX - b.left, e.clientY - b.top); }
pc.addEventListener('pointerdown', e => {
  pc.setPointerCapture(e.pointerId); const [x, z] = evW(e); const b = pc.getBoundingClientRect(); const X = e.clientX - b.left, Y = e.clientY - b.top;
  if (tool === 'calib') { calibPts.push([x, z]); if (calibPts.length > 2) calibPts = [[x, z]]; if (calibPts.length === 2) { $('#calibRow').hidden = false; $('#calibLen').focus(); status('Now type the real distance between the two points'); } drawPlan(); return; }
  if (e.button === 1 || e.button === 2) { drag = { t: 'pan', X, Y, ox: V.ox, oy: V.oy }; return; }
  if (tool === 'room') { drag = { t: 'new', x0: snapEdge(x, 'x'), z0: snapEdge(z, 'z'), x1: x, z1: z }; return; }
  if (['door', 'window', 'slider', 'opening'].includes(tool)) {
    const ns = nearestSide(x, z); if (!ns) { status('Click on a wall to place it'); return; }
    const d = OPD[tool]; const o = { id: uid('o'), type: tool, axis: ns.sd.ax, w: d.w, h: d.h, sill: d.sill }; const u = clamp(sn(ns.u), ns.sd.a + d.w / 2 + .05, ns.sd.b - d.w / 2 - .05);
    if (o.axis === 'x') { o.x = u; o.z = ns.sd.c; } else { o.z = u; o.x = ns.sd.c; }
    S.openings.push(o); sel = { t: 'opening', id: o.id }; commit(`Added ${tool}`); return;
  }
  // select tool
  const r = sel && sel.t === 'room' && room(sel.id);
  if (r) { const ci = corners(r).findIndex(([cx, cz]) => { const [a, bb] = W2S(cx, cz); return Math.abs(a - X) < 9 && Math.abs(bb - Y) < 9; }); if (ci >= 0) { drag = { t: 'corner', r, ci, moved: false }; return; } }
  const it = hitItem(x, z); if (it) { sel = { t: 'item', id: it.id }; drag = { t: 'item', it, dx: x - it.x, dz: z - it.z, moved: false }; refreshSel(); return; }
  const o = hitOpening(x, z); if (o) { sel = { t: 'opening', id: o.id }; drag = { t: 'open', o, moved: false }; refreshSel(); return; }
  const rr = roomAt(x, z); if (rr) { const was = sel && sel.t === 'room' && sel.id === rr.id; sel = { t: 'room', id: rr.id }; drag = was ? { t: 'room', r: rr, x0: x, z0: z, ox: rr.x, oz: rr.z, moved: false, inside: S.items.filter(i => roomAt(i.x, i.z) === rr).map(i => [i, i.x, i.z]), ops: sides(rr).flatMap(sd => opsOn(sd)).map(o2 => [o2, o2.x, o2.z]) } : { t: 'pan', X, Y, ox: V.ox, oy: V.oy, click: true }; refreshSel(); return; }
  sel = null; refreshSel(); drag = { t: 'pan', X, Y, ox: V.ox, oy: V.oy };
});
pc.addEventListener('pointermove', e => {
  if (!drag) { const [x, z] = evW(e); const r = roomAt(x, z); $('#status').textContent = `${x.toFixed(2)}, ${z.toFixed(2)} m${r ? ' · ' + r.name : ''}`; return; }
  const [x, z] = evW(e); const b = pc.getBoundingClientRect(); const X = e.clientX - b.left, Y = e.clientY - b.top;
  if (drag.t === 'pan') { V.ox = drag.ox + X - drag.X; V.oy = drag.oy + Y - drag.Y; }
  else if (drag.t === 'new') { drag.x1 = snapEdge(x, 'x'); drag.z1 = snapEdge(z, 'z'); }
  else if (drag.t === 'item') { const it = drag.it; it.x = sn(x - drag.dx, .02); it.z = sn(z - drag.dz, .02); drag.moved = true; }
  else if (drag.t === 'open') { const o = drag.o; const ns = nearestSide(x, z, .6); if (ns && ns.sd.ax === o.axis) { const u = clamp(sn(ns.u), ns.sd.a + o.w / 2, ns.sd.b - o.w / 2); if (o.axis === 'x') { o.x = u; o.z = ns.sd.c; } else { o.z = u; o.x = ns.sd.c; } drag.moved = true; } }
  else if (drag.t === 'room') { const dx = snapEdge(drag.ox + x - drag.x0, 'x', drag.r) - drag.ox, dz = snapEdge(drag.oz + z - drag.z0, 'z', drag.r) - drag.oz; drag.r.x = drag.ox + dx; drag.r.z = drag.oz + dz; for (const [i, ix, iz] of drag.inside) { i.x = ix + dx; i.z = iz + dz; } for (const [o, ox, oz] of drag.ops) { o.x = ox + dx; o.z = oz + dz; } drag.moved = true; }
  else if (drag.t === 'corner') { const r = drag.r, ci = drag.ci; let x0 = r.x, z0 = r.z, x1 = r.x + r.w, z1 = r.z + r.d; const sx = snapEdge(x, 'x', r), sz = snapEdge(z, 'z', r); if (ci % 2 === 0) x0 = Math.min(sx, x1 - .5); else x1 = Math.max(sx, x0 + .5); if (ci < 2) z0 = Math.min(sz, z1 - .5); else z1 = Math.max(sz, z0 + .5); Object.assign(r, { x: r2(x0), z: r2(z0), w: r2(x1 - x0), d: r2(z1 - z0) }); drag.moved = true; }
  drawPlan();
});
pc.addEventListener('pointerup', e => {
  if (!drag) return; const d = drag; drag = null;
  if (d.t === 'new') { const w = Math.abs(d.x1 - d.x0), dd = Math.abs(d.z1 - d.z0); if (w > .6 && dd > .6) { const n = S.rooms.length + 1; const r = { id: uid('r'), name: 'Room ' + n, type: 'other', x: r2(Math.min(d.x0, d.x1)), z: r2(Math.min(d.z0, d.z1)), w: r2(w), d: r2(dd) }; S.rooms.push(r); sel = { t: 'room', id: r.id }; commit('Room added — name it in the inspector'); setTimeout(() => $('#rName')?.select(), 50); } else drawPlan(); return; }
  if (d.t === 'item' && d.moved) { snapToWall(d.it); d.it.room = roomAt(d.it.x, d.it.z)?.id; commit('Moved'); return; }
  if (['open', 'room', 'corner'].includes(d.t) && d.moved) { commit(d.t === 'corner' ? 'Resized room' : 'Moved'); return; }
  drawPlan();
});
pc.addEventListener('wheel', e => { e.preventDefault(); const b = pc.getBoundingClientRect(); const X = e.clientX - b.left, Y = e.clientY - b.top; const [x, z] = S2W(X, Y); V.s = clamp(V.s * Math.exp(-e.deltaY * .0015), 8, 400); V.ox = X - x * V.s; V.oy = Y - z * V.s; drawPlan(); }, { passive: false });
pc.addEventListener('contextmenu', e => e.preventDefault());
pc.addEventListener('dblclick', e => { const [x, z] = evW(e); const r = roomAt(x, z); if (r) { sel = { t: 'room', id: r.id }; refreshSel(); $('#rName')?.select(); } });

function snapToWall(it) {
  const d = C[it.kind]; if (!d || !d.wall) return; const fp = it.d / 2;
  let best = null; for (const r of S.rooms) { if (!(it.x >= r.x - .3 && it.x <= r.x + r.w + .3 && it.z >= r.z - .3 && it.z <= r.z + r.d + .3)) continue;
    for (const sd of sides(r)) { const u = sd.ax === 'x' ? it.x : it.z, p = sd.ax === 'x' ? it.z : it.x; if (u < sd.a || u > sd.b) continue; const target = sd.c + (sd.ax === 'x' ? sd.n[1] : sd.n[0]) * (HT + fp + .005); const dd = Math.abs(p - target); if (dd < .45 && (!best || dd < best.dd)) best = { sd, target, dd }; } }
  if (!best) return; if (best.sd.ax === 'x') it.z = r2(best.target); else it.x = r2(best.target); it.rot = best.sd.rot;
}

// ---------------- 3D picking & dragging ----------------
const ray = new T.Raycaster(), mouse = new T.Vector2(), floorPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
let drag3 = null;
function pick(e) { const b = glc.getBoundingClientRect(); mouse.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(mouse, camera); }
glc.addEventListener('pointerdown', e => {
  if (mode === 'walk') { drag3 = { t: 'look', X: e.clientX, Y: e.clientY, yaw: walk.yaw, pitch: walk.pitch }; glc.setPointerCapture(e.pointerId); return; }
  if (mode !== '3d' || e.button !== 0) return; pick(e);
  const hits = ray.intersectObjects(gItems.children, true); const h = hits.find(x => x.object.userData.id);
  if (h) { const it = item(h.object.userData.id); sel = { t: 'item', id: it.id }; const p = new T.Vector3(); ray.ray.intersectPlane(floorPlane, p); drag3 = { t: 'item', it, dx: p.x - it.x, dz: p.z - it.z, moved: false, obj: gItems.children.find(c => c.userData.id === it.id) }; controls.enabled = false; glc.setPointerCapture(e.pointerId); refreshSel(); }
  else drag3 = { t: 'maybe', X: e.clientX, Y: e.clientY };
});
glc.addEventListener('pointermove', e => {
  if (!drag3) return;
  if (drag3.t === 'look') { walk.yaw = drag3.yaw - (e.clientX - drag3.X) * .004; walk.pitch = clamp(drag3.pitch - (e.clientY - drag3.Y) * .004, -1.2, 1.2); return; }
  if (drag3.t !== 'item') return; pick(e); const p = new T.Vector3(); if (!ray.ray.intersectPlane(floorPlane, p)) return;
  const it = drag3.it; it.x = sn(p.x - drag3.dx, .02); it.z = sn(p.z - drag3.dz, .02); drag3.obj.position.x = it.x; drag3.obj.position.z = it.z; drag3.moved = true; updateSelBox();
});
glc.addEventListener('pointerup', e => {
  const d = drag3; drag3 = null; controls.enabled = mode === '3d'; if (!d) return;
  if (d.t === 'item' && d.moved) { snapToWall(d.it); d.it.room = roomAt(d.it.x, d.it.z)?.id; commit('Moved'); }
  if (d.t === 'maybe' && Math.hypot(e.clientX - d.X, e.clientY - d.Y) < 4) { sel = null; refreshSel(); }
});

// ---------------- Auto-layout engine ----------------
const OPP = { N: 'S', S: 'N', W: 'E', E: 'W' }, PERP = { N: ['W', 'E'], S: ['W', 'E'], W: ['N', 'S'], E: ['N', 'S'] };
function ctxFor(r) {
  const ctx = { r, sides: {}, placed: [], occ: { N: [], S: [], W: [], E: [] } };
  for (const sd of sides(r)) { sd.ops = opsOn(sd); ctx.sides[sd.s] = sd; }
  for (const it of S.items.filter(i => i.room === r.id || (!i.room && roomAt(i.x, i.z) === r))) registerPlaced(ctx, it);
  return ctx;
}
function registerPlaced(ctx, it) {
  const d = C[it.kind]; if (!d || it.kind === 'rug' || d.mount === 'ceil' || d.mount === 'top' || (d.mount === 'wall' && (it.y ?? d.y) > 1.2) || it.kind === 'curtains' || it.kind === 'accent_panel') return;
  const f = footprint(it); ctx.placed.push({ x0: it.x - f.hw, x1: it.x + f.hw, z0: it.z - f.hd, z1: it.z + f.hd });
}
function collides(ctx, x, z, hw, hd, pad = .02) { return ctx.placed.some(p => x + hw - pad > p.x0 && x - hw + pad < p.x1 && z + hd - pad > p.z0 && z - hd + pad < p.z1); }
function insideRoom(r, x, z, hw, hd) { return x - hw >= r.x + HT - .01 && x + hw <= r.x + r.w - HT + .01 && z - hd >= r.z + HT - .01 && z + hd <= r.z + r.d - HT + .01; }
function sideScore(sd, winPen = .6) { return (sd.b - sd.a) - 3 * sd.ops.filter(o => o.type !== 'window').length - winPen * sd.ops.filter(o => o.type === 'window').length; }
function rankSides(ctx, winPen) { return Object.values(ctx.sides).sort((a, b) => sideScore(b, winPen) - sideScore(a, winPen)); }
function depthOf(ctx, s) { return s === 'N' || s === 'S' ? ctx.r.d : ctx.r.w; }
function newItem(kind, o = {}) { const d = C[kind]; return Object.assign({ id: uid('i'), kind, x: 0, z: 0, rot: 0, w: d.w, d: d.d, h: d.h }, o); }
function wallPos(sd, u, dep, gap = .01) { const off = HT + dep / 2 + gap; return sd.ax === 'x' ? { x: u, z: sd.c + sd.n[1] * off, rot: sd.rot } : { z: u, x: sd.c + sd.n[0] * off, rot: sd.rot }; }
function place(ctx, kind, side, pref = .5, o = {}) {
  const d = C[kind], sd = ctx.sides[side]; if (!sd) return null; const w = o.w ?? d.w, dep = o.d ?? d.d;
  const y0 = d.mount === 'wall' ? (o.y ?? d.y) : 0, y1 = y0 + (o.h ?? d.h);
  const blocks = sd.ops.filter(op => op.type !== 'window' || (y1 > op.sill + (d.mount === 'wall' ? .02 : .25) && y0 < op.sill + op.h)).map(op => [along(op) - op.w / 2 - .12, along(op) + op.w / 2 + .12]);
  if (!o.ignoreOcc) blocks.push(...ctx.occ[side]);
  const ws = o.space ?? w; const lo = sd.a + HT + ws / 2 + (o.edge ?? .02), hi = sd.b - HT - ws / 2 - (o.edge ?? .02); if (lo > hi + 1e-6) return null;
  const target = o.at ?? (sd.a + pref * (sd.b - sd.a)); const cands = [];
  for (let u = lo; u <= hi + 1e-6; u += .05) cands.push(u); cands.push(clamp(target, lo, hi)); cands.sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
  for (const u of cands) {
    if (blocks.some(([p, q]) => u + ws / 2 > p && u - ws / 2 < q)) continue;
    const pos = wallPos(sd, u, dep, o.gap); const it = newItem(kind, Object.assign({ room: ctx.r.id, w, d: dep, h: o.h ?? d.h }, pos, o.extra || {})); if (o.y !== undefined) it.y = o.y; if (o.color) it.color = o.color;
    const f = footprint(it); if (!o.ignoreCollide && collides(ctx, it.x, it.z, f.hw, f.hd)) continue;
    if (!o.ignoreOcc && !o.noMark) ctx.occ[side].push([u - w / 2, u + w / 2]); registerPlaced(ctx, it); S.items.push(it); it._u = u; return it;
  }
  return null;
}
function putAt(ctx, kind, x, z, rot = 0, o = {}) {
  const d = C[kind]; const it = newItem(kind, Object.assign({ room: ctx.r.id, x: r2(x), z: r2(z), rot, w: o.w ?? d.w, d: o.d ?? d.d, h: o.h ?? d.h }, o.extra || {})); if (o.y !== undefined) it.y = o.y; if (o.color) it.color = o.color;
  const f = footprint(it); if (!o.force && (!insideRoom(ctx.r, it.x, it.z, f.hw, f.hd) || (!o.ignoreCollide && collides(ctx, it.x, it.z, f.hw, f.hd)))) return null;
  registerPlaced(ctx, it); S.items.push(it); return it;
}
// along/perp helpers relative to a side
function sidePoint(sd, u, dist) { return sd.ax === 'x' ? { x: u, z: sd.c + sd.n[1] * dist } : { z: u, x: sd.c + sd.n[0] * dist }; }
function ceilingLight(ctx, kind, x, z, o = {}) { const r = ctx.r; return putAt(ctx, kind, x ?? r.x + r.w / 2, z ?? r.z + r.d / 2, 0, Object.assign({ force: true }, o)); }
function curtainsFor(ctx) { for (const sd of Object.values(ctx.sides)) for (const op of sd.ops) if (op.type === 'window' || op.type === 'slider') { const w = op.w + .5; const pos = wallPos(sd, along(op), .12, .02); S.items.push(newItem('curtains', Object.assign({ room: ctx.r.id, w, h: S.ceiling - .06 }, pos))); } }
function cornerFree(ctx, kind, o = {}) { const d = C[kind], r = ctx.r, w = o.w ?? d.w, dd = o.d ?? d.d; const m = HT + .05; for (const [x, z] of [[r.x + m + w / 2, r.z + m + dd / 2], [r.x + r.w - m - w / 2, r.z + m + dd / 2], [r.x + m + w / 2, r.z + r.d - m - dd / 2], [r.x + r.w - m - w / 2, r.z + r.d - m - dd / 2]]) { if (nearDoor(ctx, x, z, Math.max(w, dd) / 2 + .5)) continue; const it = putAt(ctx, kind, x, z, 0, o); if (it) return it; } return null; }
function nearDoor(ctx, x, z, rad) { return Object.values(ctx.sides).some(sd => sd.ops.some(op => op.type !== 'window' && Math.hypot(op.x - x, op.z - z) < rad + op.w / 2)); }

function finishRoom(r) {
  const p = P(); r.wall = p.wall;
  r.floor = r.type === 'bath' ? p.bath : r.type === 'kitchen' || r.type === 'utility' ? (p.floor === 'marble' ? 'marble' : p.floor === 'concrete' ? 'concrete' : 'tile_grey') : r.type === 'balcony' ? (S.style === 'boho' ? 'terracotta' : 'tile_grey') : p.floor;
  if (['luxe', 'indian', 'modern'].includes(S.style) && ['living', 'bedroom', 'dining'].includes(r.type)) r.cove = true;
}
function furnish(r) {
  S.items = S.items.filter(i => i.room !== r.id && !(!i.room && roomAt(i.x, i.z) === r));
  const ctx = ctxFor(r), p = P(), st = S.style, cx = r.x + r.w / 2, cz = r.z + r.d / 2, area = r.w * r.d;
  const lux = ['luxe', 'indian'].includes(st), panelStyle = ['modern', 'japandi', 'luxe', 'indian', 'midcentury'].includes(st);
  const t = r.type;
  if (t === 'living' || t === 'studio') {
    let ranked = rankSides(ctx).filter(sd => depthOf(ctx, sd.s) >= 2.6); if (!ranked.length) ranked = rankSides(ctx);
    if (t === 'studio') { const bs = rankSides(ctx, 1)[0]; const bed = place(ctx, 'bed_queen', bs.s, .2); if (bed) { place(ctx, 'nightstand', bs.s, 0, { at: bed._u + bed.w / 2 + .3 }); place(ctx, 'wardrobe', PERP[bs.s][0], .8, { w: 1.5 }); } ranked = ranked.filter(sd => sd.s !== bs.s); }
    let sofa = null, sSide = null, big = false, sw = 2;
    for (const sd of ranked) { const len0 = sd.b - sd.a; big = len0 >= 4.2 && depthOf(ctx, sd.s) >= 3.8 && st !== 'minimal' && t !== 'studio';
      for (const w of big ? [2.7] : [clamp(len0 * .5, 1.6, 2.3), 1.6]) { sofa = place(ctx, big ? 'sofa_l' : 'sofa', sd.s, t === 'studio' ? .75 : .5, big ? { w: 2.7, d: 1.7 } : { w }); if (sofa) { sw = w; break; } }
      if (sofa) { sSide = sd; break; } }
    if (!sofa) ceilingLight(ctx, 'ceiling_light');
    if (sofa) {
      const tvSide = ctx.sides[OPP[sSide.s]], depth = depthOf(ctx, sSide.s), len = sSide.b - sSide.a;
      {
        const u = sofa._u;
        const tvW = clamp(len * .45, 1.4, 2.2); let tv = null;
        for (const w of [tvW, 1.6, 1.3]) { if (w > tvW) continue; tv = place(ctx, 'tv_unit', tvSide.s, 0, { at: u, w, gap: panelStyle ? .05 : .01 }); if (tv) break; }
        if (tv && panelStyle && t !== 'studio') for (const w of [Math.min(2.6, (tvSide.b - tvSide.a) * .6), tv.w + .6, tv.w + .3, tv.w + .1]) { if (place(ctx, 'accent_panel', tvSide.s, 0, { at: tv._u, w, h: S.ceiling, ignoreCollide: true, ignoreOcc: true })) break; }
        const sofaD = big ? .95 : sofa.d; const ctD = big ? HT + sofaD + .4 + .3 : HT + sofa.d + .42 + .3;
        const chaise = sSide.ax === 'x' ? (sSide.s === 'N' ? 1 : -1) : (sSide.s === 'W' ? -1 : 1); // world direction of the sofa's local +x along the wall
        const ctp = sidePoint(sSide, big ? u - chaise * .5 : u, big ? HT + .95 + .45 + .3 : ctD); putAt(ctx, 'coffee_table', ctp.x, ctp.z, sSide.rot, { w: big ? 1.0 : Math.min(1.2, sw * .5), ignoreCollide: big });
        const rugP = sidePoint(sSide, u, HT + sofaD * .6 + Math.min(2, depth - 1.4) / 2); putAt(ctx, 'rug', rugP.x, rugP.z, sSide.rot, { force: true, w: Math.min(sw + .6, len - .5), d: clamp(depth - 1.6, 1.4, 2.2), color: p.soft, extra: { color2: p.accent } });
        if (!big) { for (const sgn of [1, -1]) { const ap = sidePoint(sSide, u + sgn * (sw / 2 + .65), ctD); if (putAt(ctx, 'armchair', ap.x, ap.z, sSide.ax === 'x' ? -sgn * Math.PI / 2 : (sgn > 0 ? Math.PI : 0))) break; } }
        const fl = sidePoint(sSide, u - (sofa.w / 2 + .3), HT + .3); putAt(ctx, 'floor_lamp', fl.x, fl.z, 0);
        const st2 = sidePoint(sSide, u + (sofa.w / 2 + .32), HT + .3); putAt(ctx, 'side_table', st2.x, st2.z, 0);
        place(ctx, 'wall_art', sSide.s, 0, { at: u, w: Math.min(1.5, sw * .6), y: 1.45, ignoreOcc: true, ignoreCollide: true });
        const lp = sidePoint(sSide, u, HT + depth / 2); ceilingLight(ctx, lux && t !== 'studio' ? 'chandelier' : 'ceiling_light', lp.x, lp.z);
        if (st === 'indian') { const fp = sidePoint(sSide, u + .1, HT + depth * .55); ceilingLight(ctx, 'ceiling_fan', fp.x, fp.z); }
        const pp = PERP[sSide.s]; place(ctx, 'ac_split', pp[0], .5, { y: S.ceiling - .5, ignoreOcc: true, ignoreCollide: true });
        if (area > 18) place(ctx, 'bookshelf', pp[1], .5, { w: 1.2 }) || place(ctx, 'sideboard', pp[0], .5);
      }
    }
    cornerFree(ctx, 'plant'); curtainsFor(ctx);
  } else if (t === 'bedroom') {
    const kind = area >= 13 && Math.min(r.w, r.d) >= 3.3 ? 'bed_king' : area >= 9 && Math.min(r.w, r.d) >= 2.8 ? 'bed_queen' : 'bed_single';
    let ranked = rankSides(ctx, 1.2).filter(sd => depthOf(ctx, sd.s) >= C[kind].d + .7); if (!ranked.length) ranked = rankSides(ctx, 1.2);
    let bed = null, bs = null; for (const sp of [C[kind].w + 1.1, undefined]) { for (const sd of ranked) { bed = place(ctx, kind, sd.s, .5, { space: sp }); if (bed) { bs = sd; break; } } if (bed) break; }
    if (bed) {
      const u = bed._u; for (const sgn of [-1, 1]) { const ns = place(ctx, 'nightstand', bs.s, 0, { at: u + sgn * (bed.w / 2 + .3), edge: 0 }); if (ns && Math.abs(ns._u - (u + sgn * (bed.w / 2 + .3))) < .15) { const lamp = newItem('table_lamp', { room: r.id, x: ns.x, z: ns.z, rot: ns.rot, y: .55 }); S.items.push(lamp); } else if (ns) { S.items.splice(S.items.indexOf(ns), 1); } }
      place(ctx, 'wall_art', bs.s, 0, { at: u, w: Math.min(1.2, bed.w * .7), h: .6, y: 1.35, ignoreOcc: true, ignoreCollide: true });
      const rp = sidePoint(bs, u, HT + bed.d * .65); putAt(ctx, 'rug', rp.x, rp.z, bs.rot, { force: true, w: bed.w + 1.0, d: 1.7, color: p.soft, extra: { color2: p.accent } });
      const others = [...PERP[bs.s], OPP[bs.s]].map(s => ctx.sides[s]).sort((a, b) => sideScore(b, 2) - sideScore(a, 2));
      let wr = null; for (const sd of others) { const pref = sd.s === OPP[bs.s] ? .5 : (bs.s === 'N' || bs.s === 'W' ? .85 : .15); wr = place(ctx, 'wardrobe', sd.s, pref, { w: clamp((sd.b - sd.a) * .55, 1.2, 2.4), h: Math.min(2.4, S.ceiling - .3) }); if (wr) break; }
      if (area > 12.5) { for (const sd of others) { const dk = place(ctx, 'desk', sd.s, .5, {}) || place(ctx, 'dresser', sd.s, .5); if (dk) { if (dk.kind === 'desk') { const cp = sidePoint(sd, dk._u, HT + dk.d + .1); putAt(ctx, 'office_chair', cp.x, cp.z, sd.rot + Math.PI, { ignoreCollide: true }); } break; } } }
      place(ctx, 'ac_split', OPP[bs.s], .5, { y: S.ceiling - .5, ignoreOcc: true, ignoreCollide: true }) || place(ctx, 'ac_split', PERP[bs.s][0], .5, { y: S.ceiling - .5, ignoreOcc: true, ignoreCollide: true });
      const lp = sidePoint(bs, u, HT + Math.min(depthOf(ctx, bs.s) / 2, bed.d + .5)); ceilingLight(ctx, st === 'indian' ? 'ceiling_fan' : lux ? 'chandelier' : 'pendant', lp.x, lp.z, st === 'indian' || lux ? {} : { h: .5 });
      if (st === 'indian') ceilingLight(ctx, 'ceiling_light', r.x + r.w / 2, r.z + r.d / 2 + (bs.s === 'N' ? .9 : -.9));
    }
    cornerFree(ctx, 'plant', { w: .4, d: .4, h: 1.0 }); curtainsFor(ctx);
  } else if (t === 'kitchen') {
    const ranked = rankSides(ctx, .2); const main = ranked[0]; let second = PERP[main.s].map(s => ctx.sides[s]).sort((a, b) => sideScore(b, .2) - sideScore(a, .2))[0];
    const fr = place(ctx, 'fridge', second.s, main.s === 'N' || main.s === 'W' ? .9 : .1) || place(ctx, 'fridge', main.s, .95); if (fr) fr.h = Math.min(1.85, S.ceiling - .3);
    const counters = [];
    for (const sd of [main, second]) {
      const blocks = sd.ops.filter(op => op.type !== 'window' || op.sill < .95).map(op => [along(op) - op.w / 2 - .05, along(op) + op.w / 2 + .05]).concat(ctx.occ[sd.s]);
      if (sd === second) { const mc = main.c; const inward = main.ax === 'x' ? main.n[1] : main.n[0]; const edge = mc + inward * (HT + .62); blocks.push(inward > 0 ? [-1e9, edge] : [edge, 1e9]); }
      blocks.sort((a, b) => a[0] - b[0]); let u = sd.a + HT; const ivs = [];
      for (const [p0, q] of blocks) { if (p0 > u) ivs.push([u, Math.min(p0, sd.b - HT)]); u = Math.max(u, q); } if (u < sd.b - HT) ivs.push([u, sd.b - HT]);
      for (const [a, b] of ivs) if (b - a >= .6) { const w = r2(b - a - .01), uc = (a + b) / 2; const it = newItem('counter', Object.assign({ room: r.id, w, color2: lux ? '#e9e6e1' : st === 'industrial' ? '#3a3a3a' : '#2b2b2b' }, wallPos(sd, uc, .6))); S.items.push(it); registerPlaced(ctx, it); counters.push({ it, sd, a, b, uc }); }
    }
    const mainC = counters.filter(c => c.sd === main).sort((a, b) => (b.b - b.a) - (a.b - a.a)); const any = mainC[0] || counters[0];
    if (any) {
      const win = any.sd.ops.find(op => op.type === 'window' && along(op) > any.a && along(op) < any.b);
      const su = win ? along(win) : any.a + (any.b - any.a) * .3; const sp = wallPos(any.sd, clamp(su, any.a + .45, any.b - .45), .5, .06); S.items.push(newItem('sink', Object.assign({ room: r.id, y: .9 }, sp)));
      const hc = counters.find(c => c !== any && c.b - c.a >= .9) || any; let hu = hc === any ? (su < (any.a + any.b) / 2 ? any.b - .6 : any.a + .6) : (hc.a + hc.b) / 2; if (hc === any && Math.abs(hu - su) < .9) hu = clamp(su + 1.0, any.a + .4, any.b - .4);
      const hp = wallPos(hc.sd, hu, .52, .04); S.items.push(newItem('hob', Object.assign({ room: r.id, y: .9 }, hp))); const hd = wallPos(hc.sd, hu, .5, .01); S.items.push(newItem('hood', Object.assign({ room: r.id, y: 1.55, h: Math.min(.9, S.ceiling - 1.6) }, hd)));
      for (const c of counters) { const blocks = c.sd.ops.filter(op => op.type === 'window').map(op => [along(op) - op.w / 2 - .05, along(op) + op.w / 2 + .05]); if (c === hc) blocks.push([hu - .5, hu + .5]); blocks.sort((a, b) => a[0] - b[0]); let u = c.a; const ivs = []; for (const [p0, q] of blocks) { if (p0 > u) ivs.push([u, Math.min(p0, c.b)]); u = Math.max(u, q); } if (u < c.b) ivs.push([u, c.b]); for (const [a, b] of ivs) if (b - a >= .4) S.items.push(newItem('wall_cabinet', Object.assign({ room: r.id, w: r2(b - a - .01), y: 1.45, h: Math.min(.75, S.ceiling - 1.5) }, wallPos(c.sd, (a + b) / 2, .35)))); }
      const mw = counters.find(c => c !== hc && c.b - c.a > 1.2) ; if (mw) S.items.push(newItem('microwave', Object.assign({ room: r.id, y: .9 }, wallPos(mw.sd, mw.b - .35, .38, .08))));
    }
    ceilingLight(ctx, 'ceiling_light'); if (area > 11) { const dcx = r.x + r.w / 2, dcz = r.z + r.d / 2; putAt(ctx, 'stool', dcx - .3, dcz, 0); putAt(ctx, 'stool', dcx + .3, dcz, 0); }
  } else if (t === 'dining') {
    const longX = r.w >= r.d, L = longX ? r.w : r.d, Sh = longX ? r.d : r.w;
    if (Sh < 3.4 && L < 3.4) { const tb = putAt(ctx, 'round_table', cx, cz, 0, { w: 1.1, d: 1.1, force: true }); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; putAt(ctx, 'dining_chair', cx + Math.sin(a) * .78, cz + Math.cos(a) * .78, a + Math.PI, { ignoreCollide: true, force: true }); } }
    else {
      const tl = clamp(L - 1.9, 1.2, 2.4), tw = .95; putAt(ctx, 'dining_table', cx, cz, longX ? 0 : Math.PI / 2, { w: tl, d: tw, force: true });
      const n = Math.max(1, Math.floor(tl / .62)); for (let i = 0; i < n; i++) { const off = -tl / 2 + tl / n * (i + .5); for (const sgn of [-1, 1]) { const x = longX ? cx + off : cx + sgn * (tw / 2 + .2), z = longX ? cz + sgn * (tw / 2 + .2) : cz + off; const rot = longX ? (sgn < 0 ? 0 : Math.PI) : (sgn < 0 ? Math.PI / 2 : -Math.PI / 2); putAt(ctx, 'dining_chair', x, z, rot, { force: true, ignoreCollide: true }); } }
      if (L - tl > 1.7) for (const sgn of [-1, 1]) { const x = longX ? cx + sgn * (tl / 2 + .25) : cx, z = longX ? cz : cz + sgn * (tl / 2 + .25); const rot = longX ? (sgn < 0 ? Math.PI / 2 : -Math.PI / 2) : (sgn < 0 ? 0 : Math.PI); putAt(ctx, 'dining_chair', x, z, rot, { force: true, ignoreCollide: true }); }
    }
    const pk = lux ? 'chandelier' : 'pendant'; ceilingLight(ctx, pk, cx, cz, { h: Math.max(.4, S.ceiling - 1.65) });
    const sb = rankSides(ctx).find(sd => !sd.ops.some(o => o.type !== 'window')) || rankSides(ctx)[0]; const sbi = place(ctx, 'sideboard', sb.s, .5, { w: clamp((sb.b - sb.a) * .5, 1.0, 1.8) });
    if (sbi) place(ctx, 'wall_art', sb.s, 0, { at: sbi._u, w: Math.min(1.2, sbi.w * .7), y: 1.4, ignoreOcc: true, ignoreCollide: true });
    cornerFree(ctx, 'plant'); curtainsFor(ctx);
  } else if (t === 'bath') {
    const ranked = rankSides(ctx, .3); const longS = Math.max(r.w, r.d);
    if (area > 6.5 && longS > 2.6) { const ls = ranked.find(sd => sd.b - sd.a > 1.9 && !sd.ops.some(o => o.type !== 'window')); if (ls) place(ctx, 'bathtub', ls.s, .5); }
    else { cornerFree(ctx, 'shower', { w: Math.min(.95, r.w * .45), d: Math.min(.95, r.d * .45) }); }
    let wc = null; for (const sd of ranked) { wc = place(ctx, 'toilet', sd.s, .3); if (wc) break; }
    for (const sd of ranked) { const v = place(ctx, 'vanity', sd.s, .7, { w: Math.min(.9, (sd.b - sd.a) * .45) }); if (v) { place(ctx, 'mirror', sd.s, 0, { at: v._u, w: Math.min(.8, v.w), h: .8, y: 1.1, ignoreOcc: true, ignoreCollide: true }); break; } }
    place(ctx, 'towel_rail', ranked[ranked.length - 1].s, .5, { ignoreOcc: true, ignoreCollide: true });
    place(ctx, 'water_heater', ranked[0].s, .85, { y: S.ceiling - .75, ignoreOcc: true, ignoreCollide: true }); ceilingLight(ctx, 'ceiling_light', undefined, undefined, { w: .3, d: .3 });
  } else if (t === 'study') {
    const ws = Object.values(ctx.sides).find(sd => sd.ops.some(o => o.type === 'window')) || rankSides(ctx)[0]; const dk = place(ctx, 'desk', ws.s, .5, { w: Math.min(1.5, (ws.b - ws.a) * .6), ignoreOcc: false });
    if (dk) { const cp = sidePoint(ws, dk._u, HT + dk.d + .1); putAt(ctx, 'office_chair', cp.x, cp.z, ws.rot + Math.PI, { ignoreCollide: true }); }
    const bs = rankSides(ctx).find(sd => sd !== ws); if (bs) place(ctx, 'bookshelf', bs.s, .5, { w: Math.min(1.6, (bs.b - bs.a) * .6), h: Math.min(2.2, S.ceiling - .3) });
    putAt(ctx, 'armchair', cx, cz, 0) ; cornerFree(ctx, 'floor_lamp'); ceilingLight(ctx, 'ceiling_light'); curtainsFor(ctx);
  } else if (t === 'balcony') {
    const ls = rankSides(ctx, 0)[0]; const a = place(ctx, 'lounge_chair', ls.s, .3); const b = place(ctx, 'lounge_chair', ls.s, .7); if (a) { const sp = sidePoint(ls, (a._u + (b ? b._u : a._u + .9)) / 2, HT + .3); putAt(ctx, 'side_table', sp.x, sp.z, 0, { w: .45, d: .45, h: .45 }); }
    cornerFree(ctx, 'plant'); cornerFree(ctx, 'plant', { w: .4, d: .4, h: .9 }); ceilingLight(ctx, 'ceiling_light', undefined, undefined, { w: .3, d: .3 });
  } else if (t === 'utility') {
    const ls = rankSides(ctx)[0]; place(ctx, 'washing_machine', ls.s, .2); place(ctx, 'counter', ls.s, .7, { w: Math.min(1.2, (ls.b - ls.a) - 1) }); ceilingLight(ctx, 'ceiling_light', undefined, undefined, { w: .3, d: .3 });
  } else if (t === 'foyer' || t === 'passage') {
    const ls = rankSides(ctx)[0]; if (Math.min(r.w, r.d) > 1.4) { const sc = place(ctx, 'shoe_cabinet', ls.s, .5, { w: Math.min(1.2, (ls.b - ls.a) * .4), d: .32 }); if (sc) place(ctx, 'mirror', ls.s, 0, { at: sc._u, y: 1.15, ignoreOcc: true, ignoreCollide: true }); }
    const n = Math.max(1, Math.round(Math.max(r.w, r.d) / 3)); for (let i = 0; i < n; i++) { const f = (i + .5) / n; ceilingLight(ctx, 'ceiling_light', r.w > r.d ? r.x + r.w * f : cx, r.w > r.d ? cz : r.z + r.d * f, { w: .3, d: .3 }); }
    if (Math.min(r.w, r.d) > 1.4) cornerFree(ctx, 'plant', { w: .4, d: .4, h: 1.0 });
  } else if (t === 'pooja') {
    const ls = rankSides(ctx)[0]; place(ctx, 'sideboard', ls.s, .5, { w: Math.min(1.2, (ls.b - ls.a) * .7), h: .9, color: p.wood }); place(ctx, 'wall_sconce', ls.s, .2, { ignoreOcc: true, ignoreCollide: true }); place(ctx, 'wall_sconce', ls.s, .8, { ignoreOcc: true, ignoreCollide: true }); ceilingLight(ctx, 'pendant', undefined, undefined, { h: .5 });
  } else { ceilingLight(ctx, 'ceiling_light'); cornerFree(ctx, 'plant'); curtainsFor(ctx); }
  for (const it of S.items) delete it._u;
}
function designAll() {
  if (!S.rooms.length) { toast('Add rooms first — upload a plan or pick a template'); return; }
  for (const r of S.rooms) { r.type = TYPES.includes(r.type) && r.type !== 'other' ? r.type : roomType(r.name); finishRoom(r); }
  S.items = S.items.filter(i => i.custom); for (const r of S.rooms) furnish(r);
  commit(`Designed ${S.rooms.length} rooms in ${P().label} style`); log('Designer', `Furnished ${S.rooms.length} rooms in ${P().label} style with ${S.items.length} pieces. Ask for changes below.`);
  if (S.taste.trim() && aiReady) runPrompt(`Refine the whole home to match my taste: ${S.taste}. Keep the layout; adjust colours, finishes, lighting and add or swap pieces where it helps.`);
}
function restyle(key) { if (!STYLES[key]) return; S.style = key; for (const r of S.rooms) finishRoom(r); for (const it of S.items) { if (!it.custom) { delete it.color; if (!['rug', 'counter'].includes(it.kind)) delete it.color2; } } }

// ---------------- Prompt → actions ----------------
let sample = null, aiReady = false;
const KINDS = Object.keys(C).filter(k => !['photo', 'model'].includes(k));
function sceneJSON() {
  return JSON.stringify({ ceiling: S.ceiling, style: S.style, taste: S.taste, light: S.light,
    rooms: S.rooms.map(r => ({ id: r.id, name: r.name, type: r.type, x: r2(r.x), z: r2(r.z), w: r2(r.w), d: r2(r.d), floor: r.floor, wall: r.wall, cove: !!r.cove })),
    openings: S.openings.map(o => ({ id: o.id, type: o.type, x: r2(o.x), z: r2(o.z), axis: o.axis, w: o.w, h: o.h, sill: o.sill })),
    items: S.items.map(i => ({ id: i.id, kind: i.kind, name: i.name, room: i.room, x: r2(i.x), z: r2(i.z), rot: r2(i.rot || 0), w: i.w, d: i.d, h: i.h, y: i.y, color: i.color })) });
}
function promptText(user) {
  return `You are the design engine inside a 3D home interior planner. Turn the user's request into edit operations on the home below.
Units are metres. Plan coordinates: x grows to the right (east), z grows downward (south); the top of the plan is z=0. Each room is an axis-aligned rectangle at (x,z) with width w (along x) and depth d (along z). Walls sit on room edges.
Item rotation "rot" is radians about the vertical axis: rot 0 = back against the north (low z) wall, facing south (+z); PI/2 = facing east (+x); PI = facing north; -PI/2 = facing west. Item x,z is the centre of its footprint; w is width, d depth, h height; y is mounting height for wall items.
Item kinds (default w,d,h): ${KINDS.map(k => `${k}(${C[k].w},${C[k].d},${C[k].h})`).join(', ')}.
Styles: ${Object.entries(STYLES).map(([k, v]) => k + '=' + v.label).join(', ')}. Floor finishes: ${Object.keys(FLOORS).join(', ')}.
Current home: ${sceneJSON()}

Reply with ONLY one JSON object, no prose around it: {"reply":"one or two friendly sentences telling the user what you changed","ops":[...]}
Operations:
{"op":"add","kind":K,"room":roomId,"near":"N|S|E|W|center|corner","w":?,"d":?,"h":?,"y":?,"color":"#hex","color2":"#hex","name":?} — "near" places it against that wall of the room automatically avoiding doors and other pieces; or give exact "x","z","rot" instead of "near".
{"op":"move","id":itemId,"x":?,"z":?,"rot":?}
{"op":"update","id":itemId, any of "w","d","h","y","rot","color","color2","name"}
{"op":"remove","id":itemId}
{"op":"finish","room":roomId or "all","floor":finish,"wall":"#hex","cove":true|false}
{"op":"style","style":key} — re-colours everything to a style palette, keeps the layout
{"op":"furnish","room":roomId or "all"} — automatic layout from scratch for that room's type
{"op":"lighting","tod":0-24,"warmth":2200-6000,"level":0-2,"on":true|false}
{"op":"ceiling","height":metres}
{"op":"room","id":existingId?,"name":?,"type":?,"x":?,"z":?,"w":?,"d":?} — create or edit a room
{"op":"removeRoom","id":roomId}
{"op":"opening","type":"door|window|slider|opening","room":roomId,"side":"N|S|E|W","at":0..1 along that wall,"w":?,"h":?,"sill":?}
{"op":"walkthrough"} — start the walkthrough preview
Design rules: keep 0.75 m walkways, never block doors, keep pieces inside their room and off each other, pair items sensibly (bed + nightstands, sofa facing TV, chairs around tables), choose colours that fit the style and the user's taste, use real ids from the home. If the request is vague, make tasteful, confident choices.
User taste notes: ${S.taste || '(none)'}
User request: ${user}`;
}
function parseJSON(text) { const a = text.indexOf('{'), b = text.lastIndexOf('}'); if (a < 0 || b < a) throw new Error('no json'); return JSON.parse(text.slice(a, b + 1)); }
function applyOps(ops) {
  let n = 0, walkAfter = false;
  for (const op of ops || []) { try { if (op.op === 'walkthrough') { walkAfter = true; continue; } applyOp(op); n++; } catch (e) { console.warn('op failed', op, e); } }
  return { n, walkAfter };
}
function applyOp(op) {
  const rm = op.room && op.room !== 'all' ? room(op.room) || S.rooms.find(r => r.name.toLowerCase() === String(op.room).toLowerCase()) : null;
  switch (op.op) {
    case 'add': {
      if (!C[op.kind] || ['photo', 'model'].includes(op.kind)) { const a = S.assets.find(x => x.name.toLowerCase() === String(op.kind).toLowerCase()); if (a) { addAsset(a, rm); } return; }
      const d = C[op.kind]; const o = { w: op.w, d: op.d, h: op.h, y: op.y, color: op.color }; for (const k in o) if (o[k] === undefined || o[k] === null) delete o[k];
      let it = null; const r = rm || (op.x !== undefined ? roomAt(op.x, op.z) : S.rooms[0]); if (!r) return; const ctx = ctxFor(r);
      if (op.x !== undefined && op.z !== undefined) it = putAt(ctx, op.kind, op.x, op.z, op.rot || 0, Object.assign({ force: true }, o));
      else if (['N', 'S', 'E', 'W'].includes(op.near)) it = place(ctx, op.kind, op.near, .5, o) || place(ctx, op.kind, op.near, .5, Object.assign({ ignoreOcc: true }, o));
      else if (op.near === 'corner') it = cornerFree(ctx, op.kind, o);
      else if (d.mount === 'ceil') it = ceilingLight(ctx, op.kind, undefined, undefined, o);
      if (!it && d.wall && op.near !== 'center') { for (const sd of rankSides(ctx)) { it = place(ctx, op.kind, sd.s, .5, o); if (it) break; } }
      if (!it) it = putAt(ctx, op.kind, r.x + r.w / 2, r.z + r.d / 2, op.rot || 0, Object.assign({ force: true }, o));
      if (it) { if (op.color2) it.color2 = op.color2; if (op.name) it.name = op.name; delete it._u; }
      break;
    }
    case 'move': { const it = item(op.id); if (!it) return; if (op.x !== undefined) it.x = +op.x; if (op.z !== undefined) it.z = +op.z; if (op.rot !== undefined) it.rot = +op.rot; it.room = roomAt(it.x, it.z)?.id; break; }
    case 'update': { const it = item(op.id); if (!it) return; for (const k of ['w', 'd', 'h', 'y', 'rot']) if (op[k] !== undefined) it[k] = +op[k]; for (const k of ['color', 'color2', 'name']) if (op[k]) it[k] = String(op[k]); break; }
    case 'remove': { S.items = S.items.filter(i => i.id !== op.id); break; }
    case 'finish': { for (const r of op.room === 'all' || !rm ? S.rooms : [rm]) { if (op.floor && FLOORS[op.floor]) r.floor = op.floor; if (op.wall) r.wall = op.wall; if (op.cove !== undefined) r.cove = !!op.cove; } break; }
    case 'style': restyle(op.style); break;
    case 'furnish': { for (const r of op.room === 'all' || !rm ? S.rooms : [rm]) { finishRoom(r); furnish(r); } break; }
    case 'lighting': { const L = S.light; if (op.tod !== undefined) L.tod = clamp(+op.tod, 0, 24); if (op.warmth !== undefined) L.K = clamp(+op.warmth, 2200, 6000); if (op.level !== undefined) L.lint = clamp(+op.level, 0, 2); if (op.on !== undefined) L.on = !!op.on; syncControls(); break; }
    case 'ceiling': S.ceiling = clamp(+op.height, 2.2, 6); syncControls(); break;
    case 'room': { let r = op.id && room(op.id); if (!r) { r = { id: uid('r'), name: op.name || 'Room', type: op.type || roomType(op.name), x: 0, z: 0, w: 3, d: 3 }; S.rooms.push(r); } for (const k of ['x', 'z', 'w', 'd']) if (op[k] !== undefined) r[k] = +op[k]; if (op.name) r.name = op.name; if (op.type && TYPES.includes(op.type)) r.type = op.type; break; }
    case 'removeRoom': S.rooms = S.rooms.filter(r => r.id !== op.id); S.items = S.items.filter(i => i.room !== op.id); break;
    case 'opening': { if (!rm || !OPD[op.type]) return; const sd = sides(rm).find(s => s.s === op.side); if (!sd) return; const d = OPD[op.type]; const o = { id: uid('o'), type: op.type, axis: sd.ax, w: op.w || d.w, h: op.h || d.h, sill: op.sill ?? d.sill }; const u = clamp(sd.a + (op.at ?? .5) * (sd.b - sd.a), sd.a + o.w / 2, sd.b - o.w / 2); if (o.axis === 'x') { o.x = u; o.z = sd.c; } else { o.z = u; o.x = sd.c; } S.openings.push(o); break; }
  }
}
async function runPrompt(text) {
  text = text.trim(); if (!text) return; log('You', text); const btn = $('#psend'); btn.disabled = true; btn.textContent = 'Designing…';
  try {
    if (aiReady) {
      let res; try { res = await sample(promptText(text), { modelTier: 'default' }); } catch (e) { if (e && e.code === 'not_granted') { aiReady = false; setAI(false); } throw e; }
      const j = parseJSON(res.text); const { n, walkAfter } = applyOps(j.ops); commit(`Applied ${n} change${n === 1 ? '' : 's'}`); log('Designer', j.reply || `Applied ${n} changes.`); if (walkAfter) startTour({ record: false });
    } else localPrompt(text);
  } catch (e) { console.warn(e); log('Designer', aiReady ? 'Claude could not finish that one — trying the built-in commands instead.' : 'Sorry, something went wrong.'); try { localPrompt(text); } catch (_) {} }
  finally { btn.disabled = false; btn.textContent = 'Design'; }
}
// offline understanding of common commands
const SYN = [['sofa_l', /sectional|l[- ]?shaped|l[- ]sofa|corner sofa/], ['sofa', /sofa|couch|settee/], ['armchair', /arm ?chair|accent chair/], ['ottoman', /ottoman|pouf/], ['coffee_table', /coffee table|centre table|center table/], ['side_table', /side table|end table/], ['tv_wall', /wall[- ]?mounted tv|tv on (the )?wall/], ['tv_unit', /\btv\b|television|tv unit|media unit/], ['accent_panel', /panel|fluted|slat/], ['bookshelf', /book ?shel|book ?case|shelving/], ['rug', /\brug|carpet\b/], ['plant', /plant|greenery|tree/], ['wall_art', /\bart\b|painting|artwork|frame/], ['mirror', /mirror/], ['curtains', /curtain|drape/], ['round_table', /round (dining )?table/], ['dining_table', /dining table|table for/], ['dining_chair', /dining chair|chairs/], ['sideboard', /sideboard|console|buffet|crockery/], ['bed_king', /king/], ['bed_single', /single bed|kids? bed/], ['bed_queen', /\bbed\b/], ['nightstand', /night ?stand|bedside/], ['wardrobe', /wardrobe|closet|almirah|cupboard/], ['dresser', /dresser|chest of drawers/], ['desk', /desk|work ?station|study table/], ['office_chair', /office chair|desk chair/], ['table_lamp', /table lamp|bedside lamp/], ['floor_lamp', /floor lamp|standing lamp|lamp/], ['chandelier', /chandelier/], ['pendant', /pendant|hanging light/], ['ceiling_fan', /\bfan\b/], ['wall_sconce', /sconce|wall light/], ['ceiling_light', /ceiling light|light fixture|downlight/], ['ac_split', /\bac\b|air ?con/], ['fridge', /fridge|refrigerator/], ['washing_machine', /washing machine|washer/], ['dishwasher', /dishwasher/], ['microwave', /microwave/], ['oven', /oven/], ['hood', /hood|chimney/], ['counter', /counter|kitchen cabinet/], ['wall_cabinet', /wall cabinet|overhead cabinet/], ['stool', /stool/], ['bathtub', /bath ?tub/], ['shower', /shower/], ['toilet', /toilet|\bwc\b|commode/], ['vanity', /vanity|wash ?basin|basin/], ['lounge_chair', /lounge chair|deck chair|outdoor chair/], ['shoe_cabinet', /shoe/], ['water_heater', /geyser|water heater/]];
const COLORS = { white: '#f4f3ef', 'off white': '#efeadf', ivory: '#f2ecdc', cream: '#efe6d2', beige: '#d9c8ab', sand: '#d6c2a0', taupe: '#a39282', grey: '#9a9a98', gray: '#9a9a98', 'light grey': '#cfcfcc', charcoal: '#3a3b3d', black: '#161616', sage: '#a7b59b', olive: '#6f7442', green: '#4c6b4a', emerald: '#1f5b45', forest: '#2f4a35', mint: '#bfe0cf', teal: '#2c6e6a', blue: '#4f6f95', navy: '#1f2f4a', 'powder blue': '#b8cde0', terracotta: '#b8664a', rust: '#9a4a2a', orange: '#d0773a', mustard: '#c99a2e', yellow: '#e3c04a', gold: '#c9a64b', blush: '#e5c2bb', pink: '#d99aa0', red: '#9b2f2f', burgundy: '#5e1f2a', maroon: '#5e1f2a', purple: '#5e4a7a', lavender: '#b9addb', brown: '#6b4a32', walnut: '#5b3a24', oak: '#b88a5c', natural: '#c8a77e', clay: '#c48a6a', peach: '#f0c2a0' };
function colorIn(t) { let best = null; for (const k of Object.keys(COLORS)) { const i = t.indexOf(k); if (i >= 0 && (!best || k.length > best.k.length)) best = { k, i }; } const hex = t.match(/#[0-9a-f]{6}\b/); return hex ? hex[0] : best ? COLORS[best.k] : null; }
function roomIn(t) {
  let best = null; for (const r of S.rooms) { const n = r.name.toLowerCase(); if (t.includes(n) && (!best || n.length > best.len)) best = { r, len: n.length }; } if (best) return best.r;
  const tw = [['living', /living|lounge|hall/], ['bedroom', /master/], ['bedroom', /bedroom|bed room/], ['kitchen', /kitchen/], ['dining', /dining/], ['bath', /bath|toilet|washroom/], ['study', /study|office/], ['balcony', /balcony/], ['utility', /utility|laundry/], ['foyer', /foyer|entrance/]];
  for (const [ty, re] of tw) if (re.test(t)) return S.rooms.find(r => r.type === ty); return null;
}
function localPrompt(text) {
  const t = text.toLowerCase(); const ops = []; const r = roomIn(t); const msgs = [];
  for (const [k, v] of Object.entries(STYLES)) if (t.includes(v.label.toLowerCase()) || t.includes(k) || (k === 'scandi' && t.includes('scandinavian')) || (k === 'luxe' && /luxur/.test(t)) || (k === 'midcentury' && /mid[- ]?century/.test(t)) || (k === 'indian' && /indian|ethnic/.test(t))) { ops.push({ op: 'style', style: k }); msgs.push(`switched to ${v.label}`); break; }
  if (/\b(design|furnish|auto[- ]?layout|fill)\b/.test(t)) { ops.push({ op: 'furnish', room: r ? r.id : 'all' }); msgs.push(`furnished ${r ? r.name : 'every room'}`); }
  const fin = Object.keys(FLOORS).find(f => t.includes(f.replace('_', ' ')) || t.includes(FLOORS[f].toLowerCase())) || (/wood(en)? floor/.test(t) ? 'oak' : /tile/.test(t) ? 'tile_grey' : null);
  if (fin && /floor|flooring/.test(t)) { ops.push({ op: 'finish', room: r ? r.id : 'all', floor: fin }); msgs.push(`${FLOORS[fin].toLowerCase()} floor`); }
  const col = colorIn(t);
  if (col && /wall|paint/.test(t)) { ops.push({ op: 'finish', room: r ? r.id : 'all', wall: col }); msgs.push('painted the walls'); }
  if (/cove|false ceiling|profile light/.test(t)) { ops.push({ op: 'finish', room: r ? r.id : 'all', cove: !/no |remove|without/.test(t) }); msgs.push('cove lighting'); }
  const ch = t.match(/ceiling (?:height )?(?:to |of |at )?(\d+(?:\.\d+)?)\s*(m|ft|feet|')?/); if (ch) { let h = +ch[1]; if (/ft|feet|'/.test(ch[2] || '') || h > 6) h *= .3048; ops.push({ op: 'ceiling', height: h }); msgs.push(`ceiling ${h.toFixed(2)} m`); }
  const tod = /night/.test(t) ? 21 : /evening|sunset|dusk/.test(t) ? 18.3 : /morning|sunrise/.test(t) ? 8 : /noon|midday|afternoon/.test(t) ? 13 : null; if (tod !== null && /render|show|make it|set|light|view|time/.test(t)) { ops.push({ op: 'lighting', tod }); msgs.push('changed time of day'); }
  if (/warm(er)? light/.test(t)) ops.push({ op: 'lighting', warmth: 2700, on: true }); if (/cool(er)? light|daylight bulbs|white light/.test(t)) ops.push({ op: 'lighting', warmth: 5000, on: true });
  if (/brighter|more light/.test(t)) ops.push({ op: 'lighting', level: Math.min(2, S.light.lint + .4), on: true }); if (/dimmer|less light|moody/.test(t)) ops.push({ op: 'lighting', level: Math.max(.2, S.light.lint - .4) });
  const kind = (SYN.find(([, re]) => re.test(t)) || [])[0];
  if (kind && /\b(add|place|put|insert|include|want|need|give)\b/.test(t)) { const cnt = +(t.match(/\b(\d)\b/)?.[1] || 1); for (let i = 0; i < Math.min(cnt, 8); i++) ops.push({ op: 'add', kind, room: (r || selRoom() || S.rooms[0] || {}).id, color: col && !/wall/.test(t) ? col : undefined }); msgs.push(`added ${cnt > 1 ? cnt + ' × ' : ''}${C[kind].label.toLowerCase()}`); }
  else if (kind && /\b(remove|delete|get rid|take out|no)\b/.test(t)) { const victims = S.items.filter(i => i.kind === kind && (!r || i.room === r.id)); victims.forEach(v => ops.push({ op: 'remove', id: v.id })); msgs.push(`removed ${victims.length} ${C[kind].label.toLowerCase()}`); }
  else if (kind && col && /\b(make|colou?r|change|paint|in)\b/.test(t)) { S.items.filter(i => i.kind === kind && (!r || i.room === r.id)).forEach(v => ops.push({ op: 'update', id: v.id, color: col })); msgs.push(`recoloured ${C[kind].label.toLowerCase()}`); }
  if (/walk ?through|tour|video/.test(t)) ops.push({ op: 'walkthrough' });
  if (!ops.length) { log('Designer', aiReady ? 'I could not work that out.' : 'Without Claude I understand commands like “add a plant in the bedroom”, “sage green walls in the living room”, “walnut floor”, “make it Japandi”, “furnish the kitchen”, “night render”. Open this in Claude for free-form design prompts.'); return; }
  const { n, walkAfter } = applyOps(ops); commit(`Applied ${n} change${n === 1 ? '' : 's'}`); log('Designer', msgs.length ? msgs.join(', ').replace(/^./, c => c.toUpperCase()) + '.' : 'Done.'); if (walkAfter) startTour({ record: false });
}
const selRoom = () => sel && (sel.t === 'room' ? room(sel.id) : sel.t === 'item' ? room(item(sel.id)?.room) : null);

// ---------------- Claude: reading plans and photos ----------------
function setAI(ok) { aiReady = ok; const el = $('#aiState'); el.classList.toggle('ok', ok); el.querySelector('span').textContent = ok ? 'Claude: ready' : 'Claude: offline · basic commands'; $('#readPlan').disabled = !ok || !S.plan.has; }
async function initAI() {
  if (!window.claude || !window.claude.use) { setAI(false); return; }
  const to = setTimeout(() => { if (!aiReady) setAI(false); }, 12000);
  try { sample = await window.claude.use('sample'); clearTimeout(to); setAI(!!sample); } catch (e) { setAI(false); }
  try { downloads = await window.claude.use('downloads'); } catch (e) { downloads = null; }
}
async function imageBlob(url, max = 1568, type = 'image/jpeg') {
  const im = await loadImg(url); const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return { blob: await new Promise(r => c.toBlob(r, type, .9)), w: c.width, h: c.height, k };
}
const loadImg = url => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
async function readPlan() {
  if (!aiReady || !BLOBS.plan) return; const btn = $('#readPlan'); btn.disabled = true; btn.textContent = 'Reading plan…'; status('Claude is reading the floor plan…');
  try {
    const { blob, w, h } = await imageBlob(BLOBS.plan, 1568); const k = S.plan.iw / w; // stored image px per sent px
    const q = `This image (${w}×${h} px) is a residential floor plan, drawing or hand sketch. Read it like an architect and return the rooms, doors and windows as rectangles in metres.
Use any written dimensions (feet-inches or metres) to fix the scale; otherwise assume a standard interior door is 0.9 m wide. Convert feet to metres.
Coordinates: choose the top-left corner of the building's outer wall as origin; x grows right, z grows down. Every room is an axis-aligned rectangle {x,z,w,d} measured to wall centre lines, and adjacent rooms must share exactly the same edge coordinate (no gaps, no overlaps). Include balconies, passages, utility and toilets.
Openings sit exactly on a room edge: give their centre {x,z}, axis "x" for a wall that runs left-right (constant z) or "z" for a wall that runs up-down (constant x), width w in metres, and type door, window, slider (sliding glass door) or opening (doorless archway).
Also give px_per_m (image pixels per metre) and origin_px [x,y] (the pixel where your origin is) so the drawing can be overlaid.
Room type must be one of: ${TYPES.join(', ')}.
Reply with ONLY JSON: {"px_per_m":n,"origin_px":[x,y],"ceiling":n|null,"rooms":[{"name":"","type":"","x":0,"z":0,"w":0,"d":0}],"openings":[{"type":"door","x":0,"z":0,"axis":"x","w":0.9}],"notes":"anything uncertain"}`;
    const res = await sample(q, { images: [blob], modelTier: 'complex' }); const j = parseJSON(res.text);
    if (!Array.isArray(j.rooms) || !j.rooms.length) throw new Error('no rooms');
    // snap nearly-equal edges together
    const xs = [], zs = []; for (const r of j.rooms) { xs.push(+r.x, +r.x + +r.w); zs.push(+r.z, +r.z + +r.d); }
    const cl = arr => { const s = [...arr].sort((a, b) => a - b), groups = []; for (const v of s) { const g = groups[groups.length - 1]; if (g && v - g[g.length - 1] < .15) g.push(v); else groups.push([v]); } return v => { const g = groups.find(g => g.some(x => Math.abs(x - v) < 1e-9)); return r2(g.reduce((a, b) => a + b, 0) / g.length); }; };
    const fx = cl(xs), fz = cl(zs);
    S.rooms = j.rooms.map(r => { const x0 = fx(+r.x), x1 = fx(+r.x + +r.w), z0 = fz(+r.z), z1 = fz(+r.z + +r.d); return { id: uid('r'), name: String(r.name || 'Room').slice(0, 40), type: TYPES.includes(r.type) ? r.type : roomType(r.name), x: x0, z: z0, w: r2(x1 - x0), d: r2(z1 - z0) }; }).filter(r => r.w > .4 && r.d > .4);
    S.openings = []; for (const o of j.openings || []) { const type = OPD[o.type] ? o.type : 'door'; const op = { id: uid('o'), type, axis: o.axis === 'z' ? 'z' : 'x', x: +o.x, z: +o.z, w: clamp(+o.w || OPD[type].w, .5, 5), h: OPD[type].h, sill: OPD[type].sill }; const ns = nearestSide(op.x, op.z, .6); if (ns) { op.axis = ns.sd.ax; if (op.axis === 'x') op.z = ns.sd.c; else op.x = ns.sd.c; } S.openings.push(op); }
    if (j.px_per_m > 0 && Array.isArray(j.origin_px)) { const ppm = j.px_per_m * k; S.plan.ppm = ppm; S.plan.ox = -j.origin_px[0] * k / ppm; S.plan.oy = -j.origin_px[1] * k / ppm; }
    if (j.ceiling > 2 && j.ceiling < 6) S.ceiling = +j.ceiling; S.items = S.items.filter(i => i.custom && roomAt(i.x, i.z));
    for (const r of S.rooms) finishRoom(r); syncControls(); commit(`Read ${S.rooms.length} rooms and ${S.openings.length} openings`); fitPlan();
    log('Designer', `I read ${S.rooms.length} rooms and ${S.openings.length} doors/windows from your plan.${j.notes ? ' Note: ' + String(j.notes).slice(0, 220) : ''} Check them on the plan — drag corners to fix any wall — then press “Design my home”.`);
  } catch (e) { console.warn(e); log('Designer', 'I could not read that plan reliably. Use “Set scale” and trace rooms with the Room tool — it only takes a minute.'); }
  finally { btn.textContent = 'Read plan with Claude'; setAI(aiReady); }
}
// background removal: flood-fill from the border with colour tolerance
async function cutout(url) {
  const im = await loadImg(url); const k = Math.min(1, 900 / Math.max(im.width, im.height)); const w = Math.round(im.width * k), h = Math.round(im.height * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(im, 0, 0, w, h); const d = g.getImageData(0, 0, w, h), px = d.data;
  const samp = []; for (const [x, y] of [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3], [w >> 1, 2], [2, h >> 1], [w - 3, h >> 1]]) { const i = (y * w + x) * 4; samp.push([px[i], px[i + 1], px[i + 2]]); }
  const tol = 42 * 42 * 3, seen = new Uint8Array(w * h), st = [];
  const near = i => samp.some(s => (px[i] - s[0]) ** 2 + (px[i + 1] - s[1]) ** 2 + (px[i + 2] - s[2]) ** 2 < tol);
  for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
  while (st.length) { const p = st.pop(); if (seen[p]) continue; if (!near(p * 4)) continue; seen[p] = 1; px[p * 4 + 3] = 0; const x = p % w, y = (p / w) | 0; if (x > 0) st.push(p - 1); if (x < w - 1) st.push(p + 1); if (y > 0) st.push(p - w); if (y < h - 1) st.push(p + w); }
  let x0 = w, y0 = h, x1 = 0, y1 = 0, kept = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]) { kept++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (kept < w * h * .03) { g.drawImage(im, 0, 0, w, h); return { url: c.toDataURL('image/png'), aspect: w / h, removed: false }; }
  g.putImageData(d, 0, 0); const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, -x0, -y0);
  return { url: o.toDataURL('image/png'), aspect: o.width / o.height, removed: true };
}
async function photoAsset(file) {
  const url = await fileURL(file); const cut = await cutout(url);
  const a = { id: uid('a'), name: file.name.replace(/\.[^.]+$/, '').slice(0, 30) || 'My piece', kind: 'photo', w: 1, d: .6, h: 1 / cut.aspect, color: null, color2: null, mode: 'model' };
  showModal(`<h2>New asset from photo</h2><img id="cutImg" alt="Cut-out preview"><p class="hint" id="aiNote">${aiReady ? 'Claude is identifying the piece, its size and colours…' : 'Pick what it is and its real size. Open in Claude to have this filled in automatically.'}</p>
  <div class="grid2"><div><label>Name</label><input id="aN"></div><div><label>Closest 3D type</label><select id="aK"></select></div></div>
  <div class="grid3"><div><label>Width m</label><input id="aW" type="number" step=".01"></div><div><label>Depth m</label><input id="aD" type="number" step=".01"></div><div><label>Height m</label><input id="aH" type="number" step=".01"></div></div>
  <div class="row"><div><label>Main colour</label><input id="aC" type="color"></div><div><label>Second colour</label><input id="aC2" type="color"></div><div><label>Show as</label><select id="aM"><option value="model">3D model in your colours</option><option value="photo">Photo cut-out (exact look)</option></select></div></div>
  <div class="row" style="margin-top:12px"><button id="aCancel">Cancel</button><button class="pri" id="aAdd">Add to room</button></div>`);
  $('#cutImg').src = cut.url; $('#aK').innerHTML = KINDS.map(k => `<option value="${k}">${esc(C[k].label)}</option>`).join('');
  const fill = () => { $('#aN').value = a.name; $('#aK').value = a.kind === 'photo' ? 'armchair' : a.kind; $('#aW').value = r2(a.w); $('#aD').value = r2(a.d); $('#aH').value = r2(a.h); $('#aC').value = a.color || '#8a7a66'; $('#aC2').value = a.color2 || '#3a3a3a'; $('#aM').value = a.mode; };
  fill(); $('#aCancel').onclick = hideModal;
  $('#aAdd').onclick = () => { const k = $('#aK').value; BLOBS[a.id] = cut.url; const asset = { id: a.id, name: $('#aN').value || 'My piece', base: k, kind: $('#aM').value === 'photo' ? 'photo' : k, photo: a.id, w: +$('#aW').value || C[k].w, d: +$('#aD').value || C[k].d, h: +$('#aH').value || C[k].h, color: $('#aC').value, color2: $('#aC2').value }; S.assets.push(asset); hideModal(); addAsset(asset, selRoom()); commit(`Added ${asset.name}`); };
  if (aiReady) {
    try {
      const { blob } = await imageBlob(url, 1024);
      const res = await sample(`Identify the main furniture, lighting, appliance or decor item in this photo for a 3D interior planner. Choose the closest kind from: ${KINDS.join(', ')}. Estimate its real-world size in metres and its two main colours as hex. Reply with ONLY JSON: {"kind":"","name":"short product-style name","w":0,"d":0,"h":0,"color":"#hex","color2":"#hex","material":"","notes":""}`, { images: [blob], modelTier: 'default' });
      const j = parseJSON(res.text); if (C[j.kind]) a.kind = j.kind; a.name = String(j.name || a.name).slice(0, 40); for (const k of ['w', 'd', 'h']) if (+j[k] > 0) a[k] = +j[k]; if (/^#[0-9a-f]{6}$/i.test(j.color)) a.color = j.color; if (/^#[0-9a-f]{6}$/i.test(j.color2)) a.color2 = j.color2;
      if ($('#aN')) { fill(); $('#aNote').textContent = `Claude: ${C[a.kind]?.label || 'item'}${j.material ? ', ' + String(j.material).slice(0, 40) : ''}. Adjust anything before adding.`; }
    } catch (e) { if ($('#aNote')) $('#aNote').textContent = 'Could not identify it automatically — fill in the details.'; }
  }
}
function addAsset(a, r) {
  r = r || S.rooms[0]; const it = { id: uid('i'), kind: a.kind, custom: a.id, name: a.name, w: a.w, d: a.d, h: a.h, color: a.color, color2: a.color2, rot: 0, x: 0, z: 0 };
  if (a.kind === 'photo') { it.photo = a.photo; it.d = Math.max(.05, a.d); } if (a.kind === 'model') it.src = a.src;
  if (r) { const ctx = ctxFor(r); const d = C[a.kind]; let placed = null; if (d && d.wall) for (const sd of rankSides(ctx)) { placed = place(ctx, a.kind, sd.s, .5, { w: it.w, d: it.d, h: it.h }); if (placed) break; } if (placed) { S.items.splice(S.items.indexOf(placed), 1); Object.assign(it, { x: placed.x, z: placed.z, rot: placed.rot }); } else { it.x = r.x + r.w / 2; it.z = r.z + r.d / 2; } it.room = r.id; }
  S.items.push(it); sel = { t: 'item', id: it.id }; return it;
}
async function importGLB(file) {
  const buf = await file.arrayBuffer(); const key = uid('g'); BLOBS[key] = await fileURL(new Blob([buf], { type: 'model/gltf-binary' }));
  try {
    const scn = await new Promise((res, rej) => new T.GLTFLoader().parse(buf, '', g => res(g.scene), rej)); glbCache[key] = scn;
    const sz = new T.Box3().setFromObject(scn).getSize(new T.Vector3()); let k = 1; const mx = Math.max(sz.x, sz.y, sz.z); if (mx > 100) k = .001; else if (mx > 12) k = .01;
    const a = { id: key, name: file.name.replace(/\.[^.]+$/, '').slice(0, 30), kind: 'model', src: key, w: r2(sz.x * k) || 1, d: r2(sz.z * k) || 1, h: r2(sz.y * k) || 1 };
    S.assets.push(a); addAsset(a, selRoom()); commit(`Imported ${a.name}`);
  } catch (e) { delete BLOBS[key]; toast('That file is not a readable glTF/GLB model'); }
}
function dataBlob(url) { const [h, b] = url.split(','); const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: (h.match(/:(.*?);/) || [])[1] || 'application/octet-stream' }); }
const fileURL = f => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f); });

// ---------------- Templates ----------------
const TPL = {
  studio: { rooms: [['Studio', 'studio', 0, 0, 5.5, 4.5], ['Kitchen', 'kitchen', 5.5, 0, 2.5, 2.6], ['Bath', 'bath', 5.5, 2.6, 2.5, 1.9], ['Balcony', 'balcony', 0, 4.5, 3.5, 1.3]],
    ops: [['door', 'x', 4.6, 0, .95], ['opening', 'z', 5.5, 1.3, 1.2], ['door', 'z', 5.5, 3.5, .75], ['slider', 'x', 1.75, 4.5, 1.8], ['window', 'z', 0, 2.2, 1.8], ['window', 'z', 8, 1.3, 1.0, 1.05], ['window', 'z', 8, 3.6, .6, 1.5, .6]] },
  '2bhk': { rooms: [['Living room', 'living', 0, 0, 5, 4.2], ['Dining', 'dining', 5, 0, 3.2, 4.2], ['Kitchen', 'kitchen', 8.2, 0, 2.8, 3], ['Utility', 'utility', 8.2, 3, 2.8, 1.2], ['Master bedroom', 'bedroom', 0, 4.2, 4.2, 4], ['Bath 1', 'bath', 4.2, 4.2, 2.2, 2], ['Bath 2', 'bath', 4.2, 6.2, 2.2, 2], ['Bedroom 2', 'bedroom', 6.4, 4.2, 4.6, 4], ['Balcony', 'balcony', 0, 8.2, 4.2, 1.4]],
    ops: [['door', 'x', 6.6, 0, 1.0], ['opening', 'z', 5, 2.1, 2.4], ['opening', 'z', 8.2, 1.5, .9], ['door', 'x', 9.6, 3, .8], ['door', 'x', 3.4, 4.2, .9], ['door', 'z', 4.2, 5.2, .75], ['door', 'x', 7.4, 4.2, .9], ['door', 'z', 6.4, 7.2, .75], ['slider', 'x', 2.1, 8.2, 1.8], ['window', 'z', 0, 2.1, 1.8], ['window', 'x', 2.5, 0, 1.5], ['window', 'z', 0, 6.2, 1.5], ['window', 'z', 11, 6.2, 1.5], ['window', 'x', 9.6, 0, 1.2, 1.05], ['window', 'x', 8.7, 8.2, 1.5], ['window', 'x', 5.3, 8.2, .6, 1.5, .6], ['window', 'z', 11, 3.6, .8, 1.2, .7]] },
  '3bhk': { rooms: [['Living room', 'living', 0, 0, 5.6, 4.6], ['Dining', 'dining', 5.6, 0, 3.6, 4.6], ['Kitchen', 'kitchen', 9.2, 0, 3, 3.2], ['Utility', 'utility', 9.2, 3.2, 3, 1.4], ['Passage', 'passage', 0, 4.6, 12.2, 1.2], ['Master bedroom', 'bedroom', 0, 5.8, 4.4, 4.2], ['Bath 1', 'bath', 4.4, 5.8, 2, 2.2], ['Bath 2', 'bath', 4.4, 8, 2, 1.8], ['Bedroom 2', 'bedroom', 6.4, 5.8, 3, 4], ['Bedroom 3', 'bedroom', 9.4, 5.8, 2.8, 4], ['Balcony', 'balcony', 0, 10, 4.4, 1.4]],
    ops: [['door', 'x', 7.4, 0, 1.0], ['opening', 'z', 5.6, 2.3, 2.6], ['opening', 'z', 9.2, 1.6, 1.0], ['door', 'x', 10.7, 3.2, .8], ['opening', 'x', 2.8, 4.6, 1.2], ['opening', 'x', 7.4, 4.6, 1.2], ['door', 'x', 2.0, 5.8, .9], ['door', 'z', 4.4, 7.0, .75], ['door', 'z', 6.4, 8.9, .75], ['door', 'x', 7.9, 5.8, .9], ['door', 'x', 10.8, 5.8, .9], ['slider', 'x', 2.2, 10, 1.8], ['window', 'z', 0, 2.3, 2.0], ['window', 'x', 2.8, 0, 1.6], ['window', 'z', 0, 7.9, 1.6], ['window', 'x', 7.9, 9.8, 1.5], ['window', 'z', 12.2, 7.8, 1.5], ['window', 'x', 10.8, 9.8, 1.2], ['window', 'x', 10.7, 0, 1.2, 1.05], ['window', 'z', 12.2, 1.6, 1.0, 1.05], ['window', 'z', 12.2, 3.9, .8, 1.2, .7], ['window', 'x', 5.4, 9.8, .6, 1.5, .6]] },
};
function loadTemplate(k) {
  const t = TPL[k]; S.rooms = t.rooms.map(([name, type, x, z, w, d]) => ({ id: uid('r'), name, type, x, z, w, d })); S.items = []; S.openings = t.ops.map(([type, axis, x, z, w, sill, h]) => ({ id: uid('o'), type, axis, x, z, w, sill: sill ?? OPD[type].sill, h: h ?? OPD[type].h }));
  S.plan.has = false; delete BLOBS.plan; setPlanImage(null); for (const r of S.rooms) finishRoom(r); sel = null; commit(`Loaded ${k.toUpperCase()} template`); fitPlan(); setAI(aiReady);
}

// ---------------- Walkthrough ----------------
function mainDoor() { return S.openings.find(o => o.type === 'door' && roomsOfOpening(o).length === 1) || S.openings.find(o => o.type === 'door'); }
function buildTour(spin) {
  if (!S.rooms.length) return null; const adj = new Map(S.rooms.map(r => [r.id, []]));
  for (const o of S.openings) { if (o.type === 'window') continue; const rs = roomsOfOpening(o); if (rs.length === 2) { adj.get(rs[0].id).push([rs[1], o]); adj.get(rs[1].id).push([rs[0], o]); } }
  const md = mainDoor(); const start = (md && roomsOfOpening(md)[0]) || S.rooms[0]; const seen = new Set(), seq = [];
  const minor = r => ['bath', 'utility', 'passage', 'foyer'].includes(r.type);
  (function dfs(r) { seen.add(r.id); seq.push({ r }); const nb = adj.get(r.id).filter(([n]) => !seen.has(n.id)).sort((a, b) => minor(a[0]) - minor(b[0])); for (const [n, o] of nb) { if (seen.has(n.id)) continue; seq.push({ via: o, to: n }); dfs(n); seq.push({ via: o, to: r, back: true }); } })(start);
  while (seq.length && seq[seq.length - 1].back) seq.pop();
  for (const r of S.rooms) if (!seen.has(r.id)) seq.push({ r, jump: true });
  const ctr = r => { const c = new T.Vector3(r.x + r.w / 2, 1.6, r.z + r.d / 2); return c; };
  const events = []; let cur = ctr(start); let curRoom = start;
  if (md) { const dirIn = sides(start).find(sd => opsOn(sd).includes(md)); const p = new T.Vector3(md.x, 1.6, md.z); const n = dirIn ? (md.axis === 'x' ? new T.Vector3(0, 0, dirIn.n[1]) : new T.Vector3(dirIn.n[0], 0, 0)) : new T.Vector3(); cur = cur.clone().lerp(p, .3); cur.y = 1.6; events.push({ t: 'leg', pts: [p.clone().addScaledVector(n, -.6), p.clone().addScaledVector(n, .5), cur.clone()] }); }
  if (spin && !minor(start)) events.push({ t: 'spin', p: cur.clone() });
  for (const s of seq) {
    if (s.r && !s.jump) continue; if (s.jump) { const c = ctr(s.r); events.push({ t: 'leg', pts: [cur.clone(), c] }); cur = c; curRoom = s.r; if (spin && !minor(s.r)) events.push({ t: 'spin', p: c.clone() }); continue; }
    const o = s.via, p = new T.Vector3(o.x, 1.6, o.z), toward = ctr(s.to), dir = o.axis === 'x' ? new T.Vector3(0, 0, Math.sign(toward.z - p.z) || 1) : new T.Vector3(Math.sign(toward.x - p.x) || 1, 0, 0);
    const stop = s.back ? toward : toward.clone().lerp(p, .3); stop.y = 1.6;
    events.push({ t: 'leg', pts: [cur.clone(), p.clone().addScaledVector(dir, -.7), p.clone(), p.clone().addScaledVector(dir, .7), stop.clone()] }); cur = stop; curRoom = s.to;
    if (!s.back && spin && !minor(s.to)) events.push({ t: 'spin', p: stop.clone() });
  }
  if (!events.length) events.push({ t: 'spin', p: cur.clone() });
  return events;
}
function tourTimeline(events, pace) {
  let total = 0; for (const e of events) { if (e.t === 'leg') { e.curve = new T.CatmullRomCurve3(e.pts.length > 1 ? e.pts : [e.pts[0], e.pts[0].clone().add(new T.Vector3(.01, 0, 0))], false, 'centripetal', .5); e.dur = Math.max(1.2, e.curve.getLength() / pace); } else e.dur = 8 / Math.max(.6, pace); e.t0 = total; total += e.dur; } return total;
}
const yawOf = v => Math.atan2(-v.x, -v.z);
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
function tourPose(events, t, st) {
  const e = events.find(ev => t >= ev.t0 && t < ev.t0 + ev.dur) || events[events.length - 1]; const u = clamp((t - e.t0) / e.dur, 0, 1);
  if (e.t === 'leg') { const s = (1 - Math.cos(Math.PI * u)) / 2; const p = e.curve.getPointAt(s); const ahead = e.curve.getPointAt(Math.min(1, s + .06)).sub(p); if (ahead.lengthSq() > 1e-6) { const ty = yawOf(ahead); st.yaw += angDiff(st.yaw, ty) * Math.min(1, st.dt * 3.5); } st.spinBase = st.yaw; return { p, yaw: st.yaw }; }
  const s = (1 - Math.cos(Math.PI * u)) / 2; st.yaw = st.spinBase + s * Math.PI * 2; if (u >= 1) st.spinBase = st.yaw; return { p: e.p, yaw: st.yaw };
}
let tour = null, downloads = null;
let eq = null;
function equirect(size) {
  if (eq && eq.size === size) return eq; if (eq) eq.rt.dispose();
  const rt = new T.WebGLCubeRenderTarget(size, { type: T.HalfFloatType, generateMipmaps: false }); const cam = new T.CubeCamera(.05, 300, rt);
  const mat = new T.ShaderMaterial({ uniforms: { env: { value: rt.texture }, yaw: { value: 0 } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'uniform samplerCube env;uniform float yaw;varying vec2 vUv;void main(){float lon=(vUv.x-.5)*6.2831853-yaw;float lat=(vUv.y-.5)*3.1415926;vec3 d=vec3(-cos(lat)*sin(lon),sin(lat),-cos(lat)*cos(lon));gl_FragColor=textureCube(env,vec3(-d.x,d.y,d.z));\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}', depthTest: false, depthWrite: false });
  const sc = new T.Scene(); sc.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat)); return (eq = { size, rt, cam, mat, sc, oc: new T.OrthographicCamera(-1, 1, 1, -1, 0, 1) });
}
function startTour({ record = false, vr = false }) {
  if (!S.rooms.length) { toast('Add rooms first'); return; } if (tour) stopTour();
  const pace = +$('#vpace').value, spin = $('#vspin').checked; const events = buildTour(spin); if (!events) return; const total = tourTimeline(events, pace);
  const [W, H] = $('#vres').value.split('x').map(Number); const vw = vr ? (W >= 3840 ? 4096 : W >= 1920 ? 3840 : 2048) : W, vh = vr ? vw / 2 : H;
  setMode('walk', true); recording = true; gCeil.visible = true; applyEnvironment(); selBox.visible = false;
  let rec = null, chunks = [], mime = '';
  if (record) {
    if (!glc.captureStream || !window.MediaRecorder) { toast('This browser cannot record video'); recording = false; return; }
    renderer.setPixelRatio(1); renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.fov = 65; camera.updateProjectionMatrix();
    mime = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    const stream = glc.captureStream(30); rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: vr ? 40e6 : vh >= 2160 ? 35e6 : 14e6 });
    rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.onstop = () => finishRecording(new Blob(chunks, { type: mime || 'video/webm' }), vr); rec.start(500);
  } else { camera.fov = 65; camera.updateProjectionMatrix(); }
  const E = vr ? equirect(vw >= 3840 ? 1536 : 1024) : null;
  tour = { events, total, t: 0, last: performance.now(), st: { yaw: 0, dt: 0, spinBase: 0 }, rec, E, vr, record };
  const p0 = tourPose(events, 0, tour.st); tour.st.yaw = events[0].t === 'leg' ? yawOf(events[0].curve.getPointAt(.05).sub(events[0].curve.getPointAt(0))) : 0; tour.st.spinBase = tour.st.yaw;
  $('#recBox').classList.add('show'); $('#recT').textContent = record ? 'Recording…' : 'Previewing…';
}
function tourFrame(now) {
  const dt = Math.min(.1, (now - tour.last) / 1000); tour.last = now; tour.t += dt; tour.st.dt = dt;
  const { p, yaw } = tourPose(tour.events, tour.t, tour.st); camera.position.copy(p); camera.rotation.set(0, yaw, 0, 'YXZ');
  $('#recT').textContent = `${tour.record ? 'Recording' : 'Preview'} ${Math.floor(tour.t)}s / ${Math.ceil(tour.total)}s`;
  if (tour.vr) { const E = tour.E; E.cam.position.copy(p); E.cam.update(renderer, scene); E.mat.uniforms.yaw.value = yaw; renderer.setRenderTarget(null); renderer.render(E.sc, E.oc); }
  else renderer.render(scene, camera);
  if (tour.t >= tour.total) stopTour();
}
function stopTour() { if (!tour) return; const t = tour; tour = null; if (t.rec && t.rec.state !== 'inactive') t.rec.stop(); recording = false; $('#recBox').classList.remove('show'); camera.fov = 50; walk.yaw = t.st.yaw; resize(); applyEnvironment(); gCeil.visible = mode === 'walk'; }
function finishRecording(blob, vr) {
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'; const name = `${vr ? 'walkthrough-360' : 'walkthrough'}.${ext}`; const mb = (blob.size / 1048576).toFixed(1);
  showModal(`<h2>Your ${vr ? '360° ' : ''}walkthrough is ready</h2><p class="hint">${esc(name)} · ${mb} MB · ${ext.toUpperCase()}</p><video id="vPrev" controls playsinline style="width:100%;border-radius:8px;margin-top:8px;background:#000"></video>${vr ? '<p class="hint">Equirectangular 2:1. YouTube and most VR players need 360 metadata added to the file (for example with Google’s Spatial Media Metadata Injector) before they show it as 360°.</p>' : ''}<div class="row" style="margin-top:12px"><button id="vClose">Close</button><button class="pri" id="vSave">Download video</button></div>`);
  $('#vPrev').src = URL.createObjectURL(blob); $('#vClose').onclick = hideModal; $('#vSave').onclick = () => saveFile(name, blob);
}

// ---------------- Stills & exports ----------------
async function saveFile(name, data) {
  if (downloads) { try { await downloads.save({ filename: name, data }); toast('Saved ' + name); } catch (e) { if (e && e.code !== 'declined') toast('Could not save: ' + (e.message || e.code)); } return; }
  const blob = data instanceof Blob ? data : new Blob([data]); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function renderStill(w, h, pano) {
  if (mode === 'plan') setMode('3d'); recording = true; applyEnvironment(); gCeil.visible = pano || mode === 'walk'; selBox.visible = false;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  let url;
  if (pano) { const E = equirect(2048); const p = mode === 'walk' ? camera.position.clone() : (() => { const r = selRoom() || S.rooms.find(r => r.type === 'living') || S.rooms[0]; return new T.Vector3(r.x + r.w / 2, 1.6, r.z + r.d / 2); })(); E.cam.position.copy(p); E.cam.update(renderer, scene); E.mat.uniforms.yaw.value = mode === 'walk' ? walk.yaw : 0; renderer.setRenderTarget(null); renderer.render(E.sc, E.oc); }
  else { camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.render(scene, camera); }
  url = glc.toDataURL('image/png'); recording = false; resize(); applyEnvironment(); gCeil.visible = mode === 'walk'; updateSelBox(); return url;
}
async function stillExport(pano) {
  const url = pano ? renderStill(4096, 2048, true) : renderStill(3840, 2160, false); const blob = dataBlob(url); const name = pano ? 'panorama-360.png' : 'render.png';
  showModal(`<h2>${pano ? '360° panorama' : 'HD render'}</h2><img id="stillImg" alt="Rendered image"><div class="row" style="margin-top:12px"><button id="sClose">Close</button><button class="pri" id="sSave">Download PNG</button></div>`);
  $('#stillImg').src = url; $('#sClose').onclick = hideModal; $('#sSave').onclick = () => saveFile(name, blob);
}
function boqCSV() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`; const rows = [['Rooms'], ['Room', 'Type', 'Floor finish', 'Floor area m²', 'Perimeter m', 'Wall paint area m²', 'Wall colour', 'Ceiling area m²', 'Cove LED strip m']];
  for (const r of S.rooms) { const per = 2 * (r.w + r.d); const opA = sides(r).flatMap(opsOn).reduce((s, o) => s + o.w * o.h, 0); rows.push([r.name, r.type, FLOORS[r.floor] || r.floor, (r.w * r.d).toFixed(2), per.toFixed(2), Math.max(0, per * S.ceiling - opA).toFixed(2), r.wall || '', (r.w * r.d).toFixed(2), r.cove ? (per - 8 * .45 - 8 * HT).toFixed(2) : '']); }
  rows.push([], ['Doors and windows'], ['Type', 'Width m', 'Height m', 'Sill m', 'Rooms']); for (const o of S.openings) rows.push([o.type, o.w, o.h, o.sill, roomsOfOpening(o).map(r => r.name).join(' / ')]);
  rows.push([], ['Furniture, lighting and appliances'], ['Room', 'Item', 'Kind', 'Width cm', 'Depth cm', 'Height cm', 'Colour']);
  for (const it of [...S.items].sort((a, b) => (room(a.room)?.name || '').localeCompare(room(b.room)?.name || ''))) rows.push([room(it.room)?.name || '', it.name || C[it.kind]?.label, it.kind, Math.round(it.w * 100), Math.round(it.d * 100), Math.round(it.h * 100), it.color || '']);
  rows.push([], ['Ceiling height m', S.ceiling], ['Style', P().label]); return rows.map(r => r.map(q).join(',')).join('\n');
}
function exportGLB() {
  const ex = new T.GLTFExporter(); const g = new T.Group(); for (const c of [gWalls, gFloors, gItems]) g.add(c.clone(true));
  ex.parse(g, buf => { const z = fflate.zipSync({ 'home.glb': new Uint8Array(buf) }); saveFile('home-model.zip', new Blob([z], { type: 'application/zip' })); }, e => toast('Export failed'), { binary: true });
}

// ---------------- UI ----------------
function status(t) { $('#status').textContent = t; }
let toastT; function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }
function log(who, t) { const p = document.createElement('p'); const b = document.createElement('b'); b.textContent = who + ': '; p.append(b, document.createTextNode(t)); const lg = $('#log'); lg.append(p); while (lg.children.length > 30) lg.firstChild.remove(); lg.scrollTop = lg.scrollHeight; }
function showModal(html) { $('#mbody').innerHTML = html; $('#modal').classList.add('show'); }
function hideModal() { $('#modal').classList.remove('show'); $('#mbody').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') hideModal(); });
function setMode(m, keepTour) {
  if (!keepTour && tour) stopTour(); mode = m; $('#tPlan').classList.toggle('on', m === 'plan'); $('#t3d').classList.toggle('on', m === '3d'); $('#tWalk').classList.toggle('on', m === 'walk');
  pc.style.display = m === 'plan' ? '' : 'none'; $('#planTools').style.display = m === 'plan' ? '' : 'none'; $('#ovl3d').hidden = m !== '3d';
  controls.enabled = m === '3d'; if (m === 'walk') { enterWalk(); camera.fov = 65; camera.updateProjectionMatrix(); status('Walk: W A S D or arrows to move · drag to look · Shift to hurry'); } else if (m === '3d') { if (!framed) { frame3D(); framed = true; } camera.fov = 50; camera.updateProjectionMatrix(); status('Drag furniture to move it · R rotates · Del removes'); } else { status('Scroll to zoom · drag empty space to pan'); drawPlan(); }
  if (gCeil) gCeil.visible = m === 'walk' || recording; applyEnvironment(); updateSelBox(); resize();
}
function frame3D(top) { const b = bounds(), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, span = Math.max(b.x1 - b.x0, b.z1 - b.z0, 5); controls.target.set(cx, 0, cz); camera.position.set(cx + (top ? 0 : span * .55), span * (top ? 1.5 : 1.0), cz + (top ? .01 : span * .95)); camera.lookAt(cx, 0, cz); controls.update(); }
function refreshSel() { drawPlan(); updateSelBox(); renderInspector(); }
function refresh() { rebuild3D(); drawPlan(); renderInspector(); syncControls(); }
function syncControls() {
  $('#ceil').value = S.ceiling; const ft = S.ceiling / .3048, fi = Math.floor(ft), inch = Math.round((ft - fi) * 12); $('#ceilFt').textContent = `${inch === 12 ? fi + 1 : fi}′ ${inch === 12 ? 0 : inch}″`;
  $('#taste').value = S.taste; $$('#styles button').forEach(b => b.classList.toggle('on', b.dataset.s === S.style));
  $('#tod').value = S.light.tod; $('#todV').textContent = `· ${String(Math.floor(S.light.tod)).padStart(2, '0')}:${String(Math.round(S.light.tod % 1 * 60)).padStart(2, '0')}`; $('#warm').value = S.light.K; $('#kV').textContent = `· ${S.light.K} K`; $('#lint').value = S.light.lint; $('#lightsOn').checked = S.light.on;
  $$('[data-q]').forEach(b => b.classList.toggle('on', b.dataset.q === S.quality)); $('#imgOp').value = S.plan.op;
}
function numField(id, label, val, step = .01) { return `<div><label for="${id}">${label}</label><input id="${id}" type="number" step="${step}" value="${r2(val)}"></div>`; }
function renderInspector() {
  const el = $('#insp'), o = getSel();
  if (!o) {
    const area = S.rooms.reduce((s, r) => s + r.w * r.d, 0);
    el.innerHTML = `<h3>Project</h3><p class="k">${S.rooms.length} rooms · ${area.toFixed(1)} m² (${(area * 10.764).toFixed(0)} ft²) · ${S.items.length} pieces · ${esc(P().label)}</p>
    <label>Rooms</label><div class="lib" style="grid-template-columns:1fr;max-height:260px">${S.rooms.map(r => `<button data-room="${r.id}">${esc(r.name)} <span class="k">· ${(r.w * r.d).toFixed(1)} m²</span></button>`).join('') || '<p class="hint">No rooms yet.</p>'}</div>
    <label>Shortcuts</label><p class="hint">Click to select · drag to move · <b>R</b> rotate 15° (Shift: 90°) · <b>Del</b> remove · <b>Ctrl D</b> duplicate · arrows nudge · <b>Ctrl Z</b> undo. In the plan: drag room corners to resize, double-click a room to rename.</p>`;
    el.querySelectorAll('[data-room]').forEach(b => b.onclick = () => { sel = { t: 'room', id: b.dataset.room }; refreshSel(); });
    return;
  }
  if (sel.t === 'room') {
    el.innerHTML = `<h3>Room</h3><label for="rName">Name</label><input id="rName" value="${esc(o.name)}"><label for="rType">Type</label><select id="rType">${TYPES.map(t => `<option ${t === o.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <div class="grid2">${numField('rX', 'x (m)', o.x, .05)}${numField('rZ', 'z (m)', o.z, .05)}${numField('rW', 'Width (m)', o.w, .05)}${numField('rD', 'Depth (m)', o.d, .05)}</div>
    <label for="rFloor">Floor</label><select id="rFloor">${Object.entries(FLOORS).map(([k, v]) => `<option value="${k}" ${k === (o.floor || P().floor) ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <div class="row"><div><label for="rWall">Wall colour</label><input id="rWall" type="color" value="${o.wall || P().wall}"></div><label class="fx" style="display:flex;gap:6px;align-items:center;color:#fff;margin-top:24px"><input type="checkbox" id="rCove" ${o.cove ? 'checked' : ''}> Cove light</label></div>
    <div class="acts"><button class="pri" id="rFurn">Furnish room</button><button id="rClear">Clear items</button><button id="rDel" style="grid-column:1/-1">Delete room</button></div>`;
    const upd = (f) => () => { f(); commit(); };
    $('#rName').onchange = upd(() => { o.name = $('#rName').value || o.name; if (o.type === 'other') o.type = roomType(o.name); });
    $('#rType').onchange = upd(() => o.type = $('#rType').value);
    for (const [id, k] of [['rX', 'x'], ['rZ', 'z'], ['rW', 'w'], ['rD', 'd']]) $('#' + id).onchange = upd(() => o[k] = Math.max(k === 'w' || k === 'd' ? .5 : -1e9, +$('#' + id).value));
    $('#rFloor').onchange = upd(() => o.floor = $('#rFloor').value); $('#rWall').onchange = upd(() => o.wall = $('#rWall').value); $('#rCove').onchange = upd(() => o.cove = $('#rCove').checked);
    $('#rFurn').onclick = () => { finishRoom(o); furnish(o); commit(`Furnished ${o.name}`); };
    $('#rClear').onclick = () => { S.items = S.items.filter(i => i.room !== o.id); commit('Cleared'); };
    $('#rDel').onclick = () => { S.rooms = S.rooms.filter(r => r !== o); S.items = S.items.filter(i => i.room !== o.id); sel = null; commit('Room deleted'); };
    return;
  }
  if (sel.t === 'opening') {
    el.innerHTML = `<h3>${esc(o.type[0].toUpperCase() + o.type.slice(1))}</h3><label>Type</label><select id="oT">${Object.keys(OPD).map(t => `<option ${t === o.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <div class="grid3">${numField('oW', 'Width', o.w)}${numField('oH', 'Height', o.h)}${numField('oS', 'Sill', o.sill)}</div><p class="hint">Drag it along the wall in the plan.</p><div class="acts"><button id="oDel" style="grid-column:1/-1">Delete</button></div>`;
    $('#oT').onchange = () => { o.type = $('#oT').value; Object.assign(o, { h: OPD[o.type].h, sill: OPD[o.type].sill }); commit(); };
    for (const [id, k] of [['oW', 'w'], ['oH', 'h'], ['oS', 'sill']]) $('#' + id).onchange = () => { o[k] = Math.max(0, +$('#' + id).value); commit(); };
    $('#oDel').onclick = () => { S.openings = S.openings.filter(x => x !== o); sel = null; commit('Removed'); }; return;
  }
  const d = C[o.kind]; const rm = room(o.room);
  el.innerHTML = `<h3>${esc(o.name || d.label)}</h3><p class="k">${esc(d.label)}${rm ? ' · ' + esc(rm.name) : ''}</p><label for="iN">Label</label><input id="iN" value="${esc(o.name || '')}" placeholder="${esc(d.label)}">
  <div class="grid3">${numField('iW', 'Width', o.w)}${numField('iD', 'Depth', o.d)}${numField('iH', 'Height', o.h)}</div>
  <div class="grid2"><div><label for="iR">Rotation °</label><input id="iR" type="number" step="15" value="${Math.round((o.rot || 0) * 180 / Math.PI)}"></div>${numField('iY', 'Mount height', mountY(o, S.ceiling))}</div>
  ${o.kind === 'photo' || o.kind === 'model' ? '' : `<div class="row"><div><label for="iC">Colour</label><input id="iC" type="color" value="${o.color || ROLE(P(), d.role)}"></div><div><label for="iC2">Accent</label><input id="iC2" type="color" value="${o.color2 || P().accent}"></div><button class="fx" id="iRst" style="margin-top:22px" title="Back to style colours">Reset</button></div>`}
  <div class="acts"><button id="iRot">Rotate 90°</button><button id="iDup">Duplicate</button><button id="iWall">Snap to wall</button><button id="iDel">Delete</button></div>`;
  const upd = f => () => { f(); commit(); };
  $('#iN').onchange = upd(() => o.name = $('#iN').value.slice(0, 40)); for (const [id, k] of [['iW', 'w'], ['iD', 'd'], ['iH', 'h']]) $('#' + id).onchange = upd(() => o[k] = Math.max(.01, +$('#' + id).value));
  $('#iR').onchange = upd(() => o.rot = +$('#iR').value * Math.PI / 180); $('#iY').onchange = upd(() => { if (d.mount === 'ceil') o.drop = Math.max(0, S.ceiling - o.h - +$('#iY').value); else o.y = +$('#iY').value; });
  if ($('#iC')) { $('#iC').oninput = upd(() => o.color = $('#iC').value); $('#iC2').oninput = upd(() => o.color2 = $('#iC2').value); $('#iRst').onclick = upd(() => { delete o.color; delete o.color2; }); }
  $('#iRot').onclick = upd(() => o.rot = ((o.rot || 0) + Math.PI / 2) % (Math.PI * 2)); $('#iDup').onclick = () => dup(o); $('#iWall').onclick = upd(() => snapToWall(o)); $('#iDel').onclick = () => del(o);
}
function dup(o) { const n = Object.assign({}, o, { id: uid('i'), x: o.x + .3, z: o.z + .3 }); S.items.push(n); sel = { t: 'item', id: n.id }; commit('Duplicated'); }
function del(o) { S.items = S.items.filter(i => i !== o); sel = null; commit('Removed'); }
// sidebar
$('#styles').innerHTML = Object.entries(STYLES).map(([k, v]) => `<button data-s="${k}">${esc(v.label)}</button>`).join('');
$$('#styles button').forEach(b => b.onclick = () => { restyle(b.dataset.s); commit(`${STYLES[b.dataset.s].label} style`); });
$('#ceil').onchange = () => { S.ceiling = clamp(+$('#ceil').value || 2.85, 2.2, 6); commit(`Ceiling ${S.ceiling} m`); };
$('#taste').onchange = () => { S.taste = $('#taste').value.slice(0, 600); persist(); hist[hist.length - 1] = snap(); };
$('#designAll').onclick = designAll;
const cats = [...new Set(KINDS.map(k => C[k].cat))]; let curCat = cats[0];
function renderLib() { $('#cats').innerHTML = cats.map(c => `<button class="${c === curCat ? 'on' : ''}" data-c="${c}">${c}</button>`).join(''); $$('#cats button').forEach(b => b.onclick = () => { curCat = b.dataset.c; renderLib(); }); $('#lib').innerHTML = KINDS.filter(k => C[k].cat === curCat).map(k => `<button data-k="${k}">${esc(C[k].label)}</button>`).join(''); $$('#lib button').forEach(b => b.onclick = () => libAdd(b.dataset.k));
  $('#myAssets').innerHTML = S.assets.map(a => `<button data-a="${a.id}">${esc(a.name)}</button>`).join(''); $$('#myAssets button').forEach(b => b.onclick = () => { const a = S.assets.find(x => x.id === b.dataset.a); if (a) { addAsset(a, selRoom()); commit(`Added ${a.name}`); } }); }
function libAdd(k) { const r = selRoom() || S.rooms[0]; if (!r) { toast('Add a room first'); return; } applyOp({ op: 'add', kind: k, room: r.id }); const it = S.items[S.items.length - 1]; if (it) sel = { t: 'item', id: it.id }; commit(`Added ${C[k].label} to ${r.name}`); }
$('#upPlanBtn').onclick = $('#emptyUp').onclick = () => $('#upPlan').click();
$('#upPlan').onchange = async e => { const f = e.target.files[0]; if (!f) return; e.target.value = ''; const raw = await fileURL(f); const { blob, w, h } = await imageBlob(raw, 2000, 'image/jpeg'); BLOBS.plan = await fileURL(blob);
  Object.assign(S.plan, { has: true, iw: w, ih: h, ppm: Math.max(w, h) / 14, ox: 0, oy: 0 }); setPlanImage(BLOBS.plan); setMode('plan'); commit('Plan uploaded'); fitPlan(); setAI(aiReady);
  if (aiReady) { log('Designer', 'Got your plan. Reading rooms, doors and windows…'); readPlan(); } else log('Designer', 'Plan uploaded. Use “Set scale” on a known wall, then draw rooms with the Room tool.'); };
$('#readPlan').onclick = readPlan;
$('#imgOp').oninput = () => { S.plan.op = +$('#imgOp').value; drawPlan(); persist(); };
$('#calib').onclick = () => { setMode('plan'); tool = 'calib'; calibPts = []; $$('#planTools [data-tool]').forEach(b => b.classList.remove('on')); status('Click two points on the plan that you know the distance between'); };
$('#calibOk').onclick = () => { const L = +$('#calibLen').value; if (calibPts.length !== 2 || !(L > 0)) return; const dW = Math.hypot(calibPts[1][0] - calibPts[0][0], calibPts[1][1] - calibPts[0][1]); const f = L / dW, ox = S.plan.ox, oy = S.plan.oy;
  S.plan.ppm /= f; for (const r of S.rooms) { r.x = r2(ox + (r.x - ox) * f); r.z = r2(oy + (r.z - oy) * f); r.w = r2(r.w * f); r.d = r2(r.d * f); } for (const o of [...S.openings, ...S.items]) { o.x = ox + (o.x - ox) * f; o.z = oy + (o.z - oy) * f; }
  calibPts = []; $('#calibRow').hidden = true; tool = 'select'; $$('#planTools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === 'select')); commit('Scale set'); fitPlan(); };
$$('[data-tpl]').forEach(b => b.onclick = () => loadTemplate(b.dataset.tpl));
$$('#planTools [data-tool]').forEach(b => b.onclick = () => { tool = b.dataset.tool; $$('#planTools [data-tool]').forEach(x => x.classList.toggle('on', x === b)); status({ select: 'Select: click to pick, drag to move; drag a selected room to move it', room: 'Drag to draw a room — edges snap to neighbours', door: 'Click a wall to add a door', window: 'Click a wall to add a window', slider: 'Click a wall to add a sliding door', opening: 'Click a wall to add an archway' }[tool]); });
$('#fit').onclick = fitPlan; $('#fit3').onclick = () => frame3D(); $('#topView').onclick = () => frame3D(true);
$('#cutaway').onclick = () => { cutaway = !cutaway; $('#cutaway').classList.toggle('on', cutaway); rebuild3D(); };
$('#tPlan').onclick = () => setMode('plan'); $('#t3d').onclick = () => setMode('3d'); $('#tWalk').onclick = () => setMode('walk');
$('#undo').onclick = undo; $('#redo').onclick = redo;
$('#newP').onclick = () => { showModal('<h2>Start a new project?</h2><p class="hint">The current home is replaced. Save it first if you want to keep it.</p><div class="row" style="margin-top:12px"><button id="nNo">Cancel</button><button class="pri" id="nYes">Start new</button></div>'); $('#nNo').onclick = hideModal; $('#nYes').onclick = () => { S = blank(); for (const k in BLOBS) delete BLOBS[k]; setPlanImage(null); sel = null; hideModal(); commit('New project'); setMode('plan'); }; };
$('#tod').oninput = () => { S.light.tod = +$('#tod').value; syncControls(); rebuild3D(); }; $('#tod').onchange = () => commit();
$('#warm').oninput = () => { S.light.K = +$('#warm').value; syncControls(); }; $('#warm').onchange = () => commit('Light colour');
$('#lint').onchange = () => { S.light.lint = +$('#lint').value; commit(); }; $('#lightsOn').onchange = () => { S.light.on = $('#lightsOn').checked; commit(); };
$$('[data-q]').forEach(b => b.onclick = () => { S.quality = b.dataset.q; syncControls(); applyEnvironment(); persist(); });
$('#shot').onclick = () => stillExport(false); $('#pano').onclick = () => stillExport(true);
$('#preview').onclick = () => startTour({ record: false }); $('#recNormal').onclick = () => startTour({ record: true }); $('#rec360').onclick = () => startTour({ record: true, vr: true }); $('#recStop').onclick = stopTour;
$('#photoBtn').onclick = () => $('#photoIn').click(); $('#photoIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) photoAsset(f); };
$('#glbBtn').onclick = () => $('#glbIn').click(); $('#glbIn').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importGLB(f); };
$('#saveP').onclick = () => saveFile('interior-project.json', JSON.stringify({ app: 'interior-studio', state: S, blobs: BLOBS }));
$('#openP').onclick = () => $('#openIn').click(); $('#openIn').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const j = JSON.parse(await f.text()); if (!j.state) throw 0; S = Object.assign(blank(), j.state); for (const k in BLOBS) delete BLOBS[k]; Object.assign(BLOBS, j.blobs || {}); setPlanImage(S.plan.has ? BLOBS.plan : null); sel = null; commit('Project opened'); fitPlan(); for (const a of S.assets) if (a.kind === 'model') loadGLB(a.src); } catch (_) { toast('That is not an Interior Studio project file'); } };
$('#boq').onclick = () => saveFile('quantities.csv', boqCSV()); $('#glbOut').onclick = exportGLB;
const EX = ['Design the whole home in Japandi with oak floors', 'Put an L-shaped sofa facing the TV in the living room', 'Sage green walls and a walnut floor in the master bedroom', 'Add warm pendant lights over the dining table', 'Make the kitchen white with a marble counter', 'Add a reading nook with an armchair and floor lamp in bedroom 2', 'Show it at night with cove lighting', 'Start the walkthrough'];
$('#examples').innerHTML = EX.map(x => `<button type="button">${esc(x)}</button>`).join(''); $$('#examples button').forEach(b => b.onclick = () => { $('#ptext').value = b.textContent; $('#ptext').focus(); });
$('#pform').addEventListener('submit', e => { e.preventDefault(); const t = $('#ptext').value; $('#ptext').value = ''; runPrompt(t); });
$('#ptext').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#pform').requestSubmit(); } });
addEventListener('keydown', e => {
  const tag = (e.target.tagName || '').toLowerCase(); if (['input', 'textarea', 'select'].includes(tag)) return; const k = e.key.toLowerCase();
  if (mode === 'walk' && !tour) { walk.keys[k] = true; walk.keys.shift = e.shiftKey; if (k.startsWith('arrow')) e.preventDefault(); }
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; } if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
  if (e.key === 'Escape') { if (tour) stopTour(); sel = null; refreshSel(); hideModal(); return; }
  if (mode === 'plan' && !e.ctrlKey && !e.metaKey) { const tk = { v: 'select', r: 'room', d: 'door', w: 'window' }[k]; if (tk && !(sel && sel.t === 'item' && k === 'r')) { $(`#planTools [data-tool="${tk}"]`).click(); return; } }
  const o = getSel(); if (!o) return;
  if (sel.t === 'item') {
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(o); } else if (k === 'r' && mode !== 'walk') { o.rot = (o.rot || 0) + (e.shiftKey ? Math.PI / 2 : Math.PI / 12); commit(); } else if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); dup(o); }
    else if (k.startsWith('arrow') && mode !== 'walk') { e.preventDefault(); const st = e.shiftKey ? .25 : .05; if (k === 'arrowleft') o.x -= st; if (k === 'arrowright') o.x += st; if (k === 'arrowup') o.z -= st; if (k === 'arrowdown') o.z += st; commit(); }
  } else if ((k === 'delete' || k === 'backspace') && sel.t === 'opening') { S.openings = S.openings.filter(x => x !== o); sel = null; commit('Removed'); }
});
addEventListener('keyup', e => { walk.keys[e.key.toLowerCase()] = false; walk.keys.shift = e.shiftKey; });

// ---------------- Loop & boot ----------------
let lastT = performance.now();
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  if (tour) { tourFrame(now); return; }
  if (mode === 'plan') return; if (mode === 'walk') walkStep(dt); else controls.update();
  renderer.render(scene, camera);
}
restore(); if (S.plan.has && BLOBS.plan) setPlanImage(BLOBS.plan);
for (const a of S.assets) if (a.kind === 'model') loadGLB(a.src);
hist = [snap()]; renderLib(); refresh(); resize(); setMode('plan'); setTimeout(fitPlan, 30);
initAI(); requestAnimationFrame(loop);
log('Designer', S.rooms.length ? 'Welcome back — your last project is restored.' : 'Upload a floor plan or sketch (or pick a template), set the ceiling height and your style, then press “Design my home”.');
window.__IS = { S: () => S, designAll, loadTemplate, setMode, runPrompt, localPrompt, startTour, stopTour, boqCSV, renderStill, buildTour };
}
