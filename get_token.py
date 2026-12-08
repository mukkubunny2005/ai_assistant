"""Interactive Device Code CLI to obtain Microsoft Graph tokens for Personal OneDrive.

Run once during setup:
    python get_token.py

Then copy the printed `MS_REFRESH_TOKEN` (and/or `MS_GRAPH_ACCESS_TOKEN`) into `.env`.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import msal
from dotenv import load_dotenv

load_dotenv(dotenv_path=Path(__file__).resolve().parent / ".env")

SCOPES = ["https://graph.microsoft.com/Files.ReadWrite", "https://graph.microsoft.com/User.Read"]


def main() -> int:
    client_id = os.getenv("AZURE_CLIENT_ID", "").strip()
    tenant_id = os.getenv("TENANT_ID", "common").strip() or "common"

    if not client_id or client_id.startswith("your-"):
        print(
            "Error: Set AZURE_CLIENT_ID in `.env` before running get_token.py.",
            file=sys.stderr,
        )
        return 1

    app = msal.PublicClientApplication(
        client_id=client_id,
        authority=f"https://login.microsoftonline.com/{tenant_id}",
    )

    flow = app.initiate_device_flow(scopes=SCOPES)
    if "user_code" not in flow:
        print(f"Failed to initiate device flow: {flow}", file=sys.stderr)
        return 1

    print("\n=== Microsoft Account Sign-In ===")
    print(flow["message"])
    print("Waiting for browser confirmation...\n")

    result = app.acquire_token_by_device_flow(flow)
    if "access_token" not in result:
        print(
            f"Authentication failed [{result.get('error')}]: {result.get('error_description')}",
            file=sys.stderr,
        )
        return 1

    print("Authentication successful! Add these to your `.env` file:\n")
    if result.get("refresh_token"):
        print(f"MS_REFRESH_TOKEN={result['refresh_token']}")
    print(f"MS_GRAPH_ACCESS_TOKEN={result['access_token']}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
