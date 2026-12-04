import io
import json
import os
from pathlib import Path
import sys
import sysconfig
from zipfile import ZIP_STORED, ZipFile

import numpy as np
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = 16_000_000
LAYERS = ("foreground", "middle", "background")


def export(job, assignments):
    with Image.open(job / "source.png") as source, Image.open(job / "map.png") as labels:
        im = np.array(source)
        data = np.asarray(labels.resize(source.size, Image.Resampling.NEAREST))
        layer_map = data[:, :, 0].copy()
        for key, layer in assignments.items():
            layer_map[data[:, :, 1] == int(key)] = layer
        alpha = im[:, :, 3].copy()
        with ZipFile(job / "layers.zip", "w", ZIP_STORED) as archive:
            for index, name in enumerate(LAYERS, start=1):
                im[:, :, 3] = np.where(layer_map == index, alpha, 0)
                im[im[:, :, 3] == 0, :3] = 0
                # Restore source colors for the next layer.
                data_png = io.BytesIO()
                Image.fromarray(im).save(data_png, "PNG")
                archive.writestr(f"{index:02d}-{name}.png", data_png.getvalue())
                im[:, :, :3] = np.asarray(source)[:, :, :3]


def read_image(job):
    with Image.open(job / "upload", formats=["PNG", "JPEG", "WEBP"]) as original:
        if original.width * original.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError("이미지는 최대 1,600만 픽셀까지 지원합니다.")
        if getattr(original, "n_frames", 1) != 1:
            raise ValueError("정지 이미지 한 장을 선택하세요.")
        return ImageOps.exif_transpose(original).convert("RGBA")


def save_source(job, image):
    image.save(job / "source.png", compress_level=1)
    preview = image.copy()
    preview.thumbnail((2200, 2200), Image.Resampling.LANCZOS)
    preview.save(job / "preview.png", compress_level=1)


def infer(job, mode, output=None):
    import onnxruntime as ort
    from inference import layer_map
    from models import prepare

    image = read_image(job)
    model_file = job / "model.txt"
    depth_model = model_file.read_text(encoding="utf-8").strip() if model_file.is_file() else "depth-anything-v2"
    if depth_model.startswith("depth-pro-2") and mode != "gpu":
        raise RuntimeError("Apple Depth Pro 2는 GPU에서만 실행할 수 있습니다.")
    provider = "CUDAExecutionProvider" if mode == "gpu" else "CPUExecutionProvider"
    if mode == "gpu":
        if not os.environ.get("CCD_GPU_TICKET"):
            raise RuntimeError("GPU 모드는 Hub 대기열을 통해서만 실행됩니다.")
        if os.name == "nt":
            # cuDNN loads its engine DLLs on the first inference call.
            folders = list((Path(sysconfig.get_path("platlib")) / "nvidia").glob("*/bin"))
            dll_handles = [os.add_dll_directory(str(folder)) for folder in folders if folder.is_dir()]
            os.environ["PATH"] = os.pathsep.join([*(str(folder) for folder in folders), os.environ.get("PATH", "")])
        ort.preload_dlls(directory="")
    if provider not in ort.get_available_providers():
        raise RuntimeError(f"{provider} 런타임을 사용할 수 없습니다.")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.log_severity_level = 3
    print("stage models", flush=True)
    import time
    t_load0 = time.perf_counter()
    sessions = []
    ep = [("CUDAExecutionProvider", {"cudnn_conv_algo_search": "HEURISTIC"})] if mode == "gpu" else [provider]
    for model in prepare(depth_model):
        session = ort.InferenceSession(model, options, providers=ep)
        if session.get_providers()[0] != provider:
            raise RuntimeError(f"{provider} 초기화에 실패했습니다.")
        session.disable_fallback()
        sessions.append(session)
    model_load_ms = round((time.perf_counter() - t_load0) * 1000)
    print(f"stage {mode}", flush=True)
    if output is None:
        save_source(job, image)
        output = job
    output.mkdir(exist_ok=True)
    img_map, depth_f32, img_edge, infer_timings = layer_map(image, sessions, depth_model, return_details=True)
    t_save0 = time.perf_counter()
    img_map.save(output / "map.png")
    img_edge.save(output / "edge.png")
    np.save(output / "depth.npy", depth_f32)
    save_ms = round((time.perf_counter() - t_save0) * 1000)
    infer_timings["modelLoadMs"] = model_load_ms
    infer_timings["saveMs"] = save_ms
    (output / "done.json").write_text(json.dumps({
        "mode": mode, "depthModel": depth_model, "size": image.size, "inferTimings": infer_timings,
    }), encoding="utf-8")


def run_inspection(job):
    import time
    from inference import inspection_edge_map

    print("stage cpu", flush=True)
    image = read_image(job)
    save_source(job, image)
    img_map, img_edge, img_alpha, infer_timings = inspection_edge_map(image)
    t_save0 = time.perf_counter()
    img_map.save(job / "map.png")
    img_edge.save(job / "edge.png")
    img_alpha.save(job / "alpha.png")
    infer_timings["saveMs"] = round((time.perf_counter() - t_save0) * 1000)
    (job / "done.json").write_text(json.dumps({
        "mode": "edge", "pipeline": "inspection", "size": image.size, "inferTimings": infer_timings,
    }), encoding="utf-8")


if __name__ == "__main__":
    job_dir, action = Path(sys.argv[1]), sys.argv[2]
    if action == "export":
        export(job_dir, json.loads((job_dir / "assignments.json").read_text(encoding="utf-8")))
    elif action == "source":
        save_source(job_dir, read_image(job_dir))
    elif action == "inspection":
        run_inspection(job_dir)
    else:
        infer(job_dir, action)
