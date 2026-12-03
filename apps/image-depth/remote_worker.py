"""Reuse a compatible Linux runtime or prepare one in this app's cache."""
import fcntl
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
from urllib.request import urlopen

ROOT = Path.home() / ".cache" / "ccd-image-depth"
PIP_WHEEL = "pip-25.3-py3-none-any.whl"
PIP_URL = "https://files.pythonhosted.org/packages/44/3c/d717024885424591d5376220b5e836c2d5293ce2011523c9de23ff7bf068/" + PIP_WHEEL
PIP_SHA256 = "9655943313a94722b7774661c21049070f6bbb0a1516bf02f7c8d5d9201514cd"
PROBE = (
    "import numpy, PIL, onnxruntime as o; "
    "assert hasattr(o, 'preload_dlls') and 'CUDAExecutionProvider' in o.get_available_providers()"
)


def usable(executable):
    return executable.is_file() and subprocess.run(
        [str(executable), "-c", PROBE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30
    ).returncode == 0


def wheel():
    target = ROOT / PIP_WHEEL
    if target.is_file() and hashlib.sha256(target.read_bytes()).hexdigest() == PIP_SHA256:
        return target
    with urlopen(PIP_URL, timeout=30) as response:
        data = response.read(4 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != PIP_SHA256:
        raise RuntimeError("pip wheel checksum mismatch")
    target.write_bytes(data)
    return target


def runtime():
    current = Path(sys.executable)
    if sys.version_info >= (3, 11) and usable(current):
        return current
    env = ROOT / "runtime-ort126"
    executable = env / "bin" / "python"
    with (ROOT / "setup.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if usable(executable):
            return executable
        print("stage runtime", flush=True)
        candidates = [shutil.which(f"python3.{minor}") for minor in (12, 11, 13, 14)]
        base = str(current) if (3, 11) <= sys.version_info < (3, 15) else next(filter(None, candidates), None)
        if not base:
            raise RuntimeError("Remote worker requires Python 3.11–3.14.")
        # Linux hosts may have venv without the distro's ensurepip package.
        subprocess.run([base, "-m", "venv", "--without-pip", str(env)], check=True, timeout=120)
        subprocess.run([
            str(executable), "-m", "pip", "install", "--disable-pip-version-check",
            "--only-binary=:all:", "--timeout", "30", "--retries", "2",
            "onnxruntime-gpu[cuda,cudnn]==1.26.0", "numpy==2.4.6", "pillow==12.2.0",
        ], check=True, timeout=420, env={**os.environ, "PYTHONPATH": str(wheel())})
        if not usable(executable):
            raise RuntimeError("CUDA runtime is unavailable on this server.")
    return executable


if __name__ == "__main__":
    if not os.environ.get("CCD_GPU_TICKET"):
        raise RuntimeError("A Hub GPU lease is required.")
    os.umask(0o077)
    work = Path.cwd()
    work.chmod(0o700)
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.environ["IMAGE_DEPTH_DATA"] = str(ROOT)
    try:
        executable = runtime()
        # Ensure cuDNN sublibraries (needed by FP16 Depth Pro 2) are discoverable on Linux.
        env = {**os.environ}
        site = Path(subprocess.check_output([str(executable), "-c", "import sysconfig; print(sysconfig.get_path('platlib'))"], text=True).strip())
        lib_dirs = [str(p) for p in (site / "nvidia").glob("*/lib") if p.is_dir()]
        if lib_dirs:
            env["LD_LIBRARY_PATH"] = os.pathsep.join([*lib_dirs, env.get("LD_LIBRARY_PATH", "")])
        proc = subprocess.run(
            [str(executable), "-c", "from pathlib import Path; from worker import infer; infer(Path('.'), 'gpu', Path('result'))"],
            timeout=240, env=env,
        )
        if proc.returncode != 0:
            sys.exit(proc.returncode)
    finally:
        (work / "upload").unlink(missing_ok=True)
