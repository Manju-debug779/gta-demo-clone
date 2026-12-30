// Natural scenery, driving buttons and the landscape view for phones.
let turned = false; // true when the game is rotated on an upright phone
var toLocal = (x, y) => turned ? [y, -x] : [x, y];

// ---- Land: shape the ground and colour it like grass, sand, rock and river bed ----
scene.remove(soil);
const land = new THREE.PlaneGeometry(SIZE, SIZE, 190, 190);
land.rotateX(-Math.PI / 2); land.translate(SIZE / 2, 0, SIZE / 2);
const verts = land.attributes.position, colours = [], shade = new THREE.Color();
for (let i = 0; i < verts.count; i++) {
  const p = { x: verts.getX(i), y: verts.getZ(i) }, h = terrainY(p);
  verts.setY(i, h - .4);
  shade.setHex(h < -20 ? 0x7a6a45 : coastGap(p) < 90 ? 0xd9c48a : h > 105 ? 0x8a8275 : h > 45 ? 0x4f7a35 : 0x6f9c45);
  shade.offsetHSL(0, 0, Math.sin(p.x / 61) * Math.sin(p.y / 47) * .035);
  colours.push(shade.r, shade.g, shade.b);
}
land.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
land.computeVertexNormals();
const turf = paint(c => {
  c.fillStyle = "#e6e6e6"; c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2500; i++) { c.fillStyle = i % 2 ? "#fff" : "#bbb"; c.fillRect(Math.random() * 128, Math.random() * 128, 2, 3); }
});
turf.wrapS = turf.wrapT = THREE.RepeatWrapping; turf.repeat.set(60, 60);
ground.geometry = land; ground.rotation.set(0, 0, 0); ground.position.set(0, 0, 0);
ground.material = new THREE.MeshStandardMaterial({ map: turf, vertexColors: true, roughness: 1 });

// ---- Water: a moving sea and two rivers ----
const water = new THREE.MeshStandardMaterial({ color: 0x1f78a8, roughness: .15, metalness: .5, transparent: true, opacity: .86 });
const swell = new THREE.PlaneGeometry(SIZE * 2.5, SIZE * 2.5, 110, 110);
swell.rotateX(-Math.PI / 2);
const sea = new THREE.Mesh(swell, water);
sea.position.set(SIZE / 2, -34, SIZE / 2); scene.add(sea);
RIVERS.forEach(r => r.slice(1).forEach((b, i) => {
  const a = r[i], m = box(scene, dist(a, b) + 90, 1, 130, 0, (a.x + b.x) / 2, -12 - i * .05, (a.y + b.y) / 2);
  m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x); m.material = water; m.castShadow = false;
}));
roads.forEach(([a, b]) => { // bridge deck and rails wherever a road crosses water
  const len = dist(a, b), angle = -Math.atan2(b.y - a.y, b.x - a.x);
  for (let d = 0; d < len; d += 40) {
    const p = { x: a.x + (b.x - a.x) * d / len, y: a.y + (b.y - a.y) * d / len };
    if (inLand(p.x, p.y) && !inRiver(p, 100)) continue;
    for (const [side, y, h, w, color] of [[0, -4, 8, 56, 0x8d8a84], [28, 7, 8, 4, 0xd8d2c4], [-28, 7, 8, 4, 0xd8d2c4]]) {
      const m = box(scene, 42, h, w, color, p.x + Math.sin(angle) * side, y, p.y + Math.cos(angle) * side);
      m.rotation.y = angle;
    }
  }
});

// ---- Extra behaviour around drawing and starting ----
const sceneryDraw = draw;
draw = () => {
  const p = swell.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) / 190 + clock * 1.6) * 3 + Math.cos(p.getZ(i) / 140 + clock) * 3);
  p.needsUpdate = true;
  sceneryDraw();
};
const sceneryStart = startGame;
startGame = user => {
  sceneryStart(user);
  const home = town("Bengaluru"); // rescue anything saved where a river or wall now is
  [player, ...cars].forEach((o, i) => { if (onWall(o.x, o.y, 8)) Object.assign(o, { x: home.x + i * 20 - 40, y: home.y + 40 }); });
};

// ---- Driving buttons ----
document.querySelectorAll("#drive button").forEach(b => {
  const code = b.dataset.d;
  b.onpointerdown = e => {
    b.setPointerCapture(e.pointerId);
    if (code === "KeyH") { if (ac) [392, 494].forEach(f => tone(f, ac.currentTime, .4, .3, "square")); }
    else if (code === "KeyE") { for (const k in keys) keys[k] = false; press(code); keys[code] = false; }
    else press(code);
  };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => keys[code] = false;
});
addEventListener("keydown", e => { if (e.code === "KeyH" && ac && player && player.car) [392, 494].forEach(f => tone(f, ac.currentTime, .4, .3, "square")); });

// ---- Phones: always show the game sideways and full screen ----
function orient() {
  turned = matchMedia("(orientation: portrait) and (pointer: coarse)").matches;
  document.body.classList.toggle("rot", turned);
}
addEventListener("resize", orient);
orient();
$("game").addEventListener("pointerup", () => {
  if (!matchMedia("(pointer: coarse)").matches || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.().then(() => screen.orientation.lock("landscape")).catch(() => {});
});
