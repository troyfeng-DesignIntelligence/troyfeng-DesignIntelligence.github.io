// The first-person world of the delivery microworld, rebuilt as an old street (portfolio edition, 2026-12-05).
// It answers to the same calls as the study build's fp-render.js (createFirstPersonWorld and everything it returns), so the
// game's own code runs on it unchanged: the same speeds for the three paces, the same durations, the same stops.
// What changed is only what is seen: an endless old street to ride, and at the end of every trip a crossing closed by the
// shop the order comes from or the gate it goes to. A trip is shown as its last metres: the scene cuts to the approach,
// and the place draws near and stops, where the study build let its facade appear at the stop.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "./tex.js";
import { makeLibrary, loadModels, addSky, P } from "./kit.js";
import { LEN, chunk, crossing, shopHouse, gateHouse, stand, SHOPS, GATES } from "./town.js";
import { makeDash } from "./dash.js";

const STYLE = "old-street-portfolio-v1";
const TONES = Object.freeze({                                   // the study build's three paces, unchanged
  normal: { speed: 15, bob: 0.004, lean: 0, blur: .7, blurOpacity: .13 },
  rush: { speed: 22, bob: 0.009, lean: 0.006, blur: 1.55, blurOpacity: .25 },
  sprint: { speed: 29, bob: 0.014, lean: 0.011, blur: 2.8, blurOpacity: .38 },
});
const TIERS = {
  high: { dpr: 2, shadow: 4096, ao: true, post: true, variants: 3, instances: 5 },      // for recording
  std: { dpr: 1.5, shadow: 2048, ao: false, post: true, variants: 3, instances: 5 },
  lite: { dpr: 1.25, shadow: 1024, ao: false, post: false, variants: 2, instances: 4 }, // phones
};
export const SUN = [-10, 27, 24];                               // towards the sun: behind the rider and to the left
const LANE = .75;                                               // the rider keeps right of the middle of the road
const ONCOMING = -2.0;
const ZJ = -4;                                                  // where the crossing's near edge stands at a stop (the house front is then at -11.4)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const breathe = () => new Promise((done) => setTimeout(done, 0));
const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return h >>> 0; };

const Grade = {
  uniforms: { tDiffuse: { value: null }, contrast: { value: 1.12 }, saturation: { value: .9 }, grain: { value: .03 }, vignette: { value: .22 }, time: { value: 0 },
    rush: { value: 0 }, centre: { value: new THREE.Vector2(.5, .5) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contrast, saturation, grain, vignette, time, rush; uniform vec2 centre; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){
      vec3 c;
      vec2 away = vUv - centre;
      float k = rush * smoothstep(.24, .5, abs(away.x));                                        // only the sides of the frame, as the study build blurs them
      if (k > .0004) { vec3 acc = vec3(0.0); for (int i = 0; i < 8; i++) acc += texture2D(tDiffuse, vUv - away * k * (float(i) / 7.0)).rgb; c = acc / 8.0; }
      else c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, saturation);
      c = (c - .5) * contrast + .5;
      c = mix(c * vec3(.95, .975, 1.03), c * vec3(1.035, 1.0, .955), smoothstep(.15, .8, l));     // cool shade, warm light
      vec2 d = vUv - .5; c *= 1.0 - vignette * dot(d, d) * 1.6;
      c += (hash(vUv * vec2(1920., 1080.)) - .5) * grain * (1.0 - l * .6);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

function fallbackWorld() {
  const noop = () => {}, resolved = () => Promise.resolve();
  return { setCourierPosition: noop, setActiveMerchant: noop, setCustomer: noop, showRoute: noop, clearRoute: noop, setCruising: noop, setSpeedTone: noop,
    setArrivalTarget: noop, animatePath: resolved, waitAtMerchant: resolved, playIncident: resolved, playDelivery: resolved, cruise: resolved,
    getVisualRuntime: () => ({ requestedArtLevel: "procedural", renderStyleVersion: STYLE, layers: {} }), destroy: noop };
}

export function createFirstPersonWorld(canvas, options = {}) {
  const query = new URLSearchParams(location.search);
  const config = { ...(window.__streetConfig || {}), ...(options.street || {}) };
  const here = new URL(".", import.meta.url);
  const modelBase = config.models || new URL("../assets/models/", here).href;
  const bakedBase = config.baked === undefined ? new URL("./baked/", here).href : config.baked;
  const coarse = window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 520;
  const tierName = TIERS[query.get("q")] ? query.get("q") : TIERS[config.tier] ? config.tier : coarse ? "lite" : "std";
  const tier = TIERS[tierName];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The game's panels cover the lower half of the picture, so the picture is shifted up under them like a view camera's
  // rising front: the horizon sits at about 38 % of the height and verticals stay vertical.
  const num = (key, fallback) => (query.has(key) && Number.isFinite(Number(query.get(key))) ? Number(query.get(key)) : fallback);
  const RISE = num("rise", .12), PITCH_STOP = num("pitch", .02), PITCH_RIDE = num("pitchride", .01);

  // ---- the study build's frame-time record, kept as it was (the game reads it)
  const performanceStartedAtMs = performance.now();
  const rp = { firstFrameAtMs: null, visibleFrameCount: 0, intervalSampleCount: 0, intervalTotalMs: 0, minimumInstantaneousFps: Number.POSITIVE_INFINITY,
    minimumWindowFps: Number.POSITIVE_INFINITY, longFramesOver50Ms: 0, lastVisibleFrameAtMs: null, windowStartedAtMs: performanceStartedAtMs, windowFrameCount: 0,
    contextLossCount: 0, contextRestoreCount: 0, contextLossEvents: [], contextRestoreEvents: [] };
  function resetVisibleFrameBoundary() { rp.lastVisibleFrameAtMs = null; rp.windowStartedAtMs = performance.now(); rp.windowFrameCount = 0; }
  function sampleRenderPerformance(frameAtMs) {
    if (document.visibilityState !== "visible") return;
    if (rp.firstFrameAtMs === null) rp.firstFrameAtMs = frameAtMs - performanceStartedAtMs;
    rp.visibleFrameCount += 1; rp.windowFrameCount += 1;
    if (rp.lastVisibleFrameAtMs !== null) {
      const intervalMs = frameAtMs - rp.lastVisibleFrameAtMs;
      if (intervalMs > 0) { rp.intervalSampleCount += 1; rp.intervalTotalMs += intervalMs; rp.minimumInstantaneousFps = Math.min(rp.minimumInstantaneousFps, 1000 / intervalMs); if (intervalMs > 50) rp.longFramesOver50Ms += 1; }
    }
    rp.lastVisibleFrameAtMs = frameAtMs;
    const windowDurationMs = frameAtMs - rp.windowStartedAtMs;
    if (windowDurationMs >= 1000) { rp.minimumWindowFps = Math.min(rp.minimumWindowFps, Math.max(0, rp.windowFrameCount - 1) * 1000 / windowDurationMs); rp.windowStartedAtMs = frameAtMs; rp.windowFrameCount = 0; }
  }
  function performanceSnapshot() {
    const now = performance.now(), round = (v) => Math.round(v * 100) / 100;
    const activeMs = now - rp.windowStartedAtMs;
    const activeFps = activeMs >= 250 && rp.windowFrameCount > 1 ? (rp.windowFrameCount - 1) * 1000 / activeMs : null;
    const doneFps = Number.isFinite(rp.minimumWindowFps) ? rp.minimumWindowFps : null;
    const candidates = [doneFps, activeFps].filter(Number.isFinite);
    const minimumFps = candidates.length ? Math.min(...candidates) : (Number.isFinite(rp.minimumInstantaneousFps) ? rp.minimumInstantaneousFps : 0);
    return { measurement: "visible_request_animation_frame_intervals", measurementDurationMs: round(now - performanceStartedAtMs),
      firstFrameAtMs: rp.firstFrameAtMs === null ? null : round(rp.firstFrameAtMs), visibleFrameCount: rp.visibleFrameCount,
      averageFps: rp.intervalTotalMs > 0 ? round(rp.intervalSampleCount * 1000 / rp.intervalTotalMs) : 0, minimumFps: round(minimumFps),
      minimumOneSecondFps: Number.isFinite(doneFps) ? round(doneFps) : null,
      minimumInstantaneousFps: Number.isFinite(rp.minimumInstantaneousFps) ? round(rp.minimumInstantaneousFps) : 0,
      longFramesOver50Ms: rp.longFramesOver50Ms, contextLossCount: rp.contextLossCount, contextRestoreCount: rp.contextRestoreCount,
      contextLossEvents: rp.contextLossEvents.map((e) => ({ ...e })), contextRestoreEvents: rp.contextRestoreEvents.map((e) => ({ ...e })), reducedMotion };
  }
  document.addEventListener("visibilitychange", resetVisibleFrameBoundary);

  // ---- renderer, camera, light
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !tier.post, powerPreference: "high-performance", preserveDrawingBuffer: Boolean(config.capture) });
  } catch (error) {
    options.onContextError?.(error);
    const fb = fallbackWorld();
    options.onVisualReady?.(fb.getVisualRuntime());
    return fb;
  }
  canvas.parentElement?.setAttribute("data-render-style", STYLE);
  let dpr = Math.min(window.devicePixelRatio || 1, Number(query.get("dpr")) || tier.dpr);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  if (!tier.post) canvas.style.filter = "contrast(1.1) saturate(.92)";

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfd6d8);
  scene.fog = new THREE.FogExp2(0xcfd6d8, .0085);
  const camera = new THREE.PerspectiveCamera(64, 1, .08, 700);
  camera.position.set(LANE, 1.48, 5.5);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  const sunDir = new THREE.Vector3(...SUN);
  const sun = new THREE.DirectionalLight(0xffe8c6, 4.0);            // the sun through thin cloud: from behind and to the left
  sun.position.copy(sunDir); sun.target.position.set(0, 0, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(tier.shadow, tier.shadow);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 140 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .04; sun.shadow.radius = 5;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xcdd6dc, 0x5a564c, .28));

  const dome = addSky(scene, sunDir.clone().normalize());
  {                                                                 // the drawn sky lights the shade
    const pm = new THREE.PMREMGenerator(renderer), sky = new THREE.Scene();
    const copy = dome.clone(); copy.material = dome.material.clone();
    sky.add(copy, new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6b675e, side: THREE.BackSide })));
    scene.environment = pm.fromScene(sky, 0, 1, 1000).texture;
    scene.environmentIntensity = 1.12;
    pm.dispose(); copy.material.dispose();
  }

  let composer = null, grade = null;
  if (tier.post) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType }));
    composer.addPass(new RenderPass(scene, camera));
    if (tier.ao) {
      const gtao = new GTAOPass(scene, camera, 4, 4);
      gtao.updateGtaoMaterial({ radius: .7, distanceExponent: 1.4, thickness: 1.4, scale: 1.25, samples: 16 });
      gtao.blendIntensity = 1.25;
      composer.addPass(gtao);
    }
    composer.addPass(new OutputPass());
    grade = new ShaderPass(Grade);
    grade.uniforms.grain.value = num("grain", .03);                // 0 for recording: moving grain doubles a clip's size
    composer.addPass(grade);
  }

  // ---- the rider's own handlebars, where the study build puts them
  const cockpit = new THREE.Group();
  camera.add(cockpit);

  // ---- state
  const layers = { world: "loading", environment: "loading", merchant: "loading", destination: "loading", cockpit: "loading" };
  let ready = false, destroyed = false;
  let L = null, models = null, cross = null, tower = null;
  const instances = [];                                             // lengths of street: { group, tail }
  const heroes = new Map();                                         // "merchant:id" | "customer:name" -> group
  const junction = new THREE.Group();
  junction.visible = false;
  scene.add(junction);
  let hero = null;
  const movers = [];                                                // traffic that comes the other way
  let scenery = "cruise";                                           // cruise | approach
  let order = [], z0 = 30;                                          // cruise: which instance stands where
  let approach = null;                                              // { inst, dist, mover }
  let moving = false, currentTone = "normal", currentTarget = { type: "merchant", label: "目的地" };
  let activeMerchant = { id: null, label: "" };
  let cameraShake = 0, shakeX = 0, shakeZ = 0, pitch = PITCH_RIDE, deliveryPulseUntil = 0, contextLossTimer = 0, readyNotified = false;
  let roadTrafficWasActive = false, roadTrafficActivationCount = 0, lastRoadTrafficVisibleCount = 0, travelled = 0, legCount = 0;
  let shadowDirty = true, shadowRide = 0, streak = 0, dash = null, odometer = 0, mirrorDirty = 3;
  const STREAK = { normal: .03, rush: .06, sprint: .095 };
  const shadowSlide = new THREE.Matrix4();

  const peripheralBlur = document.createElement("div");
  peripheralBlur.className = "peripheral-speed-blur";
  peripheralBlur.setAttribute("aria-hidden", "true");
  peripheralBlur.append(document.createElement("i"), document.createElement("i"));
  canvas.insertAdjacentElement("afterend", peripheralBlur);
  function updatePeripheralBlur() {
    const tone = TONES[currentTone], mobileScale = window.innerWidth < 640 ? .68 : 1;
    peripheralBlur.style.setProperty("--speed-blur", `${tone.blur * mobileScale}px`);
    peripheralBlur.style.setProperty("--speed-blur-opacity", `${tone.blurOpacity * mobileScale}`);
    peripheralBlur.dataset.tone = currentTone;
    peripheralBlur.classList.toggle("is-active", moving && !reducedMotion && !composer);          // with the film pass, the picture streaks itself
  }

  // ---- building the street
  function heroKey(type, id, label) { return type === "customer" ? `customer:${label}` : `merchant:${id || label}`; }
  function heroFor(type, id, label) {
    const key = heroKey(type, id, label);
    if (!heroes.has(key)) {
      const g = type === "customer" ? gateHouse(L, models, label) : shopHouse(L, models, id, label);
      g.traverse((n) => { if (n.isMesh) n.matrixAutoUpdate = false; });
      heroes.set(key, g);
    }
    return heroes.get(key);
  }
  const marks = [], mark = (label) => marks.push([label, Math.round(performance.now() - performanceStartedAtMs)]);
  async function build() {
    mark("start");
    if (bakedBase) { try { await T.loadBaked(bakedBase); } catch (e) { console.warn("street: drawing sheets here, baked set unreadable", String(e)); } }
    mark("baked sheets read");
    L = makeLibrary(7);
    mark("library");
    await breathe();
    models = await loadModels(modelBase);
    mark("models");
    try {
      const g = (await new GLTFLoader().loadAsync(modelBase + "rider-handlebars.glb")).scene;
      const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
      g.scale.setScalar(1.05 / size.x);
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3());
      g.position.set(-c.x, -box.min.y, -c.z);
      const bars = new THREE.Group();
      bars.add(g);
      bars.position.set(0, -1.03 - RISE * 1.675, -1.34); bars.rotation.y = Math.PI; bars.scale.setScalar(1.08);   // lowered by what the picture rose
      bars.traverse((n) => { if (n.isMesh) { n.castShadow = false; n.material.envMapIntensity = .8; n.material.color.multiplyScalar(.5); n.material.roughness = Math.min(n.material.roughness, .55); } });
      cockpit.add(bars);
      dash = makeDash({ cockpit, rise: RISE * 1.675, renderer, scene, mirrorsLive: Boolean(tier.post) });
      layers.cockpit = "ready";
    } catch (e) { layers.cockpit = "fallback"; console.warn("street: handlebars missing", String(e)); }
    if (destroyed) return;
    const variants = [];
    for (let v = 0; v < tier.variants; v += 1) { variants.push(chunk(L, models, v)); mark("length " + v); await breathe(); if (destroyed) return; }
    for (let i = 0; i < tier.instances; i += 1) {
      const group = i < variants.length ? variants[i] : variants[i % variants.length].clone();
      group.visible = false;
      group.traverse((n) => { n.matrixAutoUpdate = n === group; });
      scene.add(group);
      instances.push({ group, tail: group.getObjectByName("tail"), variant: i % variants.length });
    }
    layers.world = "ready";
    cross = crossing(L, models);
    junction.add(cross);
    mark("crossing");
    await breathe();
    tower = new THREE.Mesh(P(70, 140), new THREE.MeshBasicMaterial({ map: T.farTower({}), transparent: true, fog: false, depthWrite: false, opacity: .5, color: 0xdfe6ea }));
    scene.add(tower);
    const blob = (() => {
      const c = document.createElement("canvas"); c.width = 64; c.height = 128;
      const g = c.getContext("2d"), grad = g.createRadialGradient(32, 64, 4, 32, 64, 62);
      grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(.55, "rgba(255,255,255,.8)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      g.save(); g.translate(32, 64); g.scale(.5, 1); g.translate(-32, -64); g.fillStyle = grad; g.fillRect(-64, 0, 192, 128); g.restore();
      return new THREE.MeshBasicMaterial({ color: 0x0c0e10, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: .5, depthWrite: false });
    })();
    for (const [key, tint] of [["van", 0xd2d0c8], ["sedan", 0x8e9296], ["van", 0xa9a59a], ["sedan", 0x4a4e52]]) {
      const holder = new THREE.Group();
      stand(holder, models, key, 0, 0, 0, tint);
      holder.traverse((n) => { if (n.isMesh) n.castShadow = false; });                 // its shadow is a soft dark patch that travels with it
      const under = new THREE.Mesh(P(2.5, 5.6), blob);
      under.rotation.x = -Math.PI / 2; under.position.set(.5, .03, -.4);
      holder.add(under);
      holder.visible = false;
      scene.add(holder);
      movers.push(holder);
    }
    layers.environment = "ready";
    if (activeMerchant.id) heroFor("merchant", activeMerchant.id, activeMerchant.label);
    layers.merchant = "ready"; layers.destination = "ready";
    mark("first place");
    ready = true;
    if (scenery === "approach" && approach) layoutApproach(approach.type, approach.id, approach.label, approach.remaining);
    else layoutCruise();
    options.onVisualReady?.({ ...runtime(), renderStyleVersion: STYLE });
    // the rest of the places, one at a time while the player reads
    const queue = [...(Array.isArray(options.merchantIds) ? options.merchantIds : []).map((id) => ["merchant", id, SHOPS[id]?.name || ""]), ...GATES.map((name) => ["customer", null, name])];
    for (const [type, id, label] of queue) {
      if (destroyed) return;
      await new Promise((done) => (window.requestIdleCallback ? window.requestIdleCallback(done, { timeout: 900 }) : setTimeout(done, 250)));
      if (destroyed) return;
      if (type === "merchant" && !label) continue;
      heroFor(type, id, label);
    }
  }

  function showHero(type, id, label) {
    const next = heroFor(type, id, label);
    if (hero === next) return;
    if (hero) junction.remove(hero);
    hero = next;
    hero.position.set(0, 0, -7.4);
    junction.add(hero);
  }
  function setMovers(list) { movers.forEach((m, i) => { m.visible = list.includes(i); }); }
  function layoutCruise() {
    scenery = "cruise"; approach = null;
    if (!ready) return;
    junction.visible = false;
    order = instances.map((_, i) => i);
    z0 = 30;
    instances.forEach((it) => { it.group.visible = true; if (it.tail) it.tail.visible = true; });
    placeCruise();
    tower.position.set(3, 60, -230);
    movers.forEach((m, i) => { m.userData.base = -40 - i * 62 - (i % 2) * 17; m.position.x = ONCOMING + (i % 2) * .12; });
    pitch = PITCH_RIDE;
    shadowDirty = true; mirrorDirty = 3;
  }
  function placeCruise() {
    while (z0 - LEN > 30) { z0 -= LEN; order.push(order.shift()); }
    order.forEach((idx, slot) => { const g = instances[idx].group; g.position.z = z0 - slot * LEN; g.updateMatrix(); });
    const span = 250;
    movers.forEach((m) => { let z = m.userData.base + travelled * 1.9; z = ((z - 24) % span + span) % span - span + 24; m.position.z = z; });
  }
  function layoutApproach(type, id, label, remaining) {
    scenery = "approach";
    approach = { type, id, label, remaining, dist: remaining, inst: null, mover: -1 };
    if (!ready) return;
    showHero(type, id, label);
    junction.visible = true;
    const order2 = type === "customer" ? GATES.indexOf(label) + 1 : Object.keys(SHOPS).indexOf(id);                // each place on its own length of street
    const variant = (order2 >= 0 ? order2 : hash(heroKey(type, id, label))) % Math.max(1, new Set(instances.map((it) => it.variant)).size);
    const pickInst = Math.max(0, instances.findIndex((it) => it.variant === variant));
    instances.forEach((it, i) => { it.group.visible = i === pickInst; if (it.tail) it.tail.visible = false; });
    approach.inst = instances[pickInst];
    legCount += 1;
    approach.mover = remaining >= 12 && (hash(label) + legCount) % 5 < 2 ? (hash(label) + legCount) % movers.length : -1;      // now and then something comes the other way
    setMovers([]);
    tower.position.set(type === "customer" ? 14 : -15, 60, -150);
    pitch = PITCH_STOP;
    placeApproach(remaining);
  }
  function placeApproach(remaining) {
    if (!approach) return;
    if (remaining < approach.remaining) odometer += approach.remaining - remaining;
    approach.remaining = remaining;
    mirrorDirty = 3;
    if (!ready || !approach.inst) return;
    const zj = ZJ - remaining;
    junction.position.z = zj;
    approach.inst.group.position.z = zj + LEN; approach.inst.group.updateMatrix();
    if (approach.mover >= 0) {
      const m = movers[approach.mover], gone = approach.dist - remaining;
      m.position.set(ONCOMING, 0, -26 + gone * 2.7);                                  // it is past the rider before the stop
      m.visible = moving && m.position.z < 16;
    }
    shadowDirty = true;
  }

  // ---- the game's calls
  function syncRoadTraffic() {
    const visible = movers.filter((m) => m.visible).length;
    if (moving && !roadTrafficWasActive) { roadTrafficActivationCount += 1; lastRoadTrafficVisibleCount = visible; }
    roadTrafficWasActive = moving;
  }
  function setSpeedTone(speedId) { currentTone = TONES[speedId] ? speedId : "normal"; updatePeripheralBlur(); }
  function setArrivalTarget(type, label) { currentTarget = { type, label }; }
  function setActiveMerchant(merchantId, merchantLabel = "") { if (merchantId) activeMerchant = { id: merchantId, label: merchantLabel || SHOPS[merchantId]?.name || "" }; }
  function targetArgs() {
    if (currentTarget.type === "customer") return ["customer", null, currentTarget.label || GATES[0]];
    const known = currentTarget.label && currentTarget.label === activeMerchant.label;
    return ["merchant", known || !currentTarget.label ? activeMerchant.id : null, currentTarget.label || activeMerchant.label || "商家"];
  }
  function setCruising(active) {
    if (active) { currentTarget = { type: "cruise", label: "巡行" }; setSpeedTone("normal"); if (scenery !== "cruise" || !ready) layoutCruise(); }
    moving = Boolean(active);
    mirrorDirty = 3;
    if (scenery === "cruise") setMovers(moving ? movers.map((_, i) => i) : []);
    syncRoadTraffic(); updatePeripheralBlur();
  }
  function animatePath(from, to, durationMs, speedId = "normal", onProgress) {
    setSpeedTone(speedId);
    const dist = TONES[currentTone].speed * Math.max(1, durationMs) / 1000;
    if (currentTarget.type === "cruise") { if (scenery !== "cruise") layoutCruise(); }
    else layoutApproach(...targetArgs(), dist);
    moving = true;
    if (scenery === "cruise") setMovers(movers.map((_, i) => i));
    syncRoadTraffic(); updatePeripheralBlur();
    const started = performance.now();
    return new Promise((resolve) => {
      function step(now) {
        const raw = clamp((now - started) / Math.max(1, durationMs), 0, 1);
        if (scenery === "approach") placeApproach(dist * (1 - raw));
        onProgress?.(raw);
        if (raw < 1) requestAnimationFrame(step);
        else {
          moving = false;
          if (scenery === "approach") { placeApproach(0); setMovers([]); } else setMovers([]);
          syncRoadTraffic(); updatePeripheralBlur();
          resolve();
        }
      }
      requestAnimationFrame(step);
    });
  }
  function waitAtMerchant(durationMs, onProgress) {
    moving = false;
    const args = targetArgs();
    if (currentTarget.type !== "cruise" && !(scenery === "approach" && approach && heroKey(approach.type, approach.id, approach.label) === heroKey(...args) && approach.remaining === 0)) layoutApproach(...args, 0);
    setMovers([]); syncRoadTraffic(); updatePeripheralBlur();
    const started = performance.now();
    return new Promise((resolve) => {
      function step(now) {
        const raw = clamp((now - started) / Math.max(1, durationMs), 0, 1);
        onProgress?.(raw);
        if (raw < 1) requestAnimationFrame(step); else resolve();
      }
      requestAnimationFrame(step);
    });
  }
  function playIncident() {
    cameraShake = reducedMotion ? .025 : .09;
    canvas.parentElement?.classList.add("incident-flash");
    window.setTimeout(() => canvas.parentElement?.classList.remove("incident-flash"), 650);
    return new Promise((resolve) => window.setTimeout(resolve, reducedMotion ? 260 : 720));
  }
  function playDelivery() {
    deliveryPulseUntil = performance.now() + (reducedMotion ? 260 : 650);
    return new Promise((resolve) => window.setTimeout(resolve, reducedMotion ? 220 : 440));
  }
  function cruise(durationMs = 1200) { setArrivalTarget("cruise", "巡行"); return animatePath(null, null, durationMs, "normal"); }

  function resize() {
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, 0, Math.round(RISE * height), width, height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(width, height); }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    rp.contextLossCount += 1;
    rp.contextLossEvents.push({ atMs: Math.round((performance.now() - performanceStartedAtMs) * 100) / 100 });
    contextLossTimer = window.setTimeout(() => options.onContextError?.(new Error("WebGL context lost")), 800);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    window.clearTimeout(contextLossTimer);
    rp.contextRestoreCount += 1;
    rp.contextRestoreEvents.push({ atMs: Math.round((performance.now() - performanceStartedAtMs) * 100) / 100 });
    shadowDirty = true;
    options.onContextRestored?.();
  });

  // ---- every frame
  let lastFrameAt = performance.now(), elapsed = 0;
  let animationFrame = 0, slowFor = 0, lastInfo = { calls: 0, triangles: 0 }, cpuMs = 0, cpuFrames = 0;
  function renderLoop() {
    animationFrame = requestAnimationFrame(renderLoop);
    const cpuStart = performance.now();
    sampleRenderPerformance(performance.now());
    const frameAt = performance.now(), rawDelta = (frameAt - lastFrameAt) / 1000, delta = Math.min(.04, rawDelta);
    lastFrameAt = frameAt; elapsed += rawDelta;
    const tone = TONES[currentTone];
    if (moving && ready && scenery === "cruise") {
      const d = delta * tone.speed;
      travelled += d; z0 += d; odometer += d; placeCruise();
      // the street's shadows ride along with it: the shadow map is drawn afresh every dozen metres, and slid in between
      shadowRide += d;
      if (shadowRide > 12 || !sun.shadow.map) { shadowDirty = true; shadowRide = 0; } else sun.shadow.matrix.multiply(shadowSlide.makeTranslation(0, 0, -d));
    }

    const motionScale = moving ? 1 : .16;
    const bob = reducedMotion ? 0 : Math.sin(elapsed * (currentTone === "sprint" ? 15 : 11)) * tone.bob * motionScale;
    const sway = reducedMotion ? 0 : Math.sin(elapsed * .72) * .009 * motionScale;
    cockpit.position.y = bob;
    cockpit.rotation.z += ((sway + tone.lean * motionScale) - cockpit.rotation.z) * .08;
    camera.position.x += (LANE + sway * .6 - camera.position.x) * .06;
    camera.position.y += ((1.48 + bob * .35) - camera.position.y) * .08;
    if (cameraShake > .001) { shakeZ = (Math.random() - .5) * cameraShake; shakeX = (Math.random() - .5) * cameraShake * .4; cameraShake *= .86; }
    else { shakeZ *= .82; shakeX *= .82; }
    camera.rotation.set(pitch + shakeX, 0, shakeZ);

    renderer.info.reset();
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    if (dash && ready) {
      dash.drawNav({ cruise: scenery === "cruise", type: approach?.type, label: approach?.label, remaining: approach?.remaining ?? 0, travelled: odometer, moving });
      if (moving) dash.renderMirrors(camera, scenery === "cruise" ? 3 : 2);
      else if (mirrorDirty > 0) { mirrorDirty -= 1; dash.renderMirrors(camera, 1); }
    }
    if (composer) {
      streak += ((moving && !reducedMotion ? STREAK[currentTone] : 0) - streak) * .22;
      grade.uniforms.rush.value = streak;
      grade.uniforms.centre.value.set(.5, .5 + RISE);
      grade.uniforms.time.value = Math.floor(elapsed * 12) * .37;
      composer.render();
    } else renderer.render(scene, camera);
    cpuMs += performance.now() - cpuStart; cpuFrames += 1;
    if (cpuFrames >= 30) { lastInfo.cpuMs = Math.round(cpuMs / cpuFrames * 10) / 10; cpuMs = 0; cpuFrames = 0; }
    lastInfo = { ...lastInfo, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    if (!readyNotified) { readyNotified = true; options.onReady?.(); }

    // a machine that cannot keep up gets a lighter picture rather than a slide show
    if (ready && tierName !== "high" && document.visibilityState === "visible") {
      if (rawDelta < .25) slowFor = rawDelta > 1 / 24 ? slowFor + rawDelta : Math.max(0, slowFor - rawDelta * 2);     // a throttled background page is not a slow machine
      if (slowFor > 2.5 && dpr > 1) { dpr = Math.max(1, dpr - .25); slowFor = 0; resize(); }
      else if (slowFor > 2.5 && sun.shadow.mapSize.x > 1024) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; shadowDirty = true; slowFor = 0; }
    }
  }

  function runtime() {
    return { requestedArtLevel: "all", layerCompositionVersion: STYLE, layers: { ...layers }, assetFallbackUsed: Object.values(layers).includes("fallback"),
      activeMerchantId: activeMerchant.id, activeMerchantVisible: scenery === "approach" && approach?.type === "merchant",
      activeDestinationVisible: scenery === "approach" && approach?.type === "customer", tier: tierName, pixelRatio: dpr };
  }
  function destroy() {
    destroyed = true;
    cancelAnimationFrame(animationFrame);
    window.clearTimeout(contextLossTimer);
    observer.disconnect();
    document.removeEventListener("visibilitychange", resetVisibleFrameBoundary);
    peripheralBlur.remove();
    scene.traverse((n) => { n.geometry?.dispose(); });
    renderer.dispose();
  }

  renderLoop();
  window.__streetWorld = { pose: (...a) => api.debug.pose(...a), setMoving: (v) => api.debug.setMoving(v),      // for recording: the game itself never calls it
    navWords: () => (dash ? dash.words() : []), navScreen: () => (dash ? dash.screen() : null) };            // the phone's screen as last drawn: its words, its picture (for checks)
  build().catch((error) => {
    console.error("street: could not be built", error);
    Object.keys(layers).forEach((k) => { if (layers[k] === "loading") layers[k] = "fallback"; });
    options.onVisualReady?.({ ...runtime(), renderStyleVersion: STYLE });
  });

  const api = {
    setCourierPosition() {}, setActiveMerchant, setCustomer() {}, showRoute() {}, clearRoute() {}, setCruising, setSpeedTone, setArrivalTarget,
    animatePath, waitAtMerchant, playIncident, playDelivery, cruise,
    getVisualRuntime: () => ({ ...runtime(), renderStyleVersion: STYLE,
      groundCoverage: { version: "old-street-ground-v1", assetMeshes: instances.length, proceduralMeshesVisible: 0 },
      peripheralBlur: { active: moving && !reducedMotion, tone: peripheralBlur.dataset.tone || "normal", pixels: Number.parseFloat(peripheralBlur.style.getPropertyValue("--speed-blur")) || 0 },
      roadTraffic: { active: moving, totalCount: movers.length, visibleCount: movers.filter((m) => m.visible).length, activationCount: roadTrafficActivationCount,
        lastActivationVisibleCount: lastRoadTrafficVisibleCount, customerVisible: false },
      street: { ...lastInfo, heroes: heroes.size, sheetsDrawn: { ...T.bakeState().drawn }, marks: marks.slice() },
      performance: performanceSnapshot() }),
    destroy,
    // for look-dev and recording only: put the world in a given place without playing a trip
    debug: { pose(type, id, label, remaining = 0) { if (type === "cruise") { layoutCruise(); } else { setActiveMerchant(id, label); currentTarget = { type, label }; layoutApproach(type, id, label, remaining); } },
      isReady: () => ready, scene, camera, renderer, heroes, setMoving(v) { moving = v; if (scenery === "cruise") setMovers(v ? movers.map((_, i) => i) : []); updatePeripheralBlur(); } },
  };
  return api;
}
