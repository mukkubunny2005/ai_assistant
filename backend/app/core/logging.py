"""Secret-scrubbing logging setup."""

import logging
import re

SECRET_PATTERNS = [
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE),
    re.compile(r"(sk-[A-Za-z0-9_\-]{8,})", re.IGNORECASE),
    re.compile(r"(AIza[A-Za-z0-9_\-]{12,})", re.IGNORECASE),
    re.compile(r"(gsk_[A-Za-z0-9_\-]{12,})", re.IGNORECASE),
    re.compile(r"(api[_-]?key['\"]?\s*[:=]\s*['\"]?)([^'\",\s]+)", re.IGNORECASE),
    re.compile(r"(postgres(?:ql)?(?:\+psycopg)?://[^:]+:)([^@]+)(@)", re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    """Scrub API keys, bearer tokens, and database passwords from strings."""
    sanitized = text
    sanitized = SECRET_PATTERNS[0].sub(r"\1[REDACTED]", sanitized)
    sanitized = SECRET_PATTERNS[1].sub("[REDACTED_KEY]", sanitized)
    sanitized = SECRET_PATTERNS[2].sub("[REDACTED_KEY]", sanitized)
    sanitized = SECRET_PATTERNS[3].sub("[REDACTED_KEY]", sanitized)
    sanitized = SECRET_PATTERNS[4].sub(r"\1[REDACTED]", sanitized)
    sanitized = SECRET_PATTERNS[5].sub(r"\1[REDACTED]\3", sanitized)
    return sanitized


class SecretRedactingFilter(logging.Filter):
    """Logging filter that redacts sensitive patterns from log records."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_secrets(record.msg)
        if record.args:
            record.args = tuple(
                redact_secrets(str(a)) if isinstance(a, str) else a for a in record.args
            )
        return True


def configure_logging(level: str = "INFO") -> None:
    """Configure root logger with secret scrubbing."""
    root = logging.getLogger()
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    if not root.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
        )
        handler.setFormatter(formatter)
        root.addHandler(handler)
    for handler in root.handlers:
        handler.addFilter(SecretRedactingFilter())
