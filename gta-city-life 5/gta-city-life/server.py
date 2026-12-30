"""GTA City Life backend. Uses only Python's standard library."""
import hashlib, hmac, json, os, re, secrets, sqlite3, threading, time
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit

BASE = Path(__file__).parent
DB = Path(os.environ.get("DB_PATH", BASE / "game.db"))
ONLINE = "RENDER" in os.environ   # Render sets this automatically

LOCK = threading.Lock()
SESSIONS = {}   # token -> (user_id, expiry); cleared when the server restarts
FAILS = {}      # username_lower -> recent failed login times
MAX_FAIL_KEYS = 10_000


def query(sql, args=(), fetch="one"):
    DB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(DB, timeout=10)) as con:
        con.execute("PRAGMA journal_mode=WAL")
        with con:
            cur = con.execute(sql, args)
            return cur.fetchone() if fetch == "one" else cur.fetchall()


query("""CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE COLLATE NOCASE,
    email TEXT UNIQUE COLLATE NOCASE,
    salt BLOB,
    hash BLOB,
    save TEXT DEFAULT '{}'
)""")


def hash_pw(password, salt):
    """Passwords are never stored, only a slow salted hash."""
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)


def prune_sessions(now):
    expired = [k for k, (_, exp) in SESSIONS.items() if exp <= now]
    for k in expired:
        SESSIONS.pop(k, None)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(BASE / "static"), **k)

    def path_only(self):
        return urlsplit(self.path).path

    def reply(self, code, data, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if cookie is not None:
            age = 86400 if cookie else 0
            secure = "; Secure" if ONLINE else ""
            self.send_header(
                "Set-Cookie",
                f"sid={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age={age}{secure}",
            )
        self.end_headers()
        self.wfile.write(body)

    def token(self):
        raw = self.headers.get("Cookie", "")
        if not raw:
            return ""
        c = SimpleCookie()
        try:
            c.load(raw)
        except CookieError:
            return ""
        return c["sid"].value if "sid" in c else ""

    def user(self):
        tok = self.token()
        if not tok:
            return None
        now = time.time()
        with LOCK:
            prune_sessions(now)
            uid, expiry = SESSIONS.get(tok, (None, 0))
            return uid if expiry > now else None

    def profile(self, uid):
        row = query("SELECT username, save FROM users WHERE id=?", (uid,))
        if not row:
            return None
        name, save = row
        try:
            parsed = json.loads(save)
        except json.JSONDecodeError:
            parsed = {}
        return {"username": name, "save": parsed}

    def do_GET(self):
        if self.path_only() != "/api/me":
            return super().do_GET()
        uid = self.user()
        prof = self.profile(uid) if uid else None
        if prof:
            self.reply(200, prof)
        else:
            self.reply(401, {"error": "Not logged in"})

    def do_POST(self):
        path = self.path_only()
        try:
            ctype = self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
            if ctype != "application/json":
                raise ValueError
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 10_000:
                raise ValueError
            d = json.loads(self.rfile.read(size))
            if not isinstance(d, dict):
                raise ValueError
        except (ValueError, json.JSONDecodeError):
            return self.reply(400, {"error": "Bad request"})

        if path == "/api/register":
            name, email, pw = (str(d.get(k, "")) for k in ("username", "email", "password"))
            if not re.fullmatch(r"\w{3,16}", name):
                return self.reply(400, {"error": "Username: 3-16 letters, numbers or _"})
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                return self.reply(400, {"error": "Enter a valid email"})
            if not 8 <= len(pw) <= 100:
                return self.reply(400, {"error": "Password needs at least 8 characters"})
            if not isinstance(d.get("confirm"), str) or pw != d.get("confirm"):
                return self.reply(400, {"error": "Passwords do not match"})
            salt = secrets.token_bytes(16)
            try:
                query(
                    "INSERT INTO users(username,email,salt,hash) VALUES(?,?,?,?)",
                    (name, email, salt, hash_pw(pw, salt)),
                )
            except sqlite3.IntegrityError:
                return self.reply(409, {"error": "Username or email already used"})
            return self.reply(201, {"ok": True})

        if path == "/api/login":
            name, pw = str(d.get("username", "")), str(d.get("password", ""))[:100]
            key = name.lower()
            now = time.time()

            with LOCK:
                recent = [t for t in FAILS.get(key, []) if now - t < 300]
                if len(recent) >= 5:
                    FAILS[key] = recent
                    return self.reply(429, {"error": "Too many tries. Wait 5 minutes."})

            row = query("SELECT id,salt,hash FROM users WHERE username=? COLLATE NOCASE", (name,))
            if not row or not hmac.compare_digest(row[2], hash_pw(pw, row[1])):
                with LOCK:
                    if key not in FAILS and len(FAILS) >= MAX_FAIL_KEYS:
                        FAILS.pop(next(iter(FAILS)))
                    FAILS[key] = recent + [now]
                return self.reply(401, {"error": "Wrong username or password"})

            token = secrets.token_urlsafe(32)
            with LOCK:
                prune_sessions(now)
                FAILS.pop(key, None)
                SESSIONS[token] = (row[0], now + 86400)
            return self.reply(200, self.profile(row[0]), token)

        uid = self.user()
        if not uid:
            return self.reply(401, {"error": "Not logged in"})

        if path == "/api/save":
            query("UPDATE users SET save=? WHERE id=?", (json.dumps(d), uid))
            return self.reply(200, {"ok": True})
        if path == "/api/logout":
            tok = self.token()
            with LOCK:
                SESSIONS.pop(tok, None)
            return self.reply(200, {"ok": True}, "")
        self.reply(404, {"error": "Not found"})


if __name__ == "__main__":
    host = "0.0.0.0" if ONLINE else "127.0.0.1"
    port = int(os.environ.get("PORT", 8000))
    print(f"Server running on http://{host}:{port}  (Ctrl+C to stop)", flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
