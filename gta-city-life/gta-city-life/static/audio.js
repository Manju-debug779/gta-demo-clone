// All music and sound effects are generated here with the Web Audio API (no sound files).
let ac, musicBus, fxBus, noise, engine, engineGain, siren, sirenGain, beat = 0, nextBeat = 0, lastFoot = 0;
const hz = note => 440 * 2 ** ((note - 69) / 12);

function initAudio() { // browsers only allow sound after a tap or key press
  if (ac) return ac.resume();
  ac = new AudioContext();
  const limiter = ac.createDynamicsCompressor(); limiter.connect(ac.destination);
  [musicBus, fxBus] = ["music", "sfx"].map(id => {
    const g = ac.createGain(); g.gain.value = $(id).value / 100; g.connect(limiter); return g;
  });
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const drone = (type, freq, cutoff) => { // a sound that runs all the time, silent until needed
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; f.frequency.value = cutoff; g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(fxBus); o.start(); return [o, g];
  };
  [engine, engineGain] = drone("sawtooth", 50, 500);
  [siren, sirenGain] = drone("triangle", 700, 2500);
}

function fade(gain, time, peak, length) {
  gain.gain.setValueAtTime(.001, time);
  gain.gain.exponentialRampToValueAtTime(peak, time + .012);
  gain.gain.exponentialRampToValueAtTime(.001, time + length);
}
function tone(freq, time, length, peak, type = "sine", bus = fxBus, slideTo) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, time);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, time + length);
  fade(g, time, peak, length); o.connect(g); g.connect(bus); o.start(time); o.stop(time + length);
}
function hiss(time, length, peak, cutoff, bus = fxBus, type = "lowpass") {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; f.type = type; f.frequency.value = cutoff;
  fade(g, time, peak, length); s.connect(f); f.connect(g); g.connect(bus); s.start(time); s.stop(time + length);
}
function sfx(name) {
  if (!ac) return;
  const t = ac.currentTime;
  if (name === "coin") [988, 1319].forEach((f, i) => tone(f, t + i * .07, .2, .2, "square"));
  if (name === "win") [60, 64, 67, 72].forEach((n, i) => tone(hz(n), t + i * .12, .45, .25, "triangle"));
  if (name === "lose") [55, 51, 48].forEach((n, i) => tone(hz(n), t + i * .2, .5, .25, "sawtooth"));
  if (name === "punch") { hiss(t, .12, .5, 900); tone(160, t, .14, .5, "sine", fxBus, 50); }
  if (name === "swing") hiss(t, .15, .2, 1800, fxBus, "bandpass");
  if (name === "crash") { hiss(t, .5, .8, 2500); tone(110, t, .4, .5, "square", fxBus, 35); }
  if (name === "jump") tone(220, t, .2, .2, "sine", fxBus, 520);
  if (name === "door") [0, .12].forEach(d => hiss(t + d, .07, .4, 600));
  if (name === "alert") [0, .15].forEach(d => tone(880, t + d, .1, .2, "square"));
}

// Original 8-step groove over four chords
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
function playStep(step, t) {
  const chord = CHORDS[Math.floor(step / 8) % 4], s = step % 8;
  if (s === 0) chord.forEach(n => tone(hz(n), t, 2.2, .07, "triangle", musicBus));
  if (s % 4 === 0) tone(120, t, .25, .45, "sine", musicBus, 40);        // kick
  if (s % 4 === 2) hiss(t, .14, .16, 1800, musicBus, "bandpass");       // snare
  hiss(t, .04, .05, 7000, musicBus, "highpass");                        // hi-hat
  if (s % 3 === 0) tone(hz(chord[0] - 24), t, .3, .22, "sawtooth", musicBus);
  if (step % 64 >= 32) tone(hz(chord[[0, 1, 2, 1][s % 4]] + 12), t, .22, .06, "square", musicBus);
}

function audioTick() {
  if (!ac || !running) return;
  const t = ac.currentTime, c = player.car, live = !paused;
  if (nextBeat < t) nextBeat = t + .05;
  while (nextBeat < t + .2) { playStep(beat++, nextBeat); nextBeat += .29; }
  engine.frequency.setTargetAtTime(c ? 45 + Math.abs(c.v) * (c.type === "bike" ? .5 : .28) : 45, t, .08);
  engineGain.gain.setTargetAtTime(live && c ? .09 + Math.abs(c.v) / 4000 : 0, t, .1);
  siren.frequency.setTargetAtTime(Math.floor(t * 2) % 2 ? 950 : 650, t, .09);
  sirenGain.gain.setTargetAtTime(live && police.length ? .08 : 0, t, .1);
  if (live && !c && Math.floor(player.step / 3.14) !== lastFoot) { lastFoot = Math.floor(player.step / 3.14); hiss(t, .06, .12, 500); }
}
setInterval(audioTick, 50);

// ---- Connect sounds to game events ----
const baseNotify = notify;
notify = text => {
  baseNotify(text);
  sfx(/\+\$100/.test(text) ? "coin" : /passed|gang member down/i.test(text) ? "win" : /Busted|Wasted|Time up/.test(text) ? "lose"
    : /Hit!|hit/.test(text) ? "punch" : /Wanted|traffic/.test(text) ? "alert" : "");
};
const soundPress = press;
press = code => {
  const free = running && !paused && !player.car;
  if (free && code === "KeyF") sfx("swing");
  if (free && code === "Space" && !player.jump) sfx("jump");
  soundPress(code);
};
const soundToggle = toggleCar;
toggleCar = () => { const before = player.car; soundToggle(); if (before !== player.car) sfx("door"); };
const soundUpdate = update;
update = dt => {
  const c = player.car, hp = c && c.hp;
  soundUpdate(dt);
  if (c && c.hp < hp - 1) sfx("crash");
};
addEventListener("pointerdown", initAudio);
addEventListener("keydown", initAudio);
for (const [id, bus] of [["music", () => musicBus], ["sfx", () => fxBus]]) {
  try { $(id).value = localStorage.getItem(id) ?? $(id).value; } catch {}
  $(id).oninput = () => {
    if (ac) bus().gain.value = $(id).value / 100;
    try { localStorage.setItem(id, $(id).value); } catch {}
  };
}
