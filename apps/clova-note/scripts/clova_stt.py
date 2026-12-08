#!/usr/bin/env python3
"""
clova_stt.py — 로컬 녹음 오디오를 faster-whisper로 전사해 JSON 세그먼트를 출력한다.
faster-whisper 미설치 환경에서는 exit 0 + available=False JSON을 반환해
앱이 오디오 파일 + 기본 Markdown 노트를 안전하게 적재할 수 있게 한다.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import sys

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass


def _fmt_clock(sec: float) -> str:
    s = max(0, int(sec))
    h, m, rem = s // 3600, (s % 3600) // 60, s % 60
    return f"{h}:{m:02d}:{rem:02d}" if h else f"{m:02d}:{rem:02d}"


def main() -> None:
    ap = argparse.ArgumentParser(description="로컬 오디오 전사 (faster-whisper)")
    ap.add_argument("audio_path", help="오디오 파일 경로")
    ap.add_argument("--model", default=os.environ.get("CLOVA_STT_MODEL", "small"), help="Whisper 모델 크기")
    ap.add_argument("--language", default="ko", help="언어 코드")
    args = ap.parse_args()

    if not os.path.exists(args.audio_path):
        print(json.dumps({"ok": False, "available": False, "error": "오디오 파일이 없습니다."}, ensure_ascii=False))
        return

    if importlib.util.find_spec("faster_whisper") is None:
        print(json.dumps({
            "ok": True,
            "available": False,
            "segments": [],
            "message": "faster-whisper 미설치로 녹음 파일만 적재했습니다. (pip install faster-whisper)",
        }, ensure_ascii=False))
        return

    from faster_whisper import WhisperModel

    device = "cpu"
    compute_type = "int8"
    try:
        import torch
        if torch.cuda.is_available():
            device = "cuda"
            compute_type = "float16"
    except Exception:
        pass

    model = WhisperModel(args.model, device=device, compute_type=compute_type)
    segs_iter, info = model.transcribe(args.audio_path, language=args.language, vad_filter=True, beam_size=5)
    segments = []
    for seg in segs_iter:
        text = (seg.text or "").strip()
        if not text:
            continue
        segments.append({
            "speaker": "1",
            "start": float(seg.start or 0),
            "clock": _fmt_clock(seg.start or 0),
            "text": text,
        })

    print(json.dumps({
        "ok": True,
        "available": True,
        "device": device,
        "duration": float(getattr(info, "duration", 0) or 0),
        "segments": segments,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
