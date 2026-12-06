// The old street, built from parts (2026-12-05). After the author's photographs of old Xiamen streets: a narrow carriageway
// between unbroken rows of four- to six-storey shop-houses; tiled and plastered fronts with the years on them; window cages,
// enclosed balconies, air conditioners and their pipes; roller shutters and open shopfronts under painted and inkjet signs;
// poles and a web of cables overhead; scooters at the kerb; the new city pale beyond the roofs.
// One building is one group whose front stands on z = 0 and faces +z; every part is merged by material, so a building costs
// a handful of draw calls. Seeded: the same street every time.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "./tex.js";

const { rng, pick, between } = T;

// ---------- small tools ----------
export function xf(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = [1, 1, 1]) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(...s));
}
export class Batch {
  constructor() { this.items = new Map(); }
  add(geom, mat, matrix) {
    const g = geom.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
    if (!this.items.has(mat)) this.items.set(mat, []);
    this.items.get(mat).push(g);
    return this;
  }
  build(group) {
    for (const [mat, list] of this.items) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
      mesh.castShadow = !mat.transparent && mat.userData.cast !== false;
      mesh.receiveShadow = mat.userData.receive !== false;
      group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    this.items.clear();
    return group;
  }
}
export const P = (w, h) => new THREE.PlaneGeometry(w, h);
export const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const C = (r, h, seg = 10, r2 = r) => new THREE.CylinderGeometry(r2, r, h, seg);
export function uvMul(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
export function uvCell(g, i, j, n = 4, ny = n) { const uv = g.attributes.uv; for (let k = 0; k < uv.count; k += 1) uv.setXY(k, (i + uv.getX(k)) / n, 1 - (j + 1 - uv.getY(k)) / ny); return g; }

// a sign's place on its atlas page (baked build); look-dev signs have a sheet each and no rect
export function uvRect(g, rect) { if (!rect) return g; const uv = g.attributes.uv; for (let k = 0; k < uv.count; k += 1) uv.setXY(k, rect[0] + uv.getX(k) * (rect[2] - rect[0]), rect[1] + uv.getY(k) * (rect[3] - rect[1])); return g; }
const signPx = (metres) => Math.max(256, Math.min(1024, Math.round(metres * 200 / 16) * 16));

// ---------- the materials every building draws on ----------
export function makeLibrary(seed = 7) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const L = { seed };
  L.walls = [
    { ...T.tiles({ cols: 20, rows: 20, base: [210, 206, 192], seed: seed + 1 }), S: 2, rough: .48, name: "white square tile" },
    { ...T.tiles({ cols: 8, rows: 32, base: [202, 188, 156], bond: .5, seed: seed + 2, vary: .07 }), S: 2, rough: .62, name: "cream strip tile" },
    { ...T.tiles({ cols: 40, rows: 40, base: [170, 190, 178], seed: seed + 3, vary: .1 }), S: 2, rough: .5, name: "green mosaic" },
    { ...T.plaster({ base: [194, 184, 160], seed: seed + 4 }), S: 3.2, rough: .93, name: "cream paint" },
    { ...T.plaster({ base: [162, 160, 152], seed: seed + 5 }), S: 3.2, rough: .93, name: "grey paint" },
    { ...T.plaster({ base: [190, 154, 140], seed: seed + 6 }), S: 3.2, rough: .93, name: "pink paint" },
    { ...T.tiles({ cols: 12, rows: 12, base: [196, 176, 150], seed: seed + 8, vary: .06, jointPx: 3 }), S: 1.8, rough: .55, name: "tan square tile" },
  ];
  L.wallPlain = L.walls.map((wl) => std({ map: wl.map, normalMap: wl.normalMap, roughness: wl.rough, color: 0xdcdad2 }));   // the same skin for balconies
  const stone = T.washedStone({ seed: seed + 7 });
  L.stone = std({ map: stone.map, normalMap: stone.normalMap, roughness: .96 });
  L.concrete = std({ color: 0x8b8880, roughness: .95 });
  L.concreteDark = std({ color: 0x5d5b55, roughness: .95 });
  L.bands = [0x7a3b36, 0x3f6b5e, 0x9a7436, 0x4a5a78].map((c) => std({ color: c, roughness: .7 }));
  L.win = std({ map: T.windowSheet({ seed: seed + 10 }).map, roughness: .2, metalness: .1, envMapIntensity: 1.2 });
  L.frame = std({ color: 0xb4b8b6, roughness: .45, metalness: .7 });
  L.frameGreen = std({ color: 0x3e6054, roughness: .7 });
  L.cages = [["#d2d5d2", 0], ["#2f4a3f", 1], ["#6b4a36", 0], ["#c9ccc8", 1]].map(([color, kind]) => {
    const m = std({ map: T.cage({ color, kind }).map, transparent: true, alphaTest: .25, side: THREE.DoubleSide, roughness: .5, metalness: .5 });
    m.userData.cast = false;
    return m;
  });
  L.shutters = [[150, 154, 152], [120, 138, 146], [96, 122, 104], [176, 168, 146], [140, 60, 52]].map((base, k) => {
    const s = T.shutter({ base, seed: seed + 20 + k });
    return std({ map: s.map, normalMap: s.normalMap, roughness: .55, metalness: .45 });
  });
  L.sheets = [[58, 104, 128], [70, 112, 92], [128, 84, 60], [150, 152, 150]].map((base, k) => {
    const s = T.corrugated({ base, seed: seed + 30 + k });
    return std({ map: s.map, normalMap: s.normalMap, roughness: .6, metalness: .35, side: THREE.DoubleSide });
  });
  L.cloths = [[[44, 92, 150], [226, 224, 214], 8], [[150, 48, 44], [228, 224, 212], 8], [[52, 104, 82], [52, 104, 82], 1], [[118, 88, 56], [118, 88, 56], 1]].map(([a, b, n], k) =>
    std({ map: T.cloth({ a, b, stripes: n, seed: seed + 40 + k }).map, roughness: .9, side: THREE.DoubleSide }));
  L.pvc = std({ color: 0xcfcdc2, roughness: .55 });
  L.rust = std({ color: 0x6a4a36, roughness: .85, metalness: .3 });
  L.black = std({ color: 0x151617, roughness: .7 });
  L.ac = std({ color: 0xd4d2c8, roughness: .5, metalness: .1 });
  L.acDark = std({ color: 0x44474a, roughness: .6 });
  L.steel = std({ color: 0xaeb2b4, roughness: .35, metalness: .85 });
  L.leaf = std({ color: 0x3c5a3a, roughness: .9 });
  L.foliage = std({ map: T.foliage({ seed: seed + 22 }).map, alphaTest: .5, side: THREE.DoubleSide, roughness: .9 });
  L.foliage.userData.cast = false;
  L.pot = std({ color: 0x8a5a44, roughness: .9 });
  L.laundry = std({ map: T.laundrySheet({ seed: seed + 15 }).map, alphaTest: .5, roughness: .95, side: THREE.DoubleSide });
  L.laundry.userData.cast = false;
  L.posters = std({ map: T.posters({ seed: seed + 18 }).map, roughness: .9 });
  L.posters.userData.cast = false;
  L.banner = std({ map: T.banner({ seed: seed + 16 }).map, roughness: .85, side: THREE.DoubleSide });
  const pm = T.patchMask({ seed: seed + 17 });
  // standing water is drawn as what it does to the asphalt, darker: a mirror of the sky with no street in it reads as spilt paint
  L.wet = std({ color: 0x08090a, roughness: .62, metalness: 0, transparent: true, alphaMap: pm, opacity: .66, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, envMapIntensity: 0 });
  L.wet.userData.cast = false;
  L.damp = std({ color: 0x16181a, roughness: .5, transparent: true, alphaMap: pm, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  L.damp.userData.cast = false;
  L.interiors = [0, 1, 2, 3, 0, 1].map((kind, k) => { const m = new THREE.MeshBasicMaterial({ map: T.interior({ seed: seed + 50 + k, kind }) }); m.userData.cast = false; return m; });
  L.interiorSides = L.interiors.map((m) => { const d = new THREE.MeshBasicMaterial({ map: m.map, color: 0x8a8a8a }); d.userData.cast = false; return d; });
  const basic = (c) => { const m = new THREE.MeshBasicMaterial({ color: c }); m.userData.cast = false; return m; };
  L.dark = basic(0x0e0d0b);
  L.roomSide = basic(0x3a3226); L.roomTop = basic(0x4a4234); L.roomFloor = basic(0x4c4638); L.tube = basic(0xf3ecd2);
  L.doors = std({ map: T.doorSheet({ seed: seed + 19 }).map, roughness: .5, metalness: .1 });
  L.plastic = [0x6e3430, 0x30506e, 0x3a5a48, 0x8a7440, 0x5a5a5c].map((c) => std({ color: c, roughness: .8 }));
  L.paintOld = [0x4a6a7a, 0x5a7a62, 0x7a5a4a].map((c) => std({ color: c, roughness: .75, metalness: .25 }));
  L.gas = std({ color: 0x6f7f86, roughness: .5, metalness: .5 });
  L.foam = std({ color: 0xa9a79e, roughness: .9 });
  L.wood = std({ color: 0x7a6248, roughness: .85 });
  L.bamboo = std({ color: 0xb49a6a, roughness: .8 }); L.bambooLid = std({ color: 0x9c7f52, roughness: .8 });
  L.meat = [0x7a2e18, 0x9a4a20, 0x8a3a1c].map((c) => std({ color: c, roughness: .32 }));
  L.glass = std({ color: 0xdfe8e6, roughness: .04, metalness: 0, transparent: true, opacity: .16 }); L.glass.userData.cast = false;
  L.lamp = basic(0xffc87e);
  L.fronts = new Map();
  L.front = (style, grimeMap) => {                                            // a wall's skin with the years multiplied over it (second uv set)
    const key = style + ":" + grimeMap.uuid;
    if (!L.fronts.has(key)) {
      const wl = L.walls[style];
      grimeMap.channel = 1;
      const m = std({ map: wl.map, normalMap: wl.normalMap, roughness: wl.rough, aoMap: grimeMap });
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n#ifdef USE_AOMAP\n  diffuseColor.rgb *= texture2D( aoMap, vAoMapUv ).rgb;\n#endif");
      };
      m.userData.cast = false;
      L.fronts.set(key, m);
    }
    return L.fronts.get(key);
  };
  L.signCache = new Map(); L.signMats = new Map();
  L.sign = (o) => {                                                           // -> { mat, rect }: one material per sheet or atlas page
    const key = JSON.stringify(o);
    if (!L.signCache.has(key)) {
      const sg = T.sign(o);
      if (!L.signMats.has(sg.map)) L.signMats.set(sg.map, std({ map: sg.map, roughness: .55, metalness: .05 }));
      L.signCache.set(key, { mat: L.signMats.get(sg.map), rect: sg.rect || null });
    }
    return L.signCache.get(key);
  };
  return L;
}

// a pot plant: three crossed sheets of leaves standing on (x, y, z); kind 0 bush, 1 blades, 2 vine, 3 bougainvillea
export function plant(batch, L, r, x, y, z, s, kind = Math.floor(r() * 4)) {
  const a0 = r() * 3;
  for (let k = 0; k < 3; k += 1) batch.add(uvCell(P(s, s), kind % 2, Math.floor(kind / 2), 2, 2), L.foliage, xf(x, kind === 2 ? y - s * .22 : y + s * .46, z, a0 + k * Math.PI / 3));
}

// ---------- one shop-house ----------
// o: { w, storeys, style, band, seed, shops: [{ name, sub, style }], vsign: { text, style } | null, groundH, floorH, depth }
export function building(L, o) {
  const r = rng(o.seed);
  const w = o.w, groundH = o.groundH || 3.5, floorH = o.floorH || 3.0, depth = o.depth || 9;
  const top = groundH + o.storeys * floorH, H = top + .9;                 // .9 m of parapet
  const signH = o.signH || .95, gTop = groundH - signH;
  const cloth = (wd, ht, m) => batch.add(uvCell(P(wd, ht), Math.floor(r() * 4), Math.floor(r() * 2), 4, 2), L.laundry, m);
  const plain = L.wallPlain[o.style % L.wallPlain.length];
  const stool = (x, z, mat) => {                                            // the plastic stool of every pavement meal
    batch.add(B(.3, .03, .3), mat, xf(x, .45, z));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => batch.add(B(.035, .45, .035), mat, xf(x + sx * .13, .225, z + sz * .13, 0, sz * .09, -sx * .09)));
  };
  const table = (x, z) => { batch.add(B(.9, .04, .6), L.wood, xf(x, .74, z)); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => batch.add(B(.04, .74, .04), L.steel, xf(x + sx * .4, .37, z + sz * .25))); };
  const wall = L.walls[o.style % L.walls.length];
  const group = new THREE.Group();
  const batch = new Batch();
  const bays = Math.max(1, Math.round(w / 3.3)), bw = w / bays;
  const band = o.band === null || o.band === undefined ? null : L.bands[o.band % L.bands.length];
  const cageMat = pick(r, L.cages), dominant = pick(r, ["win", "win", "win", "balcony", "open"]);
  const sills = [];

  // upper floors
  for (let f = 0; f < o.storeys; f += 1) {
    const y0 = groundH + f * floorH;
    for (let b = 0; b < bays; b += 1) {
      const cx = -w / 2 + bw * (b + .5);
      const kind = r() < .72 ? dominant : pick(r, ["win", "balcony", "open", "win"]);
      const cell = [Math.floor(r() * 4), Math.floor(r() * 4)];
      if (kind === "win") {
        const ww = Math.min(bw - .9, between(r, 1.3, 1.9)), wh = between(r, 1.25, 1.5), wy = y0 + 1.0 + wh / 2;
        batch.add(uvCell(P(ww, wh), ...cell), L.win, xf(cx, wy, .012));
        const fm = cell[0] === 3 ? L.frameGreen : L.frame;
        batch.add(B(ww + .1, .05, .09), fm, xf(cx, wy + wh / 2 + .02, .045)).add(B(.05, wh, .09), fm, xf(cx - ww / 2 - .02, wy, .045)).add(B(.05, wh, .09), fm, xf(cx + ww / 2 + .02, wy, .045));
        batch.add(B(ww + .28, .07, .2), L.concrete, xf(cx, wy - wh / 2 - .035, .1));                    // the sill
        sills.push([(cx - ww / 2 + w / 2) / w, (cx + ww / 2 + w / 2) / w, 1 - (wy - wh / 2) / H]);
        if (r() < .68) {                                                                                  // a cage, and what lives in it
          sills[sills.length - 1][3] = 1;
          const cw = ww + .3, chh = wh + .32, cd = between(r, .42, .6), cy = wy - .02;
          batch.add(P(cw, chh), cageMat, xf(cx, cy, cd)).add(P(cd, chh), cageMat, xf(cx - cw / 2, cy, cd / 2, Math.PI / 2)).add(P(cd, chh), cageMat, xf(cx + cw / 2, cy, cd / 2, Math.PI / 2));
          batch.add(B(cw, .03, cd), L.rust, xf(cx, cy - chh / 2, cd / 2));
          if (r() < .55) batch.add(uvMul(B(cw + .1, .03, cd + .12), 1, 1), pick(r, L.sheets), xf(cx, cy + chh / 2 + .05, cd / 2 + .03, 0, .12));
          const n = Math.floor(r() * 4);
          for (let k = 0; k < n; k += 1) {
            const px = cx + between(r, -cw / 2 + .2, cw / 2 - .2);
            if (r() < .6) { batch.add(C(.09, .16, 8, .12), L.pot, xf(px, cy - chh / 2 + .1, cd * .6)); plant(batch, L, r, px, cy - chh / 2 + .16, cd * .6, between(r, .46, .7)); }
            else cloth(between(r, .42, .6), between(r, .5, .8), xf(px, cy + between(r, -.05, .2), cd * .75, between(r, -.3, .3)));
          }
        } else if (r() < .6) {                                                                            // no cage: a pole out of the window, the washing along it
          const pl = between(r, 1.2, 1.75), py = wy + wh / 2 - .28, pxx = cx + between(r, -ww / 2 + .2, ww / 2 - .2);
          batch.add(C(.012, pl, 5), L.steel, xf(pxx, py, pl / 2, 0, Math.PI / 2));
          for (let k = 0; k < 4; k += 1) if (r() < .78) { const ch = between(r, .5, .85); cloth(between(r, .4, .6), ch, xf(pxx, py - ch / 2 - .02, .32 + k * (pl - .42) / 3, Math.PI / 2 + between(r, -.25, .25))); }
        }
        if (r() < .4) airCon(batch, L, cx + (r() < .5 ? -1 : 1) * (ww / 2 + .55), wy - wh / 2 - .15, r, sills, w, H);
      } else if (kind === "balcony") {                                                                    // a balcony closed in with aluminium windows
        const bwid = bw - .35, bd = between(r, .7, 1.0), ph = 1.05, gh = floorH - ph - .5;
        batch.add(uvMul(B(bwid, ph, bd), bwid / wall.S, ph / wall.S), plain, xf(cx, y0 + ph / 2 + .1, bd / 2));
        batch.add(B(.05, gh, .05), L.frame, xf(cx, y0 + ph + .1 + gh / 2, bd + .02)).add(B(bwid, .05, .05), L.frame, xf(cx, y0 + ph + .1 + gh * .72, bd + .02));        // the mullions
        for (let q = 0; q < 4; q += 1) batch.add(uvCell(P(bwid / 4, gh), Math.floor(r() * 4), cell[1]), L.win, xf(cx - bwid * .375 + q * bwid / 4, y0 + ph + .1 + gh / 2, bd + .005));
        [-.25, .25].forEach((q) => batch.add(B(.04, gh, .05), L.frame, xf(cx + q * bwid, y0 + ph + .1 + gh / 2, bd + .02)));
        if (r() < .3) { batch.add(P(bwid + .1, gh + .2), cageMat, xf(cx, y0 + ph + .1 + gh / 2, bd + .22)); sills.push([(cx - bwid / 2 + w / 2) / w, (cx + bwid / 2 + w / 2) / w, 1 - (y0 + .05) / H, 1]); }
        if (r() < .3) batch.add(uvMul(B(bwid + .2, .03, .7), 2, 1), pick(r, L.sheets), xf(cx, y0 + ph + gh + .3, bd + .2, 0, .22));
        else if (r() < .5) {
          const pl = between(r, 1.0, 1.5), py = y0 + ph + gh * .82, lz = bd + pl * .82;
          [-.34, .34].forEach((q) => batch.add(C(.012, pl, 5), L.steel, xf(cx + q * bwid, py, bd + pl / 2, 0, Math.PI / 2)));
          batch.add(C(.008, bwid * .68, 4), L.steel, xf(cx, py, lz, 0, 0, Math.PI / 2));
          for (let k = 0; k < 5; k += 1) if (r() < .72) { const ch = between(r, .5, .9); cloth(between(r, .42, .62), ch, xf(cx - bwid * .3 + k * bwid * .15, py - ch / 2 - .02, lz, between(r, -.2, .2))); }
        }
        if (r() < .5) for (let q = 0; q < 2; q += 1) { const px = cx + between(r, -bwid / 2 + .2, bwid / 2 - .2); batch.add(C(.08, .14, 8, .1), L.pot, xf(px, y0 + ph + .19, bd - .12)); plant(batch, L, r, px, y0 + ph + .24, bd - .12, between(r, .4, .6)); }
        batch.add(P(bd, gh), L.win, xf(cx - bwid / 2 - .005, y0 + ph + .1 + gh / 2, bd / 2, -Math.PI / 2)).add(P(bd, gh), L.win, xf(cx + bwid / 2 + .005, y0 + ph + .1 + gh / 2, bd / 2, Math.PI / 2));
        batch.add(B(bwid + .08, .1, bd + .08), L.concrete, xf(cx, y0 + ph + gh + .15, bd / 2)).add(B(bwid + .06, .1, bd + .06), L.concreteDark, xf(cx, y0 + .05, bd / 2));
        sills.push([(cx - bwid / 2 + w / 2) / w, (cx + bwid / 2 + w / 2) / w, 1 - (y0) / H]);
        if (r() < .35) airCon(batch, L, cx + between(r, -.6, .6), y0 - .05, r, sills, w, H, bd);
      } else {                                                                                            // an open balcony: slab, rail, a door, the washing
        const bwid = bw - .4, bd = between(r, .8, 1.1);
        batch.add(B(bwid, .12, bd), L.concreteDark, xf(cx, y0 + .06, bd / 2));
        batch.add(P(bwid, 1.0), cageMat, xf(cx, y0 + .6, bd)).add(P(bd, 1.0), cageMat, xf(cx - bwid / 2, y0 + .6, bd / 2, Math.PI / 2)).add(P(bd, 1.0), cageMat, xf(cx + bwid / 2, y0 + .6, bd / 2, Math.PI / 2));
        batch.add(uvCell(P(.9, 2.05), ...cell), L.win, xf(cx - bwid / 4, y0 + 1.15, .012)).add(uvCell(P(1.1, 1.3), (cell[0] + 2) % 4, cell[1]), L.win, xf(cx + bwid / 4, y0 + 1.65, .012));
        batch.add(C(.012, bwid, 5), L.steel, xf(cx, y0 + 2.25, bd * .7, 0, 0, Math.PI / 2));
        for (let k = 0; k < 5; k += 1) if (r() < .7) { const ch = between(r, .55, .9); cloth(between(r, .42, .62), ch, xf(cx - bwid / 2 + .3 + k * (bwid - .6) / 4, y0 + 2.25 - ch / 2, bd * .7, between(r, -.25, .25))); }
        sills.push([(cx - bwid / 2 + w / 2) / w, (cx + bwid / 2 + w / 2) / w, 1 - y0 / H]);
      }
    }
    if (band) batch.add(B(w, .26, .07), band, xf(0, y0 - .02, .035));                                     // the coloured course at each floor
  }
  batch.add(B(w + .12, .16, .5), L.concreteDark, xf(0, H + .02, -.16));                                   // coping
  if (band) batch.add(B(w, .3, .07), band, xf(0, top + .15, .035));

  // the ground floor: piers, then what stands between them
  const pier = .34;
  // a covered walk behind the piers, as the old streets of Xiamen have it (骑楼): the shops stand back under the upper floors
  const arc = o.arcade ? 2.3 : 0;
  const gb = arc ? { add(g, mt, m) { batch.add(g, mt, m ? xf(0, 0, -arc).multiply(m) : xf(0, 0, -arc)); return gb; } } : batch;
  for (let b = 0; b <= bays; b += 1) {
    const px = -w / 2 + b * bw + (b === 0 ? pier / 2 : b === bays ? -pier / 2 : 0);
    batch.add(uvMul(B(pier, gTop, .3), pier / 1.2, gTop / 1.2), L.stone, xf(px, gTop / 2, -.14));
    batch.add(B(pier + .03, .42, .33), L.concreteDark, xf(px, .21, -.14));                                  // the foot, dark with damp
    if (r() < .4) {                                                                                           // a meter box and the conduit that feeds it
      const my = between(r, 1.9, 2.5);
      batch.add(B(.26, .36, .1), L.acDark, xf(px, my, .06)).add(C(.014, gTop - my, 5), L.black, xf(px + .08, my + (gTop - my) / 2, .04)).add(C(.014, gTop - my, 5), L.pvc, xf(px - .07, my + (gTop - my) / 2, .04));
    }
  }
  let b = 0;
  (o.shops || []).forEach((shop, si) => {
    const span = Math.min(shop.span || 1, bays - b);
    if (span <= 0) return;
    const sx = -w / 2 + bw * (b + span / 2), sw = bw * span;
    if (shop.name) {
      const sh = shop.small ? (signH - .08) * .7 : signH - .08, swd = shop.small ? (sw - .06) * .8 : sw - .06;
      const px = signPx(swd), sg = L.sign({ text: shop.name, sub: shop.sub || "", style: shop.style || 0, seed: o.seed + si, w: px, h: Math.round(px * sh / swd), age: shop.age ?? .5 });
      batch.add(uvRect(B(swd, sh, .16), sg.rect), sg.mat, xf(sx, gTop + signH / 2, .1));
    } else batch.add(B(sw - .06, signH - .08, .06), L.concrete, xf(sx, gTop + signH / 2, .03));                 // a board taken down, the wall left bare
    for (let k = 0; k < 3; k += 1) if (r() < .5) {                                                                // paper pasted on the piers
      const px = -w / 2 + bw * (b + Math.floor(r() * (span + 1))), ps = between(r, .26, .4);
      batch.add(uvCell(P(ps, ps), Math.floor(r() * 4), Math.floor(r() * 4)), L.posters, xf(px + between(r, -.08, .08), between(r, 1.1, 2.0), .012 + k * .001, 0, 0, between(r, -.06, .06)));
    }
    for (let k = 0; k < span; k += 1) {
      const cx = -w / 2 + bw * (b + k + .5), ow = bw - pier, oh = gTop - .08;
      const kind = shop.front ? shop.front[k % shop.front.length] : pick(r, ["shutter", "open", "open", "door"]);
      if (kind === "shutter") {
        gb.add(P(ow, oh), pick(r, L.shutters), xf(cx, oh / 2 + .04, -.06));
      } else if (kind === "open") {
        const dz = 3.2, ri = shop.room !== undefined ? shop.room : Math.floor(r() * L.interiors.length), im = L.interiors[ri], sd = L.interiorSides[ri];
        gb.add(P(ow, oh), im, xf(cx, oh / 2 + .04, -dz)).add(P(dz, oh), sd, xf(cx - ow / 2, oh / 2 + .04, -dz / 2, Math.PI / 2)).add(P(dz, oh), sd, xf(cx + ow / 2, oh / 2 + .04, -dz / 2, -Math.PI / 2));
        gb.add(P(ow, dz), L.roomFloor, xf(cx, .05, -dz / 2, 0, -Math.PI / 2)).add(P(ow, dz), L.roomTop, xf(cx, oh + .03, -dz / 2, 0, Math.PI / 2));
        gb.add(B(1.2, .03, .08), L.tube, xf(cx, oh - .02, -1.1)).add(B(1.2, .03, .08), L.tube, xf(cx, oh - .02, -2.3));                                   // tube lights
        if (shop.kind === "roast" && k === 0) {                                                                                                               // the glass case of a roast-meat shop
          const gx = cx - ow * .08, gw = ow * .78;
          gb.add(uvMul(B(gw, .95, .6), gw / 2, .5), L.wallPlain[0], xf(gx, .52, -.32)).add(B(gw + .06, .05, .66), L.steel, xf(gx, 1.02, -.32));
          gb.add(B(gw, 1.15, .5), L.glass, xf(gx, 1.62, -.32));
          [[-1, 0], [1, 0]].forEach(([sx]) => gb.add(B(.04, 1.15, .04), L.steel, xf(gx + sx * gw / 2, 1.62, -.08)).add(B(.04, 1.15, .04), L.steel, xf(gx + sx * gw / 2, 1.62, -.56)));
          gb.add(B(gw + .06, .06, .56), L.steel, xf(gx, 2.22, -.32)).add(B(gw - .1, .03, .12), L.lamp, xf(gx, 2.17, -.32)).add(C(.012, gw - .1, 5), L.steel, xf(gx, 2.08, -.32, 0, 0, Math.PI / 2));
          for (let m = 0; m < 8; m += 1) {                                                                                                                    // geese, pork, a row of them on hooks
            const mx = gx - gw / 2 + .18 + m * (gw - .36) / 7, long = between(r, .34, .52);
            gb.add(new THREE.CapsuleGeometry(between(r, .07, .11), long, 3, 8), pick(r, L.meat), xf(mx, 2.06 - long / 2 - .1, -.32, 0, 0, between(r, -.08, .08)));
          }
        } else {
          gb.add(B(ow * .42, .95, .5), L.concrete, xf(cx - ow * .22, .5, -.5)).add(B(ow * .44, .05, .56), L.steel, xf(cx - ow * .22, 1.0, -.5));           // a counter with a steel top
        }
        if (shop.kind === "steam" && k === 0) {                                                                                                               // bamboo steamers stacked on a drum stove at the door
          const tx = cx + ow * .27;
          gb.add(C(.3, .7, 14), L.rust, xf(tx, .42, .38));
          for (let m = 0; m < 5; m += 1) gb.add(C(.33, .11, 16), L.bamboo, xf(tx, .83 + m * .12, .38));
          gb.add(C(.34, .03, 16), L.bambooLid, xf(tx, 1.44, .38));
        }
        if (shop.kind === "wok" && k === 0) {                                                                                                                 // the stove out front, a wok on it, a sheet of steel behind
          const tx = cx + ow * .25;
          gb.add(B(.8, .78, .6), L.steel, xf(tx, .46, .34)).add(C(.12, .1, 16, .3), L.black, xf(tx, .9, .34)).add(B(.84, 1.2, .03), L.steel, xf(tx, 1.45, .03));
        }
        const out = r();                                                                                                                                      // what the shop puts out on the pavement
        if (out < .4) { table(cx + ow * .2, .75); stool(cx + ow * .2 - .5, 1.1, pick(r, L.plastic)); stool(cx + ow * .2 + .45, 1.05, pick(r, L.plastic)); stool(cx + ow * .2, .3, pick(r, L.plastic)); }
        else if (out < .7) { gb.add(B(.52, .3, .36), L.foam, xf(cx + ow * .26, .3, .6, between(r, 0, .3))).add(B(.52, .3, .36), L.foam, xf(cx + ow * .28, .6, .6, between(r, 0, .3))); stool(cx - ow * .1, .7, pick(r, L.plastic)); }
        else if (out < .85) { gb.add(C(.22, .4, 10, .26), L.plastic[1], xf(cx + ow * .3, .34, .55)); gb.add(C(.2, .36, 10, .24), L.plastic[0], xf(cx + ow * .3 - .5, .32, .7)); }
        gb.add(P(ow, .5), pick(r, L.shutters), xf(cx, oh - .2, -.05));                                                                              // the shutter rolled up
      } else if (kind === "wall") {
        gb.add(uvMul(P(ow, oh), ow / wall.S, oh / wall.S), plain, xf(cx, oh / 2 + .04, -.07));
        const ww = Math.min(ow - .8, 1.5), wy = 1.95;
        gb.add(uvCell(P(ww, 1.2), Math.floor(r() * 4), Math.floor(r() * 4)), L.win, xf(cx, wy, -.055)).add(B(ww + .26, .07, .18), L.concrete, xf(cx, wy - .64, 0));
        gb.add(P(ww + .24, 1.4), cageMat, xf(cx, wy, .22)).add(P(.3, 1.4), cageMat, xf(cx - ww / 2 - .12, wy, .07, Math.PI / 2)).add(P(.3, 1.4), cageMat, xf(cx + ww / 2 + .12, wy, .07, Math.PI / 2));
        if (r() < .5) gb.add(B(.82, .56, .3), L.ac, xf(cx + between(r, -.3, .3), .5, .3)).add(C(.2, .02, 14), L.acDark, xf(cx - .14, .5, .455, 0, Math.PI / 2));
      } else {
        const dw = Math.min(ow, 2.3), dh = Math.min(oh - .3, 2.5), dx = cx + (ow - dw) / 2 * (r() < .5 ? -1 : 1);
        gb.add(uvMul(P(ow, oh), ow / wall.S, oh / wall.S), plain, xf(cx, oh / 2 + .04, -.07));
        gb.add(uvCell(P(dw, dh), Math.floor(r() * 2), Math.floor(r() * 2), 2, 2), L.doors, xf(dx, dh / 2 + .04, -.05));
        gb.add(B(ow, .3, .1), L.concrete, xf(cx, oh - .11, -.05));
      }
      batch.add(B(bw - pier + .1, .14, .55), L.concrete, xf(cx, .07, .2));                                // the step
      if (!arc && r() < .45) {                                                                              // an awning over the door
        const am = r() < .6 ? pick(r, L.cloths) : pick(r, L.sheets), ad = between(r, 1.0, 1.5);
        batch.add(uvMul(P(ow + .2, Math.hypot(ad, .5)), 2, 1), am, xf(cx, gTop - .28, ad / 2 + .12, 0, -Math.atan2(ad, .5)));
        batch.add(C(.012, Math.hypot(ad, .9), 5), L.black, xf(cx - ow / 2, gTop - .1, ad / 2 + .1, 0, Math.atan2(ad, .9))).add(C(.012, Math.hypot(ad, .9), 5), L.black, xf(cx + ow / 2, gTop - .1, ad / 2 + .1, 0, Math.atan2(ad, .9)));
      }
    }
    b += span;
  });
  for (; b < bays; b += 1) gb.add(P(bw - pier, gTop - .08), pick(r, L.shutters), xf(-w / 2 + bw * (b + .5), (gTop - .08) / 2 + .04, -.06));
  batch.add(B(w, .1, .34), L.concreteDark, xf(0, gTop + signH + .03, .13));                               // the ledge over the signs

  // a sign that hangs out over the pavement, to be read along the street
  if (o.vsign) {
    const vx = (r() < .5 ? -1 : 1) * (w / 2 - .25), vh = Math.min(3.4, .62 * [...o.vsign.text].length + .5);
    const vm = L.sign({ text: o.vsign.text, style: o.vsign.style || 1, vertical: true, w: 192, h: Math.round(192 * vh / .62), seed: o.seed + 77 });
    batch.add(B(.1, vh, .62), L.concreteDark, xf(vx, groundH + .4 + vh / 2, .5));
    batch.add(uvRect(P(.62, vh), vm.rect), vm.mat, xf(vx + .052, groundH + .4 + vh / 2, .5, Math.PI / 2)).add(uvRect(P(.62, vh), vm.rect), vm.mat, xf(vx - .052, groundH + .4 + vh / 2, .5, -Math.PI / 2));
    batch.add(B(.04, .04, .5), L.black, xf(vx, groundH + .4 + vh - .1, .2)).add(B(.04, .04, .5), L.black, xf(vx, groundH + .6, .2));
  }

  // pipes down the front, a meter box, things on the roof
  [-1, 1].forEach((s) => { if (r() < .85) batch.add(C(.055, top - gTop, 8), r() < .7 ? L.pvc : L.rust, xf(s * (w / 2 - .14), gTop + (top - gTop) / 2, .1)); });
  for (let q = 1; q < bays; q += 1) if (r() < .45) batch.add(C(.035, top - gTop - between(r, 0, 3), 6), r() < .5 ? L.pvc : L.black, xf(-w / 2 + q * bw + between(r, -.2, .2), gTop + (top - gTop) / 2, .06));
  if (r() < .6) batch.add(B(.5, .7, .16), L.acDark, xf(between(r, -w / 2 + .6, w / 2 - .6), gTop + signH + .7, .09));
  const roof = Math.floor(r() * 5);
  if (roof >= 1) { const tx = between(r, -w / 2 + 1, w / 2 - 1); batch.add(C(.55, 1.2, 14), L.steel, xf(tx, H + .9, -2.2)).add(B(1.2, .3, 1.2), L.concrete, xf(tx, H + .15, -2.2)); }
  if (roof >= 2) { const tx = between(r, -w / 2 + 1.6, w / 2 - 1.6); batch.add(B(2.8, 2.2, 2.6), L.concrete, xf(tx, H + 1.1, -4)).add(uvMul(B(3.2, .05, 3), 3, 3), pick(r, L.sheets), xf(tx, H + 2.3, -4, 0, .1)); }
  if (roof >= 3) { batch.add(C(.02, 2.6, 5), L.black, xf(between(r, -w / 2 + .5, w / 2 - .5), H + 1.3, -1)); batch.add(C(.012, w * .7, 5), L.steel, xf(0, H + 1.5, -.9, 0, 0, Math.PI / 2));
    for (let q = 0; q < 6; q += 1) if (r() < .6) cloth(between(r, .45, .7), between(r, .6, 1.0), xf(-w * .3 + q * w * .12, H + 1.05, -.9, between(r, -.2, .2))); }
  if (roof === 4) { const tx = between(r, -w / 2 + 1.4, w / 2 - 1.4); batch.add(B(2.2, .08, 1.3), L.acDark, xf(tx, H + 1.0, -1.6, 0, -.6)).add(C(.2, 1.9, 10), L.steel, xf(tx, H + 1.5, -2.1, 0, 0, Math.PI / 2)); }      // a solar heater

  // the mass behind the front (the ground floor set back, so the shops are rooms), and the front itself with its years on it
  batch.add(B(w, H - gTop, depth), L.concrete, xf(0, gTop + (H - gTop) / 2, -depth / 2 - .02));
  const back = 3.4 + arc;
  batch.add(B(w, gTop, depth - back), L.concrete, xf(0, gTop / 2, -back - (depth - back) / 2));
  batch.add(B(.1, gTop, back), L.concreteDark, xf(-w / 2 + .05, gTop / 2, -back / 2)).add(B(.1, gTop, back), L.concreteDark, xf(w / 2 - .05, gTop / 2, -back / 2));
  if (arc) {                                                                                              // the walk's own floor, a tube light here and there under its ceiling
    batch.add(uvMul(P(w, arc), w / 1.2, arc / 1.2), L.stone, xf(0, .165, -arc / 2, 0, -Math.PI / 2));
    for (let q = 0; q < bays; q += 1) if (r() < .55) batch.add(B(.9, .03, .08), L.tube, xf(-w / 2 + bw * (q + .5), gTop - .05, -arc * .55));
  }
  batch.build(group);
  const fh = H - gTop, fg = P(w, fh);
  fg.setAttribute("uv1", fg.attributes.uv.clone());
  uvMul(fg, w / wall.S, fh / wall.S);
  const u = (v) => 1 - (1 - v) * H / fh;                                                                   // sills were measured against the full height
  const q3 = (v) => Math.round(v * 1000) / 1000;
  const gr = T.grime({ sills: sills.map(([a, b2, v, rusty]) => [q3(a), q3(b2), q3(Math.max(0, u(v))), rusty ? 1 : 0]), seed: o.seed + 5, amount: q3(o.grime ?? 1),
    floors: Array.from({ length: o.storeys }, (_, f) => q3(Math.max(0, u(1 - (groundH + f * floorH) / H)))) });
  if (gr.rect) { const u1 = fg.attributes.uv1; for (let k = 0; k < u1.count; k += 1) u1.setXY(k, gr.rect[0] + u1.getX(k) * (gr.rect[2] - gr.rect[0]), gr.rect[1] + u1.getY(k) * (gr.rect[3] - gr.rect[1])); }
  const fm = new THREE.Mesh(fg, L.front(o.style % L.walls.length, gr.map));
  fm.position.set(0, gTop + fh / 2, 0); fm.receiveShadow = true; fm.castShadow = false;
  group.add(fm);
  group.userData = { w, H, depth };
  return group;
}

function airCon(batch, L, x, y, r, sills, w, H, z0 = 0) {
  batch.add(B(.82, .56, .3), L.ac, xf(x, y, z0 + .22)).add(C(.2, .02, 14), L.acDark, xf(x - .14, y, z0 + .375, 0, Math.PI / 2));
  batch.add(B(.9, .04, .36), L.rust, xf(x, y - .3, z0 + .2)).add(C(.018, .9, 5), L.black, xf(x + .44, y + .5, z0 + .05));
  sills.push([(x - .4 + w / 2) / w, (x + .4 + w / 2) / w, 1 - (y - .3) / H]);
}

// ---------- a row of shop-houses along a line ----------
export const NAMES = [["顺发五金", "水暖 电料 油漆"], ["兴旺粮油", "米面 干货 调味"], ["阿玲理发", "烫染 洗剪吹"], ["老陈修车", "补胎 充气 换电池"], ["福兴日杂", "烟酒 饮料 日用"],
  ["和平旅社", "住宿 钟点房"], ["建华电器维修", "空调 冰箱 洗衣机"], ["鸿运茶庄", "铁观音 批发零售"], ["便民小卖部", "公用电话"], ["永安裁缝", "改衣 换拉链"],
  ["海风鱼丸", "手工鱼丸 扁食"], ["新华文具", "复印 打字 过塑"], ["阿水早点", "豆浆 油条 面线糊"], ["金记卤味", "卤鸭 卤料"], ["光明眼镜", "验光 配镜"], ["长青药材", "参茸 凉茶"],
  ["大众浴室", "淋浴 搓背"], ["红旗钟表", "修表 换电池"], ["益民诊所", "内科 儿科"], ["利群烟酒", "名烟 名酒 回收"], ["阿福面线糊", "油条 卤大肠"], ["友谊照相", "证件照 冲印"],
  ["振兴渔具", "鱼竿 鱼饵"], ["三姐水果", "时令鲜果"], ["万家窗帘", "布艺 定做"], ["国栋开锁", "配钥匙 换锁芯"], ["春生花圈", "寿衣 香烛"], ["胜利棋牌", "麻将 茶水"],
  ["丽华干洗", "洗衣 熨烫"], ["闽南沙茶面", "沙茶面 拌面"], ["老蔡土笋冻", "土笋冻 海蛎煎"], ["东风摩配", "机油 轮胎 电瓶"], ["小林手机", "贴膜 维修 充值"], ["幸福糕饼", "馅饼 寿桃"]];
export const VSIGNS = ["住宿", "理发", "修车补胎", "茶叶", "五金交电", "复印打字", "海鲜干货", "配钥匙", "旅社", "小吃"];
export function row(L, { length, seed, minW = 5.2, maxW = 10.5, storeys = [3, 6] }) {
  const r = rng(seed), g = new THREE.Group();
  let x = 0, k = 0;
  while (x < length - 3) {
    let w = Math.min(between(r, minW, maxW), length - x);
    if (length - x - w < 3.5) w = length - x;
    const n = Math.floor(between(r, storeys[0], storeys[1] + 1));
    const bays = Math.max(1, Math.round(w / 3.3));
    const shops = [];
    for (let b = 0; b < bays;) {
      const span = r() < .3 && bays - b >= 2 ? 2 : 1, nm = NAMES[Math.floor(r() * NAMES.length)];
      shops.push(r() < .14 ? { name: "", span, front: ["shutter"] } : { name: nm[0], sub: nm[1], style: Math.floor(r() * 6), span, age: between(r, .25, 1), small: r() < .25 });
      b += span;
    }
    const bd = building(L, { w, storeys: n, style: Math.floor(r() * L.walls.length), band: r() < .55 ? Math.floor(r() * 4) : null, seed: seed * 131 + k,
      shops, arcade: r() < .36, vsign: r() < .45 ? { text: pick(r, VSIGNS), style: Math.floor(r() * 6) } : null, floorH: between(r, 2.85, 3.15), groundH: between(r, 3.3, 3.8), grime: between(r, .95, 1.6) });
    bd.position.set(x + w / 2, 0, between(r, -.25, .1));
    g.add(bd);
    x += w; k += 1;
  }
  return g;
}

// ---------- the street ----------
// The models of things that stand in it are the microworld's own (prototype/assets/runtime/tripo-v1): scooters, a van, a car.
export const MODELS = { scooter: ["vehicle-scooter-neutral.glb", 1.85], ebike: ["vehicle-ebike-yellow.glb", 1.85], van: ["vehicle-van.glb", 4.5], sedan: ["vehicle-sedan.glb", 4.4], tree: ["vegetation-tree.glb", .84] };
export async function loadModels(base) {
  const loader = new GLTFLoader(), out = {};
  await Promise.all(Object.entries(MODELS).map(async ([key, [file, metres]]) => {
    try {
      const gltf = await loader.loadAsync(base + file);
      const content = gltf.scene;
      content.rotation.y = Math.PI;
      content.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(content).getSize(new THREE.Vector3());
      content.scale.setScalar(metres / Math.max(.0001, size.z));
      content.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(content), c = box.getCenter(new THREE.Vector3());
      content.position.set(-c.x, -box.min.y, -c.z);
      const root = new THREE.Group();
      root.add(content);
      root.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; if (n.material.map) n.material.map.colorSpace = THREE.SRGBColorSpace; n.material.envMapIntensity = .6; } });
      out[key] = root;
    } catch (e) { console.warn("model missing", file, String(e)); }
  }));
  return out;
}

export async function buildStreet(scene, o = {}) {
  const L = o.library || makeLibrary(o.seed || 7);
  const r = rng((o.seed || 7) + 99);
  const models = o.models || await loadModels(o.modelBase || "/assets/runtime/tripo-v1/");
  const roadW = 7.2, walkW = 2.1, half = roadW / 2 + walkW;
  const zNear = 16, zJ = o.mode === "ride" ? -170 : -4;                    // where the side rows stop: a junction ahead when arriving
  const len = zNear - zJ;
  const world = new THREE.Group();
  const batch = new Batch();

  // ground: asphalt, its marks, damp, pavements, kerbs
  const asp = T.asphalt({ seed: 5 });
  const roadMat = new THREE.MeshStandardMaterial({ map: asp.map, normalMap: asp.normalMap, roughness: .9, normalScale: new THREE.Vector2(.8, .8), color: 0xb9b9b6 });
  roadMat.userData.cast = false;
  const span = 400;
  batch.add(uvMul(P(span, span), span / 6, span / 6), roadMat, xf(0, 0, -span / 2 + zNear, 0, -Math.PI / 2));
  const marks = new THREE.MeshStandardMaterial({ map: T.roadMarks({ metresL: 56 }), transparent: true, roughness: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  marks.userData.cast = false;
  for (let z = zNear; z > zJ - 2 && z > -175; z -= 56) batch.add(P(roadW, 56), marks, xf(0, .012, z - 28, 0, -Math.PI / 2));
  for (let z = zNear - 2; z > Math.max(zJ - 8, -150); z -= between(r, 3, 8)) {                        // water standing by the kerbs, damp further out
    const s = r() < .5 ? -1 : 1, wet = r() < .55;
    batch.add(P(between(r, 1.2, 3.2), between(r, 1.4, 4.6)), wet ? L.wet : L.damp, xf(s * between(r, wet ? 2.2 : .4, 3.3), .016, z, between(r, 0, 3), -Math.PI / 2));
  }
  const pv = T.pavers({});
  const walkMat = new THREE.MeshStandardMaterial({ map: pv.map, normalMap: pv.normalMap, roughness: .92 });
  const kerb = new THREE.MeshStandardMaterial({ color: 0x8c8a82, roughness: .9 });
  const tact = new THREE.MeshStandardMaterial({ color: 0x8f7c3c, roughness: .9 });
  [-1, 1].forEach((s) => {
    batch.add(uvMul(B(walkW, .16, len), walkW / 1.5, len / 1.5), walkMat, xf(s * (roadW / 2 + walkW / 2), .08, zNear - len / 2));
    batch.add(B(.16, .2, len), kerb, xf(s * (roadW / 2 + .08), .1, zNear - len / 2));
    for (let z = zNear; z > zJ; z -= between(r, 5, 16)) { const l = Math.min(between(r, 2, 9), z - zJ); batch.add(B(.26, .012, l), tact, xf(s * (roadW / 2 + .8), .168, z - l / 2)); }   // what is left of the tactile strip
  });
  batch.build(world);

  // the two rows facing each other
  const left = row(L, { length: len, seed: 301 });
  left.rotation.y = Math.PI / 2; left.position.set(-half, 0, zNear);                 // local x runs down the street (-z); fronts face +x
  const right = row(L, { length: len, seed: 517 });
  right.rotation.y = -Math.PI / 2; right.position.set(half, 0, zJ);                  // local x runs back up the street; fronts face -x
  world.add(left, right);

  // arriving: a cross street, and the shop's own house closing the view
  if (o.mode !== "ride") {
    const cross = 7.4, zEnd = zJ - cross;
    const shop = o.shop || { name: "西桥烧腊", sub: "烧鹅 · 叉烧 · 白切鸡 · 快餐" };
    const house = building(L, { w: 10.4, storeys: 4, style: 0, band: 0, seed: 4081, grime: 1.15, signH: 1.5, groundH: 4.3, vsign: { text: "烧腊快餐", style: 0 },
      shops: [{ name: shop.name, sub: shop.sub, style: 0, span: 2, front: ["open", "open"], age: .35, kind: "roast", room: 1 }, { name: "福兴日杂", sub: "烟酒 饮料", style: 4, span: 1, front: ["shutter"], age: .8, small: true }] });
    house.position.set(0, 0, zEnd);
    const wl = row(L, { length: 46, seed: 733 }); wl.position.set(-5.2 - 46, 0, zEnd);
    const wr = row(L, { length: 46, seed: 911 }); wr.position.set(5.2, 0, zEnd);
    world.add(house, wl, wr);
    const b2 = new Batch();
    b2.add(uvMul(B(110, .16, walkW), 110 / 1.5, walkW / 1.5), walkMat, xf(0, .08, zEnd + walkW / 2)).add(B(110, .2, .16), kerb, xf(0, .1, zEnd + walkW + .08));
    b2.build(world);
    world.userData.shopZ = zEnd;
  } else {
    const bn = new Batch();                                                             // a slogan across the street, as they hang
    bn.add(P(roadW + 3.6, .72), L.banner, xf(0, 6.6, -38));
    bn.build(world);
  }

  overhead(world, L, r, { half, zNear, zJ, roadW });
  kerbside(world, L, r, { roadW, zNear, zJ, models, arrive: o.mode !== "ride" });

  // beyond the roofs
  const tower = new THREE.Mesh(P(70, 140), new THREE.MeshBasicMaterial({ map: T.farTower({}), transparent: true, fog: false, depthWrite: false, opacity: .5, color: 0xdfe6ea }));
  tower.position.set(o.mode === "ride" ? 3 : -15, 60, o.mode === "ride" ? -230 : -150);
  world.add(tower);
  scene.add(world);
  return { world, library: L, models };
}

// poles, lamps and the web of cables: along the left kerb, across the street, along both rows of fronts
function overhead(world, L, r, { half, zNear, zJ, roadW }) {
  const batch = new Batch();
  const cable = new THREE.MeshStandardMaterial({ color: 0x0e0f10, roughness: .8 }); cable.userData.cast = false;
  const sag = (a, b, s, rad = .009) => batch.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, .5).add(new THREE.Vector3(0, -s, 0)), b), 16, rad, 4), cable);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const px = -(roadW / 2 + .45), poles = [];
  for (let z = zNear - 7; z > Math.max(zJ, -160) + 2; z -= between(r, 17, 24)) poles.push(z);
  poles.forEach((z, i) => {
    batch.add(C(.13, 8.6, 10, .09), L.concrete, xf(px, 4.3, z));
    batch.add(B(.08, .08, 1.7), L.rust, xf(px, 7.9, z)).add(B(.08, .08, 1.3), L.rust, xf(px, 7.2, z));
    if (i % 2 === 0) { batch.add(B(.7, .9, .55), L.acDark, xf(px + .05, 6.2, z)); batch.add(B(.06, 1.2, .06), L.black, xf(px + .05, 5.4, z)); }       // a transformer box
    batch.add(C(.035, 2.4, 6), L.steel, xf(px + 1.0, 8.2, z, 0, 0, -1.2)).add(B(.55, .1, .2), L.ac, xf(px + 2.15, 8.6, z));                                // a lamp over the road
    for (let k = 0; k < 3; k += 1) if (r() < .7) batch.add(uvCell(P(.3, .3), Math.floor(r() * 4), Math.floor(r() * 4)), L.posters, xf(px + .135, between(r, 1.2, 2.1), z + between(r, -.03, .03), Math.PI / 2));
    if (i > 0) {
      const a = poles[i - 1];
      for (let k = 0; k < 8; k += 1) sag(V(px, 7.9 - (k > 3 ? .7 : 0), a + (k % 4 - 1.5) * .4), V(px, 7.9 - (k > 3 ? .7 : 0), z + (k % 4 - 1.5) * .4), between(r, .3, .9), k === 0 ? .026 : .009);
    }
    for (let k = 0; k < 6; k += 1) {                                                                                                                           // drops to the houses on both sides
      const side = r() < .5 ? -1 : 1, y = between(r, 5.2, 10.5), dz = between(r, -10, 10);
      sag(V(px, between(r, 6.6, 7.9), z), V(side * (half - .05), y, z + dz), between(r, .5, 1.5));
    }
  });
  [-1, 1].forEach((s) => {                                                                                                                                     // bundles strung along the fronts
    for (let k = 0; k < 8; k += 1) {
      let z = zNear, y = between(r, 3.9, 4.7);
      while (z > Math.max(zJ, -160) + 1) { const z2 = Math.max(z - between(r, 4, 8), zJ + .5), y2 = Math.min(4.9, Math.max(3.8, y + between(r, -.25, .25))); sag(V(s * (half - .1), y, z), V(s * (half - .1), y2, z2), between(r, .08, .26), k === 0 ? .024 : .009); z = z2; y = y2; }
    }
  });
  batch.build(world);
}

// what stands at the kerb: scooters, a van, the hoops that keep cars off the pavement, bins, crates
function kerbside(world, L, r, { roadW, zNear, zJ, models, arrive }) {
  const batch = new Batch();
  const stand = (key, x, z, ry, tint) => {
    const m = models[key];
    if (!m) return;
    const c = m.clone(true);
    c.position.set(x, 0, z); c.rotation.y = ry;
    if (tint !== undefined) c.traverse((n) => { if (n.isMesh) { n.material = n.material.clone(); n.material.color.setHex(tint); } });
    world.add(c);
  };
  const tints = [0x8a8a86, 0xb0aca2, 0x6a6e72, 0xa8a49a, 0x9a8a84, 0x7c8488];
  const far = Math.max(zJ, -150);
  for (let z = zNear - 4; z > far + 2;) {                                                           // rows of scooters, nose to the kerb, on the right
    const n = Math.floor(between(r, 2, 6));
    for (let k = 0; k < n && z - k * .78 > far + 1; k += 1) stand(r() < .3 ? "ebike" : "scooter", roadW / 2 - .85 + between(r, -.08, .08), z - k * .78, Math.PI / 2 + between(r, -.18, .18), r() < .7 ? pick(r, tints) : undefined);
    z -= n * .78 + between(r, 5, 12);
  }
  for (let z = zNear - 12; z > far + 6; z -= between(r, 14, 26)) stand("scooter", -(roadW / 2 - .55), z, between(r, -.2, .2), pick(r, tints));   // a few along the left
  if (arrive) {                                                                                     // a van down the cross street; riders' scooters at the shop door
    stand("van", -11.5, zJ - 5.4, Math.PI / 2 + .04, 0xc9c7be);
    stand("ebike", -1.2, zJ - 5.2, Math.PI + .5); stand("scooter", .1, zJ - 5.5, Math.PI - .3, 0x8a8a86); stand("ebike", 3.4, zJ - 5.3, Math.PI + .15);
  } else stand("van", -(roadW / 2 - 1.05), Math.max(far + 7, zNear - 24), .03, 0xc9c7be);
  if (!arrive) { stand("sedan", roadW / 2 - 1.05, zNear - 46, Math.PI + .02, 0x8e9296); stand("van", -(roadW / 2 - 1.05), zNear - 71, 0, 0xb9b5a8); }
  for (let z = zNear - 2; z > far + 3; z -= 3.2) if (r() < .8) {                                    // hoops along the left kerb
    const x = -(roadW / 2 + .32);
    batch.add(C(.03, .78, 6), L.black, xf(x, .55, z - .6)).add(C(.03, .78, 6), L.black, xf(x, .55, z + .6)).add(C(.03, 1.2, 6), L.black, xf(x, .94, z, 0, Math.PI / 2));
  }
  const trike = (x, z, ry) => {                                                                    // the cargo tricycle of every market street
    const m = xf(x, 0, z, ry), add = (g, mt, lx, ly, lz, a = 0, bx = 0, cz = 0) => batch.add(g, mt, m.clone().multiply(xf(lx, ly, lz, a, bx, cz)));
    const pm = pick(r, L.paintOld);
    add(B(1.05, .06, 1.5), pm, 0, .52, .55); add(B(1.05, .3, .05), pm, 0, .68, 1.3); add(B(.05, .3, 1.5), pm, -.52, .68, .55); add(B(.05, .3, 1.5), pm, .52, .68, .55);
    [-.5, .5].forEach((sx) => add(C(.26, .08, 14), L.black, sx, .26, .75, 0, 0, Math.PI / 2)); add(C(.26, .08, 14), L.black, 0, .26, -1.0, 0, 0, Math.PI / 2);
    add(C(.025, 1.0, 6), L.black, 0, .62, -.82, 0, -.35); add(C(.02, .56, 6), L.black, 0, 1.06, -.66, 0, 0, Math.PI / 2); add(B(.28, .08, .34), L.black, 0, .86, -.2);
    add(B(.5, .3, .36), L.foam, -.2, .7, .3, .1); add(B(.5, .3, .36), L.foam, .22, .7, .8, -.2); add(B(.5, .3, .36), L.foam, -.18, 1.0, .5, .3);
  };
  for (let z = zNear - 15; z > far + 6; z -= between(r, 30, 55)) trike(-(roadW / 2 - .7) * (r() < .5 ? 1 : -1), z, between(r, -.15, .15));
  for (let z = zNear - 6; z > far + 3; z -= between(r, 9, 20)) {                                    // gas bottles outside the eating houses, an A-board
    const s = r() < .5 ? -1 : 1, x = s * (roadW / 2 + between(r, 1.5, 1.85));
    if (r() < .6) { batch.add(C(.16, .62, 12), L.gas, xf(x, .47, z)).add(C(.06, .1, 8), L.gas, xf(x, .83, z)); if (r() < .6) batch.add(C(.16, .62, 12), L.gas, xf(x + .05, .47, z + .36)).add(C(.06, .1, 8), L.gas, xf(x + .05, .83, z + .36)); }
    else { [-1, 1].forEach((q) => batch.add(uvCell(P(.5, .8), Math.floor(r() * 4), Math.floor(r() * 4)), L.posters, xf(x + q * .14, .56, z, s * Math.PI / 2, 0, 0), )); batch.add(B(.3, .82, .52), L.wood, xf(x, .55, z)); }
  }
  for (let z = zNear - 4; z > far + 3; z -= between(r, 6, 13)) {                                    // bins, crates, a plant in a tub
    const s = r() < .5 ? -1 : 1, x = s * (roadW / 2 + between(r, 1.2, 1.8)), k = r();
    if (k < .34) batch.add(C(.26, .78, 10, .32), L.plastic[2], xf(x, .55, z));
    else if (k < .7) { batch.add(B(.56, .32, .4), pick(r, L.plastic), xf(x, .32, z, between(r, 0, .5))); if (r() < .6) batch.add(B(.56, .32, .4), pick(r, L.plastic), xf(x + .05, .64, z, between(r, 0, .5))); }
    else { batch.add(C(.2, .34, 10, .26), L.pot, xf(x, .33, z)); plant(batch, L, r, x, .48, z, between(r, .85, 1.25), r() < .5 ? 0 : r() < .5 ? 1 : 3); }
  }
  batch.build(world);
}

// the sky's dome: seen, never lit; its sheet turned so the bright patch stands where the sun is
export function addSky(scene, sun) {
  const mat = new THREE.MeshBasicMaterial({ map: T.skySheet({ sun: [sun.x, sun.y, sun.z] }), side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(520, 48, 24), mat);
  dome.rotation.y = -Math.PI / 2;                 // the sphere's seam to the sheet's: azimuth 0 looks down -z
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);
  return dome;
}
