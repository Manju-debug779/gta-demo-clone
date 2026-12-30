// Character selection, vehicle garage and player profile (all inside the pause menu).
const CHARACTERS = [
  { name: "Boss", suit: "#1c1c22", skin: 0xd9a577, tie: 0x8b1e1e },
  { name: "Racer", suit: "#b3202a", skin: 0xc68a5c, tie: 0x111111 },
  { name: "Hero", suit: "#1f5fbf", skin: 0x9c6644, tie: 0xffcc33 },
  { name: "Agent", suit: "#2f6b45", skin: 0xe8b894, tie: 0xffffff }];
const SHOP = [
  { label: "Sports car", type: "car", color: 0xff7a00, price: 2000 },
  { label: "Super bike", type: "bike", color: 0x8a2be2, price: 1200 },
  { label: "Gold truck", type: "truck", color: 0xd4af37, price: 3000 }];
let look = 0;

// Remember which parts of the man are skin and tie, so they can be recoloured
const parts = [hero.group, ...hero.arms].flatMap(g => g.children).filter(m => m.material);
const skinParts = parts.filter(m => m.material.color.getHex() === 0xd9a577);
const tieParts = parts.filter(m => m.material.color.getHex() === 0x8b1e1e);
function wear(i) {
  look = i;
  const c = CHARACTERS[i];
  $("shirt").value = c.suit;
  skinParts.forEach(m => m.material.color.setHex(c.skin));
  tieParts.forEach(m => m.material.color.setHex(c.tie));
}

function button(parent, text, action) {
  const b = document.createElement("button");
  b.textContent = text;
  b.onclick = () => { action(); showGarage(); save(); };
  parent.append(b);
}
function row(title) {
  const div = document.createElement("div"), h = document.createElement("h3");
  div.className = "row"; h.textContent = title;
  $("garage").append(h, div);
  return div;
}
function bring(car) { // move an owned vehicle next to the player
  if (player.car) return notify("Get out of your vehicle first");
  if (stars) return notify("Not during a police chase");
  for (let a = 0; a < 6.3; a += .7) {
    const x = player.x + Math.cos(a) * 45, y = player.y + Math.sin(a) * 45;
    if (!onWall(x, y, 18)) { Object.assign(car, { x, y, v: 0 }); return notify("Your " + car.type + " is here"); }
  }
  notify("No space here. Move to open ground.");
}
function pay(price, action) {
  if (player.money < price) return notify("You need $" + price);
  player.money -= price;
  action();
}
function showGarage() {
  $("garage").replaceChildren();
  const info = document.createElement("p");
  info.textContent = `Money $${player.money} | Missions passed ${player.done} | Vehicles ${cars.length}`;
  $("garage").append(info);
  const people = row("Choose character");
  CHARACTERS.forEach((c, i) => button(people, (i === look ? "✓ " : "") + c.name, () => wear(i)));
  const mine = row("My garage (tap to bring here)");
  cars.forEach((c, i) => button(mine, `${c.label || c.type} ${i + 1}: ${Math.round(c.hp)}%`, () => bring(c)));
  button(mine, "Repair and refuel all $100", () => pay(100, () => cars.forEach(c => { c.hp = c.fuel = 100; })));
  const shop = row("Buy a vehicle");
  SHOP.forEach(s => button(shop, `${s.label} $${s.price}`, () => {
    if (cars.length >= 12) return notify("Your garage is full");
    if (player.car) return notify("Get out of your vehicle first");
    pay(s.price, () => {
      const car = { type: s.type, color: s.color, label: s.label, x: player.x, y: player.y, a: 0, v: 0, fuel: 100, hp: 100, mesh: vehicle(s.type, s.color) };
      cars.push(car);
      bring(car);
    });
  }));
}

const garageStart = startGame;
startGame = user => {
  garageStart(user);
  cars.filter(c => c.color).forEach(c => { scene.remove(c.mesh); c.mesh = vehicle(c.type, c.color); });
  wear(user.save.look || 0);
  if (user.save.suit) $("shirt").value = user.save.suit;
};
const garagePause = setPaused;
setPaused = value => { if (value) showGarage(); garagePause(value); };
// Add the chosen character to every save
addEventListener("load", () => {
  const send = api;
  api = (path, data) => send(path, path === "save" ? { ...data, look } : data);
});
