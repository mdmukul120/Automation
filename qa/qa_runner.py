#!/usr/bin/env python3
"""qa_runner.py — black-box smoke / security QA for a site you own.

Design rules baked into this tool:

* Credentials are NEVER discovered, guessed, brute-forced or scraped here.
  You supply a throw-away test account through environment variables (or a
  local .env file that is git-ignored). If they are missing, the checks that
  need a session are reported as SKIP.
* Every request is a normal browser-like request. No fuzzing, no wordlists,
  no exploitation, no scanning of paths you did not configure.
* Credentials are masked in every line of output and in the report.

Usage
-----
    export QA_USERNAME='qa@example.com'
    export QA_PASSWORD='the-test-password'
    python3 qa/qa_runner.py --config qa/config.example.json
    python3 qa/qa_runner.py --config qa/config.nimtalacollege.json --report qa/report.md

Exit code: 0 = no FAIL, 1 = at least one FAIL, 2 = configuration error.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import socket
import ssl
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse

try:
    import requests
except ImportError:  # pragma: no cover
    sys.exit("needs requests:  python3 -m pip install requests")

TIMEOUT = 15
UA = "qa-runner/1.0 (+owner-authorised-test)"

FAIL, WARN, PASS, SKIP = "FAIL", "WARN", "PASS", "SKIP"

INPUT_RE = re.compile(r"<input\b[^>]*>", re.I)
FORM_RE = re.compile(r"<form\b[^>]*>", re.I)
PW_RE = re.compile(r"<input\b[^>]*type\s*=\s*['\"]?password", re.I)
ATTR_RE = re.compile(
    r"""([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')""",
)
SQL_LEAK_RE = re.compile(
    r"(SQL syntax|mysql_fetch|ORA-\d{4,}|SQLSTATE|PostgreSQL.{0,40}ERROR|"
    r"Unclosed quotation mark|You have an error in your SQL)",
    re.I,
)

REQUIRED_HEADERS = {
    "Strict-Transport-Security": "forces HTTPS on repeat visits",
    "Content-Security-Policy": "mitigates XSS / injected scripts",
    "X-Frame-Options": "blocks clickjacking (or use CSP frame-ancestors)",
    "X-Content-Type-Options": "stops MIME sniffing",
    "Referrer-Policy": "keeps admin URLs out of outbound referrers",
    "Permissions-Policy": "disables unneeded browser features",
}


@dataclass
class Result:
    check: str
    status: str
    detail: str


class QARunner:
    def __init__(self, cfg: dict, username: str | None, password: str | None) -> None:
        self.cfg = cfg
        self.base = cfg["base_url"].rstrip("/") + "/"
        self.host = urlparse(self.base).hostname or ""
        self.username = username
        self.password = password
        self.results: list[Result] = []
        self.session = self._new_session()
        self.logged_in = False
        self.login_form: dict | None = None
        self.login_path = cfg.get("login_path", "/admin/login")
        self.protected_path = cfg.get("protected_path", "/admin")
        self.logout_path = cfg.get("logout_path", "/admin/logout")
        self.success_marker = cfg.get("success_marker", "")
        self.rate_limit_attempts = int(cfg.get("rate_limit_attempts", 5))
        self.rate_limit_enabled = False

    # ------------------------------------------------------------------ utils
    def _new_session(self) -> requests.Session:
        s = requests.Session()
        s.headers.update({"User-Agent": UA, "Accept-Language": "en"})
        return s

    def url(self, path: str) -> str:
        return urljoin(self.base, path.lstrip("/"))

    def add(self, check: str, status: str, detail: str) -> None:
        self.results.append(Result(check, status, detail))
        print(f"[{status:4}] {check}: {detail}")

    def mask(self, value: str | None) -> str:
        if not value:
            return "(not supplied)"
        if "@" in value:
            local, _, domain = value.partition("@")
            return f"{local[:2]}{'*' * max(len(local) - 2, 1)}@{domain}"
        return value[:2] + "*" * max(len(value) - 2, 1)

    def get(self, path: str, session: requests.Session | None = None, **kw):
        session = session or self.session
        return session.get(self.url(path), timeout=TIMEOUT, allow_redirects=kw.pop("allow_redirects", True), **kw)

    # --------------------------------------------------------------- parsing
    @staticmethod
    def _attrs(tag: str) -> dict:
        out = {}
        for m in ATTR_RE.finditer(tag):
            name = m.group(1).lower()
            out[name] = m.group(2) if m.group(2) is not None else m.group(3)
        return out

    def _parse_login_form(self, html: str, page_url: str) -> dict:
        inputs = [self._attrs(tag) for tag in INPUT_RE.findall(html)]
        form_match = FORM_RE.search(html)
        action = (self._attrs(form_match.group(0)).get("action") if form_match else None) or page_url
        action = urljoin(page_url, action)

        pw_name = self.cfg.get("login_form", {}).get("password_field", "")
        if not pw_name:
            for inp in inputs:
                if inp.get("type", "").lower() == "password" and inp.get("name"):
                    pw_name = inp["name"]
                    break

        user_name = self.cfg.get("login_form", {}).get("username_field", "")
        if not user_name:
            for inp in inputs:
                if inp.get("type", "").lower() in ("hidden", "password", "submit"):
                    continue
                name = inp.get("name", "")
                if re.search(r"(user|email|login)", name, re.I) or inp.get("type", "").lower() == "email":
                    user_name = name
                    break

        hidden = {
            inp["name"]: inp.get("value", "")
            for inp in inputs
            if inp.get("name") and inp.get("type", "").lower() == "hidden"
        }
        return {
            "action": action,
            "password_field": pw_name,
            "username_field": user_name,
            "hidden": hidden,
        }

    def _looks_logged_in(self, resp) -> bool:
        if self.success_marker:
            return self.success_marker.lower() in resp.text.lower()
        final = resp.url
        if self.login_path.strip("/") in final and resp.request.method == "GET":
            # a redirect chain that ends on the login page means "not in"
            if self.protected_path.strip("/") in final:
                return False
        if PW_RE.search(resp.text) and "login" in resp.text.lower():
            return False
        return resp.status_code == 200

    # ----------------------------------------------------------------- checks
    def check_transport(self) -> None:
        scheme = urlparse(self.base).scheme
        if scheme == "https":
            self.add("HTTPS", PASS, f"{self.host} served over TLS")
        else:
            self.add("HTTPS", FAIL, f"{scheme or 'no'} scheme — test credentials would travel in clear text")

    def check_tls(self) -> None:
        if urlparse(self.base).scheme != "https":
            self.add("TLS certificate", SKIP, "not an https target")
            return
        ctx = ssl.create_default_context()
        try:
            with socket.create_connection((self.host, 443), timeout=TIMEOUT) as raw:
                with ctx.wrap_socket(raw, server_hostname=self.host) as tls:
                    cert = tls.getpeercert()
        except ssl.SSLCertVerificationError as exc:
            self.add("TLS certificate", FAIL, f"certificate does not validate: {exc.verify_message}")
            return
        except OSError as exc:
            self.add("TLS certificate", FAIL, f"cannot open TLS connection: {exc}")
            return

        not_after = cert.get("notAfter")
        if not_after:
            exp = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
            days = (exp - datetime.now(timezone.utc)).days
            issuer = dict(x[0] for x in cert.get("issuer", ())).get("organizationName", "?")
            if days < 0:
                self.add("TLS certificate", FAIL, f"expired {-days} days ago ({issuer})")
            elif days < 14:
                self.add("TLS certificate", WARN, f"expires in {days} days ({issuer}) — renew now")
            else:
                self.add("TLS certificate", PASS, f"valid, {days} days left, issuer {issuer}")

    def check_headers(self) -> None:
        try:
            resp = self.get("")
        except requests.RequestException as exc:
            self.add("Security headers", FAIL, f"cannot reach {self.base}: {exc}")
            return
        headers = {k.lower(): v for k, v in resp.headers.items()}
        missing = []
        for name, why in REQUIRED_HEADERS.items():
            if name == "X-Frame-Options" and "frame-ancestors" in headers.get("content-security-policy", ""):
                continue
            if name == "Strict-Transport-Security" and urlparse(self.base).scheme != "https":
                continue
            if name.lower() not in headers:
                missing.append(f"{name} ({why})")
        if missing:
            self.add("Security headers", WARN, "missing: " + "; ".join(missing))
        else:
            self.add("Security headers", PASS, "all six baseline headers present")
        server = headers.get("server")
        if server and re.search(r"\d+\.\d+", server):
            self.add("Server banner", WARN, f"reveals version: '{server}'")

    def check_login_page(self) -> None:
        try:
            resp = self.get(self.login_path)
        except requests.RequestException as exc:
            self.add("Login page", FAIL, f"unreachable: {exc}")
            return
        if resp.status_code >= 400:
            self.add("Login page", WARN, f"{self.login_path} returned {resp.status_code}")
        elif PW_RE.search(resp.text):
            form = self._parse_login_form(resp.text, resp.url)
            self.login_form = form
            gaps = []
            if not form["password_field"]:
                gaps.append("no password field name")
            if not form["username_field"]:
                gaps.append("no username/email field name")
            if urlparse(form["action"]).scheme == "http":
                gaps.append("form posts over plain http")
            if gaps:
                self.add("Login page", WARN, "form found but: " + ", ".join(gaps))
            else:
                self.add(
                    "Login page",
                    PASS,
                    f"form posts to {urlparse(form['action']).path} "
                    f"({len(form['hidden'])} hidden field(s), fields "
                    f"{form['username_field']}/{form['password_field']})",
                )
        else:
            self.add("Login page", WARN, f"{self.login_path} served no password field")

    def check_auth_guard(self) -> None:
        anon = self._new_session()
        try:
            resp = anon.get(self.url(self.protected_path), timeout=TIMEOUT, allow_redirects=True)
        except requests.RequestException as exc:
            self.add("Auth guard", WARN, f"{self.protected_path} unreachable: {exc}")
            return
        landed_on_login = self.login_path.strip("/") in urlparse(resp.url).path
        if resp.status_code in (401, 403):
            self.add("Auth guard", PASS, f"anonymous access to {self.protected_path} -> {resp.status_code}")
        elif landed_on_login:
            self.add("Auth guard", PASS, f"anonymous access redirected to {urlparse(resp.url).path}")
        elif resp.status_code == 200:
            self.add("Auth guard", FAIL, f"{self.protected_path} returned 200 to an anonymous visitor")
        else:
            self.add("Auth guard", PASS, f"anonymous access -> {resp.status_code}")

    def _post_login(self, session: requests.Session, username: str, password: str):
        if not self.login_form or not self.login_form["password_field"]:
            raise RuntimeError("login form was not parsed")
        payload = dict(self.login_form["hidden"])
        payload[self.login_form["username_field"]] = username
        payload[self.login_form["password_field"]] = password
        return session.post(
            self.login_form["action"],
            data=payload,
            timeout=TIMEOUT,
            allow_redirects=False,
            headers={"Referer": self.url(self.login_path), "Origin": self.base.rstrip("/")},
        )

    def check_login(self) -> None:
        if not (self.username and self.password):
            self.add("Login", SKIP, "set QA_USERNAME / QA_PASSWORD with a throw-away test account")
            return
        if not self.login_form:
            self.add("Login", SKIP, "no login form to submit")
            return
        started = time.time()
        try:
            resp = self._post_login(self.session, self.username, self.password)
        except (requests.RequestException, RuntimeError) as exc:
            self.add("Login", FAIL, f"POST failed: {exc}")
            return
        elapsed = time.time() - started

        followed = self.session.get(
            self.url(resp.headers.get("Location", self.protected_path)),
            timeout=TIMEOUT,
            allow_redirects=True,
        )
        cookie_names = [c.name for c in self.session.cookies]
        if self._looks_logged_in(followed):
            self.logged_in = True
            self.add(
                "Login",
                PASS,
                f"{self.mask(self.username)} authenticated in {elapsed:.2f}s, "
                f"landed on {urlparse(followed.url).path}, session cookie(s): {', '.join(cookie_names) or 'none'}",
            )
        else:
            throttled = resp.status_code in (423, 429) or re.search(
                r"(too many|rate limit|try again later|temporarily blocked|locked)", followed.text, re.I
            )
            try:
                raw_cookies = resp.raw.headers.getlist("Set-Cookie")
            except Exception:
                raw_cookies = []
            secure_over_http = any("Secure" in c for c in raw_cookies) and urlparse(self.base).scheme != "https"

            if throttled:
                self.add(
                    "Login",
                    WARN,
                    f"login attempt refused with {resp.status_code} — the limiter had already tripped "
                    "(likely from earlier probes in this run). Wait for the window to reset and re-run.",
                )
            elif secure_over_http:
                self.add(
                    "Login",
                    FAIL,
                    "the server issued a Secure session cookie over plain http, so it was discarded — "
                    "log in over https (or fix the cookie's Secure flag outside TLS).",
                )
            else:
                self.add(
                    "Login",
                    FAIL,
                    f"{self.mask(self.username)} was not authenticated (status {resp.status_code} -> "
                    f"{urlparse(followed.url).path}). Wrong account, or a CSRF/nonce field the runner cannot fill.",
                )
            return
        self._check_cookie_flags(resp)

    def _check_cookie_flags(self, resp) -> None:
        try:
            raw = resp.raw.headers.getlist("Set-Cookie")
        except Exception:
            raw = [resp.headers["Set-Cookie"]] if "Set-Cookie" in resp.headers else []
        if not raw:
            self.add("Session cookie flags", WARN, "login set no cookie (token in body/URL?)")
            return
        https = urlparse(self.base).scheme == "https"
        problems, ok = [], []
        for cookie in raw:
            name = cookie.split("=", 1)[0].strip()
            if "HttpOnly" not in cookie:
                problems.append(f"{name}: HttpOnly missing (readable by injected JavaScript)")
            if "Secure" not in cookie:
                problems.append(f"{name}: Secure missing{' (sent over TLS anyway)' if https else ''}")
            if "SameSite" not in cookie:
                problems.append(f"{name}: SameSite missing (CSRF risk)")
            if not problems:
                ok.append(name)
        if problems:
            self.add("Session cookie flags", WARN, "; ".join(problems))
        else:
            self.add("Session cookie flags", PASS, f"HttpOnly + Secure + SameSite set on {', '.join(ok)}")

    def check_session_and_logout(self) -> None:
        if not self.logged_in:
            self.add("Authenticated page", SKIP, "no session")
            self.add("Logout", SKIP, "no session")
            return
        try:
            protected = self.session.get(self.url(self.protected_path), timeout=TIMEOUT)
        except requests.RequestException as exc:
            self.add("Authenticated page", WARN, f"unreachable: {exc}")
            protected = None
        if protected is not None:
            if protected.status_code == 200 and not (
                self.login_path.strip("/") in urlparse(protected.url).path
            ):
                self.add("Authenticated page", PASS, f"{self.protected_path} renders for the test account")
            else:
                self.add("Authenticated page", WARN, f"expected 200, got {protected.status_code}")

        try:
            self.session.get(self.url(self.logout_path), timeout=TIMEOUT, allow_redirects=True)
            after = self.session.get(self.url(self.protected_path), timeout=TIMEOUT, allow_redirects=True)
        except requests.RequestException as exc:
            self.add("Logout", WARN, f"unreachable: {exc}")
            return
        still_in = after.status_code == 200 and self.login_path.strip("/") not in urlparse(after.url).path
        if still_in:
            self.add("Logout", FAIL, f"{self.protected_path} still served after {self.logout_path} — session not destroyed")
        else:
            self.add("Logout", PASS, "session invalidated, protected page asks for login again")

    def check_enumeration(self) -> None:
        if not self.login_form:
            self.add("User enumeration", SKIP, "no login form")
            return
        known = self.username or "qa-enumeration-probe@example.invalid"
        secret = self.password or "not-the-password"
        try:
            wrong_pw = self._post_login(self._new_session(), known, secret + "-definitely-wrong")
            unknown = self._post_login(
                self._new_session(), f"no-such-user-{int(time.time())}@example.invalid", secret
            )
        except (requests.RequestException, RuntimeError) as exc:
            self.add("User enumeration", SKIP, f"probe failed: {exc}")
            return
        if wrong_pw.status_code in (423, 429) or unknown.status_code in (423, 429):
            self.add("User enumeration", SKIP, "login limiter blocked the probe — re-run later without --rate-limit")
            return
        same_status = wrong_pw.status_code == unknown.status_code
        len_delta = abs(len(wrong_pw.text) - len(unknown.text))
        if same_status and len_delta <= max(80, len(wrong_pw.text) // 20):
            self.add("User enumeration", PASS, "unknown user and wrong password answer identically")
        else:
            self.add(
                "User enumeration",
                WARN,
                f"responses differ (status {wrong_pw.status_code} vs {unknown.status_code}, "
                f"{len_delta} bytes) — attacker can probe which emails exist",
            )

    def check_rate_limit(self) -> None:
        if not self.rate_limit_enabled:
            self.add("Login rate limiting", SKIP, "not run (opt in with --rate-limit; uses bogus accounts only)")
            return
        if not self.login_form:
            self.add("Login rate limiting", SKIP, "no login form")
            return
        hits = []
        started = time.time()
        for i in range(self.rate_limit_attempts + 1):
            # bogus accounts only: this can never lock a real user out
            try:
                resp = self._post_login(
                    self._new_session(), f"qa-ratelimit-{i}@example.invalid", "wrong-password"
                )
            except (requests.RequestException, RuntimeError) as exc:
                self.add("Login rate limiting", SKIP, f"probe failed at attempt {i + 1}: {exc}")
                return
            hits.append(resp.status_code)
            if resp.status_code in (429, 423) or re.search(
                r"(too many|rate limit|try again later|temporarily blocked|locked)", resp.text, re.I
            ):
                if i == 0:
                    detail = (
                        "login was already throttled when this probe started "
                        "(earlier failed probes in this run counted towards the limiter)"
                    )
                else:
                    detail = f"throttled after {i + 1} bad attempt(s) in {time.time() - started:.1f}s"
                self.add("Login rate limiting", PASS, detail)
                return
        self.add(
            "Login rate limiting",
            WARN,
            f"{len(hits)} wrong-password attempts, no throttle seen — password guessing is unmetered",
        )

    def check_error_leak(self) -> None:
        if not self.login_form:
            self.add("Error leakage", SKIP, "no login form")
            return
        try:
            resp = self._post_login(self._new_session(), "qa'\" or 1=1 --", "x")
        except (requests.RequestException, RuntimeError) as exc:
            self.add("Error leakage", SKIP, f"probe failed: {exc}")
            return
        if resp.status_code in (423, 429):
            self.add("Error leakage", SKIP, "login limiter blocked the probe — re-run later without --rate-limit")
            return
        leak = SQL_LEAK_RE.search(resp.text)
        if leak:
            self.add("Error leakage", FAIL, f"database error echoed to the browser: '{leak.group(0)}'")
        else:
            self.add("Error leakage", PASS, "quote characters in the username produce no stack trace / SQL error")

    def check_robots(self) -> None:
        try:
            resp = self.get("robots.txt")
        except requests.RequestException:
            self.add("robots.txt", SKIP, "not reachable")
            return
        if resp.status_code != 200:
            self.add("robots.txt", SKIP, f"status {resp.status_code}")
        elif self.login_path.split("/")[1] and self.login_path.split("/")[1] in resp.text:
            self.add("robots.txt", PASS, "admin path is excluded from crawlers")
        else:
            self.add("robots.txt", WARN, f"admin path not mentioned — crawlers may index {self.login_path}")

    # ------------------------------------------------------------------- main
    def run(self, rate_limit: bool) -> int:
        print(f"\nQA target : {self.base}")
        print(f"QA account: {self.mask(self.username)}")
        print(f"Started   : {datetime.now(timezone.utc):%Y-%m-%d %H:%M:%S} UTC\n")

        steps = [
            self.check_transport,
            self.check_tls,
            self.check_headers,
            self.check_login_page,
            self.check_auth_guard,
            self.check_login,
            self.check_session_and_logout,
            self.check_rate_limit,
            self.check_enumeration,
            self.check_error_leak,
            self.check_robots,
        ]
        self.rate_limit_enabled = rate_limit

        for step in steps:
            try:
                step()
            except Exception as exc:  # one broken check must not kill the run
                self.add(getattr(step, "__name__", "check"), WARN, f"check crashed: {exc}")

        counts = {s: sum(1 for r in self.results if r.status == s) for s in (PASS, WARN, FAIL, SKIP)}
        print(
            f"\n{counts[PASS]} passed · {counts[WARN]} warnings · "
            f"{counts[FAIL]} failed · {counts[SKIP]} skipped"
        )
        return 1 if counts[FAIL] else 0

    def write_report(self, path: str) -> None:
        counts = {s: sum(1 for r in self.results if r.status == s) for s in (PASS, WARN, FAIL, SKIP)}
        icon = {PASS: "✅", WARN: "⚠️", FAIL: "❌", SKIP: "⏭️"}
        lines = [
            f"# QA report — {self.host}",
            "",
            f"- Generated: `{datetime.now(timezone.utc):%Y-%m-%d %H:%M:%S} UTC`",
            f"- Target: `{self.base}`",
            f"- Test account: `{self.mask(self.username)}`",
            f"- Result: **{counts[PASS]} passed · {counts[WARN]} warnings · "
            f"{counts[FAIL]} failed · {counts[SKIP]} skipped**",
            "",
            "| # | Check | Status | Detail |",
            "|---|-------|--------|--------|",
        ]
        for i, r in enumerate(self.results, 1):
            detail = r.detail.replace("|", "\\|")
            lines.append(f"| {i} | {r.check} | {icon[r.status]} {r.status} | {detail} |")
        lines += [
            "",
            "---",
            "",
            "Generated by `qa/qa_runner.py`. Credentials are supplied by the site owner through",
            "environment variables; they are masked here and never written to disk by this tool.",
        ]
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + "\n")
        print(f"report written to {path}")


def load_config(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as fh:
            cfg = json.load(fh)
    except (OSError, json.JSONDecodeError) as exc:
        sys.exit(f"cannot read config {path}: {exc}")
    if not cfg.get("base_url"):
        sys.exit(f"config {path} has no base_url")
    return cfg


def main() -> int:
    parser = argparse.ArgumentParser(description="Owner-authorised QA run against your own site")
    parser.add_argument("--config", default="qa/config.example.json")
    parser.add_argument("--report", default="qa/report.md", help="markdown report path")
    parser.add_argument("--rate-limit", action="store_true", help="probe login throttling (bogus accounts only)")
    parser.add_argument("--no-report", action="store_true")
    args = parser.parse_args()

    cfg = load_config(args.config)
    user = os.environ.get(cfg.get("username_env", "QA_USERNAME"), "")
    password = os.environ.get(cfg.get("password_env", "QA_PASSWORD"), "")
    if bool(user) != bool(password):
        sys.exit("supply both the username and the password, or neither")

    runner = QARunner(cfg, user or None, password or None)
    code = runner.run(rate_limit=args.rate_limit)
    if not args.no_report:
        runner.write_report(args.report)
    return code


if __name__ == "__main__":
    sys.exit(main())
