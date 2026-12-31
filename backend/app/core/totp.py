"""RFC 6238 TOTP helper (pure stdlib) for Single Super Admin MFA verification."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote


def generate_totp_secret() -> str:
    """Generate a random 160-bit Base32 TOTP secret."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def build_otpauth_uri(secret: str, email: str, issuer: str = "AI Controller") -> str:
    """Construct a standard otpauth:// URI for authenticator apps."""
    label = quote(f"{issuer}:{email}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def _compute_hotp(secret: str, counter: int, digits: int = 6) -> str:
    padded = secret.strip().upper().replace(" ", "")
    padding = (-len(padded)) % 8
    key = base64.b32decode(padded + ("=" * padding), casefold=True)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % (10**digits)
    return str(code).zfill(digits)


def verify_totp_code(secret: str, code: str, *, window: int = 1, now_ts: float | None = None) -> bool:
    """Verify a 6-digit TOTP code using constant-time comparison with ±window drift."""
    cleaned = code.strip().replace(" ", "")
    if len(cleaned) != 6 or not cleaned.isdigit():
        return False
    ts = int(now_ts if now_ts is not None else time.time())
    step = ts // 30
    for delta in range(-window, window + 1):
        expected = _compute_hotp(secret, step + delta)
        if hmac.compare_digest(expected, cleaned):
            return True
    return False


def generate_backup_codes(count: int = 8) -> tuple[list[str], list[str]]:
    """Return (plaintext_codes_to_show_once, sha256_hashes_to_store)."""
    plain: list[str] = []
    hashed: list[str] = []
    for _ in range(count):
        token = f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
        plain.append(token)
        hashed.append(hashlib.sha256(token.encode("utf-8")).hexdigest())
    return plain, hashed


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
