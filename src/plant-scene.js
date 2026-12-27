/* The opening film of the home page: a solar plant built in one day, in 3D.

   Everything is worked out from one number, the second t (0 to END), so any
   moment can be shown, paused or jumped to. The story:
     0  the finished plant from the air, then time runs back to bare ground
     1  survey      2  load test     3  ramming     4  trackers, lifted by hand
     5  cables      6  modules       7  switching on 8  the eagle's eye view, then the whole team with the machines

   This file is bundled with three.js into js/plant-scene.js. See README.md. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { loadPeople, Person, peopleMaterials } from './people.js';
export { loadPeople };

/* ---------- the clock ---------- */
/* The story below is written in its own time (0 to LAST). PACE says at which second
   of the film each moment is shown, so a scene can be slowed down in one place. */
const LAST = 80.5, CUT = [5, 9.4, 13.4, 21.4, 28.6, 35, 42, 47];
const PACE = [[0, 0], [5, 5], [9.4, 10.8], [13.4, 15.8], [21.4, 28.3], [26.6, 37.3], [28.6, 42.3], [33, 52.8], [35, 58], [42, 69.5], [47, 75.5], [LAST, 109]];
const convert = (x, a, b) => { let i = 0; while (i < PACE.length - 2 && x > PACE[i + 1][a]) i++; const p = PACE[i], q = PACE[i + 1]; return p[b] + ((x - p[a]) * (q[b] - p[b])) / (q[a] - p[a]); };
export const END = 109;
export const STAGES = CUT.map((x) => convert(x, 0, 1));          // second at which each stage starts
const RAILS_AT = convert(26.6, 0, 1), FILL_AT = convert(33, 0, 1);    // two more cuts inside a stage: the rails, and filling the trench
export const DISSOLVE = [...STAGES.slice(1, 7), RAILS_AT, FILL_AT].sort((a, b) => a - b);   // the picture melts into the next scene here

/* ---------- small helpers ---------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => cl((t - a) / (b - a));
const es = (t, a, b) => ease(seg(t, a, b));
const soft = (x) => { x = cl(x); return x - 0.4 * Math.sin(2 * Math.PI * x) / (2 * Math.PI); };   // starts and stops gently, even in between
const popIn = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2));
const G = 9.81;
/* a machine or a load that starts to move, runs evenly and brakes: k and the answer go from 0 to 1 */
const drive = (k, r = 0.22) => { k = cl(k); const v = 1 / (1 - r); return k < r ? (v * k * k) / (2 * r) : k > 1 - r ? 1 - (v * (1 - k) * (1 - k)) / (2 * r) : v * (k - r / 2); };
/* a heavy thing that rocks and comes to rest: t seconds after the push */
const ring = (t, f = 2.2, d = 3) => (t <= 0 ? 0 : Math.exp(-t * d) * Math.sin(t * f * 2 * Math.PI));
const rnd = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/* A smooth curve through [time, [values]] keys. */
function track(keys) {
  const n = keys.length, m = keys[0][1].length;
  const tan = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    if (k[2]) return new Array(m).fill(0);                       // a third value of 1 means: come to rest here
    return k[1].map((_, j) => (b[1][j] - a[1][j]) / (b[0] - a[0] || 1));
  });
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1].slice();
    if (t >= keys[n - 1][0]) return keys[n - 1][1].slice();
    let i = 0; while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], s = (t - keys[i][0]) / h, s2 = s * s, s3 = s2 * s;
    return keys[i][1].map((p, j) => (2 * s3 - 3 * s2 + 1) * p + (s3 - 2 * s2 + s) * h * tan[i][j] + (-2 * s3 + 3 * s2) * keys[i + 1][1][j] + (s3 - s2) * h * tan[i + 1][j]);
  };
}

/* ---------- measurements of the row being built, in metres ---------- */
const POSTS = 7, GAP = 4, HUB = 1.72, MODS = 21, MODW = 1.14, CHORD = 2.3;
const px = (i) => -12 + i * GAP;
const TRENCH = { z0: 4.0, z1: 4.8, x0: -15, x1: 16 };

/* ---------- colours ---------- */
const H2 = Math.PI / 2;
const C = { steel: '#A9B2B6', rig: '#DB9A17', dark: '#23292D', orange: '#FF6518', lime: '#C9E31C', navy: '#25364A', skin: '#A56B45', white: '#F4F6F4', earth: '#8A6238', green: '#2C6A1C' };

/* Joins simple shapes into one mesh; each part is [geometry, colour, position, rotation]. */
function build(parts, { dust = 0, ...extra } = {}) {
  const gs = parts.map(([g, c, p = [0, 0, 0], r = [0, 0, 0]]) => {
    g = g.index ? g.toNonIndexed() : g;
    g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(1, 1, 1)));
    const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {                               // dust: machines are dirtier near the ground
      const y = g.attributes.position.getY(i), k = dust * cl(1 - y / 1.7) * (0.6 + 0.4 * rnd(Math.round(y * 9) + Math.round(g.attributes.position.getX(i) * 7) * 31));
      a.set([lerp(col.r, 0.42, k), lerp(col.g, 0.30, k), lerp(col.b, 0.17, k)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    return g;
  });
  const mesh = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, ...extra }));
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, s = 12) => new THREE.CylinderGeometry(a, b, h, s);
const rbox = (x, y, z, q = 0.05) => new RoundedBoxGeometry(x, y, z, 2, Math.min(q, x / 2.1, y / 2.1, z / 2.1));
/* a flat outline given thickness along z, centred */
const plate = (pts, d, bevel = 0.02) => { const e = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: d - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 }); e.translate(0, 0, -d / 2 + bevel); return e; };
const rod = (a, b, q, s = 10) => { const d = V(...b).sub(V(...a)), L = d.length(), g = cyl(q, q, L, s); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g; };
const hose = (pts, q = 0.022) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), 26, q, 6);
/* a hydraulic cylinder: dark barrel, bright rod */
const ram = (a, b, q = 0.055, k = 0.58) => { const m = a.map((v, i) => lerp(v, b[i], k)); return [[rod(a, m, q, 12), '#2B3135'], [rod(m, b, q * 0.55, 10), '#D5DCDF'], [ball(q * 1.25, 10, 8), '#2B3135', a], [ball(q * 0.95, 10, 8), '#2B3135', b]]; };
/* the belt of a crawler track: its shoes run round when the machine drives. roll(d) sets how far it has driven */
function belts(len, hgt, wid, zs) {
  const R = hgt / 2, h = len / 2 - R, L = 4 * h + 2 * Math.PI * R, n = Math.round(L / 0.17), shoe = mergeGeometries([box(0.15, 0.045, wid).translate(0, 0, 0), box(0.03, 0.05, wid * 0.96).translate(0.0, -0.03, 0)].map((g) => g.toNonIndexed()));
  const m = new THREE.InstancedMesh(shoe, new THREE.MeshStandardMaterial({ color: '#33302C', roughness: 0.8, metalness: 0.15 }), n * zs.length), M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), S = V(1, 1, 1); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
  let was = null;
  m.roll = (dist) => {
    if (was !== null && Math.abs(was - dist) < 1e-5) return; was = dist;
    for (let i = 0; i < n; i++) {
      let d = ((((i / n) * L + dist) % L) + L) % L, x, y, a;
      if (d < 2 * h) { x = h - d; y = 0; a = 0; } else if ((d -= 2 * h) < Math.PI * R) { a = -d / R; x = -h - Math.sin(d / R) * R; y = R - Math.cos(d / R) * R; } else if ((d -= Math.PI * R) < 2 * h) { x = -h + d; y = hgt; a = -Math.PI; } else { d -= 2 * h; a = -Math.PI - d / R; x = h + Math.sin(d / R) * R; y = R + Math.cos(d / R) * R; }
      zs.forEach((z, k) => m.setMatrixAt(i + k * n, M.compose(V(x, y + 0.03, z), Q.setFromEuler(E.set(0, 0, a)), S)));
    }
    m.instanceMatrix.needsUpdate = true;
  };
  m.roll(0); return m;
}
/* a hydraulic cylinder that really slides: join(a, b) sets it between two pins */
function slider(q, len) {
  const g = new THREE.Group(), barrel = build([[cyl(q, q, len, 14), '#2B3135', [0, len / 2, 0]], [cyl(q * 1.15, q * 1.15, 0.05, 14), '#3C4549', [0, len, 0]], [cyl(q * 1.3, q * 1.3, q * 3.2, 14), '#23292D', [0, 0, 0], [H2, 0, 0]]], { roughness: 0.45 }), bar = build([[cyl(q * 0.55, q * 0.55, 1, 12), '#DDE3E5', [0, 0.5, 0]]], { metalness: 0.7, roughness: 0.2 }), eye = build([[cyl(q * 1.1, q * 1.1, q * 3, 14), '#23292D', [0, 0, 0], [H2, 0, 0]]]);
  g.add(barrel, bar, eye); const up = V(0, 1, 0);
  g.join = (a, b) => { const d = b.clone().sub(a), L = d.length(); g.position.copy(a); g.quaternion.setFromUnitVectors(up, d.normalize()); bar.position.y = len * 0.55; bar.scale.y = Math.max(0.01, L - len * 0.55); eye.position.y = L; };
  return g;
}
function crawler(len, hgt, wid, z) {
  const R = hgt / 2, h = len / 2 - R, out = [];
  for (const x of [-h, h]) out.push([cyl(R * 0.82, R * 0.82, wid * 0.7, 20), '#3A4145', [x, R + 0.02, z], [Math.PI / 2, 0, 0]], [cyl(R * 0.4, R * 0.4, wid * 0.86, 14), '#6A7276', [x, R + 0.02, z], [Math.PI / 2, 0, 0]]);
  for (let i = 0; i < 5; i++) out.push([cyl(R * 0.42, R * 0.42, wid * 0.8, 14), '#4C5458', [lerp(-h * 0.72, h * 0.72, i / 4), R * 0.5, z], [Math.PI / 2, 0, 0]]);
  out.push([rbox(h * 2, R * 0.72, wid * 0.62, 0.04), '#33393D', [0, R * 1.12, z]]);
  return out;
}
const ball = (r, w = 12, h = 8, ...rest) => new THREE.SphereGeometry(r, w, h, ...rest);

/* ---------- pictures drawn in code ---------- */
function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/* Tiling cloud noise, used for the ground and the sky. */
function noiseTexture(size = 256) {
  const v = new Float32Array(size * size);
  let amp = 1, sum = 0;
  for (let f = 4; f <= 64; f *= 2) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x / size) * f, w = (y / size) * f, xi = Math.floor(u), yi = Math.floor(w), a = ease(u - xi), b = ease(w - yi);
      const g = (i, j) => rnd(((i % f) + f) % f + (((j % f) + f) % f) * 57 + f * 131);
      v[y * size + x] += amp * lerp(lerp(g(xi, yi), g(xi + 1, yi), a), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), a), b);
    }
    sum += amp; amp *= 0.55;
  }
  const d = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { const k = cl((v[i] / sum - 0.22) * 1.8) * 255; d.set([k, k, k, 255], i * 4); }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
/* One PV module: dark cells, thin lines and a silver frame. */
function drawModule(c, x, y, w, h) {
  c.fillStyle = '#C3CDD2'; c.fillRect(x, y, w, h);
  const b = Math.max(1, w * 0.025);
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#142743'); g.addColorStop(1, '#0D1B33');
  c.fillStyle = g; c.fillRect(x + b, y + b, w - 2 * b, h - 2 * b);
  c.strokeStyle = 'rgba(150,175,205,.30)'; c.lineWidth = Math.max(0.6, w * 0.008); c.beginPath();
  for (let i = 1; i < 6; i++) { c.moveTo(x + (w * i) / 6, y + b); c.lineTo(x + (w * i) / 6, y + h - b); }
  for (let i = 1; i < 12; i++) { c.moveTo(x + b, y + (h * i) / 12); c.lineTo(x + w - b, y + (h * i) / 12); }
  c.stroke();
  c.fillStyle = 'rgba(195,205,212,.6)'; c.fillRect(x + b, y + h / 2 - b * 0.5, w - 2 * b, b);
}

/* ---------- the moving cast ---------- */
/* The tracked ramming rig. Its origin is the point where the post goes in. */
function makeRig(Y = C.rig) {
  const g = new THREE.Group(), D = '#2B3135', p = [...crawler(4.0, 0.68, 0.42, -3.2), ...crawler(4.0, 0.68, 0.42, -1.55)];
  p.push([rbox(3.0, 0.34, 1.35), D, [0, 0.62, -2.38]], [rbox(3.7, 0.14, 2.05, 0.03), Y, [0, 0.86, -2.4]]);
  /* engine house with air slots, doors, exhaust */
  p.push([rbox(2.0, 1.02, 1.6, 0.12), Y, [-0.85, 1.44, -2.45]], [rbox(1.7, 0.08, 1.3, 0.03), '#B9800F', [-0.85, 1.97, -2.45]]);
  for (const z of [-1.64, -3.26]) { for (let i = 0; i < 7; i++) p.push([box(0.62, 0.035, 0.03), D, [-1.32, 1.18 + i * 0.085, z]]); p.push([box(0.016, 0.86, 0.02), '#8B6210', [-0.86, 1.44, z]], [box(0.016, 0.86, 0.02), '#8B6210', [-0.1, 1.44, z]], [box(0.10, 0.03, 0.05), D, [-0.3, 1.5, z]]); }
  for (let i = 0; i < 9; i++) p.push([box(0.03, 0.045, 1.2), D, [-1.86, 1.1 + i * 0.08, -2.45]]);
  p.push([cyl(0.055, 0.055, 0.62, 14), '#4B4F51', [-1.25, 2.28, -2.85]], [cyl(0.05, 0.062, 0.16, 14), '#4B4F51', [-1.21, 2.62, -2.85], [0, 0, -0.5]], [cyl(0.12, 0.12, 0.26, 16), D, [-0.5, 2.1, -2.75]]);
  /* tank, control stand, canopy and hand rails */
  p.push([rbox(0.9, 0.62, 0.55, 0.08), D, [0.75, 1.24, -3.1]], [cyl(0.06, 0.06, 0.06, 12), '#C9452F', [0.75, 1.58, -3.1]], [rbox(0.34, 0.72, 0.62, 0.05), D, [0.62, 1.28, -2.1]], [rbox(0.06, 0.24, 0.52, 0.02), '#5B656A', [0.80, 1.72, -2.1], [0, 0, -0.35]]);
  for (let i = 0; i < 5; i++) p.push([rod([0.72, 1.62, -2.3 + i * 0.1], [0.82, 1.84, -2.3 + i * 0.1], 0.011, 6), '#111416'], [ball(0.022, 8, 6), '#111416', [0.82, 1.85, -2.3 + i * 0.1]]);
  for (const [x, z] of [[0.4, -3.3], [0.4, -1.5], [1.75, -3.3], [1.75, -1.5]]) p.push([rod([x, 0.9, z], [x, 2.98, z], 0.028, 8), D]);
  p.push([rbox(1.72, 0.07, 2.1, 0.03), '#E7E9E4', [1.08, 3.02, -2.4]]);
  for (const y of [1.45, 1.95]) p.push([rod([1.75, y, -3.3], [1.75, y, -1.5], 0.02, 8), Y], [rod([0.4, y, -3.3], [1.75, y, -3.3], 0.02, 8), Y]);
  p.push([box(0.5, 0.03, 0.34), D, [1.55, 0.5, -1.2]], [cyl(0.05, 0.05, 0.1, 12), '#F08A1D', [1.5, 3.11, -1.7]]);
  /* the frame that holds the mast, with its tilting cylinders */
  p.push([rbox(0.9, 0.5, 0.62, 0.05), D, [0, 1.1, -1.12]], [rbox(1.1, 0.16, 0.3, 0.04), D, [0, 1.42, -0.95]], ...ram([-0.62, 1.05, -1.5], [-0.17, 3.3, -0.82]), ...ram([0.62, 1.05, -1.5], [0.17, 3.3, -0.82]));
  g.add(build(p, { dust: 0.75, roughness: 0.48 }));
  /* mast: two rails, cross plates, chain, sheaves, hoses */
  const m = [[box(0.09, 7.3, 0.22), Y, [-0.17, 3.95, -0.66]], [box(0.09, 7.3, 0.22), Y, [0.17, 3.95, -0.66]], [box(0.28, 7.3, 0.03), '#A8740D', [0, 3.95, -0.76]], [box(0.05, 7.2, 0.03), '#9AA3A7', [-0.17, 3.95, -0.535]], [box(0.05, 7.2, 0.03), '#9AA3A7', [0.17, 3.95, -0.535]], [box(0.035, 7.0, 0.02), '#24292C', [0, 3.95, -0.62]]];
  for (let i = 0; i < 12; i++) m.push([box(0.30, 0.07, 0.05), '#B9800F', [0, 0.6 + i * 0.61, -0.73]]);
  m.push([rbox(0.52, 0.26, 0.4, 0.04), D, [0, 7.62, -0.66]], [cyl(0.13, 0.13, 0.1, 18), '#7E888C', [0, 7.72, -0.52], [0, 0, H2]], [rbox(0.46, 0.18, 0.36, 0.03), D, [0, 0.42, -0.66]]);
  m.push([hose([[0.28, 1.4, -0.95], [0.32, 3, -0.82], [0.30, 5, -0.8], [0.27, 6.6, -0.8]], 0.026), '#15181A'], [hose([[0.35, 1.4, -0.95], [0.38, 3, -0.84], [0.36, 5, -0.82], [0.33, 6.6, -0.82]], 0.026), '#15181A']);
  g.add(build(m, { dust: 0.5, roughness: 0.48 }));
  /* hydraulic hammer */
  const h = [[rbox(0.42, 1.25, 0.40, 0.06), '#3B4347', [0, 0.82, -0.12]], [rbox(0.46, 0.3, 0.44, 0.05), Y, [0, 1.32, -0.12]], [rbox(0.48, 0.09, 0.46, 0.03), D, [0, 0.24, -0.1]], [cyl(0.14, 0.17, 0.2, 18), '#6B7579', [0, 0.1, -0.02]], [rbox(0.30, 0.09, 0.28, 0.02), '#24292C', [0, 0.0, 0]], [rbox(0.46, 0.9, 0.12, 0.03), D, [0, 0.85, -0.42]], [box(0.43, 0.05, 0.41), '#E9ECE8', [0, 0.62, -0.12]], [box(0.43, 0.05, 0.41), '#C9452F', [0, 0.56, -0.12]]];
  for (const x of [-0.19, 0.19]) for (const z of [-0.29, 0.05]) h.push([rod([x * 1.13, 0.2, z], [x * 1.13, 1.45, z], 0.018, 8), '#A9B2B6']);
  h.push([hose([[0.1, 1.45, -0.1], [0.14, 1.9, -0.15], [0.27, 2.25, -0.5], [0.33, 1.9, -0.78]], 0.024), '#15181A'], [hose([[0.0, 1.45, -0.1], [0.05, 1.98, -0.15], [0.23, 2.4, -0.5], [0.30, 1.9, -0.8]], 0.024), '#15181A']);
  g.hammer = build(h, { roughness: 0.45, metalness: 0.2 }); g.add(g.hammer); g.belt = belts(4.0, 0.68, 0.42, [-3.2, -1.55]); g.add(g.belt);
  return g;
}

/* A cleaning robot. It rides along the row on top of the modules and brushes them.
   k makes it a little larger for the rows seen from the air. */
function robotParts(k = 1, rbox = box) {                          // plain boxes for the far ones, to keep the film light
  const L = CHORD + 0.16, w = '#E4E8E6', d = '#333B40';
  return [
    [box(0.07, 0.09, L), w, [-0.34 * k, 0.15, 0]], [box(0.07, 0.09, L), w, [0.34 * k, 0.15, 0]],
    [cyl(0.11, 0.11, L - 0.2, 16), '#33597A', [0, 0.13, 0], [Math.PI / 2, 0, 0]],
    [rbox(0.84 * k, 0.17, 0.2, 0.04), w, [0, 0.17, L / 2]], [rbox(0.84 * k, 0.17, 0.2, 0.04), w, [0, 0.17, -L / 2]], [box(0.6 * k, 0.05, 0.21), d, [0, 0.17, L / 2]],
    [cyl(0.05, 0.05, 0.1, 12), d, [-0.3 * k, 0.05, L / 2], [Math.PI / 2, 0, 0]], [cyl(0.05, 0.05, 0.1, 12), d, [0.3 * k, 0.05, L / 2], [Math.PI / 2, 0, 0]],
    [rbox(0.5 * k, 0.09, 0.55, 0.03), w, [0, 0.29, 0]], [box(0.44 * k, 0.012, 0.49), '#142743', [0, 0.341, 0]],
  ];
}

/* The excavator that opens the cable trench. Its origin is the middle of the tracks. */
function makeDigger() {
  const g = new THREE.Group(), top = new THREE.Group(), boom = new THREE.Group(), stick = new THREE.Group(), bucket = new THREE.Group(), Y = C.rig, D = '#2B3135', o = { dust: 0.55, roughness: 0.48 };
  g.add(build([...crawler(3.3, 0.7, 0.46, -0.9), ...crawler(3.3, 0.7, 0.46, 0.9), [rbox(1.5, 0.3, 1.5, 0.06), D, [0, 0.56, 0]], [cyl(0.52, 0.58, 0.26, 28), '#4A5358', [0, 0.78, 0]]], { dust: 0.8, roughness: 0.6 }));
  top.position.y = 0.9;
  const t = [[rbox(2.5, 0.2, 1.8, 0.05), D, [-0.45, 0.1, 0]], [rbox(1.5, 0.78, 1.78, 0.12), Y, [-0.75, 0.56, 0]], [rbox(0.55, 0.9, 1.84, 0.2), '#3A4246', [-1.62, 0.56, 0]], [rbox(1.0, 0.5, 0.72, 0.08), Y, [0.32, 0.42, -0.5]], [cyl(0.05, 0.05, 0.42, 14), '#4B4F51', [-1.1, 1.12, -0.5]]];
  /* cab: glass box, frame and roof */
  t.push([rbox(0.98, 1.3, 0.82, 0.06), '#1E2C35', [0.33, 0.88, 0.46]], [rbox(1.06, 0.08, 0.9, 0.04), Y, [0.33, 1.55, 0.46]], [rbox(1.02, 0.42, 0.86, 0.04), Y, [0.33, 0.36, 0.46]]);
  for (const x of [-0.17, 0.83]) for (const z of [0.05, 0.87]) t.push([box(0.06, 1.0, 0.05), Y, [x, 1.05, z]]);
  t.push([box(0.045, 1.0, 0.03), Y, [0.22, 1.05, 0.885]], [box(0.2, 0.025, 0.03), D, [0.1, 0.72, 0.9]]);
  for (const z of [-0.905, 0.905]) for (let i = 0; i < 6; i++) t.push([box(0.5, 0.03, 0.02), D, [-0.95, 0.42 + i * 0.07, z]]);
  for (const x of [-1.2, -0.3]) t.push([rod([x, 0.95, -0.8], [x, 1.3, -0.8], 0.016, 6), D]); t.push([rod([-1.2, 1.3, -0.8], [-0.3, 1.3, -0.8], 0.016, 6), D]);
  top.add(build(t, { roughness: 0.42 }));
  boom.position.set(0.7, 0.55, -0.35);
  boom.add(build([[plate([[-0.08, -0.15], [0.8, 0.10], [1.5, 0.16], [2.8, -0.12], [2.86, 0.08], [1.75, 0.50], [1.15, 0.50], [-0.1, 0.16]], 0.28), Y], [box(0.14, 0.24, 0.3), D, [1.0, 0.52, 0]], [cyl(0.1, 0.1, 0.36, 16), D, [2.75, 0, 0], [H2, 0, 0]], [cyl(0.12, 0.12, 0.5, 16), D, [0, 0, 0], [H2, 0, 0]], [cyl(0.06, 0.06, 0.52, 14), D, [1.35, 0.16, 0], [H2, 0, 0]], [hose([[0.2, 0.3, 0.1], [1.2, 0.58, 0.13], [1.9, 0.5, 0.13], [2.7, 0.2, 0.12]], 0.02), '#15181A']], o));
  stick.position.set(2.75, 0, 0); stick.add(build([[plate([[-0.42, 0.10], [-0.36, 0.30], [0.05, 0.26], [1.82, 0.10], [1.82, -0.09], [0.05, -0.17]], 0.22), Y], [box(0.12, 0.2, 0.24), D, [0.12, 0.28, 0]], [cyl(0.075, 0.075, 0.3, 14), D, [1.75, 0, 0], [H2, 0, 0]]], o));
  bucket.position.set(1.75, 0, 0);
  /* the bucket: two cheeks, a curved shell and five teeth. At rotation 0 its mouth faces the machine */
  const shell = [[-0.06, -0.04], [0.16, 0.03], [0.36, -0.04], [0.50, -0.20], [0.54, -0.42], [0.44, -0.61], [0.24, -0.73], [-0.10, -0.76]], W = 0.74, bk = [];
  for (const z of [-W / 2, W / 2]) bk.push([plate(shell, 0.035, 0.006), '#4A5054', [0, 0, z]]);
  for (let i = 0; i < shell.length - 1; i++) { const [a, b] = [shell[i], shell[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); bk.push([box(L + 0.02, 0.028, W), i % 2 ? '#454B4F' : '#4D5458', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0], [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]]); }
  for (let i = 0; i < 5; i++) bk.push([new THREE.ConeGeometry(0.036, 0.2, 4), '#B4BBBD', [-0.17, -0.765, -0.3 + i * 0.15], [0, 0, H2 + 0.08]]);
  bk.push([box(0.2, 0.18, 0.3), '#3A4044', [0.1, 0.07, 0]]);
  bucket.add(build(bk, { dust: 0, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide }));
  /* the soil it carries: an uneven heap in the mouth */
  const sg = new THREE.IcosahedronGeometry(1, 3), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const v = V(sp.getX(i), sp.getY(i), sp.getZ(i)), k = 0.86 + 0.26 * rnd(Math.round(v.x * 5) + Math.round(v.y * 5) * 13 + Math.round(v.z * 5) * 57); sp.setXYZ(i, v.x * 0.33 * k, v.y * 0.37 * k, v.z * W * 0.485); } sg.computeVertexNormals();
  g.soil = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#7E5C38', roughness: 1 })); g.soil.castShadow = true; g.soil.position.set(0.13, -0.38, 0); bucket.add(g.soil);
  stick.add(bucket); boom.add(stick); top.add(boom); g.add(top);
  g.belt = belts(3.3, 0.7, 0.46, [-0.9, 0.9]); g.add(g.belt);
  const lifts = [-0.2, 0.2].map((z) => { const r = slider(0.055, 0.95); r.z = z; top.add(r); return r; }), crowd = slider(0.055, 0.95), curl = slider(0.045, 0.8); boom.add(crowd); stick.add(curl);
  /* sets the arm so that the bucket pin is r metres in front of the machine's middle and y above the ground; tilt turns the bucket */
  const L1 = 2.75, L2 = 1.75, turned = (x, y, a, z = 0) => V(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z);
  g.arm = (r, y, tilt) => {
    const dx = r - 0.7, dy = y - 1.45, d = cl(Math.hypot(dx, dy), L1 - L2 + 0.05, L1 + L2 - 0.02), base = Math.atan2(dy, dx), A = base + Math.acos(cl((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), B = Math.atan2(Math.sin(base) * d - Math.sin(A) * L1, Math.cos(base) * d - Math.cos(A) * L1);
    boom.rotation.z = A; stick.rotation.z = B - A; bucket.rotation.z = tilt - B;
    lifts.forEach((c) => c.join(V(1.0, 0.18, -0.35 + c.z), turned(1.35, 0.16, A).add(V(0.7, 0.55, -0.35 + c.z))));
    crowd.join(V(1.0, 0.62, 0), turned(-0.38, 0.24, B - A).add(V(L1, 0, 0))); curl.join(V(0.12, 0.36, 0), turned(0.14, 0.14, tilt - B).add(V(L2, 0, 0)));
  };
  Object.assign(g, { top, boom, stick, bucket });
  return g;
}

/* A rough-terrain forklift. It faces +z, forks in front. */
function makeForklift() {
  const Y = C.rig, D = '#2B3135', p = [];
  const wheel = (x, z, R, w) => { p.push([cyl(R, R, w, 26), '#1E2224', [x, R, z], [0, 0, H2]], [cyl(R * 0.56, R * 0.56, w + 0.03, 20), '#C9CDC9', [x, R, z], [0, 0, H2]], [cyl(R * 0.2, R * 0.2, w + 0.08, 12), D, [x, R, z], [0, 0, H2]]); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; p.push([box(w * 1.02, 0.05, 0.09), '#17191B', [x, R + Math.sin(a) * R, z + Math.cos(a) * R], [-a + H2, 0, 0]]); } };
  for (const s of [-1, 1]) { wheel(s * 0.82, 0.75, 0.52, 0.42); wheel(s * 0.78, -1.15, 0.42, 0.34); }
  p.push([rbox(1.15, 0.45, 2.7, 0.08), D, [0, 0.68, -0.15]], [rbox(1.5, 0.75, 1.15, 0.16), Y, [0, 1.12, -1.15]], [rbox(1.55, 0.5, 0.4, 0.14), '#3A4246', [0, 0.95, -1.78]], [rbox(1.35, 0.3, 0.7, 0.06), Y, [0, 0.95, 0.65]]);
  for (let i = 0; i < 6; i++) p.push([box(0.9, 0.03, 0.02), D, [0, 1.0 + i * 0.07, -1.99]]);
  p.push([rbox(0.56, 0.14, 0.5, 0.05), '#1B1F22', [0, 1.22, -0.28]], [rbox(0.56, 0.6, 0.12, 0.05), '#1B1F22', [0, 1.52, -0.52], [-0.15, 0, 0]], [new THREE.TorusGeometry(0.17, 0.018, 8, 22), '#111416', [0, 1.5, 0.28], [-1.0, 0, 0]], [rod([0, 1.1, 0.5], [0, 1.5, 0.28], 0.025, 8), D]);
  for (const x of [-0.62, 0.62]) { p.push([rod([x, 1.1, 0.72], [x, 2.38, 0.42], 0.04, 8), D], [rod([x, 1.45, -0.75], [x, 2.38, -0.62], 0.04, 8), D]); p.push([rbox(0.12, 0.09, 0.05, 0.02), '#F4F6F4', [x, 2.32, 0.5]]); }
  p.push([rbox(1.4, 0.08, 1.25, 0.04), Y, [0, 2.42, -0.1]], [cyl(0.05, 0.05, 0.1, 12), '#F08A1D', [0.45, 2.51, -0.5]], [cyl(0.045, 0.045, 0.7, 12), '#4B4F51', [0.55, 1.75, -1.35]]);
  for (const x of [-0.42, 0.42]) p.push([box(0.09, 2.7, 0.16), D, [x, 1.62, 1.32]], [box(0.06, 2.3, 0.1), '#59636A', [x * 0.82, 1.5, 1.34]], ...ram([x * 1.05, 0.75, 0.75], [x, 1.7, 1.25], 0.045));
  p.push([box(0.9, 0.1, 0.12), D, [0, 2.92, 1.32]], [box(0.9, 0.1, 0.12), D, [0, 0.42, 1.32]], ...ram([0, 0.4, 1.28], [0, 2.7, 1.28], 0.05, 0.6), [box(1.25, 0.09, 0.06), D, [0, 0.95, 1.46]], [box(1.25, 0.09, 0.06), D, [0, 0.5, 1.46]]);
  for (const x of [-0.55, -0.28, 0, 0.28, 0.55]) p.push([box(0.035, 0.8, 0.035), D, [x, 1.3, 1.46]]); p.push([box(1.2, 0.05, 0.04), D, [0, 1.7, 1.46]]);
  for (const x of [-0.34, 0.34]) p.push([box(0.12, 0.62, 0.05), '#6B7478', [x, 0.7, 1.52]], [box(0.12, 0.045, 1.05), '#6B7478', [x, 0.40, 2.04]]);
  return build(p, { dust: 0.55, roughness: 0.46 });
}

/* The eagle whose view we borrow at the end. Wingspan about 2.2 m, flying towards -z. */
function makeEagle() {
  const g = new THREE.Group();
  const flat = (pts, h) => { const e = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: h, bevelEnabled: false }); e.rotateX(-H2); return e; };
  const curve = (pts, n = 14) => new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(n);
  /* one feather pointing out along x, rounded at the end */
  const blade = (L, w, s) => flat([...curve([[0, -w * 0.3], [L * 0.45, -w * 0.5], [L * 0.86, -w * 0.40], [L, 0], [L * 0.88, w * 0.36], [L * 0.45, w * 0.42], [0, w * 0.3]], 12).map((p) => [p.x * s, p.y])], 0.004);
  let seed = 0;
  const tint = (c, k = 0.32) => new THREE.Color(c).multiplyScalar(1 - k / 2 + k * rnd((seed += 1)));
  /* a row of feathers: n of them from point a to b, their angle, length and width changing along the row (angle 0 = outwards, 90 = backwards) */
  const fan = (n, a, b, ang, len, wid, y, col, s) => Array.from({ length: n }, (_, i) => {
    const k = n > 1 ? i / (n - 1) : 0, L = lerp(len[0], len[1], k) * (0.97 + 0.06 * rnd(seed + 5));
    return [blade(L, lerp(wid[0], wid[1], k), s), tint(col), [s * lerp(a[0], b[0], k), y + k * 0.004, -lerp(a[1], b[1], k)], [0.10 * s * (i % 2 ? 1 : -1) * 0.5, -s * lerp(ang[0], ang[1], k) * Math.PI / 180, 0.03 * s]];
  });
  const body = new THREE.LatheGeometry(curve([[0.001, -0.44], [0.06, -0.34], [0.105, -0.12], [0.115, 0.06], [0.082, 0.25], [0.066, 0.34], [0.05, 0.40], [0.001, 0.43]], 26).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y)), 16);
  g.add(build([[body, '#4A3524', [0, 0, 0], [-H2, 0, 0]], [ball(0.062, 14, 10), '#8A6A45', [0, 0.025, -0.37]], [ball(0.066, 14, 10), '#6E5236', [0, 0.02, -0.31]], [new THREE.ConeGeometry(0.02, 0.075, 8), '#3A3632', [0, 0.012, -0.445], [-H2 - 0.35, 0, 0]], [new THREE.ConeGeometry(0.023, 0.03, 8), '#C99A3A', [0, 0.018, -0.42], [-H2 - 0.2, 0, 0]],
    ...[-1, 1].flatMap((s) => [...fan(6, [0.0, -0.30], [0.045, -0.28], [92, 66], [0.36, 0.33], [0.075, 0.07], 0.002, '#46331F', s), ...fan(4, [0.0, -0.24], [0.05, -0.22], [92, 68], [0.2, 0.18], [0.075, 0.065], 0.012, '#7B6146', s)])]));
  g.wings = [-1, 1].map((s) => {
    const a = new THREE.Group(), b = new THREE.Group();
    a.position.set(s * 0.06, 0.05, -0.04); b.position.set(s * 0.56, 0, 0);
    a.add(build([...fan(12, [0.0, 0.04], [0.57, 0.08], [93, 86], [0.27, 0.30], [0.085, 0.08], 0, '#33241A', s), ...fan(12, [0.0, 0.10], [0.57, 0.14], [95, 84], [0.19, 0.21], [0.08, 0.075], 0.010, '#4B3625', s), ...fan(12, [0.0, 0.155], [0.57, 0.20], [97, 82], [0.13, 0.14], [0.075, 0.07], 0.019, '#634A32', s), ...fan(11, [0.0, 0.19], [0.55, 0.235], [100, 80], [0.08, 0.085], [0.07, 0.065], 0.026, '#785B3D', s), [rod([0, 0.012, -0.185], [s * 0.57, 0.012, -0.235], 0.017, 8), '#6B5036']]));
    b.add(build([...fan(11, [0.0, 0.08], [0.27, 0.13], [86, -8], [0.31, 0.40], [0.075, 0.05], 0, '#2C2019', s), ...fan(10, [0.0, 0.14], [0.25, 0.145], [84, 6], [0.21, 0.19], [0.07, 0.05], 0.010, '#45321F', s), ...fan(9, [0.0, 0.20], [0.22, 0.16], [80, 14], [0.14, 0.12], [0.065, 0.045], 0.019, '#604830', s), [rod([0, 0.012, -0.235], [s * 0.27, 0.010, -0.15], 0.015, 8), '#6B5036']]));
    a.add(b); g.add(a);
    return { a, b, s };
  });
  g.traverse((o) => { o.castShadow = false; if (o.material) { o.material.side = THREE.DoubleSide; o.material.roughness = 0.9; o.material.envMapIntensity = 0.5; } });
  return g;
}

/* ================================================================== */
export class PlantScene {
  constructor(canvas, { small = false, people } = {}) {
    this.people = people;
    this.small = small;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.s = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.3, 6000);
    this.noise = noiseTexture(256);
    this.U = { uTilt: { value: 0.5 }, uT: { value: 0 }, uBots: { value: 0 }, uWave: { value: 0 }, uSky: { value: new THREE.Color() }, uSunXZ: { value: new THREE.Vector2() } };
    r.localClippingEnabled = false; this.reflections();
    this.light(); this.ground(); this.field(); this.surroundings(); this.row(); this.cast();
    this.cameraPaths();
  }

  /* what shiny surfaces mirror: a plain sky, a sandy ground and a bright sun patch */
  reflections() {
    const e = new THREE.Scene(), pm = new THREE.PMREMGenerator(this.r);
    e.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; void main(){ vec3 v = normalize(d);
        vec3 sky = mix(vec3(.86, .90, .92), vec3(.20, .42, .74), pow(clamp(v.y, 0., 1.), .55)), land = mix(vec3(.50, .40, .28), vec3(.26, .20, .14), clamp(-v.y * 2., 0., 1.));
        vec3 c = mix(land, sky, smoothstep(-.03, .03, v.y)); c += vec3(1., .93, .8) * 9. * smoothstep(.95, .99, dot(v, normalize(vec3(-.4, .75, .52)))); gl_FragColor = vec4(c, 1.); }` })));
    this.s.environment = pm.fromScene(e, 0.02).texture; pm.dispose();
  }

  /* ---------- sun, sky and mist ---------- */
  light() {
    this.sun = new THREE.DirectionalLight('#fff', 3);
    const sh = this.sun.shadow, q = 21; sh.mapSize.setScalar(this.small ? 1024 : 3072);
    Object.assign(sh.camera, { left: -q, right: q, top: q, bottom: -q, near: 5, far: 130 }); sh.bias = -0.0006; sh.normalBias = 0.03; sh.radius = 3;
    this.sun.castShadow = true;
    this.hemi = new THREE.HemisphereLight('#cfe3ff', '#b08a58', 1);
    this.s.add(this.sun, this.sun.target, this.hemi);
    this.s.fog = new THREE.Fog('#fff', 200, 3000);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, dir: { value: V(0, 1, 0) }, n: { value: this.noise }, tm: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 top, hor, sunC, dir; uniform sampler2D n; uniform float tm;
        void main(){ vec3 v = normalize(d); float h = max(v.y, 0.);
          vec3 c = mix(hor, top, pow(smoothstep(0., .62, h), .62));
          vec2 p = v.xz / (h + .16);
          float cloud = texture2D(n, p * .11 + tm * .0016).r * .62 + texture2D(n, p * .31 - tm * .002).r * .38;
          c = mix(c, mix(vec3(1.), sunC, .45), smoothstep(.5, .86, cloud) * smoothstep(.015, .22, h) * .6);
          float s = max(dot(v, dir), 0.);
          c += sunC * (pow(s, 6.) * .16 + pow(s, 60.) * .3 + smoothstep(.9990, .9996, s) * 2.);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.frustumCulled = false; this.s.add(this.sky);
    const col = (a) => a.map((h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }).flat();
    /*                 day  sky top    horizon    sunlight   shade light   strengths            sun direction */
    const K = (d, a, s, h, dir) => [d, [...col(a), s, h, ...dir]];
    this.day = track([
      K(0,    ['#4D6FA0', '#F6B78C', '#FFB07C', '#B9BCD8'], 2.7, 1.7, [-0.62, 0.19, -0.77]),
      K(0.2,  ['#3F83C4', '#E6E3D4', '#FFE0B8', '#CFE0F2'], 3.0, 1.35, [-0.72, 0.46, 0.2]),
      K(0.5,  ['#2F78BF', '#D3E6EE', '#FFF4E2', '#D8E8F6'], 3.3, 1.4, [-0.42, 0.82, 0.5]),
      K(0.78, ['#3479BC', '#DDE6E2', '#FFEBCB', '#D3E3F0'], 3.2, 1.3, [0.45, 0.66, 0.35]),
      K(1,    ['#3C7FC0', '#F3DDB9', '#FFE0B4', '#C9DBEE'], 3.3, 1.75, [0.55, 0.44, 0.62]),
    ]);
  }

  /* ---------- the ground, with a slot cut out for the trench ---------- */
  ground() {
    this.noise.anisotropy = 16;
    this.HU = { uA: { value: 0 }, uB: { value: 0 } };              // the soil heap lies between these two points
    const heapY = 'float hk = smoothstep(uA - .2, uA + 1.3, position.x) * (1. - smoothstep(uB - 1.3, uB + .2, position.x)); transformed.y = transformed.y * hk - (1. - hk) * .06;';
    const soil = (color, heap) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 1, envMapIntensity: 0.4 });
      m.onBeforeCompile = (s) => {
        s.uniforms.n = { value: this.noise }; Object.assign(s.uniforms, this.HU);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gp; uniform float uA, uB;').replace('#include <begin_vertex>', `#include <begin_vertex>\n ${heap ? heapY : ''} vec3 gw = (modelMatrix * vec4(transformed, 1.)).xyz; gp = gw.xz + gw.y * vec2(.3, -.9);`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 gp; uniform sampler2D n;')
          .replace('#include <color_fragment>', `
            float a = texture2D(n, gp / 420.).r, b = texture2D(n, gp / 47. + .3).r, c1 = texture2D(n, gp / 7.3).r, e = texture2D(n, gp / 1.7).r, e2 = texture2D(n, gp / .47 + .17).r;
            float nr = 1. - smoothstep(25., 120., length(vViewPosition)); e = mix(.5, e, nr); e2 = mix(.5, e2, nr); c1 = mix(.5, c1, 1. - .6 * smoothstep(60., 260., length(vViewPosition)));
            vec3 sand = mix(vec3(.52, .40, .27), vec3(.70, .58, .42), b * .6 + a * .4);
            vec3 grass = mix(vec3(.33, .33, .17), vec3(.47, .44, .24), c1);
            float far = smoothstep(18., 60., length(gp * vec2(.7, 1.)));
            ${heap ? '' : 'sand = mix(sand, grass, smoothstep(.46, .74, a * .55 + b * .45) * (.25 + .6 * far));'}
            sand = mix(sand, sand * vec3(.72, .70, .68), smoothstep(.55, .8, e2) * .55);
            diffuseColor.rgb *= sand * (.72 + .24 * c1 + .16 * e + .16 * e2);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            { float nf = 1. - smoothstep(12., 55., length(vViewPosition)); vec2 q = vec2(.012, 0.);
              float h0 = texture2D(n, gp / 1.7).r + .45 * texture2D(n, gp / .47 + .17).r;
              float hx = texture2D(n, (gp + q * 3.) / 1.7).r + .45 * texture2D(n, (gp + q * 3.) / .47 + .17).r, hz = texture2D(n, (gp + q.yx * 3.) / 1.7).r + .45 * texture2D(n, (gp + q.yx * 3.) / .47 + .17).r;
              normal = normalize(normal + (viewMatrix * vec4(h0 - hx, 0., h0 - hz, 0.)).xyz * nf * ${heap ? '2.4' : '1.7'}); }`);
      };
      m.customProgramCacheKey = () => 'soil' + (heap ? 1 : 0);
      return m;
    };
    const m = this.earth = soil('#fff', false);
    /* the soil dug out of the trench: an uneven bank, higher in some places */
    const nx = this.small ? 150 : 260, nz = 14, hg = new THREE.PlaneGeometry(TRENCH.x1 - TRENCH.x0, 1.7, nx, nz); hg.rotateX(-Math.PI / 2); hg.translate((TRENCH.x0 + TRENCH.x1) / 2, 0, 2.95);
    const nz2 = (x, z) => { const X = Math.floor(x), Z = Math.floor(z), a = ease(x - X), b = ease(z - Z), g = (i, j) => rnd(i * 3.1 + j * 57.3 + 9); return lerp(lerp(g(X, Z), g(X + 1, Z), a), lerp(g(X, Z + 1), g(X + 1, Z + 1), a), b); };
    for (let i = 0, P = hg.attributes.position; i < P.count; i++) {
      const x = P.getX(i), v = (P.getZ(i) - 2.95) / 0.85, wv = v + (nz2(x * 0.7, 3) - 0.5) * 0.45, k = Math.max(0, 1 - Math.abs(wv) ** 1.35);
      P.setY(i, k <= 0.02 ? -0.04 : k * (0.40 + 0.24 * nz2(x * 0.55, 1)) + (nz2(x * 3.1, v * 4) - 0.5) * 0.16 * Math.min(1, k * 3) + (nz2(x * 8, v * 9) - 0.5) * 0.07 * Math.min(1, k * 3));
    }
    hg.computeVertexNormals(); this.heap = new THREE.Mesh(hg, soil('#CDB79C', true)); this.heap.castShadow = this.heap.receiveShadow = true; this.heap.frustumCulled = false; this.s.add(this.heap);
    const dm = this.heap.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.HU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uA, uB;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + heapY); };
    const sh = new THREE.Shape([[-5200, -5200], [5200, -5200], [5200, 5200], [-5200, 5200]].map((p) => new THREE.Vector2(...p)));
    const T = TRENCH, y = (z) => -z;
    sh.holes.push(new THREE.Path([[T.x0, y(T.z0)], [T.x1, y(T.z0)], [T.x1, y(T.z1)], [T.x0, y(T.z1)]].map((p) => new THREE.Vector2(...p))));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
    const plane = new THREE.Mesh(g, m); plane.receiveShadow = true; this.s.add(plane);
    /* the two lids: ground not yet dug, and ground already filled back */
    const lid = () => { const p = new THREE.PlaneGeometry(1, T.z1 - T.z0); p.rotateX(-Math.PI / 2); p.translate(0.5, 0, (T.z0 + T.z1) / 2); const o = new THREE.Mesh(p, m); o.receiveShadow = true; this.s.add(o); return o; };
    this.lidA = lid(); this.lidB = lid();
    const L = T.x1 - T.x0, w = T.z1 - T.z0, cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, D = 0.95;
    this.pit = build([[box(L, 0.02, w), '#6B4824', [cx, -D, cz]], [box(L, D, 0.02), '#7E5930', [cx, -D / 2, T.z0]], [box(L, D, 0.02), '#5E3F20', [cx, -D / 2, T.z1]]], { roughness: 1 });
    this.pit.material.dispose(); this.pit.material = soil('#A78D73', false); this.pit.castShadow = false; this.s.add(this.pit);
    /* the sloping ends: the face the digger cuts, and the end of the filled part */
    const slope = (sx) => { const g = new THREE.PlaneGeometry(1, w, 7, 6); g.rotateX(-Math.PI / 2); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const k = P.getX(i) + 0.5, e = k > 0.02 && k < 0.98 ? (nz2(k * 6 + sx * 3, P.getZ(i) * 5) - 0.5) * 0.16 : 0; P.setXYZ(i, sx * k * 0.92, -k * D + e, P.getZ(i) + (T.z0 + T.z1) / 2); } g.computeVertexNormals(); const m2 = soil('#A98C66', true); m2.side = THREE.DoubleSide; m2.onBeforeCompile = this.earth.onBeforeCompile; m2.customProgramCacheKey = () => 'soil0'; const o = new THREE.Mesh(g, m2); o.receiveShadow = true; o.frustumCulled = false; this.s.add(o); return o; };
    this.faceA = slope(-1); this.faceB = slope(1);
    /* stones and dry grass for scale */
    const N = this.small ? 260 : 620, o = new THREE.Object3D(), blades = [];
    for (let i = 0; i < 9; i++) { const h = 0.16 + 0.16 * rnd(i + 4), b = new THREE.ConeGeometry(0.0065, h, 3, 2, true).translate(0, h / 2, 0), P = b.attributes.position; for (let k = 0; k < P.count; k++) P.setX(k, P.getX(k) + (P.getY(k) / h) ** 2 * h * 0.55); blades.push(b.translate(0.02, 0, 0).rotateY(i * 2.4)); }
    const scatter = (geo, mat, n, seed, lo, hi, sink) => {
      const mesh = new THREE.InstancedMesh(geo, mat, n), c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        let x = (rnd(i + seed) - 0.5) * 84, z = (rnd(i + seed + 999) - 0.72) * 60;
        if (Math.abs(z) < 0.7 || (z > 1.8 && z < 6.6 && Math.abs(x) < 18)) z += 9;
        const k = lerp(lo, hi, rnd(i + seed + 55) ** 2); o.position.set(x, -k * sink, z); o.scale.set(k * lerp(0.8, 1.3, rnd(i + 7)), k, k * lerp(0.8, 1.2, rnd(i + 17))); o.rotation.set(0, rnd(i + seed) * 60, 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, c.setScalar(0.75 + 0.35 * rnd(i + 31)));
      }
      mesh.receiveShadow = true; this.s.add(mesh); return mesh;
    };
    const stone = new THREE.IcosahedronGeometry(1, 1); for (let i = 0, P = stone.attributes.position; i < P.count; i++) { const v = V(P.getX(i), P.getY(i), P.getZ(i)), k = 0.78 + 0.35 * rnd(Math.round(v.x * 50) + Math.round(v.y * 50) * 7 + Math.round(v.z * 50) * 13); P.setXYZ(i, v.x * k, v.y * k * 0.62, v.z * k); } stone.computeVertexNormals();
    this.tuft = new THREE.Group(); this.s.add(this.tuft);
    this.tuft.add(scatter(mergeGeometries(blades), new THREE.MeshStandardMaterial({ color: '#9A8A56', roughness: 1, side: THREE.DoubleSide }), N, 0, 0.7, 1.7, 0), scatter(stone, new THREE.MeshStandardMaterial({ color: '#A08E74', roughness: 1 }), N, 400, 0.015, 0.09, 0.2));
  }

  /* ---------- the rest of the plant: thousands of rows that grow outwards ---------- */
  field() {
    const cells = [];
    for (let bx = -5; bx <= 5; bx++) for (let c = 0; c < 4; c++) for (let r = 0; r < 122; r++) {
      const x = bx * 116 + (c - 1.5) * 27 + 13.5, z = -(r * 6 + Math.floor(r / 14) * 9);
      if (Math.abs(x + 20) > 470 + 60 * Math.sin(z / 95) || z < -690 - 80 * Math.sin(x / 130)) continue;
      if (r === 0 && Math.abs(x) < 1) continue;                    // this is the row the crew builds
      cells.push([x, z, Math.hypot(x, z * 1.05) + rnd(cells.length) * 5]);
    }
    cells.sort((a, b) => a[2] - b[2]);
    this.reach = cells[cells.length - 1][2] + 30;
    const head = `attribute float aDist; uniform float uR, uTilt, uWave, uT, uBots; uniform vec2 uSunXZ;
      mat3 turn(float a){ float s = sin(a), c = cos(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
      float grow(){ float k = clamp((uR - aDist) / 14., 0., 1.); return k * k * (3. - 2. * k); }
      float tilt(){ float k = clamp((uWave - aDist) / 170., 0., 1.); return uTilt - .56 * sin(k * 3.14159) * sin(k * 3.14159); }\n`;
    const make = (geo, mat, list, R, vert, frag) => {
      mat.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.U, { uR: R });
        s.vertexShader = head + s.vertexShader.replace('#include <begin_vertex>', vert[0]).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (vert[1] || ''));
        if (frag) s.fragmentShader = 'uniform vec3 uSky;\n' + s.fragmentShader.replace('#include <opaque_fragment>', frag + '\n#include <opaque_fragment>');
      };
      mat.customProgramCacheKey = () => vert[0] + (frag || '');
      const n = list.length, mesh = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4(), d = new Float32Array(n);
      list.forEach((c, i) => { mesh.setMatrixAt(i, m.makeTranslation(c[0], c[3] || 0, c[1])); d[i] = c[2]; });
      geo.setAttribute('aDist', new THREE.InstancedBufferAttribute(d, 1));
      mesh.frustumCulled = false; this.s.add(mesh); return mesh;
    };
    this.Rp = { value: 0 }; this.Rt = { value: 0 }; this.Rm = { value: 0 };
    /* posts and tubes only near the crew, where they can be seen */
    const near = cells.filter((c) => c[2] < (this.small ? 90 : 150)), posts = [];
    near.forEach((c) => { for (let i = 0; i < POSTS; i++) posts.push([c[0] + px(i), c[1], c[2] + (i % 3)]); });
    const steel = () => new THREE.MeshStandardMaterial({ color: C.steel, roughness: 0.45, metalness: 0.35 });
    const pg = box(0.14, HUB, 0.1); pg.translate(0, HUB / 2, 0);
    make(pg, steel(), posts, this.Rp, ['vec3 transformed = position; transformed.y *= grow();']);
    make(box(24.4, 0.13, 0.13), steel(), near, this.Rt, [`vec3 transformed = position * step(.01, grow()); transformed.y += ${HUB.toFixed(2)} + (1. - grow()) * 1.2;`]);
    /* a whole table of modules is one box with a picture on it */
    const tex = canvasTexture(2048, 200, (c, w, h) => { c.fillStyle = '#8FA0A8'; c.fillRect(0, 0, w, h); for (let i = 0; i < MODS; i++) drawModule(c, (i * w) / MODS + 1, 1, w / MODS - 2, h - 2); });
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.r.capabilities.getMaxAnisotropy();
    this.shine = `float fr = pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 3.); outgoingLight = mix(outgoingLight, uSky, fr * .55);`;
    const mg = box(24, 0.05, CHORD);
    make(mg, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.45 }), cells, this.Rm,
      [`float gk = grow(); vec3 transformed = turn(tilt() * gk) * (position * vec3(gk, 1., gk)); transformed.y += ${(HUB + 0.14).toFixed(2)} + (1. - gk) * .9; transformed *= step(.001, gk);`, 'objectNormal = turn(tilt()) * objectNormal;'], this.shine);
    /* a soft shadow under each table */
    const sg = new THREE.PlaneGeometry(24, 2.2); sg.rotateX(-Math.PI / 2);
    make(sg, new THREE.MeshBasicMaterial({ color: '#2A2114', transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), cells, this.Rm,
      ['vec3 transformed = position * grow(); transformed.y = .03; transformed.xz += uSunXZ;']);
    this.cells = cells;
    /* cleaning robots at work on about one row in six */
    const bots = cells.filter((c, i) => rnd(i * 3 + 11) < 0.17), bg = build(robotParts(1.5)).geometry;
    make(bg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), bots, this.Rm,
      [`float gk = step(.985, grow()) * uBots; float ph = fract(aDist * .371) * 2. + uT * .11; float run = abs(fract(ph * .5) * 2. - 1.) * 2. - 1.;
        vec3 transformed = turn(tilt()) * (position * gk + vec3(run * 11.4, .05, 0.)); transformed.y += ${(HUB + 0.14).toFixed(2)}; transformed *= step(.001, gk);`, 'objectNormal = turn(tilt()) * objectNormal;']);
    /* inverter stations, one in the road beside every block */
    const inv = [];
    for (let bx = -4; bx <= 4; bx++) for (let b = 0; b < 8; b++) { const x = bx * 116 + 13.5 + 58, z = -(b * 93 + 40); if (Math.abs(x + 20) < 455 && z > -640) inv.push([x, z, Math.hypot(x, z)]); }
    const ig = mergeGeometries([box(6, 2.8, 2.6).translate(0, 1.7, 0), box(2.2, 2.0, 2.0).translate(4.6, 1.2, 0), box(9.6, 0.3, 3.4).translate(1, 0.15, 0)]);
    make(ig, new THREE.MeshStandardMaterial({ color: '#EEF2EF', roughness: 0.6 }), inv, this.Rt, ['vec3 transformed = position * grow();']);
  }

  /* ---------- roads, substation, power line, trees and mountains ---------- */
  surroundings() {
    const S = this.s, flat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, ...o });
    const strips = [], strip = (x0, z0, x1, z1, w) => { const L = Math.hypot(x1 - x0, z1 - z0), g = new THREE.PlaneGeometry(L, w); g.rotateX(-Math.PI / 2); g.rotateY(-Math.atan2(z1 - z0, x1 - x0)); g.translate((x0 + x1) / 2, 0.02, (z0 + z1) / 2); return g; };
    strips.push(strip(-470, 34, 470, 34, 7));
    const lanes = [];
    for (let bx = -4; bx <= 3; bx++) { const x = bx * 116 + 13.5 + 58; strips.push(strip(x, 34, x, -700, 5)); lanes.push([x, -660, x, 34]); }
    for (let b = 1; b < 8; b++) strips.push(strip(-455, -(b * 93 - 7.4), 440, -(b * 93 - 7.4), 5));
    this.roads = new THREE.Mesh(mergeGeometries(strips), flat('#CDBB99')); this.roads.receiveShadow = true; S.add(this.roads);
    /* power on its way out: light running along the lanes to the substation */
    const sub = [128, 62], flows = lanes.flatMap(([x, z0, , z1]) => [[x, z0, x, z1], [x, z1, sub[0], z1]]).concat([[sub[0], 34, sub[0], sub[1]]]);
    const fg = flows.map(([a, b, c, d], i) => { const g = strip(a, b, c, d, 1.6), u = g.attributes.uv, L = Math.hypot(c - a, d - b); for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * L / 60 + i * 0.13, u.getY(k)); g.translate(0, 0.35, 0); return g; });
    this.flow = new THREE.Mesh(mergeGeometries(fg), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tm: { value: 0 }, on: { value: 0 } },
      vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 q; uniform float tm, on; void main(){ float p = fract(q.x - tm * .9); float a = (.05 + .55 * pow(p, 7.)) * smoothstep(0., .5, q.y) * smoothstep(1., .5, q.y); gl_FragColor = vec4(vec3(1., .86, .52) * a * on, 1.); }',
    })); S.add(this.flow);
    /* substation */
    const p = [[box(56, 0.3, 40), '#BDBDB2', [0, 0.1, 0]]];
    for (const x of [-14, 0, 14]) { p.push([box(7, 5, 5), '#6E8580', [x, 2.8, 6]], [box(9, 3.4, 1), '#8FA49E', [x, 2.6, 9.4]]); for (const k of [-2, 0, 2]) p.push([cyl(0.25, 0.4, 2.4, 8), '#7A3E26', [x + k, 6.4, 6]]); }
    for (const x of [-21, -7, 7, 21]) p.push([box(0.7, 11, 0.7), '#9AA7AA', [x, 5.5, -8]]);
    p.push([box(43, 0.8, 0.8), '#9AA7AA', [0, 11, -8]], [box(16, 4.5, 8), '#EFF2EC', [17, 2.4, 17]]);
    this.sub = build(p); this.sub.position.set(sub[0], 0, sub[1] + 20); this.sub.castShadow = false; S.add(this.sub);
    /* pylons and wires running off to the horizon */
    const t = [], bar = (a, b, w = 0.42) => { const d = V(...b).sub(V(...a)), L = d.length(), g = box(w, L, w), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()); g.applyQuaternion(q); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); t.push(g); };
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { bar([a * 4, 0, b * 4], [a * 1.1, 24, b * 1.1]); bar([a * 1.1, 24, b * 1.1], [0, 40, 0]); }
    for (const [h, w, w2] of [[0, 4, 2.55], [12, 2.55, 1.1]]) for (const s of [-1, 1]) { bar([-w, h, s * w], [w2, h + 12, s * w2], 0.28); bar([w, h, s * w], [-w2, h + 12, s * w2], 0.28); bar([s * w, h, -w], [s * w2, h + 12, w2], 0.28); }
    for (const [h, w] of [[25, 9], [31, 7], [37, 5]]) { bar([-w, h, 0], [w, h, 0]); bar([-w, h, 0], [0, h + 3, 0], 0.25); bar([w, h, 0], [0, h + 3, 0], 0.25); }
    const pg = mergeGeometries(t.map((g) => (g.index ? g.toNonIndexed() : g))), way = []; for (let i = 0; i < 11; i++) way.push([172 + i * 95, 60 - i * 82]);
    const ang = Math.atan2(95, -82), py = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: '#7C8A8C', roughness: 0.6, metalness: 0.3 }), way.length), o = new THREE.Object3D();
    way.forEach(([x, z], i) => { o.position.set(x, 0, z); o.rotation.y = ang; o.updateMatrix(); py.setMatrixAt(i, o.matrix); }); py.frustumCulled = false; S.add(py);
    const wires = [], nx = Math.cos(ang), nz = -Math.sin(ang);
    for (let i = 0; i < way.length - 1; i++) for (const [h, w] of [[25, 9], [31, 7], [37, 5]]) for (const s of [-1, 1]) for (let k = 0; k < 8; k++) for (const j of [k, k + 1]) { const u = j / 8; wires.push(lerp(way[i][0], way[i + 1][0], u) + nx * w * s, h - 1.2 - 14 * u * (1 - u), lerp(way[i][1], way[i + 1][1], u) + nz * w * s); }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    this.wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#56666A', transparent: true, opacity: 0.7 })); this.wires.frustumCulled = false; S.add(this.wires);
    /* boundary fence */
    const f = []; const pts = [[-500, 46], [98, 46], [98, 104], [160, 104], [160, 46], [490, 46], [500, -780], [-520, -800], [-500, 46]];
    for (let i = 0; i < pts.length - 1; i++) { const [a, b] = pts[i], [c, d] = pts[i + 1], L = Math.hypot(c - a, d - b), g = box(L, 2, 0.12); g.rotateY(-Math.atan2(d - b, c - a)); g.translate((a + c) / 2, 1, (b + d) / 2); f.push(g); }
    S.add(new THREE.Mesh(mergeGeometries(f), new THREE.MeshStandardMaterial({ color: '#8E9C98', transparent: true, opacity: 0.55 })));
    /* poplars, the usual windbreak in the Zarafshan valley */
    const NT = 420, tg = new THREE.IcosahedronGeometry(1, this.small ? 1 : 2);
    for (let i = 0, P = tg.attributes.position; i < P.count; i++) { const v = V(P.getX(i), P.getY(i), P.getZ(i)), k = 0.74 + 0.42 * rnd(Math.round(v.x * 40) + Math.round(v.y * 40) * 7 + Math.round(v.z * 40) * 13), w = 2.0 * (1 - 0.42 * v.y); P.setXYZ(i, v.x * k * w, 7.6 + v.y * 6.6 * (0.9 + 0.1 * k), v.z * k * w); } tg.computeVertexNormals();
    const trees = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: '#5B6E3E', roughness: 1 }), NT), tc = new THREE.Color();
    for (let i = 0; i < NT; i++) {
      const line = i % 6, u = rnd(i + 3), j = (rnd(i + 90) - 0.5) * 14;
      const at = [[-1100 + u * 560, 90 + j], [-640 + j, 90 - u * 760], [200 + u * 900, 190 + j], [620 + j, 120 - u * 520], [-1300 + u * 700, -180 + j - u * 90], [700 + u * 900, -470 + j]][line];
      const k = 0.6 + rnd(i + 40) * 0.8; o.position.set(at[0], 0, at[1]); o.rotation.set(0, u * 9, 0); o.scale.set(k, k, k); o.updateMatrix(); trees.setMatrixAt(i, o.matrix); trees.setColorAt(i, tc.setScalar(0.7 + 0.45 * rnd(i + 8)));
    }
    trees.frustumCulled = false; S.add(trees);
    /* three ranges of hills with real ridges and gullies; the last one carries snow */
    const lat = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), a = ease(x - X), b = ease(y - Y), g = (i, j) => rnd(i * 1.37 + j * 91.7); return lerp(lerp(g(X, Y), g(X + 1, Y), a), lerp(g(X, Y + 1), g(X + 1, Y + 1), a), b); };
    const range = (R, deep, h, cols, seed, scale, sharp) => {
      const na = this.small ? 420 : 640, nr = this.small ? 12 : 18, pos = [], col = [], idx = [], c = cols.map((q) => new THREE.Color(q)), hh = [];
      const H = (x, z) => { let f = 1 / scale, a = 1, s = 0, w = 0; for (let k = 0; k < 5; k++) { let q = lat(x * f + seed, z * f + seed * 2); q = lerp(q, 1 - Math.abs(2 * q - 1), sharp); s += q * a; w += a; a *= 0.5; f *= 2.07; } return s / w; };
      for (let i = 0; i <= na; i++) for (let j = 0; j <= nr; j++) {
        const an = ((i % na) / na) * Math.PI * 2, v = j / nr, rr = R + v * deep, x = Math.sin(an) * rr, z = -Math.cos(an) * rr, y = h * Math.pow(Math.sin(Math.min(1, v * 1.35) * H2), 1.15) * (0.18 + 1.05 * H(x, z) ** 1.5) - 4;
        pos.push(x, y, z); hh.push(y / h);
      }
      for (let i = 0; i < na; i++) for (let j = 0; j < nr; j++) { const a = i * (nr + 1) + j; idx.push(a, a + nr + 1, a + 1, a + 1, a + nr + 1, a + nr + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      for (let i = 0, N = g.attributes.normal; i < hh.length; i++) { const flat = Math.abs(N.getY(i)), q = c[0].clone().lerp(c[1], ease((hh[i] - 0.1) * 1.8)); if (c[2]) q.lerp(c[2], cl((hh[i] - 0.38) * 4) * cl((flat - 0.80) * 6)); q.multiplyScalar(0.88 + 0.24 * rnd(i)); col.push(q.r, q.g, q.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.3 })); m.frustumCulled = false; S.add(m);
    };
    range(1650, 500, 75, ['#A8966B', '#97885F'], 1, 420, 0.15); range(2350, 700, 230, ['#8F8465', '#7E7663'], 2.6, 620, 0.7); range(3300, 1300, 620, ['#6A6A6E', '#4E5563', '#FFFFFF'], 7.3, 620, 0.8);
  }

  /* ---------- the row the crew builds ---------- */
  row() {
    const S = this.s;
    this.posts = []; this.flags = [];
    for (let i = 0; i < POSTS; i++) {
      const p = build([[box(0.05, 3.6, 0.2), C.steel, [0, 0, 0]], [box(0.16, 3.6, 0.03), '#C4CDD0', [0, 0, 0.1]], [box(0.16, 3.6, 0.03), '#C4CDD0', [0, 0, -0.1]]], { metalness: 0.35, roughness: 0.45 }); S.add(p); this.posts.push(p);
      const f = build([[cyl(0.022, 0.022, 1.1, 6), '#7B4E24', [0, 0.5, 0]], [box(0.34, 0.22, 0.015), i % 2 ? '#7FC51F' : '#E8432C', [0.18, 0.93, 0]]]); S.add(f); this.flags.push(f);
    }
    this.table = new THREE.Group(); this.table.position.y = HUB + 0.02; S.add(this.table);
    const metal = { metalness: 0.4, roughness: 0.4 };
    this.tubes = [0, 1].map(() => { const t = build([[cyl(0.085, 0.085, 12.1, 20), '#C9D2D5', [0, 0, 0], [0, 0, Math.PI / 2]]], metal); S.add(t); return t; });
    /* the bearings: a cradle on the post, and a cap on a hinge that closes over the tube */
    const half = (a0) => { const P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], o = []; for (let i = 0; i <= 12; i++) o.push(P(0.19, a0 + (i / 12) * Math.PI)); for (let i = 12; i >= 0; i--) o.push(P(0.092, a0 + (i / 12) * Math.PI)); return plate(o, 0.12, 0.006).rotateY(H2); };
    this.bear = Array.from({ length: POSTS }, () => {
      const b = build([[half(Math.PI), '#7C888D', [0, 0, 0]], [box(0.17, 0.2, 0.26), '#7C878B', [0, -0.24, 0]], [box(0.10, 0.05, 0.05), '#8C979B', [0, -0.02, 0.20]], [cyl(0.02, 0.02, 0.14, 8), '#8C979B', [0, 0, -0.19], [0, 0, H2]]], metal);
      b.cap = new THREE.Group(); b.cap.position.set(0, 0, -0.19); b.cap.add(build([[half(0), '#8C989D', [0, 0, 0.19]], [box(0.10, 0.05, 0.05), '#8C979B', [0, 0.03, 0.39]]], metal)); b.add(b.cap); S.add(b); return b;
    });
    /* timbers the tubes lie on, and the lines from the rigs' winches */
    this.bunks = build([-6, 6].flatMap((cx, k) => [-4.7, -1.55, 1.55, 4.7].map((d) => [box(0.16, 0.205, 0.62), '#8E7050', [cx + d, 0.1025, 4.54 + k * 0.35]]))); S.add(this.bunks);
    this.winch = [0, 1].map(() => { const o = new THREE.Mesh(cyl(0.012, 0.012, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#2A2E30', roughness: 0.6 })); o.castShadow = true; S.add(o); return o; });
    this.rails = new THREE.InstancedMesh(box(0.07, 0.07, 1.7), new THREE.MeshStandardMaterial({ color: '#D2DADC', ...metal }), MODS + 1); this.rails.castShadow = true; this.rails.frustumCulled = false; this.table.add(this.rails);
    const tex = canvasTexture(256, 512, (c, w, h) => drawModule(c, 0, 0, w, h)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mm = this.modMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.45 });
    mm.onBeforeCompile = (s) => { s.uniforms.uSky = this.U.uSky; s.fragmentShader = 'uniform vec3 uSky;\n' + s.fragmentShader.replace('#include <opaque_fragment>', this.shine + '\n#include <opaque_fragment>'); };
    this.modGeo = box(MODW - 0.03, 0.045, CHORD);
    this.mods = new THREE.InstancedMesh(this.modGeo, mm, MODS); this.mods.castShadow = true; this.mods.receiveShadow = true; this.mods.frustumCulled = false; S.add(this.mods);
    this.robot = build(robotParts(1, (x, y, z, q) => new RoundedBoxGeometry(x, y, z, 2, q))); this.table.add(this.robot);
    this.dirt = new THREE.Mesh(box(1, 0.006, CHORD - 0.04).translate(-0.5, 0, 0), new THREE.MeshStandardMaterial({ color: '#C9A877', roughness: 1, transparent: true, opacity: 0, depthWrite: false })); this.dirt.receiveShadow = true; this.table.add(this.dirt);
    /* material waiting beside the row */
    this.stack = [-4.6, 3.9].map((x) => {
      const g = new THREE.Group(); g.position.set(x, 0, 6.9); g.add(build([[box(1.3, 0.03, 2.5), '#A97C46', [0, 0.145, 0]], ...[-0.55, 0, 0.55].map((q) => [box(0.12, 0.13, 2.5), '#8E6636', [q, 0.065, 0]]), [box(1.12, 0.62, 2.28), '#1A2C47', [0, 0.475, 0]], ...[0.22, 0.34, 0.46, 0.58, 0.70].map((y) => [box(1.135, 0.022, 2.3), '#C3CDD2', [0, y, 0]])]));
      g.tops = Array.from({ length: 5 }, (_, n) => { const m = new THREE.Mesh(this.modGeo, mm); m.position.y = 0.82 + n * 0.05; m.castShadow = m.receiveShadow = true; g.add(m); return m; }); S.add(g); return g;
    });
    this.carried = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(this.modGeo, mm); m.castShadow = true; S.add(m); return m; });
    /* pull-out load test: the beam sits on two timber cribs, a jack on the beam pulls the pile up by a steel rod */
    const tb = []; for (const x of [-1.5, 1.5]) {
      for (let k = 0; k < 4; k++) for (const o of [-0.31, 0.31]) tb.push([k % 2 ? box(0.27, 0.26, 0.92) : box(0.92, 0.26, 0.27), ['#8E7050', '#7D6146', '#957757', '#846849'][k], [x + (k % 2 ? o : 0), 0.13 + k * 0.26, k % 2 ? 0 : o]]);
      tb.push([box(0.8, 0.035, 0.36), '#58646A', [x, 1.0575, 0]]);   // bearing plate: fills the space from the timber (1.04) to the beam (1.075)
    }
    this.test = new THREE.Group(); this.test.position.set(1.2, 0, 2.7);
    this.test.add(build([...tb, [box(4.2, 0.26, 0.1), '#6E4236', [0, 1.24, 0]], [box(4.2, 0.05, 0.3), '#7A4B3D', [0, 1.38, 0]], [box(4.2, 0.05, 0.3), '#7A4B3D', [0, 1.1, 0]], [cyl(0.12, 0.12, 0.7), C.steel, [0, 0.3, 0]], [cyl(0.24, 0.24, 0.04), C.steel, [0, 0.66, 0]], [cyl(0.045, 0.045, 1.3), '#8C979B', [0, 1.3, 0]], [cyl(0.1, 0.1, 0.16, 16), '#58646A', [0, 0.76, 0]], [box(0.42, 0.035, 0.34), '#58646A', [0, 1.4225, 0]], ...[-1.5, -0.35, 0.35, 1.5].map((x) => [box(0.03, 0.24, 0.28), '#6E4236', [x, 1.24, 0]])]));
    this.jack = build([[cyl(0.13, 0.13, 0.36), '#E9B11E', [0, 0, 0]]]); this.jack.position.set(0, 1.62, 0); this.test.add(this.jack);
    this.ram = build([[cyl(0.08, 0.08, 0.16), '#B9C2C6', [0, 0.16, 0]], [cyl(0.075, 0.075, 0.07, 6), '#58646A', [0, 0.275, 0]]]); this.test.add(this.ram);
    this.dial = new THREE.Group(); this.dial.scale.setScalar(0.42); this.dial.position.set(0, 2.02, 0.02); this.dial.add(build([[cyl(0.3, 0.3, 0.08, 24), C.white, [0, 0, 0], [Math.PI / 2, 0, 0]], [new THREE.TorusGeometry(0.3, 0.035, 6, 24), C.dark, [0, 0, 0.03]], [box(0.05, 0.5, 0.05), '#58646A', [0, -0.5, 0]]]));
    this.needle = build([[box(0.035, 0.25, 0.02), '#D8301F', [0, 0.1, 0.07]]]); this.dial.add(this.needle); this.test.add(this.dial); S.add(this.test);
    this.test.add(build([[rbox(0.5, 0.12, 0.2, 0.03), '#C9452F', [1.0, 0.1, 0.62]], [cyl(0.055, 0.055, 0.42, 14), '#3B4347', [1.0, 0.2, 0.62], [0, 0, H2]], [hose([[0.78, 0.2, 0.62], [0.5, 0.05, 0.5], [0.3, 0.5, 0.36], [0.2, 1.3, 0.27], [0.1, 1.54, 0.08]], 0.014), '#15181A']]));
    this.lever = build([[rod([0, 0, 0], [0, 0.72, 0], 0.014, 8), '#A9B2B6'], [rod([0, 0.62, 0], [0, 0.74, 0], 0.021, 8), '#15181A']]); this.lever.position.set(1.18, 0.18, 0.62); this.test.add(this.lever);
    /* total station */
    this.station = build([[cyl(0.025, 0.035, 1.25, 6), '#C98F0C', [0.2, 0.6, 0.12], [0.2, 0, 0.3]], [cyl(0.025, 0.035, 1.25, 6), '#C98F0C', [-0.2, 0.6, 0.12], [0.2, 0, -0.3]], [cyl(0.025, 0.035, 1.25, 6), '#C98F0C', [0, 0.6, -0.2], [-0.32, 0, 0]], [box(0.22, 0.3, 0.2), C.rig, [0, 1.36, 0]], [cyl(0.06, 0.06, 0.28), C.dark, [-0.02, 1.38, 0], [0, 0, Math.PI / 2]]]); S.add(this.station);
    this.laser = new THREE.Mesh(box(1, 0.012, 0.012).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ color: '#FF3B26', transparent: true, opacity: 0.85 })); S.add(this.laser);
    /* cable: drum, the pulled length and what lies in the trench */
    this.drum = new THREE.Group(); this.drum.position.set(TRENCH.x0 - 2.2, 1.0, 4.4);
    this.reel = build([[cyl(0.95, 0.95, 0.09, 20), '#B07A3E', [0, 0, -0.5], [Math.PI / 2, 0, 0]], [cyl(0.95, 0.95, 0.09, 20), '#B07A3E', [0, 0, 0.5], [Math.PI / 2, 0, 0]], [cyl(0.66, 0.66, 0.95, 20), '#1C2022', [0, 0, 0], [Math.PI / 2, 0, 0]], [box(1.7, 0.09, 0.1), '#8A5A28', [0, 0, 0.56]], [box(0.09, 1.7, 0.1), '#8A5A28', [0, 0, 0.56]]]);
    this.drum.add(this.reel, build([[box(0.1, 1.15, 0.1), '#4A5358', [-0.35, -0.45, 0.72], [0, 0, -0.5]], [box(0.1, 1.15, 0.1), '#4A5358', [0.35, -0.45, 0.72], [0, 0, 0.5]]])); S.add(this.drum);
    const black = { roughness: 0.55 };
    const n = this.cableN = 150, ix = [], cg = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) for (let k = 0; k < 7; k++) { const a = i * 7 + k, b = i * 7 + ((k + 1) % 7); ix.push(a, a + 7, b, b, a + 7, b + 7); }
    for (const k of ['position', 'normal']) cg.setAttribute(k, new THREE.BufferAttribute(new Float32Array((n + 1) * 21), 3)); cg.setIndex(ix);
    this.cable = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: '#17191B', roughness: 0.55, side: THREE.DoubleSide })); this.cable.castShadow = true; this.cable.frustumCulled = false; S.add(this.cable);
    this.laid = build([-0.2, 0].map((z, i) => [cyl(0.032, 0.032, 1, 8), ['#C22A1E', '#23508C'][i], [0.5, 0, z], [0, 0, Math.PI / 2]]), black); this.laid.position.set(TRENCH.x0, -0.9, 4.4); S.add(this.laid);
    /* string inverter at the end of the row, with its light */
    this.inv = build([[box(0.08, 1.7, 0.08), C.steel, [-0.35, 0.85, 0]], [box(0.08, 1.7, 0.08), C.steel, [0.35, 0.85, 0]], [box(1.0, 0.72, 0.3), C.white, [0, 1.25, 0.1]], [box(0.9, 0.05, 0.02), '#2C6A1C', [0, 1.02, 0.26]]]); this.inv.position.set(13.7, 0, 0.6); S.add(this.inv);
    this.led = new THREE.Mesh(ball(0.055), new THREE.MeshBasicMaterial({ color: '#7CFF3A' })); this.led.position.set(14.05, 1.45, 0.88); S.add(this.led);
    this.pulse = new THREE.Mesh(box(1, 0.05, 0.05).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ color: '#D4FF3A', transparent: true })); S.add(this.pulse);
  }

  cast() {
    const mats = peopleMaterials(this.people);
    this.w = Array.from({ length: 20 }, (_, i) => { const w = new Person(this.people, i, mats, this.small); this.s.add(w.g); return w; });
    this.shovels = [0, 1, 2].map(() => { const g = build([[cyl(0.018, 0.018, 1.25, 8), '#B98A52', [0, 0.72, 0]], [box(0.2, 0.27, 0.025), '#7D878B', [0, 0.02, 0.01], [0.12, 0, 0]], [box(0.12, 0.03, 0.03), '#B98A52', [0, 1.35, 0]]]); g.visible = false; g.load = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1).scale(0.11, 0.13, 0.055), new THREE.MeshStandardMaterial({ color: '#7E5C38', roughness: 1, flatShading: true })); g.load.position.set(0, 0.03, 0.05); g.add(g.load); this.s.add(g); return g; });
    /* loose lumps of soil */
    this.clods = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#80603C', roughness: 1, flatShading: true }), 170); this.clods.castShadow = true; this.clods.frustumCulled = false; this.s.add(this.clods);
    this.tablet = build([[box(0.26, 0.18, 0.012), '#1B2125', [0, 0, 0]], [box(0.235, 0.155, 0.014), '#4FA3C7', [0, 0, 0]]]); this.s.add(this.tablet);
    this.rig = makeRig(); this.rigB = makeRig(); this.rig2 = makeRig(); this.rig3 = makeRig('#B8402E'); this.lift = makeForklift(); this.s.add(this.rig, this.rigB, this.rig2, this.rig3, this.lift);
    this.dig = makeDigger(); this.s.add(this.dig);
    this.eagle = makeEagle(); this.s.add(this.eagle);
    /* dust */
    const c = canvasTexture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(226,196,150,.75)'); g.addColorStop(1, 'rgba(226,196,150,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
    this.dust = Array.from({ length: 30 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: c, transparent: true, depthWrite: false })); s.visible = false; this.s.add(s); return s; });
  }

  /* ---------- the camera ---------- */
  cameraPaths() {
    /*  one list per scene: [second, [camera x y z, looking at x y z, and the x a narrow phone screen looks at]]  */
    const air = [-64, 74, 104, 34, 0, -92, 34], T = (...k) => track(k);
    const open = T([0, air], [1.6, [-54, 66, 92, 28, 0, -84, 28]], [3.4, [-20, 24, 48, 0, 0, -16, -4]], [5.2, [-16, 2.7, 10.8, -10.5, 1.1, 0, -12]], [6.4, [-12.1, 2.4, 9.9, -7.0, 1.1, 0, -11.6]], [8.2, [-5.6, 2.12, 9.4, -1.2, 1.1, 0, -8.6]], [9.4, [-2.6, 2.2, 9.6, 2, 1.1, 0, -7.6]]);
    this.shots = [open, open,
      T([9.4, [5.2, 1.9, 9.8, 1.3, 1.15, 2.4, 1.6]], [13.4, [3.0, 1.8, 8.1, 1.1, 1.2, 2.4, 1.7]]),
      T([13.4, [-16, 2.6, 11.4, -10.2, 2.5, 0, -11.6]], [16.0, [-12.4, 2.0, 10.2, -8.6, 2.2, 0, -8.8]], [18.4, [-8.8, 2.0, 10.0, -7.0, 2.3, 0, -7.8]], [21.4, [-2.5, 2.9, 14.2, -2.2, 2.5, -0.5, -4]]),
      T([21.4, [3.5, 2.7, 13.6, -1, 1.1, 1.5, -5]], [24.2, [-3, 2.2, 11.6, -2.5, 1.5, 0.6, -5]], [26.8, [-11.5, 2.3, 8.6, -5, 1.5, 0.3, -8.5]], [28.6, [-7.5, 2.4, 8.8, 0, 1.5, 0.3, -4]]),
      T([28.6, [-1.5, 2.8, 12.4, 2.6, 0.8, 4, 5.4]], [30.0, [3.4, 2.3, 10.2, 5.9, 0.95, 3.8, 7.1]], [31.0, [2.2, 2.3, 10.4, 3.6, 0.9, 4.0, 6.5]], [32.0, [-3.2, 2.2, 10.6, -2.6, 0.75, 4.6, -2.6]], [32.98, [-5.0, 2.3, 10.4, -3.6, 0.7, 4.6, -3.6], 1], [33.02, [-1.2, 2.0, 9.4, -3.6, 0.75, 3.4, -3.8], 1], [35, [-4.4, 2.1, 9.0, -3.5, 0.75, 3.2, -3.6]]),
      T([35, [8.6, 2.6, 12, 1, 1.45, 0.8, 1.2]], [42, [-6.2, 2.4, 10.6, -1.4, 1.5, 0.6, 2]]),
      T([42, [15.5, 2.5, 8.2, 11.5, 1.5, 0.4, 13.6]], [44.2, [11.5, 2.8, 8.6, 8, 1.6, 0, 8]], [46.4, [7, 3.4, 11.4, 4, 1.7, -0.6, 2]], [49.4, [-8, 17, 44, 0, 1, -16, 0]], [53, [-44, 58, 92, 14, 0, -66, 14]], [57, [-74, 82, 116, 26, 0, -92, 26]],
        [60.4, [-34, 32, 66, 2, 1, -2, 0]], [63, [-9, 5, 31, -1, 2.0, 10, 0]], [65.2, [-4.3, 1.9, 19.6, -3.2, 1.45, 12, -3.2]], [66.3, [-3.4, 1.62, 17.4, -2.9, 1.40, 12, -3]], [69.8, [3.2, 1.62, 17.4, 2.8, 1.40, 12, 3]],
        [71.8, [2.2, 2.3, 27, 0.4, 2.05, 10, 0]], [74, [2.6, 2.5, 27.5, 0.4, 2.05, 10, 0]], [75.6, [3.4, 8, 32, 1, 2, 4, 1]], [77.9, [-34, 46, 74, 22, 0, -52, 22]], [LAST, air]),
    ];
    this.path = (t) => { let i = 0; while (i < CUT.length - 1 && t >= CUT[i]) i++; return this.shots[t >= CUT[CUT.length - 1] ? 7 : i](t); };
  }

  resize(w, h, dpr) {
    this.r.setPixelRatio(dpr); this.r.setSize(w, h, false);
    const a = w / h; this.aspect = a; this.cam.aspect = a;
    this.tall = cl((1.25 - a) / 0.7);                              // 0 on a computer, 1 on a phone held upright
    this.cam.setViewOffset(w, h, 0, h * lerp(-0.095, -0.085, this.tall), w, h);   // moves the picture down: the headline stands in the sky
    this.cam.updateProjectionMatrix();
  }

  /* ---------- one moment of the film ---------- */
  draw(second) {
    const t = convert(second, 1, 0); this.sec = second;
    const W = this.w; W.forEach((w) => { w.g.visible = false; });
    const busy = Math.sin(t * 9), walk = (x) => x;
    const back = es(t, 1.2, 4.8);                                  // the start: time runs back
    const intro = t < 5;

    /* daylight */
    const d = this.day(intro ? 1 - back : t < 50 ? lerp(0, 0.86, seg(t, 5, 48)) : lerp(0.86, 1, es(t, 48, 56)));
    const col = (i) => new THREE.Color(d[i], d[i + 1], d[i + 2]);
    const dir = V(d[14], d[15], d[16]).normalize(), top = col(0), hor = col(3), sc = col(6), sk = col(9);
    const u = this.sky.material.uniforms; u.top.value.copy(top); u.hor.value.copy(hor); u.sunC.value.copy(sc); u.dir.value.copy(dir); u.tm.value = t;
    this.sun.color.copy(sc); this.sun.intensity = d[12]; this.hemi.color.copy(sk); this.hemi.intensity = d[13] * 0.72; this.s.environmentIntensity = 0.42 * Math.min(1, d[13] / 1.4) * lerp(0.6, 1, cl(dir.y * 2));
    this.s.fog.color.copy(hor); this.U.uSky.value.copy(hor).lerp(top, 0.55);
    this.U.uSunXZ.value.set(cl(-dir.x / dir.y, -1.6, 1.6) * 1.2, cl(-dir.z / dir.y, -1.6, 1.6) * 1.2);

    /* camera */
    const p = this.path(t), tall = this.tall || 0, look = V(p[3], p[4], p[5]), pos = V(p[0], p[1], p[2]);
    const high = es(pos.y, 8, 70);
    if (tall) {                                                    // on a phone: stand further back and follow the action
      const fx = p[6]; look.x = lerp(look.x, fx, tall * 0.85 * (1 - high)); pos.x = lerp(pos.x, fx + (pos.x - p[3]) * 0.6, tall * 0.7 * (1 - high));
      pos.sub(look).multiplyScalar(1 + tall * 0.22 * (1 - high)).add(look);
    }
    this.cam.fov = lerp(46, 54, tall); this.cam.near = lerp(0.3, 6, high); this.cam.position.copy(pos); this.cam.lookAt(look);
    this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    this.s.fog.near = lerp(60, 420, high); this.s.fog.far = lerp(7200, 6200, high);
    this.sky.position.copy(pos);
    const ctr = V(cl(look.x, -7, 7), 0, lerp(1.5, 9, es(t, 57, 60))); this.sun.target.position.copy(ctr); this.sun.position.copy(ctr).addScaledVector(dir, 60);
    this.sun.castShadow = high < 0.6;

    /* how far the plant has grown around the crew */
    const F = this.reach, rise = (a, b) => Math.pow(seg(t, a, b), 1.7);
    const un = intro ? Math.pow(1 - es(t, 1.0, 3.9), 1.5) : 0;
    this.Rp.value = intro ? un * F : 46 * es(t, 14, 21.5) + F * rise(46.6, 53);
    this.Rt.value = intro ? un * F : 44 * es(t, 23.5, 29) + F * rise(47, 53.6);
    this.Rm.value = intro ? un * F : 42 * es(t, 36, 42.5) + F * rise(47.5, 55);
    /* trackers: follow the sun together, the turn spreading outwards */
    this.U.uWave.value = intro ? 5000 : (F + 200) * seg(t, 54.6, 60.6);
    this.U.uT.value = intro ? t + LAST : t; this.U.uBots.value = intro ? 1 - es(t, 1.8, 2.6) : es(t, 42.6, 43.2);
    this.flow.material.uniforms.tm.value = t; this.flow.material.uniforms.on.value = intro ? 1 - es(t, 0.6, 1.8) : es(t, 55.2, 57.5);
    this.tuft.visible = high < 0.9;

    this.crewWork(t, W, busy, walk, intro);
    this.finale(t);
    this.eagleFlight(t, high);
    this.r.render(this.s, this.cam);
  }

  /* where a person is on the way from a to b (both [x, z]) when k of the way is done, and how they turn and step */
  walkAt(a, b, k, h0, h1) {
    const dx = b[0] - a[0], dz = b[1] - a[1], D = Math.hypot(dx, dz), d = soft(k) * D, on = k > 0 && k < 1 && D > 0.05;
    const near = (h, g) => { while (h - g > Math.PI) h -= 2 * Math.PI; while (h - g < -Math.PI) h += 2 * Math.PI; return h; };
    const h = near(Math.atan2(dx, dz), h0), e = near(h1, h), g = Math.min(1, d / 0.45, (D - d) / 0.45), span = (q) => Math.min(D * 0.48, 0.30 + 0.42 * Math.abs(q)) || 1;
    const head = !on ? (k >= 1 ? h1 : h0) : lerp(lerp(h0, h, soft(d / span(h - h0))), e, soft(1 - (D - d) / span(e - h)));   // they turn as they set off; the feet still go where the body goes
    return { x: a[0] + (dx * d) / (D || 1), z: a[1] + (dz * d) / (D || 1), head, on, step: on ? { step: d, go: Math.max(0.02, g), veer: h - head } : {} };
  }
  /* Walks person i from a to b. o holds what they do when they stand still, all what they do the whole way. */
  walkTo(i, a, b, k, h0, h1, o = {}, all = {}) {
    const p = this.walkAt(a, b, k, h0, h1);
    this.w[i].set(p.x, p.z, p.head, p.on ? { ...p.step, ...all } : { ...o, ...all });
    return !p.on;
  }

  /* puts the tablet in front of a person and gives back how the two hands hold it */
  holdTablet(x, z, head) {
    const f = [Math.sin(head), Math.cos(head)], at = (d, s, y) => [x + f[0] * d - f[1] * s, y, z + f[1] * d + f[0] * s], p = at(0.36, 0, 1.17), ax = [f[0] * 0.7, 0.72, f[1] * 0.7];
    this.tablet.visible = true; this.tablet.position.set(...p); this.tablet.rotation.set(-0.95, head + Math.PI, 0, 'YXZ');
    return [{ p: at(0.35, 0.135, 1.16), ax, grip: 0.45 }, { p: at(0.35, -0.135, 1.16), ax, grip: 0.45 }];
  }

  /* loose soil: each lump is thrown at time t0 from p with speed v, falls, and lies where it lands */
  lump(age, p, v, size, floor, rest = 2.2) {
    if (age < 0 || this.lumps >= this.clods.instanceMatrix.count) return;
    let y = p.y + v.y * age - 0.5 * G * age * age, a = age;
    if (y < floor) { a = Math.min(age, (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * G * (p.y - floor)))) / G); y = floor; }
    const gone = 1 - seg(age, a + rest * 0.5, a + rest); if (gone <= 0) return;
    const m = this.clodM || (this.clodM = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler()]);
    m[2].set(a * 5 + size * 90, a * 3 + size * 40, 0); this.clods.setMatrixAt(this.lumps, m[0].compose(V(p.x + v.x * a, y, p.z + v.z * a), m[1].setFromEuler(m[2]), V(size, size * 0.8, size).multiplyScalar(gone))); this.lumps += 1;
  }
  /* a puff of dust that spreads and thins out */
  puff(age, x, y, z, size = 1, life = 1.4, strong = 0.5) {
    const k = age / life; if (k < 0 || k >= 1 || this.puffs >= this.dust.length) return;
    const s = this.dust[this.puffs]; this.puffs += 1; s.visible = true; s.position.set(x, y + 0.45 * size * Math.sqrt(k), z); s.scale.setScalar(size * (0.35 + 1.5 * Math.sqrt(k))); s.material.opacity = strong * (1 - k) * Math.min(1, k * 8);
  }

  /* One round of the digger, u seconds after it started, for a trench whose face stands at F. Gives the bucket pin
     (metres in front of the machine, height), the turn of the bucket and of the machine, how full the bucket is,
     how far the face has moved and how far the machine has driven back. */
  digRound(u) {
    const T = this.digPath || (this.digPath = track([
      /* second   teeth: x from the face, height;  bucket turn */
      [0.0, [-1.2, 0.10, 0.42]], [0.4, [-1.12, -0.72, 0.30]], [0.75, [-0.62, -0.92, 0.08]], [1.15, [-0.05, -0.84, -0.32]], [1.5, [0.42, -0.52, -0.78]], [1.85, [0.62, 0.02, -1.25]], [2.35, [0.45, 1.0, -1.55]], [2.8, [0.30, 1.42, -1.58]],
      [3.2, [0.28, 1.45, -1.40]], [3.55, [0.10, 1.10, -0.2]], [3.9, [-0.12, 0.98, 0.62]], [4.2, [-0.3, 1.1, 0.70]], [4.7, [-0.9, 0.95, 0.55]], [5.2, [-0.25, 0.10, 0.42]],
    ]));
    const k = T(u), back = drive(seg(u, 4.0, 5.15), 0.3);
    return { tx: k[0], ty: k[1], tilt: k[2], swing: -0.42 * es(u, 2.0, 3.0) * (1 - es(u, 4.05, 4.85)), full: es(u, 0.55, 1.5) * (1 - es(u, 3.35, 3.95)), cut: es(u, 0.35, 1.75), back };
  }
  /* sets the whole digger at that moment and returns the machine's x */
  setDigger(F, u) {
    const ADV = 0.95, k = this.digRound(u), X = F + 3.75 + ADV * k.back, D = this.dig, r = X - (F + k.tx), c = Math.cos(k.tilt), n = Math.sin(k.tilt), tip = [-0.27, -0.77];
    /* the machine leans into the cut, and rocks when it lets go of the load and when it brakes */
    const lean = -0.012 * es(u, 0.4, 0.9) * (1 - es(u, 1.6, 2.1)) + 0.007 * ring(u - 1.9) - 0.008 * ring(u - 3.55) + 0.008 * ring(u - 5.0, 2, 4);
    D.position.set(X, 0, 4.05); D.rotation.set(0, Math.PI, lean); D.top.rotation.y = k.swing; D.belt.roll(-(X - 9));
    D.arm(r - (tip[0] * c - tip[1] * n), k.ty - (tip[0] * n + tip[1] * c), k.tilt);
    D.soil.scale.setScalar(Math.max(0.001, k.full)); D.soil.scale.x *= 0.7 + 0.3 * k.full; D.soil.visible = k.full > 0.02;
    return { ...k, X, ADV };
  }

  crewWork(t, W, busy, walk, intro) {
    const done = intro ? t < 2.9 : false, H = Math.PI, sec = this.sec, show = (o, v) => { o.visible = v; };   // done: the finished row, seen from the air at the start
    const site = !intro || t > 3.2, at = (n) => sec - STAGES[n];    // at(n): seconds since stage n began
    this.shovels.forEach((h) => { h.visible = false; }); this.tablet.visible = false; this.lumps = 0; this.puffs = 0; this.dust.forEach((d) => { d.visible = false; });
    const m4 = this.m4 || (this.m4 = new THREE.Matrix4()), q0 = new THREE.Quaternion(), upright = [0, 1, 0];

    /* ---- 1 survey: the station sights each position; each person has two flags, one in each hand, and pushes them in */
    const s1 = at(0), sv = t < 9.4 && site && t > 3.2; show(this.station, t > 3.2 && t < 9.4); this.station.position.set(-14.6, 0, 1.4);
    const order = [0, 2, 4, 6, 1, 3, 5], aim = order[cl(Math.floor((t - 5.1) / 0.55), 0, 6)], flagsOn = sv || (t >= 9.4 && t < 21.4);
    for (let i = 0; i < POSTS; i++) { const near = t >= 9.4 && t < 13.4 && Math.abs(px(i) - 1.2) < 2.2, rammed = t >= 13.4 && i % 4 === 0; this.flags[i].position.set(px(i) + (t >= 13.4 ? 0.42 : 0), -0.06, 0); this.flags[i].rotation.set(0, 0, 0); show(this.flags[i], flagsOn && !near && !rammed); }
    show(this.laser, sv && t > 5.1 && t < 9);
    if (this.laser.visible) { const a = V(-14.6, 1.38, 1.4), b = V(px(aim), 0.9, 0), v = b.clone().sub(a); this.laser.position.copy(a); this.laser.scale.x = v.length(); this.laser.rotation.set(0, -Math.atan2(v.z, v.x), Math.asin(v.y / v.length())); }
    if (sv) {
      W[0].set(-15.12, 1.46, H / 2 + 0.1, { hands: [{ p: [-14.68, 1.33, 1.52], ax: upright, grip: 0.4 }, { p: [-14.66, 1.36, 1.28], ax: upright, grip: 0.4 }], bend: 0.12 });
      for (let j = 0; j < 4; j++) {
        const go = j < 3 ? seg(s1, 1.75 + j * 0.12, 4.5 + j * 0.12) : 0, p = this.walkAt([px(j * 2) + 0.12, -0.62], [px(j * 2 + 1) - 0.12, -0.62], go, 0, 0), fx = Math.sin(p.head), fz = Math.cos(p.head), bob = p.on ? 0.015 * Math.sin((p.step.step || 0) * 9) : 0;
        const plant = (T0) => { const a = s1 - T0 - j * 0.12; return { up: 0.42 * (1 - es(a, 0, 0.35)) + 0.24 * (1 - es(a, 0.45, 0.62)) + 0.14 * (1 - es(a, 0.85, 1.0)) - 0.0, to: es(a, -0.45, 0.2), off: es(a, 1.1, 1.45) }; };
        const hands = [null, null]; let bend = 0;
        [[0, 0.1, 0], [1, 4.6, 1]].forEach(([n, T0, hand]) => {      // the first flag is in the right hand, the second in the left
          if (n && j > 2) return; const f = this.flags[j * 2 + n], k = plant(T0), q = hand ? 1 : -1, cx = p.x + fz * q * 0.30 + fx * 0.24, cz = p.z - fx * q * 0.30 + fz * 0.24, X = px(j * 2 + n);
          f.position.set(lerp(cx, X, k.to), lerp(0.62 + bob, k.up - 0.06, k.to), lerp(cz, 0, k.to)); f.rotation.z = (1 - k.to) * 0.08 * q;
          hands[hand] = { p: [f.position.x, f.position.y + lerp(0.42, 0.86, k.to), f.position.z], ax: upright, k: 1 - k.off }; bend = Math.max(bend, 0.22 * k.to * (1 - k.off) * (1 - 0.5 * es(k.up, 0.14, 0.42)));
        });
        W[1 + j].set(p.x, p.z, p.head, { ...p.step, hands, bend, look: [0, 0.18 * (1 - go)] });
      }
    }

    /* ---- 2 load test: the jack pushes, the dials are read */
    const lt = t >= 9.4 && t < 13.4; show(this.test, lt);
    if (lt) {
      const load = es(t, 10.2, 12.6); this.ram.position.y = 1.62 + load * 0.035; this.dial.position.y = 2.02 + load * 0.035; this.needle.rotation.z = lerp(2.1, -1.7, load) + (load > 0 && load < 1 ? busy * 0.03 : 0);
      const pump = Math.sin(seg(t, 10.2, 12.6) * 14 * H) * es(t, 10.1, 10.4) * (1 - es(t, 12.4, 12.7)); this.lever.rotation.z = -0.5 + pump * 0.26; const la = -this.lever.rotation.z, dir = [Math.sin(la), Math.cos(la), 0], on = (d) => ({ p: [2.38 + dir[0] * d, 0.18 + dir[1] * d, 3.32], ax: dir });
      W[3].set(2.98, 3.62, -2.35, { bend: 0.42, squat: 0.2, hands: [on(0.70), on(0.58)], look: [0, 0.1] }); W[4].set(-0.35, 3.75, 2.35, { hands: this.holdTablet(-0.35, 3.75, 2.35), look: [0, 0.25] }); W[5].set(3.75, 1.75, -1.5, { look: [0.1, 0.1] });
    }

    /* ---- 3 ramming: a rig drives a post in, moves on, and the next post is stood up by hand and by the rig's winch */
    const s3 = at(2), rm = t >= 13.4 && t < 21.4, Yin = HUB - 1.8, Yup = 1.8;   // middle of the post: driven in, and standing on the ground
    /* the post at second d of a drive that lasts D: short blows, each one gains less as the ground grips */
    const driven = (d, D, y0) => { const n = Math.round(D * 6.5), b = cl(d / D) * n, i = Math.floor(b), f = b - i, g = (k) => 1 - Math.pow(1 - k / n, 1.25); return lerp(y0, Yin, cl(lerp(g(i), g(Math.min(n, i + 1)), cl(f * 3)))); };
    const plan = (u) => {                                          // one rig: finishes a post, drives four metres, takes the next one
      const x = 4 * drive(seg(u, 3.1, 6.3), 0.25), lifted = es(u, 5.35, 6.3), pace = drive(seg(u, 6.2, 8.9), 0.2), hh = lerp(1.28 * lifted, 1.80, pace), hd = lerp(Math.sqrt(3.25 * 3.25 - hh * hh), 0, pace), phi = u >= 8.9 ? H2 : Math.atan2(hh, hd), first = driven(u + 0.9, 3.3, 0.9), second = driven(u - 9.6, 3.0, Yup), hit = (u < 2.4) || (u > 9.6 && u < 12.6), f = (((u < 2.4 ? (u + 0.9) / 3.3 : (u - 9.6) / 3.0) * Math.round((u < 2.4 ? 3.3 : 3.0) * 6.5)) % 1 + 1) % 1;
      const rest1 = first + 1.85, rest2 = second + 1.85, up = 5.35, jump = hit ? 0.035 * Math.sin(Math.min(1, f * 1.4) * H) : 0;
      const ham = u < 2.7 ? rest1 + jump : u < 8.9 ? lerp(Yin + 1.85, up, es(u, 2.7, 4.0)) : u < 9.6 ? lerp(up, Yup + 1.85, es(u, 8.9, 9.55)) : u < 12.7 ? rest2 + jump : lerp(Yin + 1.85, up, es(u, 12.7, 13.9));
      return { x, phi, L: phi >= H2 ? 1.80 : Math.min(3.25, Math.hypot(hh, hd)), first, second, ham, hit, f, rock: 0.006 * ring(u - 3.1, 1.6, 3) - 0.010 * ring(u - 6.1, 1.6, 3) };
    };
    const lying = (p, X, phi, lift = 0) => { const c = Math.cos(phi), n = Math.sin(phi); p.position.set(X, n * 1.8 + 0.11 * c + lift, c * 1.8); p.rotation.set(H2 - phi, 0, 0); };
    this.posts.forEach((p, i) => { p.rotation.set(0, 0, 0); p.position.set(px(i), Yin, 0); if (rm) lying(p, px(i), 0); show(p, done || (!intro && t >= 13.4)); });
    [this.rig, this.rigB].forEach((r, b) => {
      r.scale.setScalar(1); show(r, rm); show(this.winch[b], false); if (!rm) return;
      const u = s3 + b * 1.7, k = plan(u), p = b * 4, X = px(p) + k.x, one = this.posts[p], two = this.posts[p + 1];
      r.position.set(X, 0, 0); r.rotation.set(0, 0, k.rock); r.belt.roll(k.x); r.hammer.position.y = k.ham;
      one.rotation.set(0, 0, 0); one.position.set(px(p), k.first, 0);
      if (u < 8.9) lying(two, px(p + 1), k.phi); else { two.rotation.set(0, 0, 0); two.position.set(px(p + 1), k.second, 0); }
      /* the winch line from the top of the mast to the head of the post */
      if (u > 5.9 && u < 8.95) { const head = V(px(p + 1), Math.sin(k.phi) * 3.5 + 0.2 * Math.cos(k.phi), Math.cos(k.phi) * 3.5), top = V(X, 7.55, -0.42), v = head.clone().sub(top), L = this.winch[b]; show(L, true); L.position.copy(top); L.scale.y = v.length(); L.quaternion.setFromUnitVectors(V(0, 1, 0), v.normalize()); }
      if (k.hit) for (let n = 0; n < 4; n++) { const A = (u * 6.5 - k.f) / 6.5, age = u - A + n * 0.31, a = rnd(Math.floor(u * 6.5) - n * 2 + b * 9) * 6.3; this.puff(age, (u < 4 ? px(p) : px(p + 1)) + Math.cos(a) * 0.22, 0.04, Math.sin(a) * 0.22, 0.5, 1.3, 0.42); }
      /* the helper lifts the head of the post and walks in under it, as one stands up a ladder */
      const L = k.L, raise = u > 5.36 && u < 8.9, hz = Math.cos(k.phi) * L, hy = Math.sin(k.phi) * L, X2 = px(p + 1), wz = Math.max(0.52, hz + 0.40), n = [0, Math.cos(k.phi), Math.sin(k.phi)], under = (q) => ({ p: [X2 + q * 0.12, hy + 0.10 * Math.cos(k.phi) - 0.13 * n[1], hz + 0.13 * n[2]], ax: [-q, 0, 0], f: [0, 0.35 + 0.65 * Math.sin(k.phi), -1 + 0.4 * Math.sin(k.phi)], grip: 0.25, k: es(u, 4.85, 5.35) * (1 - es(u, 8.95, 9.4)) }), low = es(u, 4.7, 5.3) * (1 - es(u, 5.4, 6.25));
      const i = b;
      if (u < 4.7) this.walkTo(i, [px(p) + 1.35, 1.5], [X2 + 0.0, 3.65], seg(u, 1.9, 4.7), -2.35, H, { look: [0.1, -0.15] });
      else if (u < 9.45) W[i].set(X2, wz, H, { hands: [under(1), under(-1)], squat: 0.44 * low, bend: 0.62 * low, step: raise ? 4 - wz : null, go: raise ? cl((3.65 - wz) * 5) * cl((wz - 0.54) * 4) : 0, look: [0, -0.35 * es(u, 6.6, 8)] });
      else this.walkTo(i, [X2, 0.52], [X2 + 0.95, 1.65], seg(u, 9.45, 10.9), H, -2.5, { look: [0.1, -0.2] });
      /* a second person guides the rig to its place */
      const gx = px(p) + 2.5, ga = u > 3.0 && u < 6.4 ? es(u, 3.0, 3.4) * (1 - es(u, 6.0, 6.4)) : 0; this.walkTo(2 + b, [gx, 2.1], [gx + 3.6, 2.4], seg(u, 3.4, 6.6), -2.2, -2.3, { look: [0.1, -0.15] }, ga > 0 ? { arms2: 1.35 * ga + 0.14 * Math.sin(u * 6) * ga } : {});
    });
    [[this.rig2, -15.0, -24, 2.7], [this.rig3, -27.0, 2, 6.0]].forEach(([r, z, x0, off]) => { r.rotation.y = 0; r.scale.setScalar(1); show(r, rm); const u = s3 + off, n = Math.floor((u - 3.1) / 9.4), k = plan(3.1 + ((((u - 3.1) % 9.4) + 9.4) % 9.4)), X = x0 + n * 4 + k.x; r.position.set(X, 0, z); r.belt.roll(X); r.hammer.position.y = k.ham; });

    /* ---- 4 trackers: four people to a tube lift it from the timbers, carry it, press it overhead and lay it in the cradles */
    const s4 = at(3), tb = t >= 21.4 && t < 26.6; show(this.bunks, tb);
    this.tubes.forEach((tube, k) => {
      const u = s4 - k * 0.85, cx = k ? 6 : -6, z0 = 4.9 + k * 0.35, zEnd = 0.68, wk = drive(seg(u, 2.1, 4.9), 0.2), go = es(u, 2.1, 2.5) * (1 - es(u, 4.5, 4.9)), body = lerp(z0, zEnd, wk);
      const lift = es(u, 0.55, 1.95), press = es(u, 5.0, 6.1), over = es(u, 5.25, 6.25), lay = 1 - Math.pow(1 - seg(u, 6.35, 7.15), 2), feet = (z0 - body) * 4.9;
      const y = lerp(lerp(lerp(0.29, 0.98, lift), HUB + 0.30, press), HUB + 0.02, lay) + go * 0.014 * Math.sin(feet), z = lerp(body - 0.36, 0, over), sway = go * 0.004 * Math.sin(feet * 0.5 + k) + 0.004 * ring(u - 1.9, 1.3, 2.4);
      tube.position.set(cx, tb ? y : HUB + 0.02, tb ? z : 0); tube.rotation.z = tb ? sway : 0; show(tube, done || t >= 21.4);
      if (tb) for (let j = 0; j < 4; j++) {
        const x = cx + (j - 1.5) * 3.1, off = es(u, 7.2, 7.95), away = seg(u, 7.7, 8.9), late = 0.06 * Math.sin(j * 2.4 + k), hold = (q) => ({ p: [x + q * 0.24, y + sway * (x - cx), z], ax: [-q, 0, 0], r: 0.085, grip: 0.45, k: es(u, 0.02, 0.45) * (1 - off) }), low = 1 - es(u, 0.55, 1.75);
        W[2 + k * 4 + j].set(x, body + soft(away) * 0.95, H, { hands: [hold(1), hold(-1)], squat: 0.40 * low * es(u, -0.2, 0.4), bend: 0.42 * low * es(u, -0.2, 0.4) + 0.05 * (1 - press), look: [0, -0.3 * press * (1 - off)], ...(away > 0 && away < 1 ? { step: soft(away) * 0.95, dir: H, go: Math.sin(away * H) } : go > 0 ? { step: z0 - body + late, go } : {}) });
      }
    });
    /* the cradles: the lower half waits open, the cap swings over when the tube lies in it */
    this.bear.forEach((b, i) => { const u = s4 - (px(i) > 0 ? 0.85 : 0), shut = tb ? es(u, 7.2, 7.75) : 1; b.position.set(px(i), HUB + 0.02, 0); b.cap.rotation.x = -2.1 * (1 - shut); show(b, done || t >= 21.4); });

    /* the rails: most are already on; eight people carry the last ones in and lay them over the tube */
    const s5 = sec - RAILS_AT, rl = t >= 26.6 && t < 28.6, LAST8 = [2, 4, 7, 9, 12, 14, 17, 19];
    for (let i = 0; i <= MODS; i++) {
      const x = -MODS * MODW / 2 + i * MODW, n = LAST8.indexOf(i); let y = 0.12, z = 0, tip = 0;
      if (rl && n >= 0) {
        const u = s5 - rnd(n + 3) * 0.55, a = this.walkAt([x + 0.12, 4.0], [x + 0.12, 1.22], seg(u, -0.35, 1.75), H, H), wy = es(u, 1.75, 2.75), wz = es(u, 2.2, 3.35), set = 1 - Math.pow(1 - seg(u, 3.35, 3.8), 2);
        const bob = a.on ? 0.012 * Math.sin(a.step.step * 9.6) : 0, Y = lerp(1.02 + bob, HUB + 0.27, wy) - set * 0.11, Z = lerp(a.z - 0.30, 0, wz); tip = 0.35 * wy * (1 - es(u, 2.7, 3.5)); y = Y - (HUB + 0.02); z = Z;
        const g = (d) => { const zz = Math.max(Z + d, a.z - 0.62 + (d + 0.18) * 0.5); return { p: [x, Y - Math.sin(tip) * (zz - Z), zz], ax: [0, 0, -1], r: 0.04, grip: 0.7, k: 1 - es(u, 5.6, 5.9) }; }, fix = es(u, 3.8, 4.1), turn = 0.02 * Math.sin(u * 11) * fix;
        const right = g(0.28), left = g(-0.12); right.p[1] += turn; left.p[0] -= 0.02;
        W[2 + n].set(a.x, a.z, a.head, { ...a.step, hands: [right, left], look: [0, -0.32 * wy], bend: 0.03 });
      }
      this.rails.setMatrixAt(i, m4.compose(V(x, y, z), q0.setFromEuler(new THREE.Euler(tip, 0, 0)), V(1, 1, done || t >= 26.6 ? 1 : 0.0001)));
    }
    this.rails.instanceMatrix.needsUpdate = true; show(this.rails, done || t >= 26.6);

    /* ---- 5 cables: the digger opens the trench towards itself; behind it five people pull a cable and lower it in */
    const T = TRENCH, s6 = at(4), dig = t >= 28.6 && t < 33, back = t >= 33 && t < 35, tr = dig || back, C = 5.2, F0 = 5.7;
    const lid = (o, a, b) => { show(o, b - a > 0.02); if (o.visible) { o.position.x = a; o.scale.x = b - a; } };
    let face = T.x0, fill = T.x0, heapEnd = 0;
    show(this.dig, tr); this.dig.scale.setScalar(1);
    if (dig) {
      const v = s6 + 0.9, n = Math.floor(v / C), u = v - n * C, F = F0 + n * 0.95, k = this.setDigger(F, u);
      face = F + k.ADV * k.cut; heapEnd = F - 0.35 + 0.95 * es(u, 3.5, 4.1);
      /* what falls: crumbs from the teeth, then the load itself on to the bank */
      for (let r = Math.max(0, n - 1); r <= n; r++) for (let i = 0; i < 46; i++) {
        const spill = i > 37, t0 = r * C + (spill ? 1.7 + rnd(i) * 0.8 : 3.36 + 0.55 * rnd(i + r * 50)), age = v - t0; if (age < 0 || age > 3.2) continue;
        const key = r * 60 + i, M = this.fallFrom || (this.fallFrom = {});
        if (!M[key]) { const e = this.digRound(t0 - r * C), x = F0 + r * 0.95 + e.tx, X = x + 0.0, R = F0 + r * 0.95 + 3.75 + 0.95 * e.back - X, side = (rnd(i + 7) - 0.5) * 0.6; M[key] = V(F0 + r * 0.95 + 3.75 + 0.95 * e.back - R * Math.cos(e.swing) + (rnd(i + 3) - 0.5) * 0.35, e.ty + (spill ? 0.0 : 0.25 * rnd(i + 5)), 4.4 + R * Math.sin(e.swing) + side); }
        const p = M[key], bank = spill ? (p.z > 4.0 ? -0.9 : 0.05) : 0.30 + 0.28 * rnd(i + 11) - Math.abs(p.z - 2.95) * 0.35; this.lump(age, p, V((rnd(i + 13) - 0.5) * 0.7, -0.2, (rnd(i + 17) - 0.55) * 0.9), 0.045 + 0.085 * rnd(i + 19), Math.max(spill ? -0.9 : 0.03, bank), 2.6);
      }
      for (let r = Math.max(0, n - 1); r <= n; r++) { for (let i = 0; i < 5; i++) this.puff(v - r * C - 3.75 - i * 0.12, F0 + r * 0.95 + 0.1 + (rnd(i) - 0.5) * 0.9, 0.35, 2.95 + (rnd(i + 4) - 0.5) * 0.8, 1.1, 1.8, 0.4); for (let i = 0; i < 3; i++) this.puff(v - r * C - 0.55 - i * 0.3, F0 + r * 0.95 + i * 0.35 - 0.5, 0.02, 4.4, 0.7, 1.3, 0.3); }
    }
    if (back) {
      const s7 = sec - FILL_AT, P = 1.75; face = 10.4; heapEnd = 10.2; fill = -5.2;
      this.setDigger(10.4, 5.1); this.dig.arm(3.6, 0.62, -0.9); this.dig.top.rotation.y = 0; this.dig.soil.visible = false; this.dig.position.x = 15.6;
      for (let j = 0; j < 3; j++) {
        const v = s7 + 0.9 + j * 0.58, n = Math.floor(v / P), a = v - n * P, x = -4.0 + j * 1.5 + 0.10 * (n + es(a, 1.0, P)), h = this.shovels[j], Z = 1.42;
        /* the blade pushes into the heap low down, comes up loaded, swings out and stops; the soil flies on */
        const thrust = es(a, 0.0, 0.34), heave = es(a, 0.36, 0.70), toss = es(a, 0.68, 0.90), home = es(a, 1.08, P), go = (1 - home), mix = (r, q, l, th) => lerp(lerp(lerp(r, q, thrust), l, heave), th, toss) * go + r * home;
        const top = V(x - 0.25, mix(0.98, 0.88, 0.95, 1.06), Z + mix(0.05, 0.20, 0.06, 0.24)), ty = mix(0.46, 0.20, 0.60, 0.98), tip = V(x + 0.03, ty, top.z + Math.sqrt(1.22 * 1.22 - (top.y - ty) ** 2)), d = top.clone().sub(tip).normalize();
        h.visible = true; h.position.copy(tip); h.quaternion.setFromUnitVectors(V(0, 1, 0), d); h.load.visible = a > 0.26 && a < 0.86; h.load.scale.setScalar(es(a, 0.22, 0.4)); fill += es(a, 1.0, 1.25) * 0.05 + n * 0.05;
        const g = (l) => tip.clone().addScaledVector(d, l).toArray(), ax = d.toArray();
        W[8 + j].set(x, Z + 0.07 * toss * go, -0.12, { hands: [{ p: g(1.2), ax }, { p: g(0.80), ax: ax.map((q) => -q) }], bend: 0.20 + 0.20 * thrust * go - 0.14 * heave * go, squat: 0.05 + 0.10 * thrust * go - 0.09 * heave * go, look: [0, 0.22 - 0.14 * toss * go] });
        for (let r = Math.max(0, n - 1); r <= n; r++) for (let i = 0; i < 15; i++) { const age = v - r * P - 0.84 - 0.05 * rnd(i); this.lump(age, V(x + (rnd(i + j * 20) - 0.5) * 0.16, 1.02 + 0.07 * rnd(i + 3), 2.90), V((rnd(i + 5) - 0.5) * 0.5, 1.15 + 0.6 * rnd(i + 7), 2.05 + 0.5 * rnd(i + 9)), 0.03 + 0.05 * rnd(i + 11), -0.55 + 0.35 * rnd(i + 13), 1.6); }
      }
    }
    lid(this.lidA, tr ? face : T.x0, T.x1); lid(this.lidB, T.x0, tr ? fill : T.x0); show(this.pit, tr);
    show(this.faceA, tr); this.faceA.position.x = face; show(this.faceB, back); this.faceB.position.x = fill;
    show(this.heap, tr); this.HU.uA.value = back ? fill + 0.4 : T.x0; this.HU.uB.value = heapEnd;
    /* the cables: two lie in the trench, the third comes off the drum */
    show(this.drum, tr); show(this.laid, tr); this.laid.scale.x = (dig ? 3.4 : 12) - T.x0; show(this.cable, tr);
    if (tr) {
      const pull = drive(seg(s6, -1.6, 5.4), 0.16), xe = lerp(-8.4, 0.2, pull), go = dig ? es(s6, -1.6, -1.2) * (1 - es(s6, 5.0, 5.4)) : 0, turn = es(s6, 5.5, 6.2), low = es(s6, 6.5, 8.0), let0 = 8.15, away = seg(s6, 8.9, 9.9);
      this.reel.rotation.z = -(pull * 8.6) / 0.8 - 0.05 * ring(s6 - 5.3, 0.7, 2.2);
      const hands = Array.from({ length: 5 }, (_, j) => xe - 0.45 - j * 2.35), hy = lerp(1.0, 0.30, low), hz = lerp(5.16, 4.98, low);
      /* its shape: it hangs between the hands, lies on the ground further back, and drops into the trench when they let go */
      const shape = (x) => {
        let y, z = hz; const last = hands[4];
        if (x > hands[0]) y = hy - 0.55 * Math.pow((x - hands[0]) / 0.6, 2) * (1 - low * 0.6);
        else if (x > last) { const g = (hands[0] - x) / 2.35, f = g - Math.floor(g); y = hy - 4 * f * (1 - f) * 0.17 * (1 - low * 0.55); }
        else { const e = (last - x) / 3.4; y = lerp(hy, 0.05, ease(e)); if (x < T.x0 + 0.6) { const c = seg(x, T.x0 - 2.2, T.x0 + 0.6); y = lerp(1.80, 0.05, Math.pow(c, 0.7)); z = lerp(4.4, hz, ease(c)); } }
        const f = s6 - let0 - Math.abs(x + 4) * 0.012; if (f > 0 || back) { const slip = back ? 1 : es(f, 0, 0.28), dz = Math.sqrt((2 * 1.05) / G), a = back ? 9 : Math.max(0, f - 0.12), bed = -0.86 + 0.02 * Math.sin(x * 2.1), end = es(x, T.x0 - 1.5, T.x0 + 0.5), fy = Math.max(bed, Math.max(y, 0.12) - 0.5 * G * a * a); void dz; y = lerp(y, fy, end); z = lerp(z, 4.62 + 0.02 * Math.sin(x * 1.3), slip * end); }
        return [y, z];
      };
      this.setCable(T.x0 - 2.2, back ? 12 : xe + 0.15, shape);
      if (dig) hands.forEach((x, j) => {
        const head = lerp(H2, H, turn), bz = lerp(5.37, 5.40, turn) + soft(away) * 0.9, ahead = lerp(0.18, 0, turn), wide = lerp(0.13, 0.24, turn), free = es(s6, let0 - 0.05, let0 + 0.3), swap = 1 - Math.sin(cl((s6 - 5.5) / 0.75) * H), xr = x + ahead + lerp(-wide, wide, turn), xl = x + ahead + lerp(wide, -wide, turn), [y1, z1] = shape(xr), [y2, z2] = shape(xl), yy = (a) => Math.max(a, 0.24);
        W[2 + j].set(x, bz, head, { hands: [{ p: [xr, yy(y1), Math.max(z1, 4.94)], ax: [lerp(1, -1, es(s6, 5.75, 5.95)), 0, 0.02], r: 0.04, k: Math.min(swap, 1 - free) }, { p: [xl, yy(y2), Math.max(z2, 4.94)], ax: [1, 0, 0], r: 0.04, k: 1 - free }], bend: 0.07 + 0.55 * low * (1 - es(s6, 8.3, 9.2)), squat: 0.34 * low * (1 - es(s6, 8.3, 9.2)), look: [0, 0.15 * turn], ...(go > 0 ? { step: x + 20 + j * 0.31, go } : away > 0 && away < 1 ? { step: soft(away) * 0.9, dir: H, go: Math.sin(away * H) } : {}) });
      });
    }

    /* ---- 6 modules: each pair takes one from the pallet, carries it to the row, rests its edge on the rails and pushes it up */
    const s8 = at(5), mo = t >= 35 && t < 42, tilt = done ? 0.5 : 0.5 - 0.56 * Math.sin(seg(t, 54.6, 56) * H), tl = done || t >= 35 ? tilt : 0; this.table.rotation.x = tl; const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(tl, 0, 0));
    const JOBS = [[12, 1, -2.7], [8, 0, -1.2], [15, 1, 0.55], [5, 0, 2.2], [10, 1, 3.9]], mx = (i) => (i - (MODS - 1) / 2) * MODW, home = (x) => V(0, 0.18, 0).applyQuaternion(tq).add(V(x, HUB + 0.02, 0));
    show(this.mods, done || t >= 35);
    for (let i = 0; i < MODS; i++) this.mods.setMatrixAt(i, m4.compose(home(mx(i)), tq, V(1, 1, 1).multiplyScalar(mo && JOBS.some((j) => j[0] === i) ? 0.0001 : 1)));
    this.mods.instanceMatrix.needsUpdate = true;
    this.stack.forEach((p, k) => { show(p, mo); const gone = JOBS.filter((j) => j[1] === k && s8 - j[2] > -0.5).length; p.tops.forEach((o, n) => show(o, n < p.tops.length - gone)); });
    this.carried.forEach((c) => show(c, false));
    if (mo) JOBS.forEach(([i, k, t0], j) => {
      const u = s8 - t0, P = this.stack[k].position, x = mx(i), c = this.carried[j], h0 = home(x), e = V(0, Math.sin(tl), -Math.cos(tl)), L = CHORD / 2, TOP = 1.02, YC = 1.10;
      /* the way up the rails: the front edge slides on them, the back edge stays in the hands */
      const q = drive(seg(u, 4.6, 6.5), 0.3), front = h0.clone().addScaledVector(e, -L * 0.93 + L * 1.93 * q), yB = lerp(YC, h0.y - L * e.y, ease(q)), zB = front.z + Math.sqrt(CHORD * CHORD - (front.y - yB) ** 2), rise = Math.asin((front.y - yB) / CHORD), end = V(x, (front.y + yB) / 2, (front.z + zB) / 2 + 0.0);
      const start0 = h0.clone().addScaledVector(e, -L * 0.93), z1 = start0.z + Math.sqrt(CHORD * CHORD - (start0.y - YC) ** 2), C1 = V(x, (start0.y + YC) / 2, (start0.z + z1) / 2), C0 = V(P.x, TOP, P.z), D = Math.hypot(C1.x - C0.x, C1.z - C0.z), way = drive(seg(u, 0, 4.2), 0.2), dist = way * D, going = es(u, 0, 0.4) * (1 - es(u, 3.8, 4.2)), course = Math.atan2(-(C1.x - C0.x), -(C1.z - C0.z));
      const yaw = course * es(u, -0.1, 0.9) * (1 - es(u, 2.1, 4.2)), up0 = es(u, -0.55, 0.0), near = es(u, 3.4, 4.55), sit = es(u, 6.5, 6.8), pos = u < 4.6 ? V(lerp(C0.x, C1.x, way), lerp(TOP, YC, up0) + going * 0.012 * Math.sin(dist * 9.4), lerp(C0.z, C1.z, way)) : end; let pitch = rise;
      if (u < 4.6) { pitch = near * Math.asin((start0.y - YC) / CHORD); pos.y = lerp(pos.y, C1.y, near); }
      if (sit > 0) { pos.lerp(h0, sit); pitch = lerp(pitch, tl, sit); }
      show(c, u > -0.55); c.position.copy(pos); c.rotation.set(pitch, yaw, going * 0.012 * Math.sin(dist * 4.7), 'YXZ'); c.updateMatrix();
      const inC = (a, b) => V(a, -0.02, b).applyMatrix4(c.matrix), out = (v) => v.applyQuaternion(c.quaternion).toArray(), rear = es(u, 4.8, 6.2), off = es(u, 7.8, 8.15), away = seg(u, 8.1, 9.3), press = es(u, 6.8, 7.1) * (0.5 + 0.5 * Math.sin(u * 8)) * 0.012;
      if (u < -2.6) return;
      for (const s of [-1, 1]) {
        const bodyS = V(s * 0.86, 0, 0.12).applyMatrix4(new THREE.Matrix4().makeRotationY(yaw)).add(V(pos.x, 0, pos.z)), bz = pos.z + Math.cos(pitch) * L + 0.40, bx = lerp(bodyS.x, x + s * 0.40, rear), bzz = lerp(bodyS.z, bz, rear) + soft(away) * 1.1, inn = -s;
        /* at first both hands are under the long edge; as the module goes up they pass to its lower corners */
        const hand = (right) => { const f = (right ? 1 : -1), a0 = [s * (MODW / 2 - 0.03), f * s > 0 ? -0.06 : 0.34], a1 = [s * 0.36 + f * 0.17, L - 0.02], p = inC(lerp(a0[0], a1[0], rear), lerp(a0[1], a1[1], rear)); p.y += press;
          return { p: p.toArray(), ax: out(V(lerp(0, f, rear), 0, lerp(-f, 0, rear)).normalize()), f: out(V(lerp(inn, 0, rear), 0.1 + 0.9 * Math.sin(rear * H), lerp(0, -1, rear)).normalize()), grip: 0.5, r: 0.03, k: es(u, -1.0, -0.6) * (1 - off) }; };
        const idle = u < -1.0, st = going > 0 ? { step: dist + (s > 0 ? 0.36 : 0), go: going } : rear > 0 && rear < 1 ? { step: (zB - bzz) * -1 + 3 + rear * 1.2, go: Math.sin(rear * H) * 0.8 } : away > 0 && away < 1 ? { step: soft(away) * 1.1, dir: H, go: Math.sin(away * H) } : {};
        W[j * 2 + (s > 0 ? 1 : 0)].set(bx, bzz, H + yaw, { hands: idle ? null : [hand(true), hand(false)], look: [0, -0.12 * rear], bend: 0.06 + 0.10 * (1 - up0), ...st });
      }
    });

    /* ---- 7 switching on: the inverter light, the first power, the trackers turn */
    const half0 = (MODS * MODW) / 2, sweep = seg(t, 42.7, 48.6), rx = done ? 4 : lerp(half0 + 0.5, -half0 - 0.1, sweep);
    show(this.robot, done || t >= 42); this.robot.position.set(rx, 0.2, 0);
    show(this.dirt, !intro && t >= 42 && sweep < 1); this.dirt.position.set(rx, 0.212, 0); this.dirt.scale.x = Math.max(0.01, rx + half0); this.dirt.material.opacity = 0.5;
    const cm = t >= 42 && t < 47; show(this.inv, done || t > 28.7); show(this.led, done || t > 43.1); this.led.scale.setScalar(1 + Math.max(0, busy) * 0.5);
    const pu = ((t - 43.1) / 0.8) % 1; show(this.pulse, t > 43.1 && t < 47.4); this.pulse.position.set(-12 + pu * 22, HUB - 0.16, 0.12); this.pulse.scale.x = 3.4;
    if (cm) {
      const sw = 1 - es(t, 43.5, 44.1); W[8].set(13.55, 1.45, H - 0.1, { hands: [{ p: [13.85, 1.3, 0.92], ax: upright, k: sw }, { p: [13.5, 1.12, 0.92], ax: upright, k: sw }] }); W[9].set(14.6, 1.95, H + 0.25, { hands: this.holdTablet(14.6, 1.95, H + 0.25).map((q) => ({ ...(q.p ? q : { p: q }), k: 1 - es(at(6), 5.0, 5.7) })), look: [0, 0.28] });
      /* the others look over the finished row, and two walk along it */
      W[10].set(5.4, 1.75, H - 0.5, { look: [0.25, -0.12] }); W[11].set(6.35, 1.9, -2.2, { arms: (1.35 + 0.1 * Math.sin(t * 1.3)) * (1 - es(at(6), 4.6, 5.6)), arms2: 0, look: [0, -0.05] });
      const wd = 6.3 * drive(seg(at(6), -0.9, 5.7), 0.2), going = 1 - es(at(6), 5.2, 5.7); W[12].set(2.4 - wd, 2.15, -H2 - 0.05, { step: going > 0 ? wd : null, go: going }); W[13].set(3.35 - wd, 2.75, -H2 + 0.02, { step: going > 0 ? wd + 0.5 : null, go: going });
    }
    this.clods.count = this.lumps; this.clods.instanceMatrix.needsUpdate = true; this.clods.visible = this.lumps > 0;
  }

  /* bends the cable into shape: f(x) gives its height and depth at x */
  setCable(a, b, f) {
    const g = this.cable.geometry, P = g.attributes.position, N = g.attributes.normal, n = this.cableN, r = 0.032, S = 7, pts = Array.from({ length: n + 1 }, (_, i) => { const x = lerp(a, b, i / n), [y, z] = f(x); return V(x, y, z); });
    for (let i = 0; i <= n; i++) {
      const d = pts[Math.min(n, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), u = V(0, 1, 0).addScaledVector(d, -d.y).normalize(), v = V(0, 0, 0).crossVectors(d, u);
      for (let k = 0; k < S; k++) { const w = (k / S) * Math.PI * 2, c = Math.cos(w), s = Math.sin(w), nx = u.x * c + v.x * s, ny = u.y * c + v.y * s, nz = u.z * c + v.z * s, m = i * S + k; P.setXYZ(m, pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r); N.setXYZ(m, nx, ny, nz); }
    }
    P.needsUpdate = N.needsUpdate = true;
  }

  /* the finish: the whole team walks up and stands together, the machines line up behind them */
  finale(t) {
    const end = t < 5, on = t >= 47 || t < 2, keep = end ? 1 - es(t, 1, 1.9) : 1, H = Math.PI, machines = [this.rig, this.rigB, this.rig3, this.dig, this.lift];
    this.lift.visible = false; if (!on || keep <= 0.01) return;
    const T = end ? LAST : t, cam = this.cam.position;
    /*           stands at            comes from  turned  */
    const spots = [[-5.6, 9.4, -34, 0.0], [5.9, 9.4, 36, 0.0], [13.2, 8.6, 48, -0.12], [-13.4, 7.4, -50, -0.5], [0.35, 7.6, 30, 0.0]];
    machines.forEach((m, i) => {
      const [x, z, from, turned] = spots[i], k = drive(seg(T, 49 + i * 0.4, 56 + i * 0.4), 0.15), X = lerp(from, x, k), stop = T - 56 - i * 0.4; m.visible = k > 0; m.scale.setScalar(keep);
      m.position.set(X, 0, i === 4 ? lerp(-3, z, k) : z); m.rotation.set(0, i === 4 ? lerp(-1.9, 0, es(T, 55.5, 57.8)) : turned, i === 4 ? 0 : -0.008 * Math.sign(x - from) * ring(stop, 1.6, 3)); if (m.belt) m.belt.roll(X); if (m.hammer) m.hammer.position.y = 2.3 + i * 0.35;
    });
    this.dig.arm(3.5, 1.55, -1.2); this.dig.top.rotation.y = 0; this.dig.soil.visible = false;
    /* where people come from: six were at the row, the others walk in from the sides */
    const was = { 8: [13.55, 1.45], 9: [14.6, 1.95], 10: [5.4, 1.75], 11: [6.35, 1.9], 12: [-3.9, 2.15], 13: [-2.95, 2.75] }, row = [4, 0, 9, 2, 7, 5, 1, 8, 3, 6];
    for (let i = 0; i < this.w.length; i++) {
      const back = i % 2, n = row[(i - back) / 2], x = (n - 4.5) * 0.98 + (back ? 0.46 : 0) + 0.06 * Math.sin(i * 3), z = back ? 12.45 : 13.35 + 0.08 * Math.sin(i * 5), a = was[i] || [x + Math.sign(x || 1) * (7 + rnd(i) * 2), z - 1 + rnd(i + 4) * 4], D = Math.hypot(x - a[0], z - a[1]);
      /* they stand easy, look at us as we come, smile, and one after another put a thumb up */
      const h1 = -x * 0.035, T0 = 63.7 + rnd(i * 3 + 1) * 1.1, up = es(T, T0, T0 + 0.55), nod = up * (1 - es(T, T0 + 0.6, T0 + 1.2)), sway = 0.012 * Math.sin(T * 1.1 + i * 2), close = es(T, 62, 64) * (1 - es(T, 74, 76)), away = cl(Math.atan2(cam.x - x, cam.z - z) - h1, -0.55, 0.55);
      const o = { bend: sway + 0.03 * nod, look: [lerp(0.05 * Math.sin(T * 0.5 + i * 1.7) - x * 0.02, away * 0.85, close), 0.02 * Math.sin(T * 0.8 + i) + 0.07 * nod], smile: es(T, 62.6 + rnd(i) * 0.7, 63.6 + rnd(i) * 0.7) * (0.82 + 0.18 * rnd(i + 9)), thumb: up, thumb2: i % 5 === 1 ? es(T, T0 + 0.15, T0 + 0.75) : 0 };
      this.walkTo(i, a, [x, z], seg(T, 47, 47 + D / 1.45), { 8: H - 0.1, 9: H + 0.25, 10: H - 0.5, 11: -2.2, 12: -H2 - 0.05, 13: -H2 + 0.02 }[i] ?? -Math.sign(x || 1) * H2, h1, o); this.w[i].g.scale.multiplyScalar(keep);
    }
  }

  /* 8 the eagle glides in front of us as we climb, and leads us down again at the start */
  eagleFlight(t, high) {
    const e = this.eagle, on = t > 46.8 || t < 4.2; e.visible = on; if (!on) return;
    const u = t > 40 ? t - 46.8 : t + LAST - 46.8, inn = es(u, 0, 2.6), out = t < 40 ? es(t, 2.4, 4.2) : 2.4 * es(t, 58, 61) * (1 - es(t, 75.4, 78)), tall = this.tall || 0;
    const sway = Math.sin(u * 0.55), p = V(lerp(-4.6, lerp(1.5, 0.35, tall) + sway * 0.55, inn) + out * 3.4, lerp(2.3, lerp(-0.25, -0.1, tall) + Math.sin(u * 0.8) * 0.18, inn) + out * 1.6, -lerp(3.2, lerp(6.6, 7.4, tall), inn));
    p.x += lerp(0, 0.5, 1 - tall); p.applyMatrix4(this.cam.matrixWorld); e.position.copy(p);
    const yaw = new THREE.Euler().setFromQuaternion(this.cam.quaternion, 'YXZ').y; e.rotation.set(0.1 - out * 0.4, yaw - lerp(0.9, 0.18, inn) - out * 0.8, -lerp(0.7, 0.16 + sway * 0.16, inn) - out * 0.5, 'YXZ');
    const beat = 0.5 + 0.5 * Math.sin(u * 0.7 - 0.9), fl = Math.sin(u * 7.5) * lerp(0.12, 0.62, cl(1 - inn + beat * 0.45));
    e.wings.forEach(({ a, b, s }) => { a.rotation.z = s * (0.14 + fl * 0.75); b.rotation.z = s * (-0.1 + Math.sin(u * 7.5 - 0.9) * 0.4 * Math.abs(fl)); });
  }

  dispose() { this.r.dispose(); }
}
