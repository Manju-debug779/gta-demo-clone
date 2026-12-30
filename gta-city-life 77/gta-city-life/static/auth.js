// Login, registration and talking to the Python server.
const form = $("form");

/** POST JSON to the server; throws the server's message on failure. */
async function api(path, data) {
  const res = await fetch("/api/" + path, data && {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error);
  return out;
}

function setMode(login) {
  form.className = login ? "login" : "";
  $("go").textContent = login ? "Log in" : "Register";
  $("swap").textContent = login ? "Create an account" : "I already have an account";
  $("msg").textContent = "";
}
setMode(true);
$("swap").onclick = () => setMode(!form.className);

function enterGame(user) {
  form.reset();
  $("auth").hidden = true;
  $("game").hidden = false;
  startGame(user);
}

form.onsubmit = async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  try {
    if (form.className) enterGame(await api("login", data));
    else {
      await api("register", data);
      setMode(true);
      $("msg").textContent = "Account created. Now log in.";
    }
  } catch (err) { $("msg").textContent = err.message; }
};

api("me").then(enterGame).catch(() => {}); // stay logged in after a refresh
