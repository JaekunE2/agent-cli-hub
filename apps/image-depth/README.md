# 이미지 레이어 분리

사진 한 장을 전경·중경·배경으로 나누고 원본 크기의 투명 PNG 3장을 ZIP으로 내려받습니다. 미리보기에서 물체를 선택해 레이어를 바꿀 수 있습니다.

## 설치와 실행

```powershell
ccd apps install https://github.com/arscabar/ccd-app-image-depth
```

Hub의 **앱 → 내 앱 → 이미지 레이어 분리**에서 여세요. 직접 실행하려면 앱 폴더에서 `node launch.js`를 실행하고 `http://127.0.0.1:4782/`로 접속합니다.

- Hub PC에는 Node.js 20 이상, 64비트 Python 3.11~3.14가 필요합니다. Hub 앱 설정에서 Python 실행 파일과 앱 포트를 지정할 수 있습니다.
- **앱 설정 → 처리 장치**에서 CPU, Hub PC의 NVIDIA GPU, 연결된 Linux GPU 서버를 선택합니다. GPU 작업은 Hub 대기열을 이용하고, GPU 실행에 실패하면 CPU로 전환합니다.
- 로컬 런타임과 모델은 Windows에서 `%LOCALAPPDATA%\ccd-image-depth`에 저장합니다. 원격 GPU를 선택하면 사진을 해당 서버에서 처리합니다. 원격 런타임과 모델은 서버 계정의 `~/.cache/ccd-image-depth`에 저장하며, 처음 사용하는 서버는 준비 시간이 필요합니다.
- JPG·PNG·WebP 정지 이미지 한 장을 지원합니다. 입력 제한은 12 MB와 1,600만 픽셀입니다.
- 분리에는 [Depth Anything V2 Small ONNX](https://huggingface.co/onnx-community/depth-anything-v2-small)와 [SlimSAM ONNX](https://huggingface.co/Xenova/slimsam-77-uniform)를 사용합니다.
