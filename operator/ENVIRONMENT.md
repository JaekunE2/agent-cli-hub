# ENVIRONMENT — this PC (Agent CLI Hub)

Maintained by the operator session. Facts only; dated per section. Last full check: **2026-11-22 20:40 KST** · last periodic check: **2026-11-29 16:32 KST**.

## Machine — 2026-11-29
- CPU: Intel Core i5-12400F · RAM: 15.9 GB (13.7 GB used, **2.2 GB free** at 16:32 KST). Pagefile: `C:\pagefile.sys` (34,337 MB) + `D:\pagefile.sys` (8,192 MB) active; `AutomaticManagedPagefile=False`, registry `PagingFiles` set to `D:\pagefile.sys 8192 24576` (pending reboot to drop `C:\pagefile.sys`).
- OS: Windows 11 Pro 10.0.26200
- WSL2: `Ubuntu-22.04` (default), `docker-desktop` — both stopped at check time

## GPUs — 2026-11-29
- `local:0` NVIDIA GeForce RTX 3060, **12 GB**, driver 610.88, CUDA (driver) 13.3
- At check (16:32): 1.5 GB used, 45 °C, util 0%, queue empty (0 active / 0 waiting)
- Only one GPU → every GPU job goes through `ccd gpu run --mem … --est … --label … -- <cmd>`

## Network — 2026-11-22
- LAN (이더넷): `10.10.10.106/16`
- Tailscale: `100.95.43.91` (host `km-office`), connected (brief Online=False blip ~08:28 on 2026-11-24 after a gateway change; back online by 08:39). Peers: `km-home` (online again 11-24 19:48, direct; earlier intermittent: offline 11-23 01:30–~11-24 01:19, online at 01:19, offline again since ~01:50), `km-notebook` (online 11:39–16:40 via DERP relay Tokyo; offline since ~16:40), `lumisys` (offline 28 d), `s26-ultra` (android, new on tailnet 2026-11-24, offline at 14:00)
- Proxy: none (WinHTTP direct; HTTP(S)_PROXY not set)
- Hyper-V vSwitches: WSL `192.168.128.1/20`, Default Switch `172.25.176.1/20`

## Disks — 2026-11-29
| Drive | Used | Free | Free % |
|---|---|---|---|
| C: | 217.3 GB | 67.1 GB | **23.6 %** (2026-11-29 16:32) |
| D: | 574.5 GB | 93.3 GB | **14.0 %** (2026-11-29 16:32) |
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

## Accounts — 2026-11-29 16:32 (usage at check time)
- Claude Code (Max 20x, this PC): **12 % weekly** (all models) / **10 %** (Fable; resets in 4 d 7 h)
- Codex — ChatGPT Pro (primary login on this PC): **weekly 100 %** (exhausted, resets in 15 h 4 m, credits 52,810)
- Codex — second Pro login (`surromindpf@surromind.ai`): weekly **39 %** (resets in 3 d 22 h, credits 53,996)
- Codex — Plus login (`arscabar@naver.com`): **5 h 100 %** (exhausted, resets in 2 h 16 m), **weekly 31 %** (resets in 6 d 16 h)
- Antigravity (agy): Gemini 5 h **0 %** (Quota available), weekly **45 %** (resets in 3 d 23 h); Claude/GPT 5 h **0 %**, weekly **8 %** (resets in 4 d 21 h)
- Google API key: valid (quota not queryable)

## Conventions — 2026-11-29
- Hub: http://127.0.0.1:7777 · CLI `node D:\Gitsource\개인\agent-cli-hub\hub\ccd.js`
- GPU work only through the queue (`ccd gpu run`); never kill another job
- Notices board: `ccd notices`
- Hub terminals (2026-11-29 16:32; 34 open, all running): t:56/t:88/t:90/t:97/t:99/t:100/t:120/t:121 M2N, t:54/t:109 surro-ai-suite, t:87/t:94 agent-cli-hub, t:108 `.hub-worktrees\task-80c8ba95`, t:124/t:126/t:133 `D:\Gitsource\`, t:128 `Temp\hub-agy-result-smoke-*`, t:53/t:80(claude idle)/t:83/t:84/t:92/t:93/t:107/t:110–t:115/t:117/t:118/t:135/t:138 operator. Console windows: 0.
