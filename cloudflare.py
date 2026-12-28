"""Open Meridian through Cloudflare Tunnel + Cloudflare Access.

Cloudflare Access authenticates requests at the edge and attaches a signed
``Cf-Access-Jwt-Assertion`` JWT.  This gate verifies the RS256 signature against
the team's public JWKS using only the Python standard library, checks ``iss``,
``aud``, ``exp``, ``nbf``, ``iat``, ``email``, and ``Host``, and refuses
everything else.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import math
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any, NamedTuple
from urllib.parse import urlsplit

CONFIG_NAME = "cloudflare.json"
CACHE_SECONDS = 3600.0
STALE_GRACE_SECONDS = 24 * 3600.0
REFRESH_COOLDOWN = 60.0
RETRY_SECONDS = 30.0
CLOCK_SKEW = 30.0
FETCH_TIMEOUT = 5.0
MAX_TOKEN_BYTES = 16384
MAX_CERTS_BYTES = 256 * 1024
MIN_RSA_BITS = 2048
MAX_RSA_BITS = 8192
MAX_EXP_BITS = 64

# RFC 8017 §9.2 Notes 1: DER DigestInfo prefix for SHA-256 (OID 2.16.840.1.101.3.4.2.1).
_SHA256_DER_PREFIX = (
    b"\x30\x31\x30\x0d\x06\x09\x60\x86\x48\x01\x65\x03\x04\x02\x01\x05\x00\x04\x20"
)
_B64URL_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_HOST_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)
_TEAM_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")


class ConfigError(ValueError):
    """Raised when Cloudflare Access settings are missing or malformed."""


class RSAKey(NamedTuple):
    n: int
    e: int
    size: int


class Config(NamedTuple):
    host: str
    team: str
    aud: str
    emails: frozenset[str]

    @property
    def issuer(self) -> str:
        return f"https://{self.team}.cloudflareaccess.com"

    @property
    def certs_url(self) -> str:
        return f"{self.issuer}/cdn-cgi/access/certs"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def normalize_host(value: Any) -> str:
    if not isinstance(value, str):
        raise ConfigError("Cloudflare host must be a hostname string.")
    raw = value.strip().lower().rstrip(".")
    if not raw or not raw.isascii() or not _HOST_RE.fullmatch(raw):
        raise ConfigError(
            "Cloudflare host must be a valid domain name without https:// "
            "(for example meridian.example.com)."
        )
    if raw in ("localhost", "127.0.0.1") or raw.endswith((".ts.net", ".localhost")):
        raise ConfigError("Cloudflare host must be a public custom domain, not localhost or Tailscale.")
    return raw


def normalize_team(value: Any) -> str:
    if not isinstance(value, str):
        raise ConfigError("Cloudflare team must be a team name or *.cloudflareaccess.com domain.")
    raw = value.strip().lower()
    if "://" in raw:
        parsed = urlsplit(raw)
        if (
            parsed.scheme != "https"
            or not parsed.hostname
            or parsed.port is not None
            or parsed.username
            or parsed.password
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
        ):
            raise ConfigError("Cloudflare team URL must be https://<team>.cloudflareaccess.com.")
        raw = parsed.hostname.lower()
    raw = raw.rstrip(".")
    suffix = ".cloudflareaccess.com"
    if raw.endswith(suffix):
        raw = raw[: -len(suffix)]
    if not raw or not raw.isascii() or not _TEAM_RE.fullmatch(raw):
        raise ConfigError("Cloudflare team name must contain only letters, digits, and hyphens.")
    return raw


def normalize_aud(value: Any) -> str:
    if not isinstance(value, str):
        raise ConfigError("Cloudflare Access AUD tag must be a non-empty string.")
    raw = value.strip()
    if not raw or not raw.isascii() or any(ch.isspace() for ch in raw) or len(raw) > 256:
        raise ConfigError("Cloudflare Access AUD tag is invalid.")
    return raw


def normalize_emails(value: Any) -> frozenset[str]:
    if isinstance(value, str):
        items = [part.strip() for part in value.split(",") if part.strip()]
    elif isinstance(value, Sequence) and not isinstance(value, (bytes, bytearray)):
        items = []
        for item in value:
            if not isinstance(item, str):
                raise ConfigError("Allowed Cloudflare emails must be strings.")
            for part in item.split(","):
                if part.strip():
                    items.append(part.strip())
    else:
        raise ConfigError("Configure at least one allowed Cloudflare Access email address.")
    normalized: set[str] = set()
    for item in items:
        if any(ch.isspace() for ch in item):
            raise ConfigError(f"Invalid email address: {item!r}")
        local, sep, domain = item.partition("@")
        if not sep or not local or not domain or "@" in domain or "." not in domain:
            raise ConfigError(f"Invalid email address: {item!r}")
        normalized.add(item.casefold())
    if not normalized:
        raise ConfigError("Configure at least one allowed Cloudflare Access email address.")
    return frozenset(normalized)


def build_config(
    *,
    host: Any,
    team: Any,
    aud: Any,
    emails: Any,
) -> Config:
    return Config(
        host=normalize_host(host),
        team=normalize_team(team),
        aud=normalize_aud(aud),
        emails=normalize_emails(emails),
    )


def load_config(
    data_dir: Path,
    *,
    host: str | None = None,
    team: str | None = None,
    aud: str | None = None,
    emails: Sequence[str] | None = None,
) -> Config | None:
    """Load Cloudflare Access settings from CLI arguments and/or ``cloudflare.json``.

    Returns ``None`` when neither CLI overrides nor ``cloudflare.json`` are present.
    Raises :class:`ConfigError` when configuration is present but incomplete or invalid.
    """
    overrides_given = any(
        value is not None and value != [] for value in (host, team, aud, emails)
    )
    path = Path(data_dir) / CONFIG_NAME
    stored: dict[str, Any] = {}
    if path.exists() or path.is_symlink():
        if path.is_symlink():
            raise ConfigError(f"{CONFIG_NAME} must be a regular file, not a symlink.")
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ConfigError(f"Could not read {path.name}: {exc}") from None
        if not isinstance(raw, dict):
            raise ConfigError(f"{path.name} must contain a JSON object.")
        stored = raw
    elif not overrides_given:
        return None

    chosen_host = host if host is not None else stored.get("host")
    chosen_team = team if team is not None else stored.get("team")
    chosen_aud = aud if aud is not None else stored.get("aud")
    if emails:
        chosen_emails: Any = list(emails)
    elif "emails" in stored:
        chosen_emails = stored["emails"]
    else:
        chosen_emails = stored.get("email")

    return build_config(
        host=chosen_host,
        team=chosen_team,
        aud=chosen_aud,
        emails=chosen_emails,
    )


def _b64url_decode(segment: str) -> bytes | None:
    if not segment or not _B64URL_RE.fullmatch(segment):
        return None
    pad = (-len(segment)) % 4
    if pad == 3:
        return None
    try:
        return base64.urlsafe_b64decode(segment + ("=" * pad))
    except (ValueError, TypeError):
        return None


def parse_jwks(payload: Any) -> dict[str, RSAKey]:
    """Extract valid RSA RS256 signing keys from a Cloudflare Access certs document."""
    if not isinstance(payload, Mapping):
        return {}
    raw_keys = payload.get("keys")
    if not isinstance(raw_keys, list):
        return {}
    keys: dict[str, RSAKey] = {}
    for entry in raw_keys:
        if not isinstance(entry, Mapping):
            continue
        if entry.get("kty") != "RSA":
            continue
        use = entry.get("use")
        if use is not None and use != "sig":
            continue
        alg = entry.get("alg")
        if alg is not None and alg != "RS256":
            continue
        kid = entry.get("kid")
        n_raw = entry.get("n")
        e_raw = entry.get("e")
        if not (isinstance(kid, str) and kid and isinstance(n_raw, str) and isinstance(e_raw, str)):
            continue
        n_bytes = _b64url_decode(n_raw)
        e_bytes = _b64url_decode(e_raw)
        if not n_bytes or not e_bytes:
            continue
        n = int.from_bytes(n_bytes, "big")
        e = int.from_bytes(e_bytes, "big")
        bits = n.bit_length()
        if (
            bits < MIN_RSA_BITS
            or bits > MAX_RSA_BITS
            or n % 2 == 0
            or e < 3
            or e % 2 == 0
            or e >= n
            or e.bit_length() > MAX_EXP_BITS
        ):
            continue
        keys[kid] = RSAKey(n=n, e=e, size=(bits + 7) // 8)
    return keys


def fetch_keys(team: str) -> dict[str, RSAKey] | None:
    """Fetch public signing keys from ``https://<team>.cloudflareaccess.com/cdn-cgi/access/certs``."""
    url = f"https://{normalize_team(team)}.cloudflareaccess.com/cdn-cgi/access/certs"
    opener = urllib.request.build_opener(_NoRedirect())
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "Meridian/1"},
    )
    try:
        with opener.open(req, timeout=FETCH_TIMEOUT) as response:
            if getattr(response, "status", 200) != 200:
                return None
            raw = response.read(MAX_CERTS_BYTES + 1)
    except (OSError, urllib.error.URLError, ValueError):
        return None
    if len(raw) > MAX_CERTS_BYTES:
        return None
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    parsed = parse_jwks(data)
    return parsed or None


def verify_rs256(signing_input: bytes, signature: bytes, key: RSAKey) -> bool:
    """Verify an RSASSA-PKCS1-v1_5 SHA-256 signature (RFC 8017 §8.2.2)."""
    if len(signature) != key.size:
        return False
    s = int.from_bytes(signature, "big")
    if s < 0 or s >= key.n:
        return False
    em = pow(s, key.e, key.n).to_bytes(key.size, "big")
    digest_info = _SHA256_DER_PREFIX + hashlib.sha256(signing_input).digest()
    ps_len = key.size - len(digest_info) - 3
    if ps_len < 8:
        return False
    expected = b"\x00\x01" + (b"\xff" * ps_len) + b"\x00" + digest_info
    return hmac.compare_digest(em, expected)


def _finite_timestamp(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    num = float(value)
    return num if math.isfinite(num) else None


def _aud_matches(aud: Any, expected: str) -> bool:
    if isinstance(aud, str):
        return hmac.compare_digest(aud, expected)
    if isinstance(aud, list):
        return any(isinstance(item, str) and hmac.compare_digest(item, expected) for item in aud)
    return False


class Gate:
    """Admit requests carrying a valid Cloudflare Access RS256 JWT for this host."""

    def __init__(
        self,
        config: Config,
        *,
        fetch: Callable[[str], Mapping[str, RSAKey] | None] = fetch_keys,
        clock: Callable[[], float] = time.monotonic,
        now: Callable[[], float] = time.time,
    ) -> None:
        self.config = config
        self._fetch = fetch
        self._clock = clock
        self._now = now
        self._lock = threading.Lock()
        self._keys: dict[str, RSAKey] = {}
        self._fetched_at = float("-inf")
        self._last_attempt = float("-inf")
        self._until = float("-inf")

    def _key_for(self, kid: str) -> RSAKey | None:
        with self._lock:
            tick = self._clock()
            stale = tick >= self._until
            missing = kid not in self._keys
            should_fetch = False
            if stale and (tick - self._last_attempt) >= RETRY_SECONDS:
                should_fetch = True
            elif missing and (tick - self._last_attempt) >= REFRESH_COOLDOWN:
                should_fetch = True

            if should_fetch:
                self._last_attempt = tick
                fresh = self._fetch(self.config.team)
                if fresh:
                    self._keys = dict(fresh)
                    self._fetched_at = tick
                    self._until = tick + CACHE_SECONDS
                else:
                    # Drop keys once they are past the stale grace window.
                    if (tick - self._fetched_at) >= STALE_GRACE_SECONDS:
                        self._keys = {}
                    self._until = tick + RETRY_SECONDS

            if (tick - self._fetched_at) >= STALE_GRACE_SECONDS:
                return None
            return self._keys.get(kid)

    def admits(
        self,
        host: str,
        token: str,
        *,
        email_header: str | None = None,
        port: int | None = None,
    ) -> bool:
        if (
            not isinstance(host, str)
            or host.lower() != self.config.host
            or port not in (None, 443)
            or not isinstance(token, str)
            or not (0 < len(token) <= MAX_TOKEN_BYTES)
            or not token.isascii()
        ):
            return False

        parts = token.split(".")
        if len(parts) != 3 or not all(parts):
            return False
        header_bytes = _b64url_decode(parts[0])
        payload_bytes = _b64url_decode(parts[1])
        sig_bytes = _b64url_decode(parts[2])
        if header_bytes is None or payload_bytes is None or sig_bytes is None:
            return False
        try:
            header = json.loads(header_bytes.decode("utf-8"))
            payload = json.loads(payload_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return False
        if not isinstance(header, dict) or not isinstance(payload, dict):
            return False
        if header.get("alg") != "RS256":
            return False
        kid = header.get("kid")
        if not isinstance(kid, str) or not kid:
            return False

        key = self._key_for(kid)
        if key is None:
            return False
        signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
        if not verify_rs256(signing_input, sig_bytes, key):
            return False

        iss = payload.get("iss")
        if not isinstance(iss, str) or not hmac.compare_digest(iss, self.config.issuer):
            return False
        if not _aud_matches(payload.get("aud"), self.config.aud):
            return False

        current = self._now()
        exp = _finite_timestamp(payload.get("exp"))
        if exp is None or current - CLOCK_SKEW >= exp:
            return False
        if "nbf" in payload and payload["nbf"] is not None:
            nbf = _finite_timestamp(payload["nbf"])
            if nbf is None or nbf > current + CLOCK_SKEW:
                return False
        if "iat" in payload and payload["iat"] is not None:
            iat = _finite_timestamp(payload["iat"])
            if iat is None or iat > current + CLOCK_SKEW:
                return False

        email = payload.get("email")
        if not isinstance(email, str) or not email.strip():
            return False
        normalized_email = email.strip().casefold()
        if normalized_email not in self.config.emails:
            return False
        if email_header is not None:
            if not isinstance(email_header, str) or email_header.strip().casefold() != normalized_email:
                return False
        return True

    def admits_request(
        self,
        host: str,
        headers: Any,
        *,
        port: int | None = None,
    ) -> bool:
        protos = headers.get_all("X-Forwarded-Proto", [])
        if protos and not all(
            isinstance(proto, str) and proto.strip().lower() == "https"
            for proto in protos
        ):
            return False
        tokens = headers.get_all("Cf-Access-Jwt-Assertion", [])
        if len(tokens) != 1:
            return False
        emails = headers.get_all("Cf-Access-Authenticated-User-Email", [])
        if len(emails) > 1:
            return False
        return self.admits(
            host,
            tokens[0],
            email_header=emails[0] if emails else None,
            port=port,
        )


def check(data_dir: Path) -> int:
    """Validate ``cloudflare.json`` and test fetching Cloudflare Access signing keys."""
    try:
        config = load_config(data_dir)
    except ConfigError as exc:
        print(f"Cloudflare Access config error: {exc}", file=sys.stderr)
        return 1
    if config is None:
        print(
            f"No {Path(data_dir) / CONFIG_NAME} found. Create it to enable Cloudflare Access.",
            file=sys.stderr,
        )
        return 1
    keys = fetch_keys(config.team)
    if not keys:
        print(
            f"Could not fetch RS256 signing keys from {config.certs_url}.",
            file=sys.stderr,
        )
        return 1
    print(f"Cloudflare Access ready for https://{config.host}/")
    print(f"Loaded {len(keys)} RS256 key(s) from {config.certs_url}")
    print(f"Allowed account(s): {', '.join(sorted(config.emails))}")
    return 0


if __name__ == "__main__":  # pragma: no cover - manual check helper.
    parser = argparse.ArgumentParser(
        description="Verify Meridian's Cloudflare Access configuration"
    )
    parser.add_argument(
        "--data",
        type=Path,
        default=Path(__file__).resolve().parent / ".private",
    )
    raise SystemExit(check(parser.parse_args().data))
