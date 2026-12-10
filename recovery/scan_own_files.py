#!/usr/bin/env python3
"""scan_own_files.py — find hard-coded credentials in files you already own.

This is a *defensive* secret scanner for your own laptop, repo or server. It
reads local files only, never connects to anything, and masks every value it
finds. Use it to answer "where did I put that password/API key?" when you still
have legitimate access to the code or the machine.

    python3 recovery/scan_own_files.py ~/projects/my-site
    python3 recovery/scan_own_files.py . --ext php,java,properties,env

Exit code 1 when anything is found, 0 when clean.
"""

from __future__ import annotations

import argparse
import os
import re
import sys

DEFAULT_EXT = {
    "php", "java", "properties", "yml", "yaml", "json", "env", "ini", "conf",
    "config", "xml", "js", "ts", "py", "sql", "sh", "txt", "example",
}
SKIP_DIRS = {
    ".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build",
    ".next", "vendor", "target", "out", "coverage", ".idea", ".gradle",
}
MAX_BYTES = 2_000_000

# key = value / key: "value" / KEY => value, where the key smells like a secret
PATTERNS = [
    re.compile(
        r"""(?im)^[\s#\-]*(?:export\s+)?([A-Za-z0-9_.\-]*(?:pass(?:word|wd)?|pwd|secret|"""
        r"""api[_-]?key|apikey|access[_-]?token|auth[_-]?token|private[_-]?key|smtp[_-]?pass)"""
        r"""[A-Za-z0-9_.\-]*)\s*(?:=>|[:=])\s*["']?([^"'\s#;,}]{3,})["']?"""
    ),
    re.compile(
        r"""(?i)\b(?:DB_PASSWORD|MAIL_PASSWORD|SMTP_PASSWORD|ADMIN_PASS(?:WORD)?|"""
        r"""spring\.mail\.password|jdbc\.password)\s*[=:]\s*["']?([^"'\s]{3,})"""
    ),
]
PLACEHOLDER = re.compile(
    r"""(?i)^(\*+|x+|<.*>|\$\{.*\}|%[a-z_]+%|changeme|change_me|password|pass|secret|"""
    r"""example|test|dummy|your[_-].*|none|null|true|false|\d{1,2})$"""
)


def mask(value: str) -> str:
    value = value.strip()
    if len(value) <= 3:
        return "*" * len(value)
    return value[:2] + "*" * min(len(value) - 2, 12)


def scan(root: str, wanted_ext: set[str]) -> list[tuple[str, int, str, str]]:
    findings: list[tuple[str, int, str, str]] = []
    seen: set[tuple[str, int, str]] = set()
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
            if ext not in wanted_ext:
                continue
            path = os.path.join(dirpath, name)
            try:
                if os.path.getsize(path) > MAX_BYTES:
                    continue
                with open(path, "r", encoding="utf-8", errors="ignore") as fh:
                    lines = fh.readlines()
            except OSError:
                continue
            for lineno, line in enumerate(lines, 1):
                if len(line) > 2000:
                    continue
                for pattern in PATTERNS:
                    for match in pattern.finditer(line):
                        groups = [g for g in match.groups() if g]
                        if len(groups) == 1:
                            key, value = "match", groups[0]
                        else:
                            key, value = groups[-2], groups[-1]
                        if PLACEHOLDER.match(value.strip().strip("\"'")):
                            continue
                        rel = os.path.relpath(path, root)
                        dedupe_key = (rel, lineno, value.strip())
                        if dedupe_key in seen:
                            continue
                        seen.add(dedupe_key)
                        findings.append((rel, lineno, key, mask(value)))
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description="Scan YOUR OWN files for hard-coded secrets")
    parser.add_argument("path", nargs="?", default=".")
    parser.add_argument("--ext", default="", help="comma separated extensions to include")
    args = parser.parse_args()

    if not os.path.isdir(args.path):
        sys.exit(f"not a directory: {args.path}")
    wanted = {e.strip().lstrip(".").lower() for e in args.ext.split(",") if e.strip()} or DEFAULT_EXT

    print(f"scanning {os.path.abspath(args.path)} (values are masked)\n")
    findings = scan(args.path, wanted)
    if not findings:
        print("no hard-coded credentials found in the scanned file types")
        return 0

    width = max(len(k) for _, _, k, _ in findings)
    for path, lineno, key, value in findings:
        print(f"{path}:{lineno}  {key:<{width}}  {value}")
    print(f"\n{len(findings)} candidate(s). Anything real should move to env vars / a secret manager,")
    print("and any credential that lived in a committed file should be rotated.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
