# ENVIRONMENT — this PC (Agent CLI Hub)

Maintained by the operator session. Facts only; dated per section. Last full check: **2026-11-22 20:40 KST** · last periodic check: **2026-12-04 03:15 KST**.

## Machine — 2026-12-04
- CPU: Intel Core i5-12400F · RAM: 15.9 GB (13.8 GB used, **2.1 GB free** at 03:15 KST). Pagefile: `C:\pagefile.sys` (34,337 MB) + `D:\pagefile.sys` (8,192 MB) active; `AutomaticManagedPagefile=False`, registry `PagingFiles` set to `D:\pagefile.sys 8192 24576` (pending reboot to drop `C:\pagefile.sys`).
- OS: Windows 11 Pro 10.0.26200
- WSL2: `Ubuntu-22.04` (default), `docker-desktop` — both stopped at check time

## GPUs — 2026-12-04
- `local:0` NVIDIA GeForce RTX 3060, **12 GB**, driver 610.88, CUDA (driver) 13.3 — at 03:15: 1.9 GB used, 41 °C, util 0%, queue empty (0 active / 0 waiting)
- Remote SSH servers (all reachable, all idle `0–1%` at 03:15):
  - `03` (관악 03): 4× RTX PRO 4500 Blackwell (31.9 GB) — all idle (`0%`, `03:2` cooled to 33 °C); CPU 10% (32c), RAM 48.7G/251.1G
  - `01` (백두01): Quadro RTX 8000 (48 GB) + RTX 3090 (24 GB) — idle (`0–1%`), CPU 9% (16c), RAM 28.5G/125.7G
  - `srv-ooua1` (한라): 4× Tesla V100S-PCIE-32GB — all idle (`0%`), CPU 17% (64c), RAM 35.5G/251.5G
  - `srv-opiwp` (소백): 4× Tesla V100-DGXS-32GB — GPUs idle (`0%`), CPU 75% (40c, load 64.84, 69 °C), RAM 69.8G/251.6G
- Only one local GPU → every GPU job goes through `ccd gpu run --mem … --est … --label … -- <cmd>`

## Network — 2026-11-22
- LAN (이더넷): `10.10.10.106/16`
- Tailscale: `100.95.43.91` (host `km-office`), connected (brief Online=False blip ~08:28 on 2026-11-24 after a gateway change; back online by 08:39). Peers: `km-home` (online again 11-24 19:48, direct; earlier intermittent: offline 11-23 01:30–~11-24 01:19, online at 01:19, offline again since ~01:50), `km-notebook` (online 11:39–16:40 via DERP relay Tokyo; offline since ~16:40), `lumisys` (offline 28 d), `s26-ultra` (android, new on tailnet 2026-11-24, offline at 14:00)
- Proxy: none (WinHTTP direct; HTTP(S)_PROXY not set)
- Hyper-V vSwitches: WSL `192.168.128.1/20`, Default Switch `172.25.176.1/20`

## Disks — 2026-11-30
| Drive | Used | Free | Free % |
|---|---|---|---|
| C: | 244.1 GB | 40.3 GB | **14.2 %** (2026-12-04 03:15) |
| D: | 522.4 GB | 145.4 GB | **21.8 %** (2026-12-04 03:15) |
- Prefer D: for outputs, datasets, checkpoints and caches.

## Tools — 2026-11-22
| Tool | Version | Path |
|---|---|---|
| node | v24.15.0 | `C:\Program Files\nodejs\node.exe` |
| python (on PATH) | 3.12.10 | `C:\Users\surromind\AppData\Local\Programs\Python\Python312\python.exe` |
| py launcher | default 3.13; also 3.12 (`D:\0.Surromind\Python312`), 3.9 | `py -0p` |
| uv | 0.12.5 | in Python312\Scripts |
| conda | not on PATH (only `CONDA_PKGS_DIRS` set) | — |
| git | 2.54.0 | `C:\Program Files\Git\cmd\git.exe` |
| claude | 2.1.318 | WinGet package |
| codex | codex-cli 0.164.0 | `%APPDATA%\npm\codex.ps1` |
| CUDA toolkit | v12.8, v13.2 (`CUDA_PATH`, nvcc), v13.3 | `C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\` |
| docker | 29.9.2 (Docker Desktop, WSL backend) | `C:\Program Files\Docker\Docker\resources\bin` |
| tailscale | 1.104.6 | `C:\Program Files\Tailscale` |

## Where things live — 2026-11-22
- Projects: `D:\Gitsource\` — e.g. `26_dfm`, `M2N\wgkim_m2n_project_v2`, `viplatform_2026`, `surro-ai-suite` (+ several `surro-ai-suite-*` worktrees), `개인\agent-cli-hub` (this hub)
- Data-ish folders on D: `D:\DFMData`, `D:\WAFER_BACKUP`, `D:\VisionTest`, `D:\workspaces`, `D:\MulticaWorkspaces`
- Caches redirected to D: (`D:\AppCache\surromind\…`): pip, npm, Conda pkgs, NuGet, Poetry, **TEMP/TMP**
- Caches still on C: `C:\Users\surromind\.cache\` → `huggingface`, `torch`, `paddle`, … (C: is low — set `HF_HOME` / `TORCH_HOME` to D: for big downloads)
- pnpm store: `D:\.pnpm-store`
- Hub task worktrees: `D:\Gitsource\개인\agent-cli-hub\.hub-worktrees\task-<id>` (seen 2026-11-24)

## Accounts — 2026-12-03 18:14 (usage at check time)
- Claude Code (this PC): **token expired** (`Claude Code를 한 번 실행하면 자동 갱신됩니다`)
- Codex — Pro login (`surromindpf@surromind.ai`): **weekly 2 %** (reset! `6 d 22 h`, credits 53,669)
- Codex — Plus login (`arscabar@naver.com`): **5 h 0 %** / **weekly 0 %** (reset! `6 d 23 h`)
- Antigravity (agy): Gemini 5 h **2 %** (resets in 1 h 59 m), **weekly 20 %** (resets in 4 d 20 h); Claude/GPT 5 h 0 % / weekly 8 %
- Google API key: valid (quota not queryable)

## Conventions — 2026-11-30
- Hub: http://127.0.0.1:7777 · CLI `node D:\Gitsource\개인\agent-cli-hub\hub\ccd.js`
- GPU work only through the queue (`ccd gpu run`); never kill another job
- Notices board: `ccd notices`
- Hub terminals (2026-11-30 20:34; 5 running): t:141/t:167 `wgkim_m2n_project_v2`, t:156/t:157/t:169 `operator`. Console windows: 0.
