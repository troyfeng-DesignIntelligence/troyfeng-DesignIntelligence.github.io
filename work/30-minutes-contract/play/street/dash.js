// What the rider has before them besides the handlebars (2026-12-05):
// a phone in the holder with the navigation running, and two mirrors that show the street behind.
// The phone says only what the game's own panel already says (where this trip goes) and draws the trip as the world plays
// it: a straight street, the place across its end. The mirrors are one small picture taken looking back, shown mirrored,
// its left part in the left mirror and its right part in the right one.
import * as THREE from "three";

// positions measured on the handlebar model as world.js places it (cockpit space, before the picture's rise is taken off)
const PHONE = { x: .01, top: -.272, w: .176, h: .356, z: -1.172, tilt: -.2 };
const MIRRORS = [{ x: -.465, y: -.249, z: -1.146, ry: .3 }, { x: .46, y: -.249, z: -1.146, ry: -.3 }];
const NAV = { w: 320, h: 676, scale: 6, arrowY: 456, tile: 1024 };       // screen pixels; pixels to a metre; where the rider's arrow stands
const FACE = '600 %px system-ui, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
// the English edition: Latin faces first, as in the page (skin/glass.css), so that ’ “ ” are not set a full square wide
const FACE_EN = '600 %px "Segoe UI Variable Text", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Roboto, "Noto Sans", Arial, "Noto Sans SC", sans-serif';

function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// the map under the route: old-town blocks either side of one street, drawn once on a strip that repeats
function mapTile() {
  const c = document.createElement("canvas"); c.width = NAV.w; c.height = NAV.tile;
  const g = c.getContext("2d"), r = rng(88);
  g.fillStyle = "#eceee6"; g.fillRect(0, 0, NAV.w, NAV.tile);
  const lanes = [];                                                   // side streets, at uneven steps
  for (let y = 40; y < NAV.tile - 40; y += 110 + r() * 120) lanes.push([y, 7 + r() * 5]);
  const street = (draw) => { g.strokeStyle = "#cfd1c8"; g.lineCap = "butt"; draw(3); g.strokeStyle = "#ffffff"; draw(0); };
  const xs = [64, 160, 258];
  for (let i = 0; i < lanes.length; i += 1) {                         // blocks between the lanes: footprints of houses, now and then a yard of trees
    const y0 = lanes[i][0], y1 = (lanes[i + 1] || [NAV.tile + lanes[0][0]])[0];
    for (let k = 0; k < 4; k += 1) {
      const x0 = [0, 64, 160, 258][k] + 9, x1 = [64, 160, 258, NAV.w][k] - 9;
      if (r() < .13) { g.fillStyle = "#cfe2c3"; g.fillRect(x0, y0 + 10, x1 - x0, y1 - y0 - 20); continue; }
      for (let y = y0 + 10; y < y1 - 14; ) { const h = 12 + r() * 26; g.fillStyle = r() < .5 ? "#dcdfd4" : "#d5d8cd"; g.fillRect(x0 + r() * 3, y, x1 - x0 - r() * 6, Math.min(h, y1 - 12 - y)); y += h + 3; }
    }
  }
  street((e) => { lanes.forEach(([y, w]) => { g.lineWidth = w + e * 2; g.beginPath(); g.moveTo(0, y); g.lineTo(NAV.w, y); g.stroke(); }); });
  street((e) => { [64, 258].forEach((x) => { g.lineWidth = 7 + e * 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, NAV.tile); g.stroke(); }); });
  street((e) => { g.lineWidth = 24 + e * 2; g.beginPath(); g.moveTo(xs[1], 0); g.lineTo(xs[1], NAV.tile); g.stroke(); });
  return c;
}

export function makeDash({ cockpit, rise, renderer, scene, mirrorsLive }) {
  const group = new THREE.Group();
  group.position.y = -rise;                                           // the cockpit was lowered by what the picture rose
  cockpit.add(group);
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: .38, metalness: .25, envMapIntensity: .8 });

  // ---- the phone
  const phone = new THREE.Group();
  phone.position.set(PHONE.x, PHONE.top - PHONE.h / 2, PHONE.z);
  phone.rotation.x = PHONE.tilt;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(PHONE.w, PHONE.h, .026), { depth: .018, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 3, curveSegments: 8 }), dark);
  body.position.z = -.022;
  const canvas = document.createElement("canvas"); canvas.width = NAV.w; canvas.height = NAV.h;
  const ctx = canvas.getContext("2d");
  const screenMap = new THREE.CanvasTexture(canvas);
  screenMap.colorSpace = THREE.SRGBColorSpace; screenMap.anisotropy = 8;
  const sw = PHONE.w - .014, sh = PHONE.h - .014, sg = new THREE.ShapeGeometry(roundedRect(sw, sh, .02), 8);
  { const p = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / sw + .5, p.getY(i) / sh + .5); }
  const screen = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenMap, emissiveIntensity: .92, roughness: .16, metalness: 0, envMapIntensity: .55 }));
  screen.position.z = .0045;
  phone.add(body, screen);
  [-1, 1].forEach((s) => { const arm = new THREE.Mesh(new THREE.BoxGeometry(.026, .09, .05), dark); arm.position.set(s * (PHONE.w / 2 + .006), -.02, -.012); phone.add(arm); });
  const lip = new THREE.Mesh(new THREE.BoxGeometry(.11, .022, .05), dark); lip.position.set(0, -PHONE.h / 2 - .006, -.012); phone.add(lip);
  group.add(phone);

  const tile = mapTile();
  // the words on the screen go through the page's translator (shell/i18n.js); in Chinese it hands them back as they are
  const say = (text) => (window.__i18n ? window.__i18n.t(text) : text);
  const english = window.__i18n?.lang === "en";
  const face = (px) => (english ? FACE_EN : FACE).replace("%", px);
  // an English name on the card: one line at the card's own size if it fits, a little smaller if that does it, else two lines
  function fit(text, max) {
    for (const size of [35, 31, 28]) { ctx.font = face(size); if (ctx.measureText(text).width <= max) return { size, lines: [text] }; }
    const parts = text.split(" ");
    let best = null;
    ctx.font = face(28);
    for (let k = 1; k < parts.length; k += 1) {
      const pair = [parts.slice(0, k).join(" "), parts.slice(k).join(" ")];
      const wide = Math.max(ctx.measureText(pair[0]).width, ctx.measureText(pair[1]).width);
      if (!best || wide < best.wide) best = { pair, wide };
    }
    if (!best) return { size: 28, lines: [text] };
    return { size: Math.max(21, Math.min(28, Math.floor(28 * max / best.wide))), lines: best.pair };
  }
  let navKey = "", words = [];
  function drawNav(s) {                                               // s: { cruise, type, label, remaining, travelled, moving }
    const arrived = !s.cruise && s.remaining < .05 && !s.moving;
    const key = s.cruise ? `c:${Math.round(s.travelled * NAV.scale)}` : `${s.type}:${s.label}:${Math.round(s.remaining * NAV.scale)}:${arrived}`;
    if (key === navKey) return;
    navKey = key;
    const W = NAV.w, H = NAV.h, off = ((s.travelled * NAV.scale) % NAV.tile + NAV.tile) % NAV.tile;
    ctx.drawImage(tile, 0, off - NAV.tile); ctx.drawImage(tile, 0, off);
    const pinY = s.cruise ? -40 : NAV.arrowY - (s.remaining + 12.5) * NAV.scale;
    if (!s.cruise) {                                                  // the street the place stands on, across the end of this one
      ctx.fillStyle = "#eceee6"; ctx.fillRect(160 - 16, 0, 32, Math.max(0, pinY - 16));                       // this street ends here
      ctx.fillStyle = "#cfd1c8"; ctx.fillRect(0, pinY - 16, W, 32); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, pinY - 13, W, 26);
      ctx.fillStyle = "#f3cfc8"; ctx.beginPath(); ctx.roundRect(160 - 46, pinY - 56, 92, 34, 5); ctx.fill();           // the place itself
    }
    ctx.lineCap = "round"; ctx.strokeStyle = "#1f5fd0"; ctx.lineWidth = 15;       // the route
    ctx.beginPath(); ctx.moveTo(160, H + 20); ctx.lineTo(160, s.cruise ? -20 : pinY + 4); ctx.stroke();
    ctx.strokeStyle = "#3d8bff"; ctx.lineWidth = 10; ctx.stroke();
    if (!s.cruise) {                                                  // the pin on the place
      ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.beginPath(); ctx.ellipse(160, pinY - 2, 12, 5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#e5432d"; ctx.beginPath(); ctx.arc(160, pinY - 36, 17, Math.PI * .85, Math.PI * .15); ctx.lineTo(160, pinY - 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(160, pinY - 37, 6.5, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "rgba(61,139,255,.2)"; ctx.beginPath(); ctx.arc(160, NAV.arrowY, 36, 0, 7); ctx.fill();   // the rider
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(160, NAV.arrowY, 21, 0, 7); ctx.fill();
    ctx.fillStyle = "#1f6ff0"; ctx.beginPath(); ctx.moveTo(160, NAV.arrowY - 14); ctx.lineTo(171, NAV.arrowY + 11); ctx.lineTo(160, NAV.arrowY + 5); ctx.lineTo(149, NAV.arrowY + 11); ctx.closePath(); ctx.fill();
    // the instruction on top: where this trip goes, as the game's own panel says it
    const kicker = say(s.cruise ? "午高峰" : arrived ? (s.type === "customer" ? "已到达" : "已到店") : s.type === "customer" ? "送达" : "取餐");
    const name = say(s.cruise ? "等待派单" : s.label || "");
    const set = english ? fit(name, W - 124) : null;                  // Chinese: the card as it was, one line
    const two = Boolean(set && set.lines.length > 1);
    ctx.fillStyle = "#17191b"; ctx.beginPath(); ctx.roundRect(10, 12, W - 20, two ? 132 : 104, 18); ctx.fill();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (arrived) { ctx.beginPath(); ctx.moveTo(38, 66); ctx.lineTo(52, 80); ctx.lineTo(76, 50); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(56, 90); ctx.lineTo(56, 40); ctx.moveTo(38, 58); ctx.lineTo(56, 38); ctx.lineTo(74, 58); ctx.stroke(); }
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ctx.fillStyle = "#9aa1a6"; ctx.font = face(21);
    ctx.fillText(kicker, 100, 50);
    ctx.fillStyle = "#ffffff";
    if (!set) { ctx.font = face(35); ctx.fillText(name, 100, 94, W - 124); }
    else { ctx.font = face(set.size); set.lines.forEach((line, i) => ctx.fillText(line, 100, (two ? 84 : 94) + i * (set.size + 5), W - 124)); }
    words = [kicker].concat(set ? set.lines : [name]);
    ctx.fillStyle = "#17191b"; ctx.beginPath(); ctx.roundRect(W / 2 - 46, H - 14, 92, 5, 3); ctx.fill();       // the home bar
    screenMap.needsUpdate = true;
  }

  // ---- the mirrors
  const rear = new THREE.PerspectiveCamera(40, 2, .4, 260);
  rear.rotation.order = "YXZ";
  const target = mirrorsLive ? new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, samples: 0 }) : null;
  const glass = [];
  MIRRORS.forEach((m, i) => {
    const holder = new THREE.Group();
    holder.position.set(m.x, m.y, m.z); holder.rotation.set(-.12, m.ry, 0);
    const disc = new THREE.CircleGeometry(.5, 40);
    { const uv = disc.attributes.uv; for (let k = 0; k < uv.count; k += 1) { const u = uv.getX(k), v = uv.getY(k); uv.setXY(k, i === 0 ? 1 - .62 * u : .62 - .62 * u, .08 + .84 * v); } }   // mirrored; each mirror its side of the picture
    const mat = target ? new THREE.MeshBasicMaterial({ map: target.texture, color: 0xd9dde0 })
      : new THREE.MeshStandardMaterial({ color: 0xc8ced2, metalness: 1, roughness: .06, envMapIntensity: 1.1 });
    const face2 = new THREE.Mesh(disc, mat);
    face2.scale.set(.158, .132, 1);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.5, .035, 8, 40), dark);
    rim.scale.set(.164, .138, .16);
    holder.add(face2, rim);
    group.add(holder);
    glass.push(face2);
  });
  let mirrorTurn = 0;
  // one look back, into the small picture both mirrors show; `every`: draw it on one frame in so many
  function renderMirrors(camera, every = 1) {
    if (!target) return;
    mirrorTurn += 1;
    if (mirrorTurn % every) return;
    rear.position.set(camera.position.x, camera.position.y + .05, camera.position.z + .3);
    rear.rotation.set(-.06, Math.PI, 0);
    rear.updateMatrixWorld(true);
    const was = { fog: scene.fog.density, target: renderer.getRenderTarget() };
    scene.fog.density = .02;                                           // the far end of what stands behind goes into haze
    cockpit.visible = false;
    renderer.setRenderTarget(target);
    renderer.render(scene, rear);
    renderer.setRenderTarget(was.target);
    cockpit.visible = true;
    scene.fog.density = was.fog;
  }
  // words, screen: what the phone says now and its picture (for checks: en_check.py)
  return { drawNav, renderMirrors, group, words: () => words.slice(), screen: () => canvas, dispose() { target?.dispose(); screenMap.dispose(); } };
}
