"""GTA City Life backend. Uses only Python's standard library."""
import hashlib, hmac, json, os, re, secrets, sqlite3, time
from contextlib import closing
from http.cookies import SimpleCookie
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

BASE = Path(__file__).parent
DB = Path(os.environ.get("DB_PATH", BASE / "game.db"))
ONLINE = "RENDER" in os.environ   # Render sets this automatically
SESSIONS = {}   # token -> (user_id, expiry); cleared when the server restarts
FAILS = {}      # username -> recent failed login times

def query(sql, args=()):
    with closing(sqlite3.connect(DB)) as con, con:
        return con.execute(sql, args).fetchone()

query("""CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE,
         email TEXT UNIQUE COLLATE NOCASE, salt BLOB, hash BLOB, save TEXT DEFAULT '{}')""")

def hash_pw(password, salt):
    """Passwords are never stored, only a slow salted hash."""
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(BASE / "static"), **k)

    def reply(self, code, data, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if cookie is not None:
            age = 86400 if cookie else 0
            secure = "; Secure" if ONLINE else ""   # HTTPS only when online
            self.send_header("Set-Cookie", f"sid={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age={age}{secure}")
        self.end_headers()
        self.wfile.write(body)

    def token(self):
        c = SimpleCookie(self.headers.get("Cookie", ""))
        return c["sid"].value if "sid" in c else ""

    def user(self):
        uid, expiry = SESSIONS.get(self.token(), (None, 0))
        return uid if expiry > time.time() else None

    def profile(self, uid):
        name, save = query("SELECT username, save FROM users WHERE id=?", (uid,))
        return {"username": name, "save": json.loads(save)}

    def do_GET(self):
        if self.path != "/api/me":
            return super().do_GET()
        uid = self.user()
        self.reply(200, self.profile(uid)) if uid else self.reply(401, {"error": "Not logged in"})

    def do_POST(self):
        try:
            if self.headers.get("Content-Type") != "application/json":
                raise ValueError
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 10_000:
                raise ValueError
            d = json.loads(self.rfile.read(size))
            if not isinstance(d, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {"error": "Bad request"})

        if self.path == "/api/register":
            name, email, pw = (str(d.get(k, "")) for k in ("username", "email", "password"))
            if not re.fullmatch(r"\w{3,16}", name):
                return self.reply(400, {"error": "Username: 3-16 letters, numbers or _"})
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
                return self.reply(400, {"error": "Enter a valid email"})
            if not 8 <= len(pw) <= 100:
                return self.reply(400, {"error": "Password needs at least 8 characters"})
            if pw != d.get("confirm"):
                return self.reply(400, {"error": "Passwords do not match"})
            salt = secrets.token_bytes(16)
            try:
                query("INSERT INTO users(username,email,salt,hash) VALUES(?,?,?,?)", (name, email, salt, hash_pw(pw, salt)))
            except sqlite3.IntegrityError:
                return self.reply(409, {"error": "Username or email already used"})
            return self.reply(201, {"ok": True})

        if self.path == "/api/login":
            name, pw = str(d.get("username", "")), str(d.get("password", ""))[:100]
            recent = [t for t in FAILS.get(name.lower(), []) if time.time() - t < 300]
            if len(recent) >= 5:
                return self.reply(429, {"error": "Too many tries. Wait 5 minutes."})
            row = query("SELECT id,salt,hash FROM users WHERE username=?", (name,))
            if not row or not hmac.compare_digest(row[2], hash_pw(pw, row[1])):
                FAILS[name.lower()] = recent + [time.time()]
                return self.reply(401, {"error": "Wrong username or password"})
            token = secrets.token_urlsafe(32)
            SESSIONS[token] = (row[0], time.time() + 86400)
            return self.reply(200, self.profile(row[0]), token)

        uid = self.user()
        if not uid:
            return self.reply(401, {"error": "Not logged in"})
        if self.path == "/api/save":
            query("UPDATE users SET save=? WHERE id=?", (json.dumps(d), uid))
            return self.reply(200, {"ok": True})
        if self.path == "/api/logout":
            SESSIONS.pop(self.token(), None)
            return self.reply(200, {"ok": True}, "")
        self.reply(404, {"error": "Not found"})

if __name__ == "__main__":
    host = "0.0.0.0" if ONLINE else "127.0.0.1"
    port = int(os.environ.get("PORT", 8000))
    print(f"Server running on {host}:{port}  (Ctrl+C to stop)", flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
