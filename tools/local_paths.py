"""Where this machine keeps the local media tools (Kokoro, Stable Audio Open, MOSS-Image, ComfyUI, Blender).

The paths are personal, so they stay out of the repository: set them in tools/paths.local.json (gitignored), e.g.

    {"kokoro": "D:/Kokoro", "stable_audio": "D:/StableAudio", "moss": "D:/MOSS-Image",
     "comfyui": "D:/ComfyUI", "blender": "D:/Blender"}

or in the environment variables KOKORO_HOME, STABLE_AUDIO_HOME, MOSS_HOME, COMFYUI_HOME and BLENDER_HOME, which win
over the file. tools/art/planets.py uses Blender; no script drives ComfyUI yet (its workflows are run by hand).
"""
from __future__ import annotations

import json
import os
from pathlib import Path

_FILE = Path(__file__).resolve().parent / "paths.local.json"
_ENV = {
    "kokoro": "KOKORO_HOME",
    "stable_audio": "STABLE_AUDIO_HOME",
    "moss": "MOSS_HOME",
    "comfyui": "COMFYUI_HOME",
    "blender": "BLENDER_HOME",
}


def tool_home(name: str) -> Path:
    """The folder a tool is installed in (a key of _ENV, such as "moss")."""
    env = _ENV[name]
    value = os.environ.get(env)
    if not value and _FILE.exists():
        value = json.loads(_FILE.read_text(encoding="utf-8")).get(name)
    if not value:
        raise SystemExit(f"Where is {name} installed? Set {env}, or add \"{name}\" to {_FILE.name} (see tools/local_paths.py).")
    return Path(value)
