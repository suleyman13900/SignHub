#!/usr/bin/env python3
"""Download a claimed SignHub job's inputs on an ephemeral Actions runner.

Uploaded slots use short-lived Tigris S3 URLs. URL slots are public HTTPS URLs that
the runner fetches instead of the Worker (IPAs can be larger than Workers'
memory limit). Both kinds are checked before curl is allowed to connect.
"""
import ipaddress
import json
import os
import re
import socket
import subprocess
import sys
from urllib.parse import urlsplit

MAX_BYTES = 5 * 1024 * 1024 * 1024
LIMITS = {"ipa": MAX_BYTES, "p12": 50 * 1024 * 1024, "profile": 20 * 1024 * 1024}
SLOT_RE = re.compile(r"^[A-Za-z0-9_-]{1,32}$")


def checked_host(raw, slot):
    parts = urlsplit(raw)
    host = (parts.hostname or "").lower().rstrip(".")
    if parts.scheme != "https" or not host:
        raise ValueError(f"{slot}: only HTTPS URLs are allowed")
    if parts.username or parts.password or parts.port not in (None, 443):
        raise ValueError(f"{slot}: URL must not contain credentials or a custom port")
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal")):
        raise ValueError(f"{slot}: local hostnames are not allowed")
    try:
        ipaddress.ip_address(host)
        raise ValueError(f"{slot}: literal IP addresses are not allowed")
    except ValueError as exc:
        if "literal IP" in str(exc):
            raise
    infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError(f"{slot}: hostname does not resolve")
    ip = str(infos[0][4][0])
    addr = ipaddress.ip_address(ip)
    if not addr.is_global or addr.is_loopback or addr.is_private or addr.is_link_local or addr.is_reserved:
        raise ValueError(f"{slot}: hostname resolves to a non-public address")
    return host, f"[{ip}]" if ":" in ip else ip


def download(raw, dest, slot, limit):
    host, ip = checked_host(raw, slot)
    cmd = [
        "curl", "--fail", "--silent", "--show-error", "--location",
        "--max-redirs", "3", "--proto", "=https", "--proto-redir", "=https",
        "--connect-timeout", "30", "--max-time", "1800", "--max-filesize", str(limit),
        "--retry", "2", "--retry-delay", "5", "--resolve", f"{host}:443:{ip}",
        "--output", dest, raw,
    ]
    subprocess.run(cmd, check=True)
    size = os.path.getsize(dest)
    if size < 1 or size > limit:
        os.remove(dest)
        raise ValueError(f"{slot}: downloaded file is outside the allowed size limit")


def main():
    claim_path = os.environ.get("CLAIM_FILE")
    out_dir = os.environ.get("INPUT_DIR")
    if not claim_path or not out_dir:
        raise SystemExit("CLAIM_FILE and INPUT_DIR must be set")
    with open(claim_path, encoding="utf-8") as handle:
        claim = json.load(handle)
    os.makedirs(out_dir, exist_ok=True)
    for slot, item in claim.get("inputs", {}).items():
        if not SLOT_RE.match(slot):
            raise SystemExit(f"Unsafe slot name: {slot}")
        raw = item if isinstance(item, str) else item.get("url")
        if not raw:
            raise SystemExit(f"Missing URL for {slot}")
        limit = LIMITS.get(slot, 100 * 1024 * 1024)
        print(f"Downloading {slot}…")
        download(raw, os.path.join(out_dir, slot), slot, limit)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Input download failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
