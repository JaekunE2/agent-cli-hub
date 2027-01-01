<!-- agent-cli-hub:begin (managed by {{REPO}}\setup.ps1 — re-run it after moving the folder; uninstall.ps1 removes this block) -->
## Agent CLI Hub (sessions, search, GPU queue)
This PC runs Agent CLI Hub (http://127.0.0.1:7777): it sees every Claude Code / Codex / Cursor session and console window. Drive it with its CLI (the `agent-cli-hub` skill has the details):
PowerShell uses `&` before the quoted executable path. In cmd.exe omit `&`. In other shells use their own path and quoting rules. Replace `ls` with `read <target>`, `send <target> "text"`, `wait <target>`, `new claude|codex --cwd DIR`, `search "terms"` or `log <id>` after filling in the arguments.
```
& "{{CCD}}" ls
```
- Reading other sessions is fine; sending input to a session the user is working in needs their OK. Never type into your own session.
- Account switching (`ccd switch`) only when the user asks for it.
- Use `ccd files find <name> --cwd <folder>` to locate workspace files, `ccd artifact add <file> --session t:<id>` to register results, and `ccd harness status` to inspect Hub deployment.
- Facts about this PC (GPUs, network, disks, tools, where things live) are in `{{REPO}}\operator\ENVIRONMENT.md`, kept up to date by the hub's operator session. Hub notices (maintenance, full disks, network changes): `& "{{CCD}}" notices`.
- Common harness rules and workflows (`R1~R6`, `W1~W6`, `reported` vs `verified`, cache reuse, GemLatch worktree fallback) live in `{{REPO}}\guidance\shared-harness.md`.
- For `dev_rust` development checks, reuse `dist/native-target` via `scripts/build-fast.ps1` and check modified files with `node scripts/check-code-health.cjs`.

## GPU jobs go through the queue
GPUs on this PC are shared by several sessions and jobs. Run anything that uses the GPU through the queue:
```
& "{{CCD}}" gpu run --mem <peak, e.g. 12G> --est <expected time, e.g. 90m> --label <short name> -- <command>
```
- From the project folder, run `ccd gpu run --mem 8G --est 30m --label train-test -- python train.py` with the actual peak VRAM, estimated duration, job name, and command.
- It waits its turn → runs with `CUDA_VISIBLE_DEVICES` set → releases when it ends. `--exclusive` for the whole GPU; `--ram <peak>` for jobs that load lots of data into RAM.
- Status: `& "{{CCD}}" gpu`. Short checks (nvidia-smi, import tests) don't need the queue.
- Never kill or interrupt anything already running on the GPU. If it's busy, wait in the queue.
<!-- agent-cli-hub:end -->
