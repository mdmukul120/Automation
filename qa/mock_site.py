#!/usr/bin/env python3
"""A tiny throw-away web app used to demonstrate qa_runner.py offline.

It behaves like a typical PHP-style admin panel:

  GET  /admin/login   form with a CSRF token
  POST /admin/login   sets a session cookie, redirects to /admin
  GET  /admin         protected, redirects to /admin/login when logged out
  GET  /admin/logout  destroys the session

Run hardened (all security headers + Secure cookie) with MOCK_HARDENED=1.

    python3 qa/mock_site.py --port 8099
    MOCK_HARDENED=1 python3 qa/mock_site.py --port 8099

Credentials: MOCK_EMAIL (default qa@example.com), MOCK_PASSWORD (default Test1234!).
"""

from __future__ import annotations

import argparse
import os
import secrets
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

EMAIL = os.environ.get("MOCK_EMAIL", "qa@example.com")
PASSWORD = os.environ.get("MOCK_PASSWORD", "Test1234!")
HARDENED = os.environ.get("MOCK_HARDENED") == "1"
# set this when the app sits behind a TLS proxy; a Secure cookie sent over plain http
# is silently dropped by every browser (and by the qa runner), which is the correct behaviour
SECURE_COOKIE = os.environ.get("MOCK_SECURE_COOKIE") == "1" or HARDENED and os.environ.get("MOCK_TLS") == "1"

SESSIONS: dict[str, str] = {}
CSRF_TOKENS: set[str] = set()
FAILS: dict[str, list[float]] = {}
MAX_FAILS = 3
FAIL_WINDOW = 300  # seconds

LOGIN_HTML = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Admin login</title></head>
<body>
<h1>Admin login</h1>
<form action="/admin/login" method="post">
  <input type="hidden" name="csrf_token" value="{csrf}">
  <label>Email <input type="email" name="email" autocomplete="username"></label>
  <label>Password <input type="password" name="password" autocomplete="current-password"></label>
  <button type="submit">Sign in</button>
</form>
{extra}
</body></html>
"""


class Handler(BaseHTTPRequestHandler):
    server_version = "MockCollege/1.0"

    # ---------------------------------------------------------------- helpers
    def _send(self, status: int, body: str = "", headers: dict | None = None) -> None:
        data = body.encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        # one header on purpose: the QA run should report the other five as missing
        self.send_header("X-Content-Type-Options", "nosniff")
        if HARDENED:
            self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; frame-ancestors 'none'; object-src 'none'",
            )
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
            self.send_header("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(data)

    def _redirect(self, location: str, cookie: str | None = None) -> None:
        self.send_response(302)
        self.send_header("Location", location)
        self.send_header("Content-Length", "0")
        if cookie:
            for part in cookie.split("\n"):
                self.send_header("Set-Cookie", part)
        self.end_headers()

    def _session_id(self) -> str | None:
        raw = self.headers.get("Cookie")
        if not raw:
            return None
        jar = SimpleCookie()
        try:
            jar.load(raw)
        except Exception:
            return None
        morsel = jar.get("sid")
        return morsel.value if morsel else None

    def _too_many_fails(self, ip: str) -> bool:
        now = time.time()
        hits = [t for t in FAILS.get(ip, []) if now - t < FAIL_WINDOW]
        FAILS[ip] = hits
        return len(hits) >= MAX_FAILS

    def _record_fail(self, ip: str) -> None:
        FAILS.setdefault(ip, []).append(time.time())

    def log_message(self, fmt: str, *args) -> None:  # keep the demo output quiet
        if os.environ.get("MOCK_VERBOSE"):
            super().log_message(fmt, *args)

    # -------------------------------------------------------------------- GET
    def do_GET(self) -> None:
        path = self.path.split("?")[0]
        sid = self._session_id()

        if path == "/admin/login":
            csrf = secrets.token_hex(8)
            CSRF_TOKENS.add(csrf)
            self._send(200, LOGIN_HTML.format(csrf=csrf, extra=""))
            return

        if path == "/admin":
            if sid and sid in SESSIONS:
                self._send(200, "<h1>Dashboard</h1><p>welcome, admin</p>")
            else:
                self._redirect("/admin/login")
            return

        if path == "/admin/logout":
            if sid:
                SESSIONS.pop(sid, None)
            self._redirect("/admin/login", cookie="sid=; Path=/; Max-Age=0; HttpOnly")
            return

        if path == "/robots.txt":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"User-agent: *\nDisallow: /admin\n")
            return

        if path == "/":
            self._send(200, "<h1>Mock college home</h1>")
            return

        self._send(404, "<h1>Not found</h1>")

    # ------------------------------------------------------------------- POST
    def do_POST(self) -> None:
        path = self.path.split("?")[0]
        if path != "/admin/login":
            self._send(404, "<h1>Not found</h1>")
            return

        length = int(self.headers.get("Content-Length") or 0)
        form = parse_qs(self.rfile.read(length).decode(errors="replace"))
        ip = self.client_address[0]

        if self._too_many_fails(ip):
            self._send(429, LOGIN_HTML.format(csrf="", extra="<p>Too many attempts. Try again later.</p>"))
            return

        token = (form.get("csrf_token") or [""])[0]
        if token not in CSRF_TOKENS:
            self._send(400, "<h1>Invalid session</h1>")
            return

        email = (form.get("email") or [""])[0].strip()
        password = (form.get("password") or [""])[0]

        if email == EMAIL and password == PASSWORD:
            sid = secrets.token_urlsafe(18)
            SESSIONS[sid] = email
            flags = "Path=/; HttpOnly; SameSite=Lax"
            if SECURE_COOKIE:
                flags += "; Secure"
            self._redirect("/admin", cookie=f"sid={sid}; {flags}")
            return

        self._record_fail(ip)
        self._send(200, LOGIN_HTML.format(csrf=sorted(CSRF_TOKENS)[0], extra="<p>Invalid email or password.</p>"))


def main() -> None:
    parser = argparse.ArgumentParser(description="Mock admin panel for qa_runner demos")
    parser.add_argument("--port", type=int, default=8099)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"mock site on http://{args.host}:{args.port}  (hardened={HARDENED})")
    print(f"login: {EMAIL} / {'*' * len(PASSWORD)}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
