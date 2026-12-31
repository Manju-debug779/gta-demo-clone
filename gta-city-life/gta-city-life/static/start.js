// Start screen. Progress is saved on each player's own device.
const SAVE_KEY = "gta-city-life";

async function api(path, data) { // the game calls this to save
  if (path === "save") try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch {}
}

$("play").onclick = () => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch {}
  $("auth").hidden = true;
  $("game").hidden = false;
  initAudio();
  startGame({ username: "Player", save: saved });
};

// "New game" in the menu needs two taps, so nobody resets by accident
$("reset").onclick = () => {
  if ($("reset").dataset.sure) {
    running = false;
    try { localStorage.removeItem(SAVE_KEY); } catch {}
    return location.reload();
  }
  $("reset").dataset.sure = "yes";
  $("reset").textContent = "Tap again to erase progress";
};
