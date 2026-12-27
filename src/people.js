/* The site crew of the opening film: real human figures with work clothes, vest,
   gloves, boots and helmet.

   models/worker.bin holds one figure (made from MakeHuman data, CC0 licence) with
   19 simple bones, and five shapes it can move into: a smile, and a closed grip and
   a thumbs up for each hand. Each worker shares it and only has its own pose. A pose
   is set in one call, person.set(), from where the feet, hands and back should be;
   the elbows, wrists and knees are worked out here. */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M = () => new THREE.Matrix4();
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export async function loadPeople(url, v = '') {          // v: a short code after each name, so an old saved copy is never mixed with a new film
  const pic = async (name, colour = true) => {
    const t = await new THREE.TextureLoader().loadAsync(url + name + v); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const [buf, people, people1, people2, cloth, clothN, vestO, vestL] = await Promise.all([
    fetch(url + 'worker.bin' + v).then((r) => { if (!r.ok) throw new Error('worker.bin ' + r.status); return r.arrayBuffer(); }),
    pic('people.webp'), pic('people-1.webp'), pic('people-2.webp'), pic('cloth.webp'), pic('cloth-n.webp', false), pic('vest-orange.webp'), pic('vest-lime.webp'),
  ]);
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, geo = {};
  for (const [name, p] of Object.entries(head.parts)) {
    const g = geo[name] = new THREE.BufferGeometry(), pos = new Float32Array(p.n * 3), raw = new Int16Array(buf, o + p.p, p.n * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = raw[i] / 16000;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, o + p.q, p.n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, o + p.u, p.n * 2), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, o + p.b, p.n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, o + p.w, p.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o + p.i, p.t), 1));
  }
  /* the shapes: only the points that move are stored */
  const shapes = Object.keys(head.shapes), N = head.parts.body.n; geo.body.morphTargetsRelative = true; geo.body.morphAttributes = { position: [], normal: [] };
  for (const k of shapes) {
    const h = head.shapes[k], ix = new Uint16Array(buf, o + h.i, h.n), dp = new Int16Array(buf, o + h.p, h.n * 3), dn = new Int8Array(buf, o + h.q, h.n * 3), P = new Float32Array(N * 3), Q = new Float32Array(N * 3);
    for (let i = 0; i < h.n; i++) for (let j = 0; j < 3; j++) { P[ix[i] * 3 + j] = dp[i * 3 + j] / 16000; Q[ix[i] * 3 + j] = dn[i * 3 + j] / 63; }
    geo.body.morphAttributes.position.push(new THREE.BufferAttribute(P, 3)); geo.body.morphAttributes.normal.push(new THREE.BufferAttribute(Q, 3));
  }
  const rest = {}; head.bones.forEach((b, i) => { rest[b] = V(...head.rest[i]); });
  const hands = head.hands.map((h) => { const u = V(...h.up), f = V(...h.fwd); f.addScaledVector(u, -f.dot(u)).normalize(); return { rest: M().makeBasis(u, f, V().crossVectors(u, f)).transpose(), grip: V(...h.grip) }; });
  return { hands, shapes, bones: head.bones, rest, palm: head.palm.map((p) => V(...p)), geo, tex: { faces: [people, people1, people2], cloth, clothN, vestO, vestL } };
}

/* a frame of three axes from a direction and the way the joint bends */
function frame(dir, bend) {
  const u = dir.clone().normalize(), n = V().crossVectors(u, bend).normalize(), b = V().crossVectors(n, u);
  return M().makeBasis(u, n, b);
}
/* the middle joint of a two-part limb that starts at a and should end at t */
function joint(a, t, l1, l2, bend) {
  const d = V().subVectors(t, a); let L = d.length(); const max = (l1 + l2) * 0.998, min = Math.abs(l1 - l2) + 0.03;
  d.normalize(); L = cl(L, min, max); const end = a.clone().addScaledVector(d, L);
  const k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  const side = bend.clone().addScaledVector(d, -bend.dot(d)); if (side.lengthSq() < 1e-6) side.set(0, 0, 1); side.normalize();
  return [a.clone().addScaledVector(d, k).addScaledVector(side, h), end];
}

const SKIN = ['#ffffff', '#e2d2c8', '#f6e9e0', '#cdb8ab'], CLOTH = ['#ffffff', '#dfe6f2', '#f4ead9', '#c9d2d8', '#ffffff'], HATS = ['#F7F8F6', '#FFC61A', '#FFC61A', '#FFC61A'];

export class Person {
  constructor(kit, i, mats, small) {
    this.kit = kit; this.i = i; const R = this.R = kit.rest;
    this.g = new THREE.Group(); this.g.visible = false;
    this.bones = kit.bones.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.g.add(b); return b; });
    this.at = Object.fromEntries(kit.bones.map((b, k) => [b, k]));
    const sk = new THREE.Skeleton(this.bones, kit.bones.map(() => M()));
    const add = (name, mat) => { const m = new THREE.SkinnedMesh(kit.geo[name], mat); m.bind(sk, M()); m.castShadow = !small || name === 'cloth' || name === 'body'; m.receiveShadow = name !== 'hat'; m.frustumCulled = false; this.g.add(m); return m; };
    this.body = add('body', mats.body[(i * 7) % 12]); add('cloth', mats.cloth[i % 5]); add('vest', i % 3 === 1 ? mats.vestL : mats.vestO); add('hat', mats.hat[i % 4]);
    this.scale = 1.02 + 0.045 * Math.sin(i * 2.7); this.g.scale.setScalar(this.scale);
    this.face = V(1 + 0.045 * Math.sin(i * 4.1 + 1), 1 + 0.04 * Math.sin(i * 2.3 + 2), 1 + 0.035 * Math.sin(i * 5.9));   // no two heads have quite the same shape
    const len = (a, b) => R[a].distanceTo(R[b]);
    this.len = { arm: len('armL', 'foreL'), fore: len('foreL', 'handL'), hand: kit.palm[0].distanceTo(R.handL), thigh: len('thighL', 'shinL'), shin: len('shinL', 'footL') };
  }

  /* x, z      where the person stands          head   which way they face (0 = towards us)
     step      metres walked so far, or null    dir    which way the steps go (0 = forwards, + = to their left)
     go        0 to 1: from standing to walking bend   how far they lean forward (radians)
     arms      arm angle: 0 down, 1.57 ahead, 3.1 up (arms2 for the left arm, seen from us)
     hands     what the right and left hand hold: a point [x,y,z], or { p: point, ax: direction }
               ax is the direction of the bar, shaft or edge in the hand, on the side of the thumb;
               f is where the fingers point, if not along the forearm; r is the radius of a thick bar, grip (0 to 1) closes the fingers, k (0 to 1) moves the hand from hanging down to the hold
     smile     0 to 1        thumb  0 to 1: thumbs up with the right hand (thumb2: with the left)
     squat     how far the hips go down (metres) */
  set(x, z, head = 0, o = {}) {
    let more = 0, w = 0;                                           // lean further if the hands do not reach, as much as the hands already hold
    for (let n = 0; n < 6; n++) { const miss = this.pose(x, z, head, o, more); if (n === 0) w = this.holds; if (miss < 0.002) break; more = Math.min(0.75, more + miss / 0.45); }
    if (more > 0 && w < 1) this.pose(x, z, head, o, more * w * w * (3 - 2 * w));
  }
  pose(x, z, head, { step = null, dir = 0, veer = 0, go = 1, arms = 0, arms2 = arms, bend = 0, hands = null, squat = 0, look = null, smile = 0, thumb = 0, thumb2 = 0 }, more) {
    bend += more; squat += more * 0.12; let miss = 0; this.holds = 0;
    const { R, len, i } = this, g = this.g, s = this.scale; g.visible = true; g.scale.setScalar(s); g.position.set(x, 0, z); g.rotation.set(0, head, 0);
    const walk = step !== null && go > 0, w = walk ? go : 0, P = {};
    /* one full cycle (two steps) covers CYCLE metres; a foot on the ground stays where it is */
    const fwd = Math.abs(Math.cos(dir)), CYCLE = 0.72 + 0.56 * fwd, A = CYCLE * 0.31, cyc = walk ? step / s / CYCLE + i * 0.37 : 0, sw = w * fwd * Math.cos(cyc * Math.PI * 2 + 0.2);
    /* hips and back */
    const still = 1 - w, lean = 0.05 * w * fwd, crouch = squat + bend * 0.07 + 0.012 + 0.028 * w;
    const hip = V(still * 0.018 * Math.sin(i * 1.9) - w * 0.016 * Math.sin(cyc * Math.PI * 2 + 0.4), R.hips.y - crouch + w * 0.014 * Math.cos(cyc * Math.PI * 4 + Math.PI * 0.9), R.hips.z - bend * 0.16);
    const turn = (rx, ry, rz = 0) => M().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const place = (bone, at, rot) => { P[bone] = M().makeTranslation(at.x, at.y, at.z).multiply(rot).multiply(M().makeTranslation(-R[bone].x, -R[bone].y, -R[bone].z)); };
    const from = (bone, name) => R[name].clone().applyMatrix4(P[bone]);
    const b = bend + lean;
    place('hips', hip, turn(b * 0.35, -sw * 0.08 + still * 0.04 * Math.sin(i * 3.1), 0));
    place('spine', from('hips', 'spine'), turn(b * 0.68, sw * 0.01));
    place('chest', from('spine', 'chest'), turn(b, sw * 0.07));
    place('neck', from('chest', 'neck'), turn(b * 0.72, 0));
    const lx = look ? look[0] : 0.10 * Math.sin(i * 4.7), ly = look ? look[1] : 0;
    place('head', from('neck', 'head'), turn(b * 0.35 + ly, lx)); P.head.multiply(M().makeTranslation(R.head.x, R.head.y, R.head.z)).scale(this.face).multiply(M().makeTranslation(-R.head.x, -R.head.y, -R.head.z));
    const back = turn(b, sw * 0.07);
    /* arms: 0 = the person's left (R side of the picture when they face us) */
    const inv = M().makeRotationY(-head), shape = { smile }, qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    ['L', 'R'].forEach((side, k) => {
      const q = k ? -1 : 1, a = k ? arms : arms2, up = cl((a - 1.2) / 1.6), H = this.kit.hands[k], w0 = R['hand' + side];
      let hold = hands && hands[k ? 0 : 1]; const th = k ? thumb : thumb2;
      if (hold && Array.isArray(hold)) hold = { p: hold };
      let goal = null, gk = 0;
      if (hold) { goal = V(hold.p[0] - x, hold.p[1], hold.p[2] - z).applyMatrix4(inv).divideScalar(s); gk = hold.k ?? 1; }
      const raise = Math.max(up * 0.30, goal ? cl((goal.y - 1.35) / 0.55) * 0.34 * gk : 0);
      place('clav' + side, from('chest', 'clav' + side), back.clone().multiply(turn(0, 0, q * raise)));
      const sh = from('clav' + side, 'arm' + side), reach = len.arm + len.fore + len.hand;
      let axis = hold && hold.ax ? V(...hold.ax).applyMatrix4(inv).normalize() : null, grip = hold ? hold.grip ?? (axis ? 1 : 0) : 0;
      if (th > 0) { goal = sh.clone().add(V(q * (0.035 + 0.05 * Math.sin(i * 1.3)), -0.17 + 0.05 * Math.sin(i * 2.9), 0.40 + 0.03 * Math.sin(i * 5.1))); axis = V(q * 0.10 + 0.05 * Math.sin(i * 3.7), 1, -0.10).normalize(); gk = th; grip = 0; }
      const e0 = R['fore' + side], r0 = R['arm' + side], h0 = this.kit.palm[k], b0 = V(0, -0.15, -1);
      const pole = (d, b) => { const p = b.clone(); return p.addScaledVector(d, -p.dot(d)).normalize(); };
      /* the arm hanging or raised, with the hand in line with the forearm */
      let bendDir = V(q * 0.35, -0.55, -0.75);
      const swing = a === 0 ? -sw * q * 0.34 + w * 0.06 : 0, t = a + swing, r = reach * (a === 0 ? 0.975 - w * 0.03 - 0.03 * Math.max(0, swing) : 0.80 + 0.13 * Math.abs(Math.cos(a)));
      const free = sh.clone().add(V(q * (0.075 + 0.04 * Math.sin(t)) * (a > 0 ? 0.6 : 1), -Math.cos(t) * r, Math.sin(t) * r + (a === 0 ? 0.03 : 0)));
      if (a > 2) bendDir = V(q * 1, -0.2, 0.25);
      /* how the hand turns: its thumb side lies along axis u, the fingers follow the forearm d as far as that allows */
      const handAt = (u, d) => { const f = d.clone().addScaledVector(u, -d.dot(u)); if (f.lengthSq() < 0.02) f.copy(V(0, 0, 1)).addScaledVector(u, -u.z); f.normalize(); return M().makeBasis(u, f, V().crossVectors(u, f)).multiply(H.rest); };
      /* an arm that holds nothing: the thumb points forwards when it hangs and upwards when it is raised */
      const ease3 = (d) => { const u = V(0, -d.z, d.y).multiplyScalar(-1).add(V(-q * 0.30, 0, 0)); return u.addScaledVector(d, -u.dot(d)).normalize(); };
      const line = (aim, b) => { const [el, end] = joint(sh, aim, len.arm, len.fore + len.hand, b), d = V().subVectors(end, el).normalize(); return [el.clone().lerp(end, len.fore / (len.fore + len.hand)), handAt(ease3(d), d)]; };
      let [wr, turnH] = line(free, bendDir);
      if (goal && gk > 0) {
        const high = cl((goal.y - sh.y + 0.12) / 0.34), b = V(q * 0.5, -0.7, -0.6).lerp(V(q * 0.85, -0.75, 0.15), high * high * (3 - 2 * high));
        let w1, h1;
        if (axis) {                                                  // close the hand around the bar: the wrist follows from the way the bar runs
          w1 = goal.clone();
          if (!hold) hold = {};
          for (let n = 0; n < 5; n++) { const [el, end] = joint(sh, w1, len.arm, len.fore, b); h1 = handAt(axis, hold.f ? V(...hold.f).applyMatrix4(inv).normalize() : V().subVectors(end, el).normalize()); w1 = goal.clone().sub(V().subVectors(H.grip, w0).applyMatrix4(h1)).addScaledVector(V().crossVectors(axis, V().setFromMatrixColumn(h1.clone().multiply(H.rest.clone().transpose()), 1)), q * Math.max(0, (hold.r ?? 0.02) - 0.02)); }
        } else [w1, h1] = line(goal, b);
        if (hold && th === 0 && w1.y < sh.y + 0.1) { const short = w1.distanceTo(sh) - (len.arm + len.fore) * 0.985; if (short > 0.002) { miss = Math.max(miss, short); this.holds = Math.max(this.holds, gk); } }
        const e = gk * gk * (3 - 2 * gk); qa.setFromRotationMatrix(turnH); qb.setFromRotationMatrix(h1); qa.slerp(qb, e); turnH = M().makeRotationFromQuaternion(qa);
        wr = wr.clone().lerp(w1, e); bendDir = bendDir.clone().lerp(b, e);
      }
      const [el, end] = joint(sh, wr, len.arm, len.fore, bendDir), d1 = V().subVectors(el, sh).normalize(), d2 = V().subVectors(end, el).normalize();
      place('arm' + side, sh, frame(d1, pole(d1, bendDir)).multiply(frame(V().subVectors(e0, r0), b0).transpose()));
      const fore = frame(d2, pole(d2, bendDir)).multiply(frame(V().subVectors(w0, e0), b0).transpose());
      /* the forearm turns with the hand, as it does in life */
      const u0 = V().setFromMatrixColumn(H.rest.clone().transpose(), 0), uf = u0.clone().applyMatrix4(fore), uh = u0.clone().applyMatrix4(turnH); let roll2 = 0;
      uf.addScaledVector(d2, -uf.dot(d2)).normalize(); uh.addScaledVector(d2, -uh.dot(d2)); if (uh.lengthSq() > 0.01) { uh.normalize(); roll2 = cl(Math.atan2(V().crossVectors(uf, uh).dot(d2), uf.dot(uh)), -2, 2) * 0.62; }
      place('fore' + side, el, M().makeRotationAxis(d2, roll2).multiply(fore));
      place('hand' + side, end, turnH);
      shape['grip' + side] = th > 0 ? 0 : grip * gk; shape['thumb' + side] = cl(th * 1.6 - 0.4);
    });
    this.kit.shapes.forEach((name, n) => { this.body.morphTargetInfluences[n] = shape[name] || 0; });
    /* legs */
    ['L', 'R'].forEach((side, k) => {
      const q = k ? -1 : 1, hp = from('hips', 'thigh' + side), F = R['foot' + side];
      const foot = V(q * (0.12 + squat * 0.18), F.y, F.z + q * 0.05 * Math.sin(i * 2.3) + squat * q * 0.22);
      let tip = 0;
      if (walk) {
        let c = (cyc + (k ? 0.5 : 0)) % 1; if (c < 0) c += 1;
        let along, lift = 0; const ST = 0.62;                        // the part of the cycle in which the foot stands on the ground
        if (c < ST) { const u = c / ST; along = A * (1 - 2 * u); tip = u < 0.16 ? -0.26 * (1 - u / 0.16) : u > 0.62 ? 0.62 * ((u - 0.62) / 0.38) ** 1.6 : 0; }
        else { const u = (c - ST) / (1 - ST), e = u * u * (3 - 2 * u); along = A * (2 * e - 1); lift = Math.sin(u * Math.PI) * 0.075; tip = 0.62 * (1 - e) ** 1.4 - 0.26 * e ** 2; }
        tip *= fwd * w; if (Math.cos(dir) < -0.5) tip *= -0.4;
        const at = V(q * (0.085 + 0.045 * (1 - fwd)) + Math.sin(dir + veer) * along * 0.95, F.y + lift, F.z + 0.02 + Math.cos(dir + veer) * along);
        if (tip > 0) at.y += Math.sin(tip) * 0.135; else at.y += Math.sin(-tip) * 0.05;
        foot.lerp(at, w);
      }
      const [kn, end] = joint(hp, foot, len.thigh, len.shin, V(q * 0.12, 0, 1)), b0 = V(0, 0, 1);
      const pole = (d) => { const p = V(q * 0.12, 0, 1); return p.addScaledVector(d, -p.dot(d)).normalize(); };
      const d1 = V().subVectors(kn, hp).normalize(), d2 = V().subVectors(end, kn).normalize();
      place('thigh' + side, hp, frame(d1, pole(d1)).multiply(frame(V().subVectors(R['shin' + side], R['thigh' + side]), b0).transpose()));
      place('shin' + side, kn, frame(d2, pole(d2)).multiply(frame(V().subVectors(R['foot' + side], R['shin' + side]), b0).transpose()));
      place('foot' + side, end, turn(tip, q * 0.10));
    });
    for (const name in P) this.bones[this.at[name]].matrix.copy(P[name]);
    return miss;
  }
}

export function peopleMaterials(kit) {
  const { tex } = kit, std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  return {
    body: Array.from({ length: 12 }, (_, i) => std({ map: tex.faces[(i * 5) % 3], color: SKIN[i % 4], roughness: 0.62 })),   // three faces, four skin tones
    cloth: CLOTH.map((color) => std({ map: tex.cloth, normalMap: tex.clothN, normalScale: new THREE.Vector2(0.9, 0.9), color, roughness: 0.92, side: THREE.DoubleSide })),
    vestO: std({ map: tex.vestO, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }), vestL: std({ map: tex.vestL, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }),
    hat: HATS.map((color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide })),
  };
}
