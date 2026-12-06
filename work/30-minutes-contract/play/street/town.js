// The old street as the delivery microworld rides it (2026-12-05): lengths of street that follow one another without end,
// the crossing where a trip ends, and what closes the view there: the shop that cooks the order, or the gate of the
// compound it is delivered to. Built from the kit's parts (kit.js); every piece is merged by material, so a 54 m length
// of street with both rows, its cables and everything at the kerb is some seventy draw calls.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "./tex.js";
import { xf, Batch, P, B, C, uvMul, uvCell, uvRect, building, row, plant } from "./kit.js";

const { rng, pick, between } = T;

export const LEN = 54;                 // one length of street, metres
export const ROAD = 7.2, WALK = 2.1, HALF = ROAD / 2 + WALK;
export const CROSS = 7.4;              // from the end of the side rows to the fronts across the crossing
export const SLOT = 10.4;              // the width of what closes the view

// ---------- merging: one mesh per material for a whole piece ----------
function plainAttribute(a) {
  if (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute) return a;
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i += 1) for (let k = 0; k < a.itemSize; k += 1) out[i * a.itemSize + k] = a.getComponent(i, k);
  return new THREE.BufferAttribute(out, a.itemSize);
}
// Everything painted one flat colour (concrete, pipes, frames, crates, stools: some thirty materials) is drawn as one of a
// few shared materials, its colour carried by the vertices: a draw call saved for each, in every length of street.
const FLAT = new Map();
const nearest = (v, steps) => steps.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
function flatOf(mat) {
  const std = mat.isMeshStandardMaterial && !mat.map && !mat.normalMap && !mat.alphaMap && !mat.aoMap && !mat.transparent && mat.side === THREE.FrontSide && !mat.vertexColors;
  const basic = mat.isMeshBasicMaterial && !mat.map && !mat.alphaMap && !mat.transparent && mat.side === THREE.FrontSide && !mat.vertexColors && mat.fog !== false;
  if (!std && !basic) return null;
  const key = basic ? "basic" : `std:${nearest(mat.roughness, [.35, .55, .75, .92])}:${nearest(mat.metalness, [0, .3, .75])}:${mat.envMapIntensity}`;
  if (!FLAT.has(key)) {
    const [, rough, metal] = key.split(":");
    const shared = basic ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: Number(rough), metalness: Number(metal), envMapIntensity: mat.envMapIntensity });
    FLAT.set(key, shared);
  }
  return FLAT.get(key);
}
export function mergeGroup(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4();
  const buckets = new Map();
  root.traverse((n) => {
    if (!n.isMesh) return;
    const flat = flatOf(n.material), mat = flat || n.material;
    const key = mat.uuid + (n.castShadow ? "c" : "-") + (n.receiveShadow ? "r" : "-");
    if (!buckets.has(key)) buckets.set(key, { mat, cast: n.castShadow, receive: n.receiveShadow, list: [] });
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(n.geometry.attributes)) g.setAttribute(name, plainAttribute(a).clone());
    if (n.geometry.index) g.setIndex(n.geometry.index.clone());
    g.applyMatrix4(m.multiplyMatrices(inv, n.matrixWorld));
    if (flat) {                                                                    // the colour goes to the vertices
      const count = g.attributes.position.count, col = new Float32Array(count * 3), c = n.material.color;
      for (let i = 0; i < count; i += 1) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    buckets.get(key).list.push(g);
  });
  const out = new THREE.Group();
  for (const b of buckets.values()) {
    let list = b.list;
    if (list.length > 1) {
      const names = Object.keys(list[0].attributes).filter((a) => list.every((g) => g.attributes[a]));
      list.forEach((g) => Object.keys(g.attributes).forEach((a) => { if (!names.includes(a)) g.deleteAttribute(a); }));
      if (list.some((g) => !g.index)) list = list.map((g) => (g.index ? g.toNonIndexed() : g));
    }
    const mesh = new THREE.Mesh(list.length > 1 ? mergeGeometries(list, false) : list[0], b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.receive;
    out.add(mesh);
    if (list.length > 1) list.forEach((g) => g.dispose());
  }
  return out;
}
// free what a piece was built from (never the models: their geometry is shared)
function scrap(root) { root.traverse((n) => { if (n.isMesh && !n.userData.model) n.geometry.dispose(); }); }

// ---------- the ground's materials ----------
function ground(L) {
  if (L.ground) return L.ground;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const asp = T.asphalt({ seed: 5 });
  const road = std({ map: asp.map, normalMap: asp.normalMap, roughness: .9, normalScale: new THREE.Vector2(.8, .8), color: 0xb9b9b6 });
  road.userData.cast = false;
  const marks = std({ map: T.roadMarks({ metresL: LEN }), transparent: true, roughness: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  marks.userData.cast = false;
  const pv = T.pavers({});
  const walk = std({ map: pv.map, normalMap: pv.normalMap, roughness: .92 });
  const kerb = std({ color: 0x8c8a82, roughness: .9 });
  const tact = std({ color: 0x8f7c3c, roughness: .9 });
  const cable = std({ color: 0x0e0f10, roughness: .8 }); cable.userData.cast = false;
  const yard = std({ color: 0x8e8b82, roughness: .95 });
  L.ground = { road, marks, walk, kerb, tact, cable, yard };
  return L.ground;
}
const uvFlipV = (g) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setY(i, 1 - uv.getY(i)); return g; };

// ---------- the models, standing ----------
function tinted(models, mat, hex) {
  models.tints ||= new Map();
  const key = mat.uuid + ":" + hex;
  if (!models.tints.has(key)) { const t = mat.clone(); t.color.setHex(hex); models.tints.set(key, t); }
  return models.tints.get(key);
}
export function stand(group, models, key, x, z, ry, tint, scale = 1) {
  const m = models[key];
  if (!m) return null;
  const c = m.clone(true);
  c.position.set(x, 0, z); c.rotation.y = ry; c.scale.setScalar(scale);
  c.traverse((n) => { if (n.isMesh) { n.userData.model = true; if (tint !== undefined) n.material = tinted(models, n.material, tint); } });
  group.add(c);
  return c;
}
const TINTS = [0x8a8a86, 0xb0aca2, 0x6a6e72, 0xa8a49a, 0x9a8a84, 0x7c8488];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sagInto = (batch, mat) => (a, b, s, rad = .009, seg = 12) =>
  batch.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, .5).add(V(0, -s, 0)), b), seg, rad, 4), mat);

// the cargo tricycle of every market street
function trike(batch, L, r, x, z, ry) {
  const m = xf(x, 0, z, ry), add = (g, mt, lx, ly, lz, a = 0, bx = 0, cz = 0) => batch.add(g, mt, m.clone().multiply(xf(lx, ly, lz, a, bx, cz)));
  const pm = pick(r, L.paintOld);
  add(B(1.05, .06, 1.5), pm, 0, .52, .55); add(B(1.05, .3, .05), pm, 0, .68, 1.3); add(B(.05, .3, 1.5), pm, -.52, .68, .55); add(B(.05, .3, 1.5), pm, .52, .68, .55);
  [-.5, .5].forEach((sx) => add(C(.26, .08, 14), L.black, sx, .26, .75, 0, 0, Math.PI / 2)); add(C(.26, .08, 14), L.black, 0, .26, -1.0, 0, 0, Math.PI / 2);
  add(C(.025, 1.0, 6), L.black, 0, .62, -.82, 0, -.35); add(C(.02, .56, 6), L.black, 0, 1.06, -.66, 0, 0, Math.PI / 2); add(B(.28, .08, .34), L.black, 0, .86, -.2);
  add(B(.5, .3, .36), L.foam, -.2, .7, .3, .1); add(B(.5, .3, .36), L.foam, .22, .7, .8, -.2); add(B(.5, .3, .36), L.foam, -.18, 1.0, .5, .3);
}
// bins, crates, a plant in a tub, gas bottles, an A-board: what a pavement collects. `x` is the pavement's inner line, `s` its side
function clutter(batch, L, r, x, z, s) {
  const k = r();
  if (k < .2) batch.add(C(.26, .78, 10, .32), L.plastic[2], xf(x, .55, z));
  else if (k < .45) { batch.add(B(.56, .32, .4), pick(r, L.plastic), xf(x, .32, z, between(r, 0, .5))); if (r() < .6) batch.add(B(.56, .32, .4), pick(r, L.plastic), xf(x + .05, .64, z, between(r, 0, .5))); }
  else if (k < .62) { batch.add(C(.2, .34, 10, .26), L.pot, xf(x, .33, z)); plant(batch, L, r, x, .48, z, between(r, .85, 1.25), r() < .5 ? 0 : r() < .5 ? 1 : 3); }
  else if (k < .82) { batch.add(C(.16, .62, 12), L.gas, xf(x, .47, z)).add(C(.06, .1, 8), L.gas, xf(x, .83, z)); if (r() < .6) batch.add(C(.16, .62, 12), L.gas, xf(x + .05, .47, z + .36)).add(C(.06, .1, 8), L.gas, xf(x + .05, .83, z + .36)); }
  else { [-1, 1].forEach((q) => batch.add(uvCell(P(.5, .8), Math.floor(r() * 4), Math.floor(r() * 4)), L.posters, xf(x + q * .14, .56, z, s * Math.PI / 2))); batch.add(B(.3, .82, .52), L.wood, xf(x, .55, z)); }
}

// ---------- one length of street: both rows, the ground between them, cables, the kerb ----------
// Local frame: the street runs from z = 0 to z = -LEN; x = 0 is the middle of the road. Any length follows any other.
export const POLES = [-9, -27, -45];
export function chunk(L, models, seed) {
  const G = ground(L), r = rng(seed * 7919 + 13);
  const g = new THREE.Group(), batch = new Batch(), tail = new Batch();

  // the ground
  batch.add(uvMul(P(ROAD + .4, LEN), (ROAD + .4) / 6, LEN / 6), G.road, xf(0, 0, -LEN / 2, 0, -Math.PI / 2));
  batch.add(uvFlipV(P(ROAD, LEN)), G.marks, xf(0, .012, -LEN / 2, 0, -Math.PI / 2));
  for (let z = -2; z > -LEN + 2; z -= between(r, 3, 8)) {                                             // water standing by the kerbs, damp further out
    const s = r() < .5 ? -1 : 1, wet = r() < .55;
    batch.add(P(between(r, 1.2, 3.2), between(r, 1.4, 4.2)), wet ? L.wet : L.damp, xf(s * between(r, wet ? 2.2 : .4, 3.3), .016, z, between(r, 0, 3), -Math.PI / 2));
  }
  [-1, 1].forEach((s) => {
    batch.add(uvMul(B(WALK, .16, LEN), WALK / 1.5, LEN / 1.5), G.walk, xf(s * (ROAD / 2 + WALK / 2), .08, -LEN / 2));
    batch.add(B(.16, .2, LEN), G.kerb, xf(s * (ROAD / 2 + .08), .1, -LEN / 2));
    for (let z = -1; z > -LEN + 3; z -= between(r, 5, 16)) { const l = Math.min(between(r, 2, 9), z + LEN - 1); batch.add(B(.26, .012, l), G.tact, xf(s * (ROAD / 2 + .8), .168, z - l / 2)); }
  });

  // the two rows facing each other
  const left = row(L, { length: LEN, seed: seed * 2 + 301 });
  left.rotation.y = Math.PI / 2; left.position.set(-HALF, 0, 0);
  const right = row(L, { length: LEN, seed: seed * 2 + 517 });
  right.rotation.y = -Math.PI / 2; right.position.set(HALF, 0, -LEN);
  g.add(left, right);

  // poles along the left kerb, lamps over the road, the web of cables
  const sag = sagInto(batch, G.cable), sagTail = sagInto(tail, G.cable);
  const px = -(ROAD / 2 + .45);
  const span = (run, a, b) => { for (let k = 0; k < 12; k += 1) { const y = 7.9 - (k > 3 ? .7 : 0) - (k > 7 ? .9 : 0), dx = (k % 4 - 1.5) * .42 + (k > 7 ? .1 : 0); run(V(px + dx, y, a), V(px + dx, y, b), .35 + ((k * 37 + seed * 11) % 9) * .07, k % 4 === 0 ? .03 : k > 7 ? .016 : .009, 14); } };
  POLES.forEach((z, i) => {
    batch.add(C(.13, 8.6, 10, .09), L.concrete, xf(px, 4.3, z));
    batch.add(B(1.7, .08, .08), L.rust, xf(px, 7.9, z)).add(B(1.3, .08, .08), L.rust, xf(px, 7.2, z));
    if ((i + seed) % 2 === 0) { batch.add(B(.7, .9, .55), L.acDark, xf(px + .05, 6.2, z)); batch.add(B(.06, 1.2, .06), L.black, xf(px + .05, 5.4, z)); }   // a transformer box
    batch.add(C(.035, 2.4, 6), L.steel, xf(px + 1.0, 8.2, z, 0, 0, -1.2)).add(B(.55, .1, .2), L.ac, xf(px + 2.15, 8.6, z));                                // a lamp over the road
    for (let k = 0; k < 3; k += 1) if (r() < .7) batch.add(uvCell(P(.3, .3), Math.floor(r() * 4), Math.floor(r() * 4)), L.posters, xf(px + .135, between(r, 1.2, 2.1), z + between(r, -.03, .03), Math.PI / 2));
    if (i > 0) span(sag, POLES[i - 1], z);
    for (let k = 0; k < 9; k += 1) {                                                                                                                           // drops to the houses on both sides
      const side = r() < .5 ? -1 : 1, y = between(r, 5.2, 10.5), dz = between(r, -9, 9);
      sag(V(px, between(r, 6.6, 7.9), z), V(side * (HALF - .05), y, Math.max(-LEN + .5, Math.min(-.5, z + dz))), between(r, .5, 1.5));
    }
  });
  span(sagTail, POLES[2], POLES[0] - LEN);                                                                                                                     // on to the next length's first pole
  [-1, 1].forEach((s) => {                                                                                                                                     // bundles strung along the fronts
    for (let k = 0; k < 9; k += 1) {
      const yEnd = 3.9 + k * .1, thick = [.03, .012, .009, .02, .009, .009, .016, .009, .009][k];
      let z = 0, y = yEnd;
      while (z > -LEN) { const z2 = Math.max(z - between(r, 4.5, 8), -LEN), y2 = z2 <= -LEN ? yEnd : Math.min(4.9, Math.max(3.8, y + between(r, -.25, .25))); sag(V(s * (HALF - .1), y, z), V(s * (HALF - .1), y2, z2), between(r, .08, .24), thick, 8); z = z2; y = y2; }
    }
  });
  for (let k = 0; k < 6; k += 1) {                                                                                                                             // lines slung from front to front, over the street
    const za = -between(r, 3, LEN - 3), zb = Math.max(-LEN + .5, Math.min(-.5, za + between(r, -7, 7)));
    sag(V(-HALF + .05, between(r, 5.5, 11.5), za), V(HALF - .05, between(r, 5.5, 11.5), zb), between(r, .6, 1.6), r() < .3 ? .02 : .01, 14);
  }
  if (seed % 3 === 1) {                                                                                                                                        // a slogan across the street, as they hang
    batch.add(P(ROAD + 3.6, .72), L.banner, xf(0, 6.6, -31));
    [-1, 1].forEach((s) => sag(V(s * (ROAD / 2 + 1.8), 6.9, -31), V(s * (HALF - .05), 7.4, -31), .05, .008, 4));
  }

  // what stands at the kerb
  for (let z = -4; z > -LEN + 3;) {                                                                   // rows of scooters, nose to the kerb, on the right
    const n = Math.floor(between(r, 2, 6));
    for (let k = 0; k < n && z - k * .78 > -LEN + 1; k += 1) { const tint = r() < .7 ? pick(r, TINTS) : undefined, key = r() < .3 ? "ebike" : "scooter", dx = between(r, -.08, .08), ry = Math.PI / 2 + between(r, -.18, .18);
      if (z - k * .78 > -42.5 || z - k * .78 < -47.5) stand(g, models, key, ROAD / 2 - .85 + dx, z - k * .78, ry, tint); }
    z -= n * .78 + between(r, 6, 13);
  }
  for (let z = -between(r, 6, 14); z > -LEN + 4; z -= between(r, 14, 26)) stand(g, models, "scooter", -(ROAD / 2 - .55), z, between(r, -.2, .2), pick(r, TINTS));   // a few along the left
  const park = seed % 3;
  if (park === 0) stand(g, models, "van", -(ROAD / 2 - 1.05), -22, .03, 0xc9c7be);
  if (park === 1) stand(g, models, "sedan", ROAD / 2 - 1.05, -40, Math.PI + .02, 0x8e9296);
  if (park === 2) { stand(g, models, "van", -(ROAD / 2 - 1.05), -33, 0, 0xb9b5a8); trike(batch, L, r, ROAD / 2 - .75, -17, between(r, -.15, .15)); }
  if (park !== 2) trike(batch, L, r, -(ROAD / 2 - .7), -31, Math.PI + between(r, -.15, .15));
  for (let z = -2; z > -LEN + 3; z -= 3.2) if (r() < .8) {                                            // hoops along the left kerb
    const x = -(ROAD / 2 + .32);
    batch.add(C(.03, .78, 6), L.black, xf(x, .55, z - .6)).add(C(.03, .78, 6), L.black, xf(x, .55, z + .6)).add(C(.03, 1.2, 6), L.black, xf(x, .94, z, 0, Math.PI / 2));
  }
  for (let z = -3; z > -LEN + 3; z -= between(r, 4, 9)) { const s = r() < .5 ? -1 : 1; clutter(batch, L, r, s * (ROAD / 2 + between(r, 1.3, 1.85)), z, s); }

  batch.build(g);
  const out = mergeGroup(g);
  scrap(g);
  const tg = tail.build(new THREE.Group());
  tg.name = "tail";
  out.add(tg);
  return out;
}

// ---------- the crossing: the side street, and the rows that stand across it on either side of the slot ----------
// Local frame: z = 0 is where the side rows of the street end; fronts across the crossing stand on z = -CROSS.
export function crossing(L, models) {
  const G = ground(L), g = new THREE.Group(), batch = new Batch(), r = rng(9173);
  const W = 112;
  batch.add(uvMul(P(W, CROSS + .6), W / 6, (CROSS + .6) / 6), G.road, xf(0, 0, -CROSS / 2 + .3, 0, -Math.PI / 2));
  batch.add(uvMul(B(W, .16, WALK), W / 1.5, WALK / 1.5), G.walk, xf(0, .08, -CROSS + WALK / 2)).add(B(W, .2, .16), G.kerb, xf(0, .1, -CROSS + WALK + .08));
  [-1, 1].forEach((s) => {                                                                            // the near corners: a strip of pavement round the last houses
    const x0 = ROAD / 2, w = W / 2 - x0;
    batch.add(uvMul(B(w, .16, 1.1), w / 1.5, 1.1 / 1.5), G.walk, xf(s * (x0 + w / 2), .08, -.55)).add(B(w, .2, .14), G.kerb, xf(s * (x0 + w / 2), .1, -1.17));
  });
  for (let k = 0; k < 9; k += 1) batch.add(P(between(r, 1.4, 3.4), between(r, 1.2, 2.6)), r() < .5 ? L.wet : L.damp, xf(between(r, -16, 16), .016, between(r, -5, -1.6), between(r, 0, 3), -Math.PI / 2));
  const wl = row(L, { length: 46, seed: 733 }); wl.position.set(-SLOT / 2 - 46, 0, -CROSS);
  const wr = row(L, { length: 46, seed: 911 }); wr.position.set(SLOT / 2, 0, -CROSS);
  g.add(wl, wr);
  const sag = sagInto(batch, G.cable);
  [-1, 1].forEach((s) => {                                                                            // cables along the far fronts, a pole on each side
    for (let k = 0; k < 5; k += 1) { let x = s * (SLOT / 2 + .2), y = 4.0 + k * .12; while (Math.abs(x) < 40) { const x2 = x + s * between(r, 4.5, 8), y2 = Math.min(4.9, Math.max(3.8, y + between(r, -.2, .2))); sag(V(x, y, -CROSS + .1), V(x2, y2, -CROSS + .1), between(r, .08, .22), k === 0 ? .022 : .009, 8); x = x2; y = y2; } }
    const px = s * 13.5, pz = -CROSS + WALK - .3;
    batch.add(C(.13, 8.6, 10, .09), L.concrete, xf(px, 4.3, pz)).add(B(.08, .08, 1.6), L.rust, xf(px, 7.9, pz));
    for (let k = 0; k < 4; k += 1) sag(V(px, 7.9, pz + (k - 1.5) * .4), V(px + s * 26, 7.9, pz + (k - 1.5) * .4), between(r, .5, .9), .009, 14);
    for (let k = 0; k < 4; k += 1) sag(V(px, between(r, 6.8, 7.9), pz), V(px + between(r, -6, 6), between(r, 5.2, 9.5), -CROSS + .05), between(r, .4, 1.0));
  });
  stand(g, models, "van", -11.5, -4.0, Math.PI / 2 + .04, 0xc9c7be);                                  // a van down the side street
  for (let k = 0; k < 4; k += 1) stand(g, models, r() < .4 ? "ebike" : "scooter", 9.2 + k * .8, -CROSS + WALK + .95, between(r, -.15, .15), pick(r, TINTS));
  stand(g, models, "scooter", -7.4, -CROSS + WALK + .9, Math.PI + .2, pick(r, TINTS));
  for (let x = -24; x < 24; x += between(r, 4, 8)) if (Math.abs(x) > SLOT / 2 + 1) clutter(batch, L, r, x, -CROSS + between(r, .5, 1.0), 1);
  batch.build(g);
  const out = mergeGroup(g);
  scrap(g);
  return out;
}

// ---------- the shops the orders come from ----------
// What each of the microworld's twelve merchants looks like: the trade on the board, the kind of kitchen at the door.
export const SHOPS = {
  lantern: { name: "灯火便当", sub: "便当 · 快餐", sign: 0, wall: 0, band: 0, storeys: 4, kind: "counter", room: 1 },
  oldstreet: { name: "老街炒饭", sub: "炒饭 · 炒面 · 炒粉", sign: 3, wall: 3, band: null, storeys: 3, kind: "wok", room: 1 },
  harbor: { name: "河港砂锅", sub: "砂锅粥 · 砂锅粉", sign: 1, wall: 6, band: 2, storeys: 5, kind: "steam", room: 5 },
  mint: { name: "青禾轻食", sub: "沙拉 · 三明治", sign: 5, wall: 2, band: null, storeys: 4, kind: "counter", room: 4 },
  osmanthus: { name: "桂香米粉", sub: "米粉 · 卤味", sign: 4, wall: 1, band: 1, storeys: 4, kind: "steam", room: 1 },
  westbridge: { name: "西桥烧腊", sub: "烧鹅 · 叉烧 · 白切鸡", sign: 0, wall: 0, band: 0, storeys: 4, kind: "roast", room: 1 },
  cloudlane: { name: "云巷面馆", sub: "牛肉面 · 拌面", sign: 2, wall: 4, band: 3, storeys: 5, kind: "steam", room: 5 },
  kapok: { name: "木棉小厨", sub: "家常小炒", sign: 1, wall: 5, band: null, storeys: 3, kind: "wok", room: 1 },
  northgate: { name: "北门盖饭", sub: "盖饭 · 快餐", sign: 2, wall: 6, band: 0, storeys: 4, kind: "counter", room: 5 },
  riverbend: { name: "河湾蒸菜", sub: "蒸菜 · 米饭", sign: 4, wall: 2, band: 1, storeys: 5, kind: "steam", room: 1 },
  southwind: { name: "南风馄饨", sub: "馄饨 · 煎饺", sign: 5, wall: 3, band: 2, storeys: 3, kind: "steam", room: 4 },
  sanli: { name: "三里饭堂", sub: "自选快餐", sign: 3, wall: 1, band: 3, storeys: 4, kind: "counter", room: 5 },
};
const NEIGHBOURS = [["福兴日杂", "烟酒 饮料"], ["利群烟酒", "名烟 名酒"], ["小林手机", "贴膜 充值"], ["国栋开锁", "配钥匙"], ["三姐水果", "时令鲜果"], ["丽华干洗", "洗衣 熨烫"]];
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

// Local frame as the kit's buildings: front on z = 0 facing +z, centred on x = 0, SLOT wide.
export function shopHouse(L, models, id, label) {
  const known = SHOPS[id], h = hash(id || label), r = rng(h);
  const spec = known || { name: label || "小吃店", sub: "", sign: h % 6, wall: h % 7, band: h % 5 === 4 ? null : h % 4, storeys: 3 + h % 3, kind: ["counter", "steam", "wok"][h % 3], room: 1 };
  const name = label || spec.name, nb = NEIGHBOURS[h % NEIGHBOURS.length], side = h % 2;         // the neighbour's bay: left or right
  const shop = { name, sub: name === spec.name ? spec.sub : "", style: spec.sign, span: 2, front: ["open", "open"], age: .3, kind: spec.kind, room: spec.room };
  const next = { name: nb[0], sub: nb[1], style: (spec.sign + 2 + h % 3) % 6, span: 1, front: [h % 3 === 0 ? "door" : "shutter"], age: .8, small: true };
  const g = new THREE.Group();
  const house = building(L, { w: SLOT, storeys: spec.storeys, style: spec.wall, band: spec.band, seed: 4000 + h % 997, grime: 1.15, signH: 1.5, groundH: 4.3,
    vsign: { text: [...name].slice(-2).join("") + (name.length > 3 ? "" : "店"), style: spec.sign }, shops: side ? [next, shop] : [shop, next] });
  g.add(house);
  const x0 = side ? SLOT / 6 : -SLOT / 6;                                                         // the middle of the shop's two bays
  stand(g, models, "ebike", x0 - 2.2, 2.25, Math.PI + .5);                                        // riders waiting on their orders
  stand(g, models, "scooter", x0 - .9, 2.0, Math.PI - .3, 0x8a8a86);
  if (h % 2) stand(g, models, "ebike", x0 + 2.4, 2.2, Math.PI + .15);
  const out = mergeGroup(g);
  scrap(g);
  return out;
}

// ---------- the gates the orders go to ----------
// An old residential compound seen through its gate: pillars and a board with its name, an iron leaf standing open,
// the porter's box, the shelf where riders leave meals, a lane of flats and washing behind.
export const GATES = ["花园里", "滨河站", "云栖公寓", "春晓社区", "青石里", "望江台"];
export function gateHouse(L, models, name) {
  const h = hash(name), r = rng(h), G = ground(L);
  const g = new THREE.Group(), batch = new Batch();
  const tile = L.wallPlain[[0, 6, 1, 2][h % 4]], paint = L.wallPlain[3 + h % 3];
  const half = 2.75, ph = 3.5;                                                                     // half the opening; pillar height
  [-1, 1].forEach((s) => {
    batch.add(uvMul(B(.72, ph, .72), .72 / 2, ph / 2), tile, xf(s * (half + .36), ph / 2, -.3)).add(B(.84, .14, .84), L.concreteDark, xf(s * (half + .36), ph + .07, -.3));
    batch.add(B(.76, .3, .76), L.concreteDark, xf(s * (half + .36), .15, -.3));
    const ww = SLOT / 2 - half - .72;                                                              // the compound wall out to the neighbours
    batch.add(uvMul(B(ww, 2.5, .26), ww / 3.2, 2.5 / 3.2), paint, xf(s * (half + .72 + ww / 2), 1.25, -.3)).add(B(ww + .04, .1, .34), L.concreteDark, xf(s * (half + .72 + ww / 2), 2.55, -.3));
    batch.add(P(ww, .5), L.cages[2], xf(s * (half + .72 + ww / 2), 2.85, -.3));                    // rusted spikes along the top
    batch.add(B(ww, .34, .3), L.concreteDark, xf(s * (half + .72 + ww / 2), .17, -.3));
    for (let k = 0; k < 3; k += 1) if (r() < .75) batch.add(uvCell(P(.34, .34), Math.floor(r() * 4), Math.floor(r() * 4)), L.posters, xf(s * (half + .9 + r() * (ww - .5)), between(r, 1.1, 1.9), -.165, 0, 0, between(r, -.06, .06)));
  });
  // the board over the gate
  const bw = half * 2 + 1.5, bh = 1.25, px = Math.max(256, Math.min(1024, Math.round(bw * 200 / 16) * 16));
  const sg = L.sign({ text: name, sub: "", style: [1, 4, 0, 5, 2, 3][h % 6], seed: 6000 + h % 997, w: px, h: Math.round(px * bh / bw), age: .55 });
  batch.add(B(bw + .2, .22, .5), L.concreteDark, xf(0, ph + .25, -.3)).add(uvRect(B(bw, bh, .14), sg.rect), sg.mat, xf(0, ph + .99, -.12));
  [-1, 1].forEach((s) => batch.add(B(.08, bh + .2, .08), L.rust, xf(s * (bw / 2 - .3), ph + .9, -.3)));
  // one leaf shut, one standing open; the bar raised
  const leaf = P(half - .05, 2.3), open = h % 2 ? -1 : 1;
  batch.add(leaf, L.cages[1], xf(-open * (half / 2), 1.22, -.3)).add(B(half - .05, .06, .05), L.black, xf(-open * (half / 2), 2.38, -.3)).add(B(half - .05, .06, .05), L.black, xf(-open * (half / 2), .1, -.3));
  batch.add(leaf, L.cages[1], xf(open * (half - .1), 1.22, -.3 - (half - .05) / 2, Math.PI / 2 * open));
  const th = 1.05;                                                                                 // the bar's angle, up from level
  batch.add(B(.2, 1.05, .2), L.acDark, xf(open * (half - .5), .52, .35));
  batch.add(uvMul(B(3.3, .1, .08), 1.6, 1), L.cloths[1], xf(open * (half - .5) - open * Math.cos(th) * 1.65, 1.05 + Math.sin(th) * 1.65, .35, 0, 0, open > 0 ? Math.PI - th : th));
  // the porter's box, and the shelf where meals are left
  const bx = -open * (half - 1.25), bz = -2.2;
  batch.add(uvMul(B(1.9, 2.5, 1.9), 1, 1.3), paint, xf(bx, 1.25, bz)).add(uvMul(B(2.3, .06, 2.3), 2, 2), L.sheets[h % 4], xf(bx, 2.56, bz, 0, .05));
  batch.add(uvCell(P(1.1, .9), h % 4, (h >> 2) % 4), L.win, xf(bx, 1.55, bz + .96)).add(B(1.24, .06, .1), L.frame, xf(bx, 1.07, bz + .98));
  batch.add(uvCell(P(.8, 1.9), (h >> 3) % 2, 1, 2, 2), L.doors, xf(bx + open * .96, 1.0, bz, open * Math.PI / 2));
  const sx = open * (half - .75), sz = -1.5;
  [0.35, .95, 1.55].forEach((y) => batch.add(B(1.2, .03, .42), L.steel, xf(sx, y, sz)));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => batch.add(B(.03, 1.75, .03), L.steel, xf(sx + a * .59, .875, sz + b * .2)));
  for (let k = 0; k < 7; k += 1) batch.add(B(between(r, .2, .3), between(r, .14, .24), .24), r() < .5 ? L.foam : pick(r, L.plastic), xf(sx + between(r, -.42, .42), [0.47, 1.07, 1.67][k % 3], sz));
  // the lane inside: its ground, flats on both sides and across the end, washing between them
  batch.add(P(SLOT, 50), G.yard, xf(0, .02, -25.3, 0, -Math.PI / 2));
  const flats = (w, seed, storeys) => building(L, { w, storeys, style: [1, 3, 4, 5, 6][seed % 5], band: seed % 3 ? null : seed % 4, seed, grime: 1.5, signH: .5, groundH: 3.1,
    shops: [{ name: "", span: 9, front: ["wall", "door", "wall"] }] });
  const far = flats(SLOT + 6, 7100 + h % 89, 6); far.position.set(0, 0, -48.2);
  g.add(far);
  [-1, 1].forEach((s) => {
    for (let k = 0; k < 3; k += 1) {
      const f = flats(15.5, 7200 + (h % 89) * 3 + k * 7 + (s > 0 ? 1 : 0), 5 + (h + k) % 2);
      f.rotation.y = -s * Math.PI / 2; f.position.set(s * (SLOT / 2 - .02), 0, -.8 - 15.5 / 2 - k * 15.6);
      g.add(f);
    }
  });
  const sag = sagInto(batch, G.cable);
  for (let k = 0; k < 4; k += 1) {                                                                 // washing lines across the lane
    const z = -6 - k * 8.5 - r() * 3, y = 5.2 + r() * 5;
    sag(V(-SLOT / 2 + .9, y, z), V(SLOT / 2 - .9, y + between(r, -.4, .4), z), .25, .008, 8);
    for (let q = 0; q < 7; q += 1) if (r() < .7) { const cw = between(r, .5, .8), chh = between(r, .6, 1.1); batch.add(uvCell(P(cw, chh), Math.floor(r() * 4), Math.floor(r() * 2), 4, 2), L.laundry, xf(-SLOT / 2 + 1.8 + q * (SLOT - 3.6) / 6, y - chh / 2 - .18, z, between(r, -.2, .2))); }
  }
  for (let k = 0; k < 5; k += 1) stand(g, models, r() < .5 ? "ebike" : "scooter", (r() < .5 ? -1 : 1) * (SLOT / 2 - 1.6), -8 - k * 3.4 - r() * 2, (r() < .5 ? 0 : Math.PI) + between(r, -.3, .3), pick(r, TINTS));
  if (models.tree) [[-2.6, -16, 6.4], [2.9, -27, 7.2], [-2.2, -36, 6.0]].forEach(([x, z, s], k) => { if ((h >> k) % 3 !== 0) stand(g, models, "tree", x, z, r() * 6, undefined, s); });
  batch.build(g);
  const out = mergeGroup(g);
  scrap(g);
  return out;
}
