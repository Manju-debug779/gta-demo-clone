// Live characters (people, gang members, police officers, taxi drivers) and the touch controls.
let people = [], swing = 0;
const LOOK = { walker: [0x2f6fb0, 0x2b9a66, 0x9a4fa8], gang: [0xa11d1d], cop: [0x9a8552] };

function relocate(n) { // put a character somewhere around the player, on land and outside walls
  const min = n.kind === "walker" ? 90 : 320;
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * 7, r = min + Math.random() * 350;
    n.x = player.x + Math.cos(a) * r; n.y = player.y + Math.sin(a) * r;
    if (!onWall(n.x, n.y, 8)) break;
  }
  n.hp = 100; n.out = 0; n.wait = 0; n.a = Math.random() * 7;
  n.body.group.rotation.z = 0;
}

const baseStart = startGame;
startGame = user => {
  baseStart(user);
  people = Array.from({ length: 16 }, (_, i) => {
    const kind = i < 9 ? "walker" : i < 13 ? "gang" : "cop";
    const n = { kind, step: 0, body: human(LOOK[kind][i % LOOK[kind].length]) };
    n.body.group.scale.setScalar(.6);
    relocate(n);
    return n;
  });
  traffic.filter((_, i) => i % 3 === 0).forEach(t => { // every third car is a taxi
    scene.remove(t.mesh);
    t.mesh = vehicle("car", 0xffd400);
    box(t.mesh, 8, 6, 14, 0xffffff, -2, 30, 0);
    t.taxi = true;
  });
};

function knockOut(n) {
  n.out = 3; n.hp = 0;
  n.body.group.rotation.z = Math.PI / 2;
  if (n.kind === "gang") { player.money += 150; notify("Gang member down +$150"); }
  else { stars = Math.min(5, stars + 1); notify("Wanted level " + stars); }
}

function punch() {
  if (player.car || swing > 0) return;
  swing = .3;
  const n = people.find(p => !p.out && dist(p, player) < 36);
  if (!n) return;
  player.a = Math.atan2(n.y - player.y, n.x - player.x);
  n.hp -= 34;
  if (n.hp <= 0) knockOut(n); else notify("Hit!");
}

const baseToggle = toggleCar;
toggleCar = () => { // next to a taxi, Enter buys a ride to the yellow ring
  const cab = !player.car && !cars.some(c => dist(c, player) < 55) && traffic.find(t => t.taxi && dist(t, player) < 70);
  if (!cab) return baseToggle();
  const to = target();
  if (job || stars || !to) return notify("Taxi drivers refuse during missions and police chases");
  if (player.money < 50) return notify("The taxi costs $50");
  player.money -= 50;
  player.x = to.x; player.y = to.y + 60;
  notify("Taxi dropped you in " + to.name);
};

const basePress = press;
press = code => { basePress(code); if (code === "KeyF" && running && !paused) punch(); };

function updatePeople(dt) {
  swing -= dt;
  hero.arms[1].rotation.z = swing > 0 ? 1.6 : Math.sin(player.step) * .6;
  hero.arms[0].rotation.z = -Math.sin(player.step) * .6;
  for (const n of people) {
    if (n.out) {
      if ((n.out -= dt) <= 0) relocate(n);
    } else {
      const gap = dist(n, player);
      if (gap > 900) relocate(n);
      const hunting = !player.car && ((n.kind === "gang" && gap < 220) || (n.kind === "cop" && stars > 0 && gap < 500));
      let speed = 35;
      if (hunting) {
        n.a = Math.atan2(player.y - n.y, player.x - n.x);
        speed = gap > 20 ? 90 + (n.kind === "cop" ? 15 : 0) : 0;
        if (gap < 24 && (n.wait -= dt) <= 0) { n.wait = 1.1; player.health -= 8; notify(n.kind === "cop" ? "Police are hitting you!" : "A gang member hit you!"); }
      }
      const x = n.x + Math.cos(n.a) * speed * dt, y = n.y + Math.sin(n.a) * speed * dt;
      if (onWall(x, y, 8)) n.a += 2; else { n.x = x; n.y = y; }
      n.step += speed * dt / 9;
      if (player.car && Math.abs(player.car.v) > 60 && gap < 26) knockOut(n);
      const s = speed ? Math.sin(n.step) * .7 : 0;
      n.body.legs[0].rotation.z = n.body.arms[1].rotation.z = s;
      n.body.legs[1].rotation.z = n.body.arms[0].rotation.z = -s;
    }
    n.body.group.position.set(n.x, groundY(n.x, n.y) + (n.out ? 4 : 0), n.y);
    n.body.group.rotation.y = -n.a;
  }
  if (player.health <= 0) respawn("Wasted!", 200);
}
const baseUpdate = update;
update = dt => { baseUpdate(dt); updatePeople(dt); };

// ---- Joystick and round buttons (works with several fingers) ----
const stick = $("stick"), knob = stick.querySelector("i");
function steer(e) {
  const r = stick.getBoundingClientRect();
  let [x, y] = toLocal(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
  x /= 50; y /= 50;
  const len = Math.max(1, Math.hypot(x, y)); x /= len; y /= len;
  knob.style.transform = `translate(${x * 45}px, ${y * 45}px)`;
  const push = Math.hypot(x, y) > .2; // full circle, not just 4 directions
  pad.x = push ? x : 0; pad.y = push ? y : 0;
  keys.KeyW = y < -.35; keys.KeyS = y > .35; keys.KeyA = x < -.35; keys.KeyD = x > .35; // for driving
}
stick.onpointerdown = e => { stick.setPointerCapture(e.pointerId); steer(e); };
stick.onpointermove = e => { if (stick.hasPointerCapture(e.pointerId)) steer(e); };
stick.onlostpointercapture = () => { knob.style.transform = ""; pad.x = pad.y = 0; keys.KeyA = keys.KeyD = keys.KeyW = keys.KeyS = false; };
document.querySelectorAll("#actions button").forEach(b => {
  const k = b.dataset.k;
  b.onpointerdown = () => {
    if (k === "ShiftLeft") runOn = b.classList.toggle("on"); // tap to switch walk / run
    else press(k);
  };
  b.onpointerup = b.onpointerleave = b.onpointercancel = () => { if (k !== "ShiftLeft") keys[k] = false; };
});
