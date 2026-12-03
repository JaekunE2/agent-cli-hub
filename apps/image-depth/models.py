import hashlib
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

ROOT = Path(os.environ.get("IMAGE_DEPTH_DATA") or
            Path(os.environ.get("LOCALAPPDATA", Path.home())) / "ccd-image-depth")

DEPTH = "onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d"
DEPTH_PRO_2 = "christianengel/DepthPro2-focal-ONNX/resolve/6c30780e77abef86e29235b5b0841a77eea8c4f9"
SAM = "Xenova/slimsam-77-uniform/resolve/5850ab45f587c112167512ffef949107115e26a0"
DEPTH_MODELS = {
    "depth-anything-v2": ("depth", DEPTH, "model", "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c"),
    "depth-pro-2-small": ("depthpro2s", DEPTH_PRO_2, "auto_s_fp16", "01e9053b799740359db2b5855af77461d21316e45048e2fef76dc1e4a4997c0d"),
    "depth-pro-2": ("depthpro2", DEPTH_PRO_2, "auto_b_fp16", "84f108e6c33ab931239887f21f6008e705206195efbdcf5ef8c99736162223b8"),
}
SAM_MODELS = {
    "encoder": (SAM, "vision_encoder", "9f8433273a6750b587779baa0cf5508111001bf7e7acfcf585d370139fd366d0"),
    "decoder": (SAM, "prompt_encoder_mask_decoder", "f4514391764fbd56e08e119060d874ecd7d52994bfb1968af159e12d4943b5bb"),
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def prepare(depth_model="depth-anything-v2"):
    if depth_model not in DEPTH_MODELS:
        raise ValueError(f"Unsupported depth model: {depth_model}")
    d_key, d_repo, d_file, d_checksum = DEPTH_MODELS[depth_model]
    selected = {d_key: (d_repo, d_file, d_checksum), **SAM_MODELS}
    directory = ROOT / "models"
    directory.mkdir(parents=True, exist_ok=True)
    for key, (repo, file, checksum) in selected.items():
        target = directory / f"{key}-{checksum[:12]}.onnx"
        if not target.is_file() or digest(target) != checksum:
            print(f"download {key}", flush=True)
            with NamedTemporaryFile(dir=directory, delete=False) as buffer:
                temp = Path(buffer.name)
            try:
                url = f"https://huggingface.co/{repo}/onnx/{file}.onnx?download=true"
                last_err = None
                for attempt in range(2):
                    try:
                        with urlopen(url, timeout=120) as source:
                            expected = int(source.headers.get("content-length") or 0)
                            received = 0
                            with temp.open("wb") as out:
                                while chunk := source.read(1024 * 1024):
                                    out.write(chunk)
                                    received += len(chunk)
                        if expected and received != expected:
                            raise ValueError(f"Incomplete download: {key} ({received}/{expected} bytes)")
                        actual = digest(temp)
                        if actual != checksum:
                            raise ValueError(f"Model checksum mismatch: {key} ({received} bytes, got {actual[:12]})")
                        last_err = None
                        break
                    except Exception as exc:
                        last_err = exc
                        temp.unlink(missing_ok=True)
                if last_err is not None:
                    raise last_err
                temp.replace(target)
            finally:
                temp.unlink(missing_ok=True)
        yield str(target)


if __name__ == "__main__":
    list(prepare())
