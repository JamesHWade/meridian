from __future__ import annotations

import base64
import hashlib
import json
import os
import threading
from pathlib import Path

import pytest

import cloudflare
import tailnet
from server import MeridianRequestHandler, MeridianServer, main
from test_server import request
from test_tailnet import HOST as TS_HOST, OWNER as TS_OWNER, served as ts_served, status as ts_status

CF_HOST = "meridian.example.com"
CF_ORIGIN = f"https://{CF_HOST}"
CF_TEAM = "acme-team"
CF_ISS = f"https://{CF_TEAM}.cloudflareaccess.com"
CF_AUD = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2"
CF_EMAIL = "owner@example.com"
NOW = 1_750_000_000.0


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _int_b64url(value: int) -> str:
    length = max(1, (value.bit_length() + 7) // 8)
    return _b64url(value.to_bytes(length, "big"))


def _test_rsa_key(p: int, q: int, e: int = 65537) -> tuple[cloudflare.RSAKey, int, dict]:
    """Build a deterministic 2048-bit RSA test keypair without external tools."""
    n = p * q
    phi = (p - 1) * (q - 1)
    d = pow(e, -1, phi)
    size = (n.bit_length() + 7) // 8
    pub = cloudflare.RSAKey(n=n, e=e, size=size)
    jwk = {
        "kty": "RSA",
        "use": "sig",
        "alg": "RS256",
        "n": _int_b64url(n),
        "e": _int_b64url(e),
    }
    return pub, d, jwk


# Deterministic 1024-bit test-only primes (3*2^1022 + offset) yielding 2048-bit moduli.
_PRIME_BASE = 3 << 1022
KEY1, D1, JWK1 = _test_rsa_key(_PRIME_BASE + 1037, _PRIME_BASE + 10421)
KEY2, D2, JWK2 = _test_rsa_key(_PRIME_BASE + 50197, _PRIME_BASE + 90139)
assert KEY1.n.bit_length() == 2048 and KEY2.n.bit_length() == 2048


def sign_jwt(
    payload: dict,
    *,
    kid: str = "kid-1",
    key: cloudflare.RSAKey = KEY1,
    d: int = D1,
    header_extra: dict | None = None,
) -> str:
    header = {"alg": "RS256", "kid": kid, "typ": "JWT", **(header_extra or {})}
    h = _b64url(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p = _b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h}.{p}".encode("ascii")
    digest_info = (
        cloudflare._SHA256_DER_PREFIX + hashlib.sha256(signing_input).digest()
    )
    ps_len = key.size - len(digest_info) - 3
    em = b"\x00\x01" + (b"\xff" * ps_len) + b"\x00" + digest_info
    sig_int = pow(int.from_bytes(em, "big"), d, key.n)
    s = _b64url(sig_int.to_bytes(key.size, "big"))
    return f"{h}.{p}.{s}"


def claims(**changes) -> dict:
    base = {
        "aud": [CF_AUD],
        "email": CF_EMAIL,
        "exp": int(NOW + 3600),
        "iat": int(NOW - 60),
        "nbf": int(NOW - 60),
        "iss": CF_ISS,
        "type": "app",
    }
    return {**base, **changes}


def cf_headers(
    *,
    host: str = CF_HOST,
    token: str | None = None,
    email: str | None = CF_EMAIL,
    proto: str | None = "https",
    **extra,
) -> dict[str, str]:
    headers: dict[str, str] = {
        "Host": host,
        "CF-Connecting-IP": "198.51.100.7",
        "CF-Ray": "abc123-ORD",
        "X-Forwarded-For": "198.51.100.7",
    }
    if proto is not None:
        headers["X-Forwarded-Proto"] = proto
    if token is not None:
        headers["Cf-Access-Jwt-Assertion"] = token
    if email is not None:
        headers["Cf-Access-Authenticated-User-Email"] = email
    headers.update(extra)
    return headers


def cf_config(**overrides) -> cloudflare.Config:
    defaults = {
        "host": CF_HOST,
        "team": CF_TEAM,
        "aud": CF_AUD,
        "emails": [CF_EMAIL],
    }
    return cloudflare.build_config(**{**defaults, **overrides})


@pytest.fixture
def start(tmp_path: Path):
    running = []

    def run(*, gate=None, gates=()):
        static = tmp_path / f"public-{len(running)}"
        static.mkdir()
        (static / "index.html").write_text("hello", encoding="utf-8")
        server = MeridianServer(
            ("127.0.0.1", 0),
            MeridianRequestHandler,
            root=tmp_path / "Projects",
            data=tmp_path / f".private-{len(running)}",
            static_root=static,
            scanner=lambda root: {"projects": [], "tasks": []},
            fetcher=lambda projects: {},
            gate=gate,
            gates=gates,
        )
        thread = threading.Thread(
            target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True
        )
        thread.start()
        running.append((server, thread))
        return server

    yield run
    for server, thread in running:
        server.shutdown()
        thread.join(timeout=2)
        server.server_close()


@pytest.fixture
def cf_server(start):
    gate = cloudflare.Gate(
        cf_config(),
        fetch=lambda team: {"kid-1": KEY1} if team == CF_TEAM else None,
        now=lambda: NOW,
    )
    return start(gates=[gate])


def save(server, **headers):
    return request(
        server, "POST", "/api/save", {"version": 0, "game": {"a": 1}}, **headers
    )[0]


def test_valid_cloudflare_access_jwt_admits_reads_and_same_origin_writes(cf_server):
    token = sign_jwt(claims())
    assert request(cf_server, "GET", "/", **cf_headers(token=token))[:2] == (
        200,
        "hello",
    )
    assert request(cf_server, "GET", "/api/save", **cf_headers(token=token))[0] == 200
    assert (
        save(cf_server, **cf_headers(token=token, Origin=CF_ORIGIN)) == 200
    )
    # Explicit default HTTPS port 443 and uppercase email match cleanly.
    upper = sign_jwt(claims(email=CF_EMAIL.upper()))
    assert (
        request(
            cf_server,
            "GET",
            "/api/save",
            **cf_headers(host=f"{CF_HOST}:443", token=upper, email=None),
        )[0]
        == 200
    )
    # Single-string aud claim is also valid per RFC 7519.
    single_aud = sign_jwt(claims(aud=CF_AUD))
    assert (
        request(cf_server, "GET", "/api/save", **cf_headers(token=single_aud))[0] == 200
    )


def test_forged_expired_and_mismatched_tokens_are_refused(cf_server):
    good = sign_jwt(claims())
    h, p, s = good.split(".")
    tampered_payload = _b64url(
        json.dumps(claims(email="attacker@example.com")).encode("utf-8")
    )
    bad_sig = s[:-2] + ("AA" if not s.endswith("AA") else "BB")
    alg_none = f"{_b64url(json.dumps({'alg': 'none', 'kid': 'kid-1'}).encode())}.{p}.{s}"
    alg_hs256 = f"{_b64url(json.dumps({'alg': 'HS256', 'kid': 'kid-1'}).encode())}.{p}.{s}"

    bad_cases = [
        cf_headers(token=None),  # No Cloudflare Access policy in front of tunnel.
        cf_headers(token=""),
        cf_headers(token="not.a.jwt"),
        cf_headers(token=f"{h}.{tampered_payload}.{s}"),
        cf_headers(token=f"{h}.{p}.{bad_sig}"),
        cf_headers(token=alg_none),
        cf_headers(token=alg_hs256),
        cf_headers(token=sign_jwt(claims(), kid="kid-2", key=KEY2, d=D2)),
        cf_headers(token=sign_jwt(claims(), kid="kid-1", key=KEY2, d=D2)),
        cf_headers(token=sign_jwt(claims(iss="https://other.cloudflareaccess.com"))),
        cf_headers(token=sign_jwt(claims(aud=["wrong-aud"]))),
        cf_headers(token=sign_jwt(claims(exp=int(NOW - cloudflare.CLOCK_SKEW - 5)))),
        cf_headers(token=sign_jwt(claims(exp=True))),
        cf_headers(token=sign_jwt({k: v for k, v in claims().items() if k != "exp"})),
        cf_headers(token=sign_jwt(claims(nbf=int(NOW + cloudflare.CLOCK_SKEW + 5)))),
        cf_headers(token=sign_jwt(claims(iat=int(NOW + cloudflare.CLOCK_SKEW + 5)))),
        cf_headers(token=sign_jwt(claims(email="intruder@example.com")), email="intruder@example.com"),
        cf_headers(token=sign_jwt(claims(email="")), email=""),
        cf_headers(token=good, email="other@example.com"),
        cf_headers(host="other.example.com", token=good),
        cf_headers(host=f"{CF_HOST}:7842", token=good),
        cf_headers(host="127.0.0.1", token=good),
        cf_headers(token=good, proto="http"),
        {"Host": "127.0.0.1", "CF-Connecting-IP": "198.51.100.7"},
        {"Host": "127.0.0.1", "CF-Ray": "abc123-ORD"},
    ]
    for headers in bad_cases:
        assert request(cf_server, "GET", "/", **headers)[0] == 403, headers
        assert request(cf_server, "GET", "/api/save", **headers)[0] == 403, headers
        assert request(cf_server, "HEAD", "/api/save", **headers)[0] == 403, headers
        assert save(cf_server, **{**headers, "Origin": CF_ORIGIN}) == 403, headers
    assert not (cf_server.state.data / "save.json").exists()


@pytest.mark.parametrize(
    "origin",
    [
        None,
        "https://evil.example",
        f"http://{CF_HOST}",
        f"https://{CF_HOST}:7842",
        "null",
    ],
)
def test_cloudflare_writes_require_matching_https_origin(cf_server, origin):
    token = sign_jwt(claims())
    extra = {"Origin": origin} if origin is not None else {}
    assert save(cf_server, **cf_headers(token=token, **extra)) == 403
    assert not (cf_server.state.data / "save.json").exists()


def test_cloudflare_is_refused_unless_enabled(start):
    server = start()
    token = sign_jwt(claims())
    assert request(server, "GET", "/", **cf_headers(token=token))[0] == 403
    assert request(server, "GET", "/api/save")[0] == 200


def test_usage_stays_behind_access_and_https_origin(cf_server):
    accepted = []

    class Recorder:
        def record(self, body):
            accepted.append(body)
            return True

    cf_server.usage = Recorder()
    body = {"events": [{"event": "open", "at": "2027-01-01T12:00:00.000Z"}]}
    post = (cf_server, "POST", "/api/usage", body)
    token = sign_jwt(claims())
    assert request(*post, **cf_headers(token=None, Origin=CF_ORIGIN))[0] == 403
    assert request(*post, **cf_headers(token=token, Origin="https://other.example"))[0] == 403
    assert accepted == []
    assert request(*post, **cf_headers(token=token, Origin=CF_ORIGIN))[0] == 204
    assert accepted == [body]


def test_cloudflare_and_tailscale_gates_coexist_cleanly(start):
    ts_gate = tailnet.Gate(lambda: tailnet.identity(ts_status()))
    cf_gate = cloudflare.Gate(
        cf_config(),
        fetch=lambda team: {"kid-1": KEY1},
        now=lambda: NOW,
    )
    server = start(gates=[ts_gate, cf_gate])
    token = sign_jwt(claims())

    assert request(server, "GET", "/", **cf_headers(token=token))[0] == 200
    assert save(server, **cf_headers(token=token, Origin=CF_ORIGIN)) == 200
    assert request(server, "GET", "/", **ts_served())[0] == 200
    assert (
        save(
            server,
            **ts_served(Origin=f"https://{TS_HOST}:7842"),
        )
        == 409  # Version 0 conflicts with the Cloudflare save -> proves admission worked.
    )
    assert request(server, "GET", "/api/save")[0] == 200

    # Cross-gate or missing credentials remain blocked.
    assert request(server, "GET", "/", **ts_served(host=CF_HOST, login=TS_OWNER))[0] == 403
    assert request(server, "GET", "/", **cf_headers(host=TS_HOST, token=token))[0] == 403


def test_proxied_cloudflare_requests_keep_local_only_guards(cf_server, tmp_path):
    token = sign_jwt(claims())
    vault = tmp_path / "Vault"
    vault.mkdir()
    status, body, _ = request(
        cf_server,
        "POST",
        "/api/connections",
        {"source": "vault", "action": "add", "path": str(vault)},
        **cf_headers(
            token=token,
            Origin=CF_ORIGIN,
            **{"X-Meridian-Connections": "1"},
        ),
    )
    assert status == 400
    assert "computer running Meridian" in body["error"]

    status, body, _ = request(
        cf_server,
        "POST",
        "/api/sessions",
        {"backend": "desktop", "action": "claim", "project": "alpha", "task": "1", "version": 0},
        **cf_headers(
            token=token,
            Origin=CF_ORIGIN,
            **{"X-Meridian-Sessions": "1"},
        ),
    )
    assert status == 400
    assert "local connection" in body["error"]


def test_duplicate_cloudflare_headers_are_refused():
    gate = cloudflare.Gate(
        cf_config(),
        fetch=lambda team: {"kid-1": KEY1},
        now=lambda: NOW,
    )
    token = sign_jwt(claims())

    class MultiHeaders:
        def __init__(self, items: dict[str, list[str]]) -> None:
            self._items = {k.lower(): v for k, v in items.items()}

        def get_all(self, name: str, default=None):
            return self._items.get(name.lower(), [] if default is None else default)

    assert gate.admits_request(
        CF_HOST,
        MultiHeaders({"Cf-Access-Jwt-Assertion": [token]}),
    )
    assert not gate.admits_request(
        CF_HOST,
        MultiHeaders({"Cf-Access-Jwt-Assertion": [token, token]}),
    )
    assert not gate.admits_request(
        CF_HOST,
        MultiHeaders(
            {
                "Cf-Access-Jwt-Assertion": [token],
                "Cf-Access-Authenticated-User-Email": [CF_EMAIL, CF_EMAIL],
            }
        ),
    )


def test_jwks_caching_key_rotation_cooldown_and_stale_grace():
    tick = [0.0]
    remote_keys: list[dict[str, cloudflare.RSAKey] | None] = [{"kid-1": KEY1}]
    fetches: list[float] = []

    def fetch(team: str):
        assert team == CF_TEAM
        fetches.append(tick[0])
        return remote_keys[0]

    gate = cloudflare.Gate(
        cf_config(),
        fetch=fetch,
        clock=lambda: tick[0],
        now=lambda: NOW,
    )
    tok1 = sign_jwt(claims(), kid="kid-1", key=KEY1, d=D1)
    tok2 = sign_jwt(claims(), kid="kid-2", key=KEY2, d=D2)

    # First admission fetches once and caches subsequent checks.
    assert all(gate.admits(CF_HOST, tok1) for _ in range(5))
    assert fetches == [0.0]

    # Unknown kid within cooldown does not hammer Cloudflare.
    tick[0] = 10.0
    remote_keys[0] = {"kid-1": KEY1, "kid-2": KEY2}
    assert not gate.admits(CF_HOST, tok2)
    assert fetches == [0.0]

    # Once cooldown passes, unknown kid triggers a single refresh and admits key rotation.
    tick[0] = cloudflare.REFRESH_COOLDOWN + 1
    assert gate.admits(CF_HOST, tok2)
    assert len(fetches) == 2

    # Transient outage after cache TTL keeps known keys within stale grace window.
    remote_keys[0] = None
    tick[0] += cloudflare.CACHE_SECONDS + 1
    assert gate.admits(CF_HOST, tok2)
    assert len(fetches) == 3

    # Past stale grace window, failures fail closed.
    tick[0] += cloudflare.STALE_GRACE_SECONDS + 1
    assert not gate.admits(CF_HOST, tok2)


def test_parse_jwks_accepts_valid_rsa_and_rejects_weak_or_other_keys():
    small_n = (1 << 1023) + 1
    payload = {
        "keys": [
            {"kid": "ok-1", **JWK1},
            {"kid": "weak", "kty": "RSA", "use": "sig", "alg": "RS256", "n": _int_b64url(small_n), "e": "AQAB"},
            {"kid": "ec", "kty": "EC", "use": "sig", "alg": "ES256"},
            {"kid": "enc", **{**JWK2, "use": "enc"}},
            {"kid": "wrong-alg", **{**JWK2, "alg": "RS512"}},
            {"kid": "even-n", "kty": "RSA", "n": _int_b64url(KEY1.n - 1), "e": "AQAB"},
        ]
    }
    parsed = cloudflare.parse_jwks(payload)
    assert list(parsed) == ["ok-1"]
    assert parsed["ok-1"] == KEY1


def test_config_normalization_and_loading(tmp_path: Path):
    cfg = cloudflare.build_config(
        host="MERIDIAN.EXAMPLE.COM.",
        team="https://Acme-Team.cloudflareaccess.com/",
        aud=CF_AUD,
        emails="Owner@Example.com, second@example.com",
    )
    assert cfg.host == "meridian.example.com"
    assert cfg.team == "acme-team"
    assert cfg.issuer == "https://acme-team.cloudflareaccess.com"
    assert cfg.emails == frozenset({"owner@example.com", "second@example.com"})

    for bad in (
        {"host": "https://meridian.example.com"},
        {"host": "localhost"},
        {"host": "mac.tail1234.ts.net"},
        {"team": "http://acme.cloudflareaccess.com"},
        {"team": "bad team"},
        {"aud": "   "},
        {"emails": []},
        {"emails": ["not-an-email"]},
    ):
        with pytest.raises(cloudflare.ConfigError):
            cf_config(**bad)

    # Absent cloudflare.json with no overrides returns None.
    assert cloudflare.load_config(tmp_path) is None

    # Valid cloudflare.json loads cleanly and CLI overrides win.
    (tmp_path / cloudflare.CONFIG_NAME).write_text(
        json.dumps(
            {
                "host": CF_HOST,
                "team": f"{CF_TEAM}.cloudflareaccess.com",
                "aud": CF_AUD,
                "email": CF_EMAIL,
            }
        ),
        encoding="utf-8",
    )
    loaded = cloudflare.load_config(tmp_path)
    assert loaded == cf_config()
    overridden = cloudflare.load_config(tmp_path, host="game.example.com")
    assert overridden is not None and overridden.host == "game.example.com"

    # Symlinks are rejected.
    target = tmp_path / "real.json"
    target.write_text("{}", encoding="utf-8")
    link_dir = tmp_path / "linked"
    link_dir.mkdir()
    try:
        (link_dir / cloudflare.CONFIG_NAME).symlink_to(target)
    except OSError:
        pass
    else:
        with pytest.raises(cloudflare.ConfigError):
            cloudflare.load_config(link_dir)


def test_cli_flags_validate_and_broken_config_file_fails_closed(tmp_path: Path, capsys):
    # Incomplete explicit CLI flags fail fast.
    with pytest.raises(SystemExit) as exc:
        main(["--port", "0", "--data", str(tmp_path), "--cloudflare-host", CF_HOST])
    assert exc.value.code == 2

    # Broken cloudflare.json with --cloudflare warns and still fails closed when checked.
    (tmp_path / cloudflare.CONFIG_NAME).write_text("{bad json", encoding="utf-8")
    assert cloudflare.check(tmp_path) == 1
    assert "config error" in capsys.readouterr().err.lower()


def test_check_helper_reports_loaded_keys_and_errors(tmp_path: Path, monkeypatch, capsys):
    assert cloudflare.check(tmp_path) == 1
    capsys.readouterr()

    (tmp_path / cloudflare.CONFIG_NAME).write_text(
        json.dumps({"host": CF_HOST, "team": CF_TEAM, "aud": CF_AUD, "emails": [CF_EMAIL]}),
        encoding="utf-8",
    )
    monkeypatch.setattr(cloudflare, "fetch_keys", lambda team: {"kid-1": KEY1})
    assert cloudflare.check(tmp_path) == 0
    out = capsys.readouterr().out
    assert f"https://{CF_HOST}/" in out
    assert CF_EMAIL in out

    monkeypatch.setattr(cloudflare, "fetch_keys", lambda team: None)
    assert cloudflare.check(tmp_path) == 1
    assert "Could not fetch" in capsys.readouterr().err
