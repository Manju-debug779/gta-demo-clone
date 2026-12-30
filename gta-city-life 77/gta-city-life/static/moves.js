// Stances (stand, crouch, lie down) and the man's body animation.
let facing = 0, lastStep = 0, stillFor = 1;

function pose() {
  const moving = player.step !== lastStep;
  lastStep = player.step;
  const air = Math.sin(player.jump / .5 * Math.PI), sprint = moving && runOn && stance === "stand";
  facing += Math.atan2(Math.sin(player.a - facing), Math.cos(player.a - facing)) * .22;
  const prone = stance === "prone", crouch = stance === "crouch";
  const swingLeg = moving ? Math.sin(player.step) * (sprint ? 1.1 : prone ? .25 : .65) : 0;
  person.position.set(player.x, groundY(player.x, player.y) + air * 24 + (prone ? 4 : sprint ? Math.abs(Math.cos(player.step)) * 2.5 : 0), player.y);
  person.rotation.set(0, -facing, prone ? -1.5 : sprint ? -.3 : crouch ? -.35 : 0);
  person.scale.set(.6, crouch ? .42 : .6, .6);
  hero.legs[0].rotation.z = air ? 1 : swingLeg + (crouch ? .5 : 0);
  hero.legs[1].rotation.z = air ? -.3 : -swingLeg - (crouch ? .4 : 0);
  hero.arms[0].rotation.z = prone ? 2.8 - swingLeg : -swingLeg;
  hero.arms[1].rotation.z = swing > 0 ? 1.6 : prone ? 2.8 + swingLeg : swingLeg;
}

function setStance(next) {
  stance = stance === next ? "stand" : next;
  if (stance !== "stand") runOn = false;
  for (const [cls, on] of [["crouch", stance === "crouch"], ["prone", stance === "prone"], ["run", runOn]])
    document.querySelector("#actions ." + cls).classList.toggle("on", on);
}

const movePress = press;
press = code => {
  if (running && !paused && !player.car) {
    if (code === "KeyX") return setStance("crouch");
    if (code === "KeyZ") return setStance("prone");
    if ((code === "Space" || code.startsWith("Shift")) && stance !== "stand") setStance("stand");
  }
  movePress(code);
};
// Tapping sprint also stands you up
document.querySelector("#actions .run").addEventListener("pointerdown", () => { if (stance !== "stand") { const r = runOn; setStance("stand"); runOn = r; document.querySelector("#actions .run").classList.toggle("on", r); } });
