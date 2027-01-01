#!/usr/bin/env python3
"""Retired historical live probe; intentionally reads no config and sends no requests."""
import sys


def main() -> int:
    print(
        "The historical delcc-e2e.py live probe is retired: its requests and "
        "verdict handling do not represent the current application. No "
        "configuration was read and no request was sent. See tools/README-e2e.md "
        "and docs/BUILDING.md for the supported offline checks.",
        file=sys.stderr,
    )
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
