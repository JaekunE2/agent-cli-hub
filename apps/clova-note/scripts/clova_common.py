"""Shared settings and JSON persistence for the Clova Note scripts."""
import json
import os
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile

API = "https://clovanote-api.naver.com"
NOTE_DEVICE_ID = "28e8fd37-e2a7-4522-bf0a-18ece49825ab"
NOTE_SESSION_ID = "ef72ae87-c5eb-4c56-8399-024d4b1b74ebs"

if sys.platform == "win32":
    _UA_PLATFORM = "Windows NT 10.0; Win64; x64"
elif sys.platform == "darwin":
    _UA_PLATFORM = "Macintosh; Intel Mac OS X 10_15_7"
else:
    _UA_PLATFORM = "X11; Linux x86_64"

UA = (f"Mozilla/5.0 ({_UA_PLATFORM}) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36")


def init_utf8_stdio():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError, OSError):
            pass


def load_env():
    """Load .env files in precedence order, below inherited variables."""
    plugin = os.environ.get("CLAUDE_PLUGIN_ROOT", str(Path(__file__).resolve().parents[3]))
    home = os.path.expanduser(os.environ.get("CLOVANOTE_HOME", "~/.clovanote"))
    for path in (os.environ.get("CLOVANOTE_ENV"), os.path.join(home, ".env"),
                 os.path.join(plugin, "config", ".env")):
        if not path:
            continue
        try:
            with open(os.path.expanduser(path), encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    key, value = line.split("=", 1)
                    os.environ.setdefault(key.strip(), value.strip())
        except FileNotFoundError:
            continue


load_env()
CLOVANOTE_HOME = os.path.expanduser(os.environ.get("CLOVANOTE_HOME", "~/.clovanote"))
SESSION_FILE = os.path.join(CLOVANOTE_HOME, "clovanote-session.json")


def write_json_atomic(path, data):
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = None
    try:
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=target.parent,
                                prefix=f".{target.name}.", suffix=".tmp", delete=False) as f:
            tmp = Path(f.name)
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp, target)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
