// 3D game on the Karnataka map. Logic uses map coordinates (x east, y south); three.js draws it.
const $ = id => document.getElementById(id);
const S = 8, SIZE = 1024 * S; // one map pixel = 8 world units
const P = (x, y) => ({ x: x * S, y: y * S });
// Town positions in map pixels. 1 = main town (name sign, fuel, healing, repairs)
const TOWNS = [["Bengaluru",770,724,1],["Mysore",449,843,1],["Mandya",603,836,1],["Hassan",506,714,1],["Mangalore",249,747,1],
["Udupi",215,618,1],["Karwar",119,362,1],["Shivamogga",450,436,1],["Davanagere",574,496,1],["Chitradurga",419,548,1],["Hubli",650,297,1],
["Bagalkot",317,274,1],["Vijayapura",440,206,1],["Badami",469,285,1],["Tumakuru",678,650,1],["Kolar",890,688,1],["Magadi",712,736],
["Ramanagara",620,770],["Maddur",654,803],["Puttur",321,746],["Kundapura",199,544,1],["Sagar",321,458],["Ballari",614,467],["Bidar",617,193],
["Raichur",673,336],["Gadag",522,329],["Sira",658,591],["Hoskote",832,702],["Belur",449,726],["Kadur",478,620]]
  .map(([name, x, y, main]) => ({ name, main, ...P(x, y) }));
const LAND = [[145,262],[232,258],[255,215],[330,195],[430,190],[440,145],[515,165],[630,160],[700,200],[690,245],[725,300],[705,355],
[645,360],[630,375],[670,490],[775,485],[750,545],[850,550],[940,620],[935,660],[975,675],[960,745],[815,780],[770,860],[720,870],[745,890],
[700,940],[610,975],[520,950],[400,870],[340,835],[300,800],[235,778],[215,660],[190,550],[165,460],[105,390],[100,350]].map(([x, y]) => P(x, y));
const TYPES = { car: { len: 44, wid: 24, max: 330, burn: 1, color: 0xe5484d }, bike: { len: 30, wid: 9, max: 430, burn: .6, color: 0x3fb6ff },
  truck: { len: 66, wid: 30, max: 240, burn: 1.5, color: 0xf2f2f2 } };
const town = n => TOWNS.find(t => t.name === n);
const MISSIONS = [
  { name: "Take a parcel to Tumakuru", pay: 300, go: ["Tumakuru"] },
  { name: "Drive to Magadi, Ramanagara, then Maddur", pay: 500, car: true, time: 60, go: ["Magadi", "Ramanagara", "Maddur"] },
  { name: "Collect cash in Mandya, Mysore and Hassan", pay: 600, go: ["Mandya", "Mysore", "Hassan"] },
  { name: "Lose the police", pay: 900, heat: 3, go: [] },
  { name: "Drive a truck to Mangalore", pay: 1500, car: "truck", time: 70, go: ["Mangalore"] }];

const keys = {}, pad = { x: 0, y: 0 };
let stance = "stand", runOn = false, yaw = -Math.PI / 2, orbit = 0, pitch = 1, wasCar = null;
let player, cars, traffic, police, cash, job, stars, escape, arrest, hurt, clock = 0, paused, running = false, last, noteTimer;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const down = (...c) => c.some(k => keys[k]);
const mission = () => MISSIONS[player.done % MISSIONS.length];
const target = () => job ? town(mission().go[job.step] || "") : town("Bengaluru");
function inLand(x, y) { // point-in-polygon test
  let inside = false;
  LAND.forEach((a, i) => {
    const b = LAND[(i + 1) % LAND.length];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
}
// Roads join each town to its 3 nearest towns
const links = TOWNS.map(a => TOWNS.map((t, i) => i).sort((i, j) => dist(TOWNS[i], a) - dist(TOWNS[j], a)).slice(1, 4));
const roads = links.flatMap((l, i) => l.filter(j => j > i || !links[j].includes(i)).map(j => [TOWNS[i], TOWNS[j]]));
const onRoad = (p, gap) => roads.some(([a, b]) => {
  const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k) < gap;
});
const buildings = [];
TOWNS.forEach((t, i) => {
  for (let n = 0; n < (t.main ? 8 : 3); n++) {
    const a = n * Math.PI / 4 + .4, r = 140 + (n % 2) * 50;
    const b = { x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r, w: 50, h: 52 + (i * 17 + n * 29) % (t.main ? 100 : 35) };
    if (inLand(b.x, b.y) && TOWNS.every(o => dist(o, b) > 110) && !onRoad(b, 52)) buildings.push(b);
  }
});
// ---- Terrain: hills, rivers and coast. Towns and roads stay level. ----
const RIVERS = [[[190,480],[300,500],[360,600],[430,660],[520,660],[580,700],[660,800],[700,880],[735,915]],
  [[240,320],[360,350],[470,360],[560,385],[640,360],[735,345]]].map(r => r.map(([x, y]) => P(x, y)));
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
}
const townGap = p => Math.min(...TOWNS.map(t => dist(t, p)));
const riverGap = p => Math.min(...RIVERS.flatMap(r => r.slice(1).map((b, i) => segDist(p, r[i], b))));
const coastGap = p => Math.min(...LAND.map((a, i) => segDist(p, a, LAND[(i + 1) % LAND.length])));
const inRiver = (p, width = 60) => riverGap(p) < width && townGap(p) > 220;
const clamp01 = v => Math.max(0, Math.min(1, v));
function terrainY(p) {
  if (!inLand(p.x, p.y)) return -40;
  if (inRiver(p, 75)) return -30;
  const flat = clamp01((townGap(p) - 250) / 200) * clamp01((coastGap(p) - 30) / 200);
  if (!flat) return 0;
  const road = clamp01((Math.min(...roads.map(([a, b]) => segDist(p, a, b))) - 75) / 190);
  const hill = Math.max(0, Math.sin(p.x / 330) * Math.cos(p.y / 390) + .6 * Math.sin((p.x + p.y) / 230) + .2) * 95;
  return hill * flat * road;
}
const groundY = (x, y) => { const p = { x, y }; return onRoad(p, 30) ? 0 : terrainY(p); }; // roads over water are bridges
let onWall = (x, y, r) => ((!inLand(x, y) || inRiver({ x, y })) && !onRoad({ x, y }, 24)) || buildings.some(b => Math.abs(x - b.x) < b.w / 2 + r && Math.abs(y - b.y) < b.w / 2 + r);

// ---- 3D scene ----
const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 1, 9000);
const sun = new THREE.DirectionalLight(0xffffff, .7), sky = new THREE.HemisphereLight(0xffffff, 0x445566, .7);
sun.position.set(1, 2, 1);
scene.add(sun, sky);
scene.background = new THREE.Color(0x87c4ee);
const mat = (color, roughness = .7, metalness = .05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -500, right: 500, top: 500, bottom: -500, far: 2000 });
sun.shadow.bias = -.0005;
scene.add(sun.target);
function box(parent, w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const mapImage = new Image();
mapImage.src = "map.png";
const mapTexture = new THREE.TextureLoader().load("map.png");
mapTexture.anisotropy = renderer.capabilities.getMaxAnisotropy(); // sharper ground
const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshStandardMaterial({ map: mapTexture, roughness: 1 }));
ground.receiveShadow = true;
ground.rotation.x = -Math.PI / 2;
ground.position.set(SIZE / 2, 0, SIZE / 2);
scene.add(ground);
// Textures painted by code: windows, and a matching "which windows are lit" map
function paint(draw) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  draw(c.getContext("2d"));
  return new THREE.CanvasTexture(c);
}
const windows = lit => paint(g => {
  g.fillStyle = lit ? "#000" : "#ddd"; g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 4; x++) for (let y = 0; y < 5; y++) {
    g.fillStyle = lit ? ((x * 7 + y * 3) % 5 < 3 ? "#ffd277" : "#000") : "#34495e";
    g.fillRect(8 + x * 30, 6 + y * 24, 20, 15);
  }
});
const wallMat = new THREE.MeshStandardMaterial({ map: windows(false), emissiveMap: windows(true), emissive: 0xffffff, roughness: .6, metalness: .1 });
const dummy = new THREE.Object3D(), tint = new THREE.Color();
function instances(geometry, material, items, set) { // one draw call for many copies
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  items.forEach((item, i) => {
    dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0);
    const color = set(item, i);
    dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    if (color) mesh.setColorAt(i, tint.setHex(color));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
const cube = new THREE.BoxGeometry(1, 1, 1);
instances(cube, wallMat, buildings, (b, i) => {
  dummy.position.set(b.x, b.h / 2, b.y); dummy.scale.set(b.w, b.h, b.w);
  return [0xf0d9b5, 0xe08a6d, 0xa9cbe0, 0xf4f4ee][i % 4];
});
instances(new THREE.ConeGeometry(.75, 1, 4), mat(0x8a3f33), buildings, b => {
  dummy.position.set(b.x, b.h + 9, b.y); dummy.scale.set(b.w, 18, b.w); dummy.rotation.y = Math.PI / 4;
});
// 1 procedural geometry: lumpy tree crowns made by moving the points of a sphere
const crown = new THREE.SphereGeometry(16, 9, 7), pts = crown.attributes.position;
for (let i = 0; i < pts.count; i++) {
  const x = pts.getX(i), y = pts.getY(i), z = pts.getZ(i), k = 1 + .22 * Math.sin(x * .7) * Math.cos(z * .6 + y * .5);
  pts.setXYZ(i, x * k, y * k, z * k);
}
crown.computeVertexNormals();
const trees = [];
TOWNS.forEach((t, i) => {
  for (let n = 0; n < 14; n++) {
    const a = n * 2.4 + i, r = 250 + (n * 37) % 180, p = { x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r };
    if (inLand(p.x, p.y) && !inRiver(p, 100) && TOWNS.every(o => dist(o, p) > 200) && !onRoad(p, 45)) trees.push(p);
  }
});
instances(new THREE.CylinderGeometry(2.5, 4, 24, 7), mat(0x6b4a2f, 1), trees, p => { dummy.position.set(p.x, groundY(p.x, p.y) + 20, p.y); dummy.scale.set(1.4, 1.7, 1.4); });
instances(crown, mat(0xffffff, .9), trees, (p, i) => { dummy.position.set(p.x, groundY(p.x, p.y) + 56, p.y); dummy.scale.set(1.5, 1.5, 1.5); return [0x2f7d32, 0x4c9a3a, 0x256d45][i % 3]; });
// Sharp roads with lane lines, drawn on top of the map
const flat = (items, width, y, color) => instances(cube, mat(color, 1), items, ([a, b]) => {
  dummy.position.set((a.x + b.x) / 2, y, (a.y + b.y) / 2);
  dummy.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
  dummy.scale.set(dist(a, b), .2, width);
});
flat(roads, 54, .5, 0xbdb7a8);
flat(roads, 44, .8, 0x33363b);
flat(roads.flatMap(([a, b]) => {
  const n = Math.floor(dist(a, b) / 60), at = k => ({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
  return Array.from({ length: n }, (_, i) => [at(i), at(i + .5)]);
}), 3, 1.1, 0xffd95a);
// Fine grain so the ground stays crisp up close
const grain = paint(c => {
  for (let i = 0; i < 4000; i++) {
    c.fillStyle = i % 2 ? "#fff" : "#000";
    c.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
});
grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(1 / 130, 1 / 130);
const soil = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(LAND.map(p => new THREE.Vector2(p.x, -p.y)))),
  new THREE.MeshStandardMaterial({ map: grain, transparent: true, opacity: .22, depthWrite: false }));
soil.rotation.x = -Math.PI / 2; soil.position.y = .2; soil.receiveShadow = true;
scene.add(soil);
const glow = color => new THREE.MeshStandardMaterial({ color, emissive: color });
const headMat = glow(0xfff2b0), tailMat = glow(0xff2222), redMat = glow(0xff0000), blueMat = glow(0x0044ff);
TOWNS.filter(t => t.main).forEach(t => { // floating name signs
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#000b"; g.fillRect(0, 0, 256, 64);
  g.fillStyle = "#fff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.fillText(t.name, 128, 44);
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  sign.position.set(t.x, 170, t.y); sign.scale.set(120, 30, 1);
  scene.add(sign);
});
function vehicle(type, color) {
  const t = TYPES[type], g = new THREE.Group();
  const shape = new THREE.Shape(), L = t.len / 2; // side outline of the body, extruded to its width
  shape.moveTo(-L, 6); shape.lineTo(L - 3, 6); shape.quadraticCurveTo(L + 2, 10, L - 4, 15);
  shape.lineTo(-L + 3, 17); shape.quadraticCurveTo(-L - 2, 14, -L, 6);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: t.wid - 4, bevelThickness: 2, bevelSize: 1.5, bevelSegments: 2 }), mat(color || t.color, .25, .6));
  body.position.z = -(t.wid - 4) / 2; body.castShadow = true; g.add(body);
  box(g, t.len * .38, 9, t.wid * .8, 0x1b2a38, type === "truck" ? t.len * .28 : -3, 21, 0).material = mat(0x1b2a38, .05, .9);
  const wheel = new THREE.CylinderGeometry(6, 6, 5, 14); wheel.rotateX(Math.PI / 2);
  for (const x of [-t.len * .32, t.len * .32])
    for (const z of type === "bike" ? [0] : [-t.wid / 2, t.wid / 2]) {
      const w = new THREE.Mesh(wheel, mat(0x111111, .9)); w.position.set(x, 6, z); w.castShadow = true; g.add(w);
    }
  for (const z of [-t.wid * .3, t.wid * .3]) {
    box(g, 2, 3, 5, 0, L, 12, z).material = headMat;
    box(g, 2, 3, 5, 0, -L - 1, 13, z).material = tailMat;
  }
  if (color === 0x14213d) [redMat, blueMat].forEach((m, i) => box(g, 6, 4, 8, 0, -3, 28, i ? 4 : -4).material = m);
  scene.add(g);
  return g;
}
// A man built from shapes: jacket, shirt, tie, hair, swinging arms and legs
function human(suit, skin = 0xc98d63, tie = null) {
  const group = new THREE.Group();
  const limb = (y, z, w, h, color, end) => { // pivots at the hip or shoulder
    const p = new THREE.Group(); p.position.set(0, y, z);
    const m = box(p, w, h, w, color, 0, -h / 2, 0);
    m.geometry = new THREE.CylinderGeometry(w / 2, w * .4, h, 10);
    box(p, w + 1, 3, w, end, 1, -h - 1, 0);
    group.add(p); return p;
  };
  const legs = [-3.5, 3.5].map(z => limb(18, z, 6, 16, suit, 0x08080a));
  const torso = box(group, 9, 17, 14, suit, 0, 26.5, 0);
  torso.geometry = new THREE.CylinderGeometry(7.5, 5.5, 17, 12); torso.scale.x = .65;
  if (tie) { box(group, 1, 13, 6, 0xdddddd, 4.6, 28, 0); box(group, 1, 11, 2, tie, 5.3, 27, 0); }
  const arms = [-9.5, 9.5].map(z => limb(34, z, 4.5, 14, suit, skin));
  box(group, 8, 9, 8, skin, 0, 40, 0).geometry = new THREE.SphereGeometry(4.8, 16, 12);
  box(group, 9, 4, 9, 0x17151a, -.5, 42, 0).geometry = new THREE.SphereGeometry(5.1, 16, 8, 0, 7, 0, 1.3);
  scene.add(group);
  return { group, legs, arms, torso };
}
const hero = human(0x1c1c22, 0xd9a577, 0x8b1e1e), person = hero.group;
const ring = new THREE.Mesh(new THREE.TorusGeometry(34, 5, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffe14d }));
ring.rotation.x = Math.PI / 2;
scene.add(ring);
const place = (mesh, o, lift = 0) => { mesh.position.set(o.x, lift + groundY(o.x, o.y), o.y); mesh.rotation.y = -(o.a || 0); };

// ---- Start, save, pause ----
function notify(text) {
  $("note").textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => $("note").textContent = "", 2500);
}
function startGame(user) {
  const s = user.save, v2 = s.v === 2, home = town("Bengaluru"); // old 2D positions are ignored
  player = { x: v2 ? s.x : home.x, y: v2 ? s.y : home.y + 40, money: s.money || 0, done: s.done || 0, got: v2 ? s.got : [],
    health: s.health ?? 100, a: 0, step: 0, jump: 0, car: null };
  const parked = v2 ? s.cars : [["car", "Bengaluru", 60], ["bike", "Bengaluru", -60], ["truck", "Bengaluru", 0], ["car", "Mysore", 50], ["bike", "Hubli", 50], ["car", "Mangalore", 40]]
    .map(([type, n, dx]) => ({ type, x: town(n).x + dx, y: town(n).y - 30, a: 0, v: 0, fuel: 100, hp: 100 }));
  cars = parked.map(c => ({ ...c, mesh: vehicle(c.type) }));
  traffic = TOWNS.map((t, i) => ({ x: t.x, y: t.y, a: 0, to: links[i][0], mesh: vehicle(i % 5 ? "car" : "truck", 0xe9a23b) }));
  cash = TOWNS.map((t, id) => {
    const c = { id, x: t.x, y: t.y + 75, mesh: null };
    c.mesh = box(scene, 18, 12, 12, 0x2fbf5b, c.x, 9 + groundY(c.x, c.y), c.y);
    return c;
  });
  police = []; job = null; stars = escape = arrest = hurt = 0;
  $("who").textContent = user.username + "'s profile";
  $("shirt").value = s.suit || "#1c1c22";
  $("night").checked = s.night !== false;
  setPaused(false);
  running = true;
  last = performance.now();
  requestAnimationFrame(loop);
}
function save() {
  if (!running) return Promise.resolve();
  const p = player.car || player;
  return api("save", { v: 2, x: p.x, y: p.y, money: player.money, done: player.done, got: player.got, health: player.health,
    cars: cars.map(({ mesh, ...c }) => ({ ...c, v: 0 })), suit: $("shirt").value, night: $("night").checked })
    .catch(() => notify("Could not save. Check the server."));
}
setInterval(save, 10000);
function setPaused(value) {
  paused = value;
  $("pause").hidden = !value;
  for (const k in keys) keys[k] = false;
  pad.x = pad.y = 0;
  if (value) save();
}
$("resume").onclick = () => setPaused(false);
$("logout").onclick = async () => { await save(); running = false; await api("logout", {}).catch(() => {}); location.reload(); };

// ---- Input ----
function press(code) {
  if (!running) return;
  if (code === "Escape") return setPaused(!paused);
  if (paused) return;
  if (code === "KeyE") toggleCar();
  if (code === "KeyM") $("mini").classList.toggle("big");
  if (code === "Space" && !player.car && !player.jump) player.jump = .5;
  keys[code] = true;
}
addEventListener("keydown", e => {
  if (!running) return;
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (!e.repeat) press(e.code);
});
addEventListener("keyup", e => keys[e.code] = false);
addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
$("mini").onclick = () => $("mini").classList.toggle("big");
function toggleCar() {
  const c = player.car;
  if (c) {
    for (const side of [1.57, -1.57, 3.14, 0]) {
      const x = c.x + Math.cos(c.a + side) * 45, y = c.y + Math.sin(c.a + side) * 45;
      if (!onWall(x, y, 8)) { Object.assign(player, { x, y, car: null }); c.v = 0; return; }
    }
    return notify("No room to get out here");
  }
  player.car = cars.find(v => dist(v, player) < 55) || null;
  notify(player.car ? "Driving a " + player.car.type : "Stand next to a vehicle and press E");
}

// ---- Rules ----
function respawn(reason, fine) {
  const home = town("Bengaluru");
  player.money = Math.max(0, player.money - fine);
  Object.assign(player, { x: home.x, y: home.y + 40, car: null, health: 100 });
  police.forEach(p => scene.remove(p.mesh));
  police = []; job = null; stars = arrest = escape = 0;
  notify(`${reason} You paid $${fine}.`);
}
function updateTraffic(dt) {
  for (const t of traffic) {
    const goal = TOWNS[t.to], gap = dist(t, player);
    if (dist(t, goal) < 8) { // pick one of the three nearest towns next
      const near = TOWNS.map((o, i) => i).sort((a, b) => dist(TOWNS[a], goal) - dist(TOWNS[b], goal));
      t.to = near[1 + Math.floor(Math.random() * 3)];
    }
    t.a = Math.atan2(goal.y - t.y, goal.x - t.x);
    const ahead = gap < 80 && Math.cos(Math.atan2(player.y - t.y, player.x - t.x) - t.a) > .8;
    if (!ahead) { t.x += Math.cos(t.a) * 100 * dt; t.y += Math.sin(t.a) * 100 * dt; }
    if (gap < (player.car ? 40 : 24) && !player.jump && hurt <= 0) {
      hurt = 1.5;
      const c = player.car;
      if (!c) { player.health -= 25; notify("Watch the traffic!"); }
      else {
        c.hp = Math.max(0, c.hp - 15);
        if (Math.abs(c.v) > 80) { stars = Math.min(5, stars + 1); notify("Wanted level " + stars); }
        c.v *= -.4;
      }
    }
  }
}
function updatePolice(dt) {
  if (!stars) { police.forEach(p => scene.remove(p.mesh)); police = []; return; }
  const spots = TOWNS.filter(t => dist(t, player) > 500).sort((a, b) => dist(a, player) - dist(b, player));
  while (police.length < stars) {
    const s = spots[police.length];
    police.push({ x: s.x, y: s.y, a: 0, mesh: vehicle("car", 0x14213d) });
  }
  let near = false, touching = false;
  police.forEach((p, i) => {
    p.a = Math.atan2(player.y - p.y, player.x - p.x);
    const step = (130 + stars * 25 + i * 8) * dt, nx = p.x + Math.cos(p.a) * step, ny = p.y + Math.sin(p.a) * step;
    if (!onWall(nx, p.y, 10)) p.x = nx;
    if (!onWall(p.x, ny, 10)) p.y = ny;
    if (dist(p, player) < 500) near = true;
    if (dist(p, player) < 42) touching = true;
  });
  arrest = touching && (!player.car || Math.abs(player.car.v) < 40) ? arrest + dt : 0;
  if (arrest > 1.5) return respawn("Busted!", 100 * stars);
  escape = near ? 0 : escape + dt;
  if (escape > 8) { stars = escape = 0; notify("You escaped the police"); }
}
function updateMission(dt) {
  const m = mission();
  if (!job) {
    if (!stars && dist(player, target()) < 40) { job = { step: 0, left: m.time }; stars = m.heat || 0; notify(m.name); }
    return;
  }
  if (job.left && (job.left -= dt) <= 0) { job = null; return notify("Time up. Go back to Bengaluru."); }
  const ride = !m.car || (player.car && (m.car === true || player.car.type === m.car));
  if (ride && target() && dist(player, target()) < 60) job.step++;
  if (job.step >= m.go.length && !(m.heat && stars)) {
    player.money += m.pay; player.done++; job = null;
    notify("Mission passed! +$" + m.pay);
    save();
  }
}
function update(dt) {
  clock += dt; hurt -= dt;
  const ix = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft"), iy = down("KeyS", "ArrowDown") - down("KeyW", "ArrowUp");
  const c = player.car;
  if (c) {
    const t = TYPES[c.type];
    if (c.fuel > 0 && c.hp > 0) c.v -= iy * 260 * dt;
    c.v = Math.max(-90, Math.min(t.max, c.v * Math.pow(down("Space") ? .04 : .6, dt)));
    c.a += ix * 2.4 * dt * Math.max(-1, Math.min(1, c.v / 100));
    const nx = c.x + Math.cos(c.a) * c.v * dt, ny = c.y + Math.sin(c.a) * c.v * dt;
    if (onWall(nx, ny, t.wid / 2 + 3)) { if (Math.abs(c.v) > 120) c.hp = Math.max(0, c.hp - Math.abs(c.v) / 30); c.v *= -.3; }
    else { c.x = nx; c.y = ny; }
    c.fuel = Math.max(0, c.fuel - Math.abs(c.v) * t.burn * dt / 400);
    player.x = c.x; player.y = c.y;
  } else if (ix || iy || pad.x || pad.y) {
    const side = pad.x || ix, ahead = -(pad.y || iy); // screen directions
    const dx = Math.cos(yaw) * ahead - Math.sin(yaw) * side, dy = Math.sin(yaw) * ahead + Math.cos(yaw) * side;
    const speed = (runOn || down("ShiftLeft", "ShiftRight") ? 240 : 110) * { stand: 1, crouch: .5, prone: .22 }[stance] * dt, len = Math.hypot(dx, dy);
    const mx = dx / len * speed, my = dy / len * speed;
    if (!onWall(player.x + mx, player.y, 8)) player.x += mx;
    if (!onWall(player.x, player.y + my, 8)) player.y += my;
    player.a = Math.atan2(my, mx);
    player.step += speed / 13;
  }
  player.jump = Math.max(0, player.jump - dt);
  for (const m of cash)
    if (!player.got.includes(m.id) && dist(m, player) < 28) { player.got.push(m.id); player.money += 100; notify("+$100"); }
  if (TOWNS.some(t => t.main && dist(t, player) < 90)) { // main towns refuel, heal, repair
    player.health = Math.min(100, player.health + 10 * dt);
    if (c && Math.abs(c.v) < 20) { c.fuel = Math.min(100, c.fuel + 30 * dt); c.hp = Math.min(100, c.hp + 25 * dt); }
  }
  updateTraffic(dt); updatePolice(dt); updateMission(dt);
  if (player.health <= 0) respawn("Wasted!", 200);
}

// ---- Draw ----
const mg = $("mini").getContext("2d");
let zoom = 1, zoomGoal = 1, pinch = 0;
let lookId = null, lastX = 0, lastY = 0; // drag anywhere on the view to look around 360 degrees
$("view").addEventListener("pointerdown", e => {
  if (lookId !== null) return;
  lookId = e.pointerId; lastX = e.clientX; lastY = e.clientY; $("view").setPointerCapture(lookId);
});
$("view").addEventListener("pointermove", e => {
  if (e.pointerId !== lookId) return;
  const [mx, my] = toLocal(e.clientX - lastX, e.clientY - lastY), turn = mx * .008;
  player.car ? orbit += turn : yaw += turn;
  pitch = Math.max(.35, Math.min(2, pitch + my * .005));
  lastX = e.clientX; lastY = e.clientY;
});
["pointerup", "pointercancel", "lostpointercapture"].forEach(n => $("view").addEventListener(n, e => { if (e.pointerId === lookId) lookId = null; }));
const setZoom = z => zoomGoal = Math.max(.6, Math.min(2.2, z));
$("view").addEventListener("wheel", e => { e.preventDefault(); setZoom(zoomGoal * (e.deltaY > 0 ? 1.12 : .89)); }, { passive: false });
$("view").addEventListener("touchmove", e => { // two-finger pinch
  if (e.touches.length !== 2) return;
  const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  if (pinch) setZoom(zoomGoal * pinch / d);
  pinch = d; e.preventDefault();
}, { passive: false });
$("view").addEventListener("touchend", () => pinch = 0);
const composer = new THREE.EffectComposer(renderer);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
composer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
composer.addPass(new THREE.RenderPass(scene, camera));
const bokeh = new THREE.BokehPass(scene, camera, { focus: 250, aperture: .000012, maxblur: .006, width: innerWidth, height: innerHeight });
composer.addPass(bokeh);
// Colour grading: filmic contrast, richer colour, warm highlights, darker corners
composer.addPass(new THREE.ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 v;
    void main() {
      vec3 c = texture2D(tDiffuse, v).rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.45);
      c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.15);
      c *= mix(vec3(0.97, 0.99, 1.04), vec3(1.05, 1.01, 0.95), dot(c, vec3(0.333)));
      c *= 1.0 - 0.35 * pow(distance(v, vec2(0.5)) * 1.3, 2.0);
      gl_FragColor = vec4(c, 1.0);
    }`
}));
scene.fog = new THREE.Fog(0x87c4ee, 700, 4200);
const dusk = new THREE.Color(0xe8875a);
function draw() {
  const view = $("view"), w = view.clientWidth, h = view.clientHeight, c = player.car, t = target();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  [...cars, ...traffic, ...police].forEach(o => place(o.mesh, o));
  cash.forEach(m => m.mesh.visible = !player.got.includes(m.id));
  person.visible = !c;
  pose();
  [hero.torso, hero.arms[0].children[0], hero.arms[1].children[0], hero.legs[0].children[0], hero.legs[1].children[0]].forEach(m => m.material.color.set($("shirt").value));
  ring.visible = !!t;
  if (t) ring.position.set(t.x, 12 + Math.sin(clock * 4) * 5, t.y);
  $("game").classList.toggle("driving", !!c);
  // Camera: behind the vehicle when driving, facing north on foot
  zoom += (zoomGoal - zoom) * .1;
  const back = (c ? 150 : 72) * zoom, a = c ? c.a + orbit : yaw;
  if (wasCar && !c) yaw = wasCar.a + orbit;
  if (!wasCar && c) orbit = 0;
  wasCar = c;
  if (down("KeyQ")) c ? orbit -= .03 : yaw -= .03;
  if (down("KeyC")) c ? orbit += .03 : yaw += .03;
  if (c && Math.abs(c.v) > 60 && !lookId) orbit *= .97; // swing back behind the car
  const base = groundY(player.x, player.y), height = base + (c ? 68 : 44) * zoom * pitch;
  let pull = 1; // pull the camera in if a building is in the way
  const blocked = k => buildings.some(b => b.h > height && Math.abs(player.x - Math.cos(a) * back * k - b.x) < b.w / 2 + 6 && Math.abs(player.y - Math.sin(a) * back * k - b.y) < b.w / 2 + 6);
  while (pull > .35 && blocked(pull)) pull -= .1;
  const want = new THREE.Vector3(player.x - Math.cos(a) * back * pull, height, player.y - Math.sin(a) * back * pull);
  want.y = Math.max(want.y, groundY(want.x, want.z) + 18); // never go inside a hill
  camera.position.lerp(want, .25);
  const ahead = c ? 0 : 70; // look past the man so the road ahead is visible
  camera.lookAt(player.x + Math.cos(a) * ahead, base + (c ? 16 : 24), player.y + Math.sin(a) * ahead);
  const light = $("night").checked ? .25 + .75 * (1 + Math.cos(clock / 30)) / 2 : 1;
  sun.intensity = .7 * light; sky.intensity = .75 * light;
  scene.background.setRGB(.5 * light, .75 * light, .95 * light);
  sun.position.set(player.x + 300, 600, player.y + 200);
  sun.target.position.set(player.x, 0, player.y);
  wallMat.emissiveIntensity = 1 - light;
  headMat.emissiveIntensity = tailMat.emissiveIntensity = .2 + 1 - light;
  redMat.emissiveIntensity = Math.floor(clock * 6) % 2; blueMat.emissiveIntensity = 1 - redMat.emissiveIntensity;
  const sunset = Math.max(0, 1 - Math.abs(light - .55) * 3); // orange sky between day and night
  scene.background.lerp(dusk, sunset * .7);
  scene.fog.color.copy(scene.background);
  sun.color.setHex(0xfff4e0).lerp(dusk, sunset);
  bokeh.enabled = $("dof").checked;
  bokeh.uniforms.focus.value = camera.position.distanceTo(new THREE.Vector3(player.x, 25, player.y));
  composer.render();

  drawNav(mg);
  $("money").textContent = "$" + player.money;
  $("stars").textContent = "★".repeat(stars) + "☆".repeat(5 - stars);
  $("health").value = player.health;
  const near = TOWNS.reduce((a, b) => dist(a, player) < dist(b, player) ? a : b);
  $("info").textContent = "Near " + near.name + (c ? `, ${Math.round(Math.abs(c.v) / 3)} km/h` : "");
  $("damage").textContent = c ? `Fuel ${Math.round(c.fuel)}%, condition ${Math.round(c.hp)}%` : "";
  $("mission").textContent = job ? mission().name + (job.left ? ` (${Math.ceil(job.left)}s)` : "")
    : stars ? "Lose the police first" : "Go to the yellow ring in Bengaluru for your next mission";
}
function loop(now) {
  if (!running) return;
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (!paused) update(dt);
  draw();
  requestAnimationFrame(loop);
}
