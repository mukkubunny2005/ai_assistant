"""Server-side AES-256-GCM encryption for AI provider API keys with rotation support."""

import base64
import binascii
import os
from dataclasses import dataclass
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from app.core.config import get_settings
from app.core.errors import AppError


@dataclass(frozen=True)
class EncryptedSecret:
    ciphertext_b64: str
    nonce_b64: str
    key_version: int
    key_prefix: str
    key_last4: str


def _decode_32_byte_key(raw_b64: str, env_name: str) -> bytes:
    cleaned = raw_b64.strip()
    if not cleaned or cleaned.startswith("replace-with"):
        raise AppError(
            "CRYPTO_NOT_CONFIGURED",
            f"{env_name} is not configured.",
            status_code=500,
        )
    try:
        decoded = base64.b64decode(cleaned, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(
            "CRYPTO_CONFIG_INVALID",
            f"{env_name} must be valid base64.",
            status_code=500,
        ) from exc
    if len(decoded) != 32:
        raise AppError(
            "CRYPTO_CONFIG_INVALID",
            f"{env_name} must decode to exactly 32 bytes (256 bits).",
            status_code=500,
        )
    return decoded


def _load_master_key() -> bytes:
    settings = get_settings()
    return _decode_32_byte_key(
        settings.credentials_encryption_master_key,
        "CREDENTIALS_ENCRYPTION_MASTER_KEY",
    )


def _load_decryption_keyring() -> list[bytes]:
    """Return active master key followed by any configured previous rotation keys."""
    settings = get_settings()
    keys = [_load_master_key()]
    for idx, raw in enumerate(settings.credentials_encryption_previous_keys.split(","), start=1):
        if raw.strip():
            keys.append(
                _decode_32_byte_key(raw, f"CREDENTIALS_ENCRYPTION_PREVIOUS_KEYS[{idx}]")
            )
    return keys


def mask_api_key(raw_key: str) -> tuple[str, str]:
    """Return safe display prefix and last 4 chars without exposing the secret."""
    cleaned = raw_key.strip()
    if len(cleaned) <= 8:
        return cleaned[:2], cleaned[-2:]
    return cleaned[:4], cleaned[-4:]


def _build_aad(user_id: str, provider_id: str) -> bytes:
    return f"{user_id}:{provider_id}".encode("utf-8")


def encrypt_api_key(raw_key: str, user_id: str, provider_id: str) -> EncryptedSecret:
    """Encrypt an API key using AES-256-GCM bound to user_id and provider_id."""
    cleaned = raw_key.strip()
    if len(cleaned) < 8:
        raise AppError("INVALID_API_KEY_FORMAT", "API key is too short.", status_code=422)

    master_key = _load_master_key()
    nonce = os.urandom(12)
    aesgcm = AESGCM(master_key)
    ciphertext = aesgcm.encrypt(nonce, cleaned.encode("utf-8"), _build_aad(user_id, provider_id))
    prefix, last4 = mask_api_key(cleaned)

    return EncryptedSecret(
        ciphertext_b64=base64.b64encode(ciphertext).decode("ascii"),
        nonce_b64=base64.b64encode(nonce).decode("ascii"),
        key_version=1,
        key_prefix=prefix,
        key_last4=last4,
    )


def decrypt_api_key(
    ciphertext_b64: str,
    nonce_b64: str,
    user_id: str,
    provider_id: str,
) -> str:
    """Decrypt ciphertext using active key or any configured previous rotation key."""
    try:
        ciphertext = base64.b64decode(ciphertext_b64, validate=True)
        nonce = base64.b64decode(nonce_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(
            "CREDENTIAL_DECRYPT_FAILED",
            "Stored API credential payload is malformed.",
            status_code=500,
        ) from exc

    aad = _build_aad(user_id, provider_id)
    for key in _load_decryption_keyring():
        try:
            plaintext = AESGCM(key).decrypt(nonce, ciphertext, aad)
            return plaintext.decode("utf-8")
        except (InvalidTag, UnicodeDecodeError):
            continue

    raise AppError(
        "CREDENTIAL_DECRYPT_FAILED",
        "Stored API credential could not be decrypted or failed integrity verification.",
        status_code=500,
    )


def reencrypt_api_key(
    ciphertext_b64: str,
    nonce_b64: str,
    user_id: str,
    provider_id: str,
) -> EncryptedSecret:
    """Re-encrypt an existing credential under the current active master key."""
    plaintext = decrypt_api_key(ciphertext_b64, nonce_b64, user_id, provider_id)
    return encrypt_api_key(plaintext, user_id, provider_id)
