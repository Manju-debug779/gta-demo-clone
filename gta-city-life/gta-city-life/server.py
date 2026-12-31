"""GTA City Life: serves the game files. No accounts, no database."""
import os
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

class Server(ThreadingHTTPServer):
    request_queue_size = 128   # many players can connect at the same moment

if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=str(Path(__file__).parent / "static"))
    host = os.environ.get("HOST", "0.0.0.0" if "RENDER" in os.environ else "127.0.0.1")
    port = int(os.environ.get("PORT", 8000))
    print(f"Server running on {host}:{port}  (Ctrl+C to stop)", flush=True)
    Server((host, port), handler).serve_forever()
