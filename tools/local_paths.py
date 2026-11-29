"""Where this machine keeps the local AI tools (Kokoro, Stable Audio Open, MOSS-Image).

The paths are personal, so they stay out of the repository: set them in tools/paths.local.json (gitignored), e.g.

    {"kokoro": "D:/Kokoro", "stable_audio": "D:/StableAudio", "moss": "D:/MOSS-Image"}

or in the environment variables KOKORO_HOME, STABLE_AUDIO_HOME and MOSS_HOME, which win over the file.
"""
from __future__ import annotations

import json
import os
from pathlib import Path

_FILE = Path(__file__).resolve().parent / "paths.local.json"
_ENV = {"kokoro": "KOKORO_HOME", "stable_audio": "STABLE_AUDIO_HOME", "moss": "MOSS_HOME"}


def tool_home(name: str) -> Path:
    """The folder a tool is installed in ("kokoro", "stable_audio" or "moss")."""
    env = _ENV[name]
    value = os.environ.get(env)
    if not value and _FILE.exists():
        value = json.loads(_FILE.read_text(encoding="utf-8")).get(name)
    if not value:
        raise SystemExit(f"Where is {name} installed? Set {env}, or add \"{name}\" to {_FILE.name} (see tools/local_paths.py).")
    return Path(value)
