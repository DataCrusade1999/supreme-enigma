import { BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, MathUtils, Mesh, Object3D, PerspectiveCamera, Scene, Shape, SphereGeometry, TorusGeometry, Vector3, WebGLRenderer } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RisoMaterial } from "@datacrusade1999/riso-tape/three";

const INKS = {
  day: { pink: ["#ff48b0", "#1d2340"], blue: ["#0078bf", "#1d2340"], dark: ["#1d2340", "#0078bf"], paper: ["#f1f2ee", "#0078bf"], sky: ["#91c1db", "#0078bf"], glass: ["#1d2340", "#1d2340"], quay: ["#e6e8e2", "#1d2340"], sea: ["#00558a", "#0078bf"], foam: ["#91c1db", "#91c1db"], beam: ["#91c1db", "#91c1db"] },
  night: { pink: ["#ff48b0", "#0c2269"], blue: ["#0078bf", "#0c2269"], dark: ["#91c1db", "#0a337a"], paper: ["#f1f2ee", "#0078bf"], sky: ["#91c1db", "#0a337a"], glass: ["#f1f2ee", "#f1f2ee"], quay: ["#142254", "#0c2269"], sea: ["#0a337a", "#0078bf"], foam: ["#78b5d6", "#78b5d6"], beam: ["#f1f2ee", "#f1f2ee"] },
};
const box = (w, h, d, x, y, z, ry = 0) => new BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z);
const cyl = (r1, r2, h, x, y, z, n = 20) => new CylinderGeometry(r1, r2, h, n).translate(x, y + h / 2, z);
const bar = (a, b, t) => {
  const A = new Vector3(...a), B = new Vector3(...b), o = new Object3D();
  o.position.copy(A).lerp(B, 0.5); o.lookAt(B); o.updateMatrix();
  return new BoxGeometry(t, t, A.distanceTo(B)).applyMatrix4(o.matrix);
};
const prism = (pts, d, x, y, z) => {
  const s = new Shape(); pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
  return new ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(x, y, z - d / 2);
};
const merge = (list) => mergeGeometries(list.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute("uv"); return n; }));

const X = [-10.4, -3.6, 3.5, 10.3];
const BUOYS = [-6.6, -1.4, 3.8], PAST = 3.3;
const Q = 0.7;

/** Two views of one scene, drawn by one renderer and copied to each 2D canvas. */
export function mount({ hero, voyage, words, still = false, inks = {} }) {
  const INK = { day: { ...INKS.day, ...inks.day }, night: { ...INKS.night, ...inks.night } };
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  for (const m of ['day', 'night']) INK[m].steel ??= INK[m].dark;
  const mats = {};
  for (const k of Object.keys(INK.day)) mats[k] = new RisoMaterial({ ink: INK.day[k][0], shade: INK.day[k][1], density: 1.15 });
  mats.quay.density = 0.42; mats.paper.density = 0.6;
  mats.sea.tone = 0.16; mats.glass.tone = 0; mats.foam.tone = 0;
  mats.beam = new RisoMaterial({ ink: "#f1f2ee", halftone: true, tone: 0.32 }); mats.beam.depthWrite = false;

  const parts = { pink: [], blue: [], dark: [], paper: [], sky: [], glass: [], quay: [], steel: [] };
  const add = (k, ...g) => parts[k].push(...g);

  // The quay, with a round pier for the lighthouse.
  add("quay", box(29, Q, 8.4, 0, 0, -4.2), cyl(2.7, 2.7, Q, X[0], 0, 0.3, 36));
  for (let x = -7; x <= 14; x += 2.1) add("dark", cyl(0.13, 0.17, 0.4, x, Q, -0.35, 10));

  // Lighthouse and keeper's house: this website.
  const lx = X[0], lz = 0.2, r = (h) => 0.95 - h * 0.085;
  [["pink", 0, 1.2], ["dark", 1.2, 1], ["pink", 2.2, 1.1], ["dark", 3.3, 0.8], ["pink", 4.1, 0.7]].forEach(([k, y, h]) => add(k, cyl(r(y + h), r(y), h, lx, Q + y, lz, 28)));
  add("dark", cyl(0.95, 0.8, 0.18, lx, Q + 4.8, lz, 28)); add("glass", cyl(0.42, 0.42, 0.75, lx, Q + 4.98, lz, 16));
  add("blue", new SphereGeometry(0.62, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(lx, Q + 5.7, lz)); add("dark", cyl(0.04, 0.07, 0.6, lx, Q + 6.25, lz, 8));
  add("paper", box(0.5, 0.9, 0.12, lx, Q, lz + 0.92));
  add("blue", box(2.5, 1.4, 1.8, lx + 0.6, Q, -4)); add("dark", prism([[-1.5, 0], [1.5, 0], [0.8, 0.95], [-0.8, 0.95]], 2.2, lx + 0.6, Q + 1.4, -4));
  add("glass", box(0.42, 0.46, 0.06, lx, Q + 0.55, -3.08), box(0.42, 0.46, 0.06, lx + 1.2, Q + 0.55, -3.08));

  // Print works: riso-tape.
  const px = X[1], pz = -4.2;
  add("blue", prism([[-2.3, 0], [2.3, 0], [2.3, 3.2], [0.77, 2.1], [0.77, 3.2], [-0.77, 2.1], [-0.77, 3.2], [-2.3, 2.1]], 3, px, Q, pz));
  [-1.55, 0, 1.55].forEach((d) => add("glass", box(0.95, 0.6, 0.06, px + d, Q + 1.15, pz + 1.52)));
  add("paper", box(1.1, 0.95, 0.08, px, Q, pz + 1.52));
  add("pink", cyl(0.36, 0.46, 5, px + 3.1, Q, pz - 0.6)); add("dark", cyl(0.46, 0.46, 0.35, px + 3.1, Q + 5, pz - 0.6), cyl(0.41, 0.42, 0.35, px + 3.1, Q + 4, pz - 0.6));
  add("paper", box(0.8, 0.5, 0.6, px - 1.6, Q, -1.4), box(0.8, 0.14, 0.6, px - 1.6, Q + 0.62, -1.4)); add("pink", box(0.8, 0.12, 0.6, px - 1.6, Q + 0.5, -1.4));

  // Radio mast and hut: the private network.
  const mx = X[2] - 0.6, mz = -4.2, top = 6.6, w = (y) => 1.15 * (1 - y / top) + 0.07;
  const lv = [0, 1.6, 3, 4.2, 5.2, 6];
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add("steel", bar([mx + a * w(0), Q, mz + b * w(0)], [mx + a * 0.07, Q + top, mz + b * 0.07], 0.13));
  lv.forEach((y, i) => { const s = w(y), n = lv[i + 1], t = n ? w(n) : 0;
    for (const e of [1, -1]) { add("steel", bar([mx - s, Q + y, mz + e * s], [mx + s, Q + y, mz + e * s], 0.08), bar([mx + e * s, Q + y, mz - s], [mx + e * s, Q + y, mz + s], 0.08));
      if (n) add("steel", bar([mx - s, Q + y, mz + e * s], [mx + t, Q + n, mz + e * t], 0.07), bar([mx + s, Q + y, mz + e * s], [mx - t, Q + n, mz + e * t], 0.07)); } });
  add("pink", new SphereGeometry(0.3, 16, 12).translate(mx, Q + top + 0.2, mz));
  add("blue", box(2, 1.4, 1.8, mx + 2.5, Q, -3.4)); add("dark", box(2.3, 0.28, 2.1, mx + 2.5, Q + 1.4, -3.4));
  add("glass", box(0.45, 0.45, 0.06, mx + 2.1, Q + 0.6, -2.48), box(0.45, 0.95, 0.06, mx + 2.95, Q, -2.48));

  // Ferris wheel frame: BGM Looper.
  const wx = X[3], wy = Q + 3.3, wz = -4;
  for (const z of [-0.75, 0.75]) add("steel", bar([wx, wy, wz + z], [wx - 1.6, Q, wz + z * 1.5], 0.2), bar([wx, wy, wz + z], [wx + 1.6, Q, wz + z * 1.5], 0.2));
  add("dark", new CylinderGeometry(0.28, 0.28, 1.8, 16).rotateX(Math.PI / 2).translate(wx, wy, wz)); add("paper", box(4.2, 0.25, 2.8, wx, Q, wz));

  // Containers waiting on the quay, and a few trees behind.
  [["pink", 0.1, 0], ["sky", 1.55, 0], ["blue", 0.8, 0.62]].forEach(([k, d, y]) => add(k, box(1.35, 0.6, 0.62, -0.7 + d, Q + y, -1.3)));
  [["sky", 0, 0], ["pink", 0, 0.62]].forEach(([k, d, y]) => add(k, box(1.35, 0.6, 0.62, 6.8 + d, Q + y, -1.3)));
  [-13.2, -7.6, -6.9, 0.3, 7, 13.6].forEach((x, i) => { add("dark", cyl(0.08, 0.08, 0.5, x, Q, -6.8, 6)); add(i % 2 ? "sky" : "blue", new ConeGeometry(0.65, 1.9 - (i % 3) * 0.3, 10).translate(x, Q + 1.35, -6.8)); });

  for (const k in parts) scene.add(new Mesh(merge(parts[k]), mats[k]));
  scene.add(new Mesh(new BoxGeometry(140, 1, 60).translate(20, -0.5, 16), mats.sea));
  // Open water to the horizon, for the low shot only: the wide shot ends the sea behind the quay.
  const open = new Mesh(new BoxGeometry(900, 1, 900).translate(0, -0.52, 0), mats.sea); scene.add(open);

  // What moves.
  const wheel = new Group(); wheel.position.set(wx, wy, wz); scene.add(wheel);
  const R = 2.75, wb = [], wp = [];
  for (const z of [-0.45, 0.45]) wb.push(new TorusGeometry(R, 0.1, 8, 48).translate(0, 0, z));
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, c = Math.cos(a) * R, s = Math.sin(a) * R; for (const z of [-0.45, 0.45]) wb.push(bar([0, 0, z], [c, s, z], 0.07)); wp.push(new CylinderGeometry(0.4, 0.4, 0.8, 16).rotateX(Math.PI / 2).translate(c, s, 0)); }
  wheel.add(new Mesh(merge(wb), mats.blue), new Mesh(merge(wp), mats.pink));

  const rings = [0.75, 1.25].map((q) => { const m = new Mesh(merge([0, Math.PI].map((s) => new TorusGeometry(q, 0.075, 8, 16, 1.3).rotateZ(s - 0.65))), mats.pink); m.position.set(mx, Q + top + 0.2, mz); scene.add(m); return m; });

  const beam = new Group(); beam.position.set(lx, Q + 5.35, lz); scene.add(beam);
  beam.add(new Mesh(merge([1, -1].map((s) => new CylinderGeometry(0.2, 5.4, 70, 24, 1, true).rotateZ((s * Math.PI) / 2).translate(s * 35.3, 0, 0))), mats.beam));

  const ship = new Group(); scene.add(ship);
  const hull = (y, h, a, b) => prism([[-2.3 + a, 0], [2.2 - a, 0], [2.6 - b, h], [-2.3 + b, h]], 1.3, 0, y, 0);
  const sp = { dark: [hull(-0.35, 0.6, 0.15, 0.05), box(4.9, 0.12, 1.42, 0.1, 0.5, 0)], pink: [hull(0.25, 0.25, 0.05, 0)], paper: [box(0.75, 1.25, 1.05, -1.75, 0.6, 0)], sky: [], glass: [box(0.06, 0.26, 0.85, -1.35, 1.4, 0), box(0.5, 0.26, 0.06, -1.75, 1.4, 0.53)] };
  sp.pink.push(cyl(0.17, 0.2, 0.6, -1.85, 1.85, 0, 14));
  [["pink", "paper"], ["sky", "pink"], ["paper", "sky"]].forEach((c, i) => c.forEach((k, j) => { if (i + j < 4 && !(i === 2 && j)) sp[k].push(box(0.98, 0.5, 1.02, -0.7 + i * 1.04, 0.62 + j * 0.53, 0)); }));
  for (const k in sp) if (sp[k].length) ship.add(new Mesh(merge(sp[k]), mats[k]));

  const buoys = BUOYS.map((x) => { const g = new Group(); g.position.set(x, 0, 3.1); g.add(new Mesh(merge([cyl(0.62, 0.62, 0.34, 0, -0.1, 0), cyl(0.2, 0.27, 0.35, 0, 0.62, 0), new SphereGeometry(0.17, 12, 8).translate(0, 1.3, 0)]), mats.pink), new Mesh(merge([cyl(0.27, 0.36, 0.38, 0, 0.24, 0), cyl(0.07, 0.12, 0.25, 0, 0.97, 0)]), mats.paper)); scene.add(g); return g; });

  const waves = [];
  for (let i = 0; i < 80; i++) { const a = (i * 0.618034) % 1, b = (i * 0.754877) % 1; waves.push(box(0.4 + ((i * 7) % 5) * 0.22, 0.03, 0.06, -20 + a * 62, 0, 1.6 + b * 12)); }
  const foam = new Mesh(merge(waves.filter((g) => { g.computeBoundingBox(); const c = g.boundingBox; return !(c.min.x < X[0] + 3 && c.max.x > X[0] - 3 && c.min.z < 3.2); })), mats.foam);
  scene.add(foam);

  // Camera shots: [position, target]. A project's shot is a push towards its building.
  const WIDE = [[0, 10, 27], [0, 4.15, 0]];
  const near = (x, y) => [[x * 0.72, 8, 21], [x * 0.86, y, -1]];
  const shots = [near(X[0], 3.9), near(X[1], 3.9), near(X[2], 3.9), near(X[3], 3.9)];
  const heroCam = new PerspectiveCamera(32, 1.6, 0.5, 200), shipCam = new PerspectiveCamera(34, 2.6, 0.3, 200);
  const pos = new Vector3(...WIDE[0]), tgt = new Vector3(...WIDE[1]), v = new Vector3(), pointer = { x: 0, y: 0 }, eased = { x: 0, y: 0 };
  let focus = -1, stop = 2, shipX = still ? BUOYS[2] + PAST : -11, spin = 0, night = false, last = 0, raf = 0, boost = 0;

  // Slide the picture down so nothing tall stands in front of the words.
  const TALL = [[lx, Q + 6.9, lz], [mx - 1.3, Q + top + 1.2, mz], [mx + 1.3, Q + top + 1.2, mz], [px + 3.1, Q + 5.4, pz], ...[0.8, 1.2, 1.57, 1.94, 2.34].map((a) => [wx + 3.2 * Math.cos(a), wy + 3.2 * Math.sin(a), wz])];
  let drop = 0;
  const clear = (cw, ch, k) => {
    const h = hero.getBoundingClientRect(), t = words.getBoundingClientRect(), floor = t.bottom - h.top + 14, edge = t.right - h.left + 24;
    heroCam.clearViewOffset(); heroCam.updateMatrixWorld(); let need = 0;
    for (const p of TALL) { v.set(...p).project(heroCam); if (((v.x + 1) / 2) * cw < edge) need = Math.max(need, floor - ((1 - v.y) / 2) * ch); }
    drop += (need - drop) * k; heroCam.setViewOffset(cw, ch, 0, -drop, cw, ch);
  };
  const seen = new Map([[hero, true], [voyage, true]]);
  const draw = (canvas, cam, baseFov, aspectMin, k) => {
    const cw = canvas.clientWidth, ch = canvas.clientHeight; if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5), W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    renderer.setPixelRatio(dpr); renderer.setSize(cw, ch, false);
    cam.aspect = cw / ch;
    // Keep the whole width of the harbour in view on narrower screens.
    cam.fov = cam.aspect < aspectMin ? 2 * MathUtils.RAD2DEG * Math.atan((Math.tan((baseFov * MathUtils.DEG2RAD) / 2) * aspectMin) / cam.aspect) : baseFov;
    cam.updateProjectionMatrix(); if (k) clear(cw, ch, k); renderer.render(scene, cam);
    const c = canvas.getContext("2d"); c.clearRect(0, 0, W, H); c.drawImage(renderer.domElement, 0, 0, W, H, 0, 0, W, H);
  };
  const frame = (ms) => {
    const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016); last = t;
    const k = still ? 1 : 1 - Math.exp(-dt * 3.2), T = still ? 0 : t;
    eased.x += (pointer.x - eased.x) * k; eased.y += (pointer.y - eased.y) * k;
    const s = focus < 0 ? WIDE : shots[focus];
    pos.lerp(v.set(...s[0]), k); tgt.lerp(v.set(...s[1]), k);
    heroCam.position.set(pos.x + eased.x * 2.6, pos.y - eased.y * 1.1, pos.z); heroCam.lookAt(tgt);
    boost += ((focus === 3 ? 1 : 0) - boost) * k; spin += dt * (0.1 + boost * 0.7); wheel.rotation.z = still ? 0.2 : -spin;
    wheel.children[1].rotation.z = 0;
    rings.forEach((m, i) => m.scale.setScalar(1 + 0.12 * Math.sin(T * (focus === 2 ? 6 : 2) - i)));
    beam.visible = night; beam.rotation.y = 0.2 + 0.17 * Math.sin(T * 0.4); // sways behind the quay, never over the words
    const goal = BUOYS[stop] + PAST; shipX += MathUtils.clamp(goal - shipX, -dt * 2.6, dt * 2.6); if (still) shipX = goal;
    ship.position.set(shipX, 0.06 * Math.sin(T * 1.3), 5.4); ship.rotation.set(0.02 * Math.sin(T * 1.1), 0, 0.015 * Math.sin(T * 0.9));
    buoys.forEach((b, i) => { b.rotation.z = 0.09 * Math.sin(T * 1.4 + i * 2); b.position.y = 0.05 * Math.sin(T * 1.7 + i); });
    shipCam.position.set(-9.5 + eased.x * 0.8, 3.1, 12.2); shipCam.lookAt(3.4, 1.5 - eased.y * 0.2, 2.4);
    open.visible = false;
    if (seen.get(hero)) draw(hero, heroCam, 32, 1.62, still || !drop ? 1 : Math.min(1, k * 2));
    open.visible = true; beam.visible = false;
    if (seen.get(voyage)) draw(voyage, shipCam, 30, 2.2);
  };
  let awake = performance.now() + 20000;
  const wake = () => { const t = performance.now(), slept = t > awake; awake = t + 20000; if (slept) start(); };
  const loop = (ms) => { frame(ms); if (ms < awake) raf = requestAnimationFrame(loop); };
  const start = () => { cancelAnimationFrame(raf); if (still) requestAnimationFrame(frame); else if (!document.hidden) raf = requestAnimationFrame(loop); };
  const onMove = (e) => { wake(); pointer.x = (e.clientX / window.innerWidth) * 2 - 1; pointer.y = (e.clientY / window.innerHeight) * 2 - 1; };
  const io = new IntersectionObserver((es) => es.forEach((e) => seen.set(e.target, e.isIntersecting))); io.observe(hero); io.observe(voyage);
  const ro = new ResizeObserver(() => still && start()); ro.observe(hero);
  if (!still) window.addEventListener("pointermove", onMove);
  document.addEventListener("visibilitychange", start); start();
  return {
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    focus(i) { wake(); focus = i; if (still) start(); },
    sail(i) { wake(); stop = i; if (still) start(); },
    night(on) { wake(); night = on; for (const k in mats) { const [ink, shade] = INK[on ? "night" : "day"][k]; mats[k].ink.set(ink); if (k !== "beam") mats[k].shade = shade; } start(); },
    dispose() { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); window.removeEventListener("pointermove", onMove); document.removeEventListener("visibilitychange", start); renderer.dispose(); },
  };
}
export const supported = () => { try { return innerWidth >= 900 && !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };
