# Agent CLI Hub

**One unified control center for every AI coding agent on your Windows PC** — Antigravity CLI (AGY), Claude Code, OpenAI Codex CLI, Cursor Agent, and PowerShell/cmd shells in one fast web workspace. Plan projects with AI, track hierarchical token usage across CLIs, inspect codebase architecture interactively, share GPUs safely, and manage sessions from desktop or phone over Tailscale.

**English** · [한국어](README.ko.md)

## dev_rust architecture

This branch is in development. `start.bat`, `stop.bat`, `launch.vbs`, `tray.ps1`, `setup.ps1`, and desktop development launches now run the native Rust binaries (`ccd`, `hub-server`, `ptyhost`). `scripts/package-desktop.ps1` builds and verifies `dist/Agent-CLI-Hub-Setup.exe` (unsigned test build unless `HUB_SIGN_CERT` and `HUB_TIMESTAMP_URL` are configured).

- **Rust** runs the server (`hub-server`), terminal host (`ptyhost`) and CLI (`ccd`).
- **Browser JavaScript** handles chat, terminal rendering, Office editing and mobile UI. Node is used for builds and checks. Packaging includes allowlisted UI files, seven third-party browser assets and Office bundles.
- **WASM** is optional. Profile large diffs or logs in the browser first. Consider WASM for measured compute bottlenecks only, and compare against JS including startup and data transfer costs. This change adds no new WASM module.

From the repository root, run `node scripts/native-cutover.cjs --counts` to inspect server retirement, browser and build counts separately. The inventory does not establish feature parity.

### Windows installation and parallel startup

1. Run `dist/Agent-CLI-Hub-Setup.exe`. On a fresh install, select parallel startup on the last page to use loopback ports 17777 and 17779. Reopen with `.\agent-cli-hub.exe --side` from the install folder.
2. On first launch, select the optional local transfer checkbox, import a trusted Hub folder and choose the installed Hub. Default import covers projects, tasks, group structure, favorites and UI preferences.
3. Updates preserve data. To install and migrate into a separate empty folder, run the PowerShell example below. Use an absolute path to a trusted hub snapshot. Keep `/D` last. Silent setup leaves Windows registration and shortcuts unchanged.

```powershell
$p = Start-Process .\dist\Agent-CLI-Hub-Setup.exe -ArgumentList '/S /LOCALFROM="D:\backup\hub" /D=D:\HubRust' -Wait -PassThru -WindowStyle Hidden
if ($p.ExitCode -ne 0) { throw "Setup or migration failed $($p.ExitCode)" }
& D:\HubRust\agent-cli-hub.exe --side
```

Parallel mode keeps remote access and schedule execution disabled. Finish existing terminal work before retiring the original server and PTY. Once 7777 and 7779 are free, shut down the parallel server, launch normally and configure mobile access again. Source changes after import do not sync automatically.

### Verify alongside a running Hub

1. With the debug binaries and Playwright available, run `node scripts/preview-native-side.cjs` at the repository root. The Rust server and PTY use separate loopback ports for the 390px and 1280px browser checks.
2. Run `node scripts/preview-native-side.cjs --open` for an interactive Chromium preview. Closing the preview browser discards its temporary data. Keep real work in the original Hub, which retains existing Node terminals.
3. To migrate separately, run `& 'D:\path\hub-import.exe' --local 'D:\backup\hub'` from a fresh Hub data folder before first startup. Use an absolute path to a trusted local snapshot. The debug executable lives in `dist/native-target/debug`.

`--local` adds group notes and wikis, `mobileWeb` and schedule definitions to the default import. Active schedules arrive paused. Run history, queued work, credential files and other server settings stay behind. Review the copied document and schedule content before resuming schedules. Retry interrupted imports with the same source and options.

### Build storage

Reuse `--target-dir dist/native-target` for native builds. For fast day-to-day checks, run `scripts/build-fast.ps1 -CheckOnly -Target server -Health -Sources`; it reuses `dist/native-target` and `HUB_DESKTOP_TARGET` (or the main repository's `desktop/target`) and cleans up its scoped temp folder on exit.

Check modified files for code health ratchet regressions (new files over 2,000 lines or growth in oversized legacy files) with `node scripts/check-code-health.cjs`.

`scripts/package-desktop.ps1` scopes TEMP and TMP to its staging directory and cleans that directory on exit. It publishes the verified installer to `dist/Agent-CLI-Hub-Setup.exe`. Existing build directories and compiler caches are preserved. A forced termination may leave staging files behind.

![Tour](docs/images/en/tour.gif)

> Screenshots use a sanitized demo workspace (`demo-web-store`, `demo-user`, and placeholder session titles); `tour.gif` shows the live transitions across the redesigned UI (`dev_side`).

---

## Highlights & Design System

- **Crisp Minimal UI (Light & Dark Themes):** Built around `Astryx` control consistency, `impeccable` anti-slop/WCAG AA hygiene, and hairline-first elevation — clean sidebar/canvas surface separation, a unified 4-column hairline overview bar, flattened border-first cards without visual clutter, and `≥ 24×24px` touch targets.
- **Unified `Hub Core` Identity & Live Health LED:** One consistent **Hub Core** symbol across the web brand button, dynamic status favicon, `icon.svg`, and Windows System Tray (`tray.ps1`). Click the top-left brand header to open the **Server & Integration Status Popover** (`:7777` Hub, PTY Host, `:4777` Usage Server, AGY Quota) and start services in one click.
- **Sticky Workspace Tabs & Smart Cache-Busting:** Terminal and transcript views remember your last selected tab (`Screen`, `Screen + Chat`, `Transcript`, `Outputs`, `Floorplan`). Server restarts automatically refresh non-typing views via `SERVER_BUILD_ID` without interrupting active terminal input.

| Home Dashboard (Light) | Dark Theme & Hub Status Popover |
|---|---|
| ![Home Dashboard](docs/images/en/14-home-dashboard.png) | ![Dark Mode & Status Popover](docs/images/en/22-home-dark.png) |

---

## Features

### 🗂 Project Workspaces — Design · Kanban · DAG Flow · Sub-Dev Chat · Tokens
Organize multi-step coding work under **Project** in the Linear-style sidebar:
- **AI Plan Generation (`작업 설계`):** Choose a workspace folder (host browser or Windows Explorer picker), define goals and acceptance criteria, and auto-generate structured tasks (`plan`, `dev`, `test`, `ops` kinds) with per-CLI **model & reasoning effort** settings for **AGY**, **Claude Code**, and **Codex CLI**.
- **Kanban & Draggable DAG Workflow (`칸반 보드` / `작업 흐름`):** Move tasks across `Planned → Doing → Review → Done` or visualize dependency chains on an auto-arranged Sugiyama DAG canvas with transitive edge reduction, free node drag-and-drop, zoom/fit controls, and dependency chain highlighting.
- **Subtasks & Embedded Sub-Development Chat:** Split parent tasks into child subtasks and chat directly inside a task's Detail Drawer (`서브 개발`).
- **Cumulative Multi-CLI Token Ledger:** Tracks input/output/cache tokens per session and CLI in `hub/data/projects.json`, preserving history when switching agents and rolling up every descendant subtask's tokens into top-level parent badges and the Project Token Drawer.

| Project Design & Tasks | Kanban Board |
|---|---|
| ![Project Design](docs/images/en/15-project-design.png) | ![Kanban Board](docs/images/en/16-project-board.png) |

![Workflow DAG](docs/images/en/17-project-flow.png)

### Schedules

1. Open **Schedules** in the sidebar (or open the hub with `?open=schedules`) and choose **Create schedule**. Select a project, version, and optional task, then set the prompt and any reference folders. The current capability lists Codex with the default account.
2. Choose an interval from 1 to 10,080 minutes, or enter a five-field Cron expression and an IANA time zone. For example, `0 9 * * 1-5` in `Asia/Seoul` means 09:00 on weekdays. Use **Preview next runs** to check the upcoming times before saving.
3. Set the overlap policy. `skip` records a skipped run while a run is active or queued, `queue` allows one waiting run per schedule, and `replace` replaces the queued run and requests cancellation of the active one. A slot more than 60 seconds overdue counts as a misfire. `skip` records the missed range as skipped, and `run_once` catches up once at the latest due slot. Set a timeout between 30 and 3,600 seconds.
4. New schedules are paused. The list shows the next execution time, countdown, and latest result. Open **Run history** to see scheduled and manual runs, their status, timing, and available output or error summaries. With a runner available, **Resume** schedules the next slot, **Run now** also works while paused, and **Pause** cancels waiting runs.

The current hub reports `RUNNER_UNAVAILABLE`. You can create and edit schedules and preview execution times locally. Resume, Run now, and automatic execution require the runner. Authenticated remote access shows the list and history with sensitive details omitted.

### Session folders and trust

1. Select the folder badge on a session or terminal to open **Session folders**. The badge shows the primary folder name, reference count, and trust state. On this PC the panel shows full paths, known observed folders, and trust for individual paths.
2. For an editable session, set **Primary folder**, add up to 16 reference folders with **Add reference**, and save. In the desktop app, **Browse Folder** opens the native picker. In the browser, enter a local path on the PC running the hub.
3. Under **Settings → Trusted folders**, register a folder and explicitly choose whether to include descendants. You can change that scope or revoke trust there. **Trust this folder** in the session panel approves the selected path only.
4. Start or resume through the hub to apply the saved folders. Managed sessions with untrusted folders or changed folder settings can be blocked from starting, resuming, or sending input until the applicable folders are trusted and a fresh launch applies the settings. Remote folder views show a summary.

### 🗺 Floorplan — Interactive Code Architecture Map & Report (`코드 구조`)
Available inside every **Project**, **Terminal**, **External Console**, and **Transcript** tab:
- **Ranked Core Hub Summary (`핵심 요약 · 모듈 목록`):** Zero-dependency static scanner ([`hub/workspace-floorplan.js`](hub/workspace-floorplan.js)) respects `.gitignore`, scans JS/TS/Python/Go files, ranks true architectural hubs by incoming references & API endpoints, and opens a File Detail Drawer on click.
- **Interactive Core Hub Architecture Map (`시스템 계층도`):** Displays curated core hubs per architectural layer (`UI → API → Core Logic → Data`) with subtle Bezier connections and **hover/click Blast Radius isolation** (highlighting incoming callers in green and outgoing dependencies in accent orange), search filter, pan, and zoom/fit.
- **Security & Structure Audit (`보안 · 구조 점검`):** Flags exposed secrets, unguarded routes, `.env` gitignore gaps, and oversized modules with 1-click task creation or terminal fix-prompt injection.
- **Deliverable Export & Artifact Pinning:** Preview formatted Markdown architecture reports (`보고서 보기`, including an auto-generated Mermaid diagram and Top 15 Core Hubs table), copy, download `.md`, or save **`FLOORPLAN.md`** directly into the project folder and pin it to the session's **Outputs** tab. Also supports scanning arbitrary local directories (`폴더 선택`) and shows a **Design Blueprint** view for empty folders.

| Codebase Summary & Modules | Interactive Core Hub Map (Blast Radius) |
|---|---|
| ![Floorplan Summary](docs/images/en/18-floorplan-overview.png) | ![Floorplan Map](docs/images/en/19-floorplan-map.png) |

![Architecture Report Drawer](docs/images/en/20-floorplan-report.png)

### 🤖 Antigravity CLI (AGY), Claude Code, Codex CLI, Cursor & Shells
- **Full AGY Support:** Discovers transcripts across `~/.gemini/antigravity/brain`, `antigravity-cli/brain`, and `antigravity-ide/brain`, detects live `busy / idle` screen state, monitors per-tier 5h/weekly AGY quotas, and resumes sessions seamlessly.
- **Smart Clipboard Paste (`Ctrl+V` / `Ctrl+Shift+V`):** Inside a terminal screen on Windows, pressing `Ctrl+V` with text pastes directly into the prompt via `xterm.js`, while `Ctrl+V` with an image forwards raw `^V` (`0x16`) straight to the CLI so native TUI image attachment keeps working. Use `Ctrl+Shift+V`, drag-and-drop, or remote paste to upload files to `hub/uploads/` and insert quoted paths.
- **Persistent PTY Host:** Terminals run inside a separate `ptyhost.exe` daemon, surviving hub server restarts.
- **Session Deduplication:** Prevents duplicate active terminals when resuming, recovering, or switching accounts.

### SMART progress

Turn on **SMART** above a regular chat to request progress updates. Hover over its name in the session list to see progress and the current step.

For CLI and API conversations that retain context, the first request includes reporting instructions. After the first confirmed report, follow-ups carry only a short request tag. The terminal may display that tag. If the Hub detects a context reset, model change or missing report, it includes the instructions with the next request. It never resends work to recover progress.

Standalone calls and local LLM and Gemini requests receive the instructions each time. Turn off **SMART** to omit both instructions and tags from new requests.

### 🛰 Operator Session — an agent that looks after the hub
When the hub starts, an optional **operator** session (Claude Code by default, or Codex) stays pinned at the top of the sidebar. Following `operator/CLAUDE.md` / `AGENTS.md`, it documents hardware/network state in **`operator/ENVIRONMENT.md`**, answers environment questions, and posts idle-time health **notices** (`ccd notices`) for disk space, long-running GPU jobs, or low quotas without ever killing user jobs or switching accounts automatically.

![Operator](docs/images/en/00-operator.png)

### 🖥 All Screens at a Glance & Split Terminal View
View every hub terminal (and optionally external PC console windows via Python) as live cards. Click any terminal to open full `Screen`, `Screen + Chat` split view with resizable divider, `Transcript` with inline prompt composer, `Outputs`, or `Floorplan`.

![Overview](docs/images/en/01-overview.png)

| Claude Code | Codex |
|---|---|
| ![Claude terminal](docs/images/en/02-claude-terminal.png) | ![Codex terminal](docs/images/en/03-codex-terminal.png) |

![New terminal](docs/images/en/09-new-terminal.png)

### 🔎 Search Every Conversation — AGY, Claude Code *and* Codex
`Ctrl+K` (or the sidebar search page) searches full conversation histories across **AGY**, **Claude Code** (`~/.claude/projects`), and **Codex** (`~/.codex/sessions`) plus live open screens. Open any hit to inspect context and continue it directly in the hub (`--resume`).

| Search | Codex conversation |
|---|---|
| ![Search](docs/images/en/04-search.png) | ![Codex transcript](docs/images/en/05-codex-transcript.png) |

### 📂 Outputs — Every Result Previewed in Place
Each session collects produced files (videos, PDFs, images, Markdown, CSV, sandboxed HTML, LibreOffice-converted slides/docs) by date inside the **Outputs** tab. Pin custom files with **＋ Mark an output** (`ccd artifact add`) or save `FLOORPLAN.md` directly from Code Architecture.

| Outputs tab | Preview |
|---|---|
| ![Outputs](docs/images/en/12-outputs.png) | ![Preview](docs/images/en/13-output-preview.png) |

### 🎛 GPU Queue Shared by All Sessions
`ccd gpu run --mem 12G --est 90m -- python train.py` waits cleanly, sets `CUDA_VISIBLE_DEVICES`, reserves memory/system RAM, supports short-job backfilling and heat guards, and surfaces non-queue external GPU jobs without ever terminating them.

![GPU queue](docs/images/en/06-gpu-queue.png)

### 🔬 Autonomous Research (Optional)
Run structured multi-phase research loops (`ideas → venue → literature → plan → experiments → analysis → paper → review`) powered by `research-harness/` and the GPU queue.

![Research](docs/images/en/08-research.png)

### 📅 Calendar & Task Deadlines
Combines `todo.md` due dates (`- [ ] task @due(2026-11-05) #tag`), hub events, and optional Google Calendar / Teams sync in a unified month + agenda view.

![Calendar](docs/images/en/07-calendar.png)

### 📱 Phone & Remote Access (Tailscale) + 💬 Telegram Relay
The hub binds only `127.0.0.1` and your Tailscale IP (never public LAN). Scan the 📱 QR code from another device on your tailnet. For Telegram control without opening the dashboard, see **[JaekunE2/claude-telegram-relay](https://github.com/JaekunE2/claude-telegram-relay)**.

| Open on another device | Phone |
|---|---|
| ![Phone dialog](docs/images/en/10-phone.png) | <img src="docs/images/en/11-phone-terminal.png" width="300"> |

### 📊 AI Usage & Account Switching
The bundled usage dashboard (port `4777`) tracks Claude 5h/weekly limits, Codex (ChatGPT) quotas, **AGY per-tier quotas**, Cursor, OpenAI API spend, and Gemini keys. Add additional Codex logins via device-code auth and switch accounts intentionally via **⇄ Switch Account**.

![AI Usage Dashboard](docs/images/en/21-system-usage.png)

### 🧰 Built for Agents Too: the `ccd` CLI
```bash
ccd ls                                   # sessions, windows, terminals
ccd new codex --cwd C:\work\api          # open a terminal (claude | codex | agy | cursor | powershell | cmd)
ccd send t:4 "write tests for total.ts"  # send a prompt
ccd wait t:4                             # wait for turn completion, print screen
ccd search "flaky checkout" --agent codex
ccd log 019a2c41 --at 12                 # inspect transcript around a hit
ccd gpu run --mem 8G --est 30m -- python eval.py
ccd notice "GPU 0 reserved until 18:00"  # broadcast notice to active terminals
ccd gpt "review this diff" --file d.patch
ccd restart                              # safely restart hub server (keeps PTY terminals alive)
```

### 🌐 English / 한국어
Switch anytime with the bottom-left 🌐 button (or `"lang"` in `hub/config.json`).

---

## Requirements
- Windows 10 / 11
- Rust toolchain (when building from source)
- [Node.js](https://nodejs.org) 20 or newer (for browser asset bundling and verification scripts)
- At least one agent CLI: [Claude Code](https://docs.claude.com/claude-code), [Codex CLI](https://github.com/openai/codex), Antigravity CLI (`agy`), or Cursor `cursor-agent`
- Optional: Python 3 (external console capture), [Tailscale](https://tailscale.com) (mobile/remote access), NVIDIA GPU (`nvidia-smi` for GPU queue)

## Install & Run

**Windows source build**

Use the first two commands only for a fresh clone. Reuse existing dependencies in a worktree. Running `npm ci` on a linked `hub/node_modules` can remove shared dependencies.

```powershell
git clone --branch dev_rust https://github.com/JaekunE2/agent-cli-hub
cd agent-cli-hub
npm --prefix hub ci
npm --prefix hub run office:setup
node scripts/browser-vendor.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-fast.ps1 -Target native
.\start.bat
```

Refresh `hub/vendor` with `node scripts/browser-vendor.cjs` after browser dependency or Office changes. For subsequent launches run `.\start.bat`. If another Hub occupies port 7777, use the isolated check below.

**Verification and installer build**

Run from the repository root. Installer checks require 7-Zip. The last command extracts selected files from the installer and checks startup on a random loopback port.

```powershell
npm --prefix hub test
if (!$env:HUB_DESKTOP_TARGET) { $env:HUB_DESKTOP_TARGET = Join-Path $PWD 'desktop\target' }
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-desktop.ps1
node scripts/check-native-cold-start.cjs dist --installer
```

From `hub`, run `npm run check:sources` to check the syntax of tracked and new product sources. This requires Git, Node.js, Python 3 and PowerShell. With Playwright Chromium installed, run `node tests/product-assets-browser.cjs` to check stylesheets and scripts and styles embedded in HTML. Run `npm run test:apps` for AI Relay and Muse Dots with Chrome and both apps' locked dependencies installed.

[Hub CI](.github/workflows/ci.yml) checks sources, Hub, apps and desktop on pushes and pull requests targeting `dev_side` or `main`. It also schedules a default-branch run on Sundays at 20:17 UTC. To reproduce the desktop check, run `cargo check --locked --manifest-path desktop/Cargo.toml --tests` from the repository root.

`start.bat` installs the `agent-cli-hub` skill and guidance blocks, launches the Hub (`http://127.0.0.1:7777`), AI Usage server (`http://127.0.0.1:4777`), and Windows System Tray monitor (`tray.ps1`) without console windows.
- Autostart at logon: `powershell -ExecutionPolicy Bypass -File install-autostart.ps1` (undo: `uninstall-autostart.ps1`)
- Stop all services: `stop.bat`
- Uninstall integration: `uninstall.ps1`

### Session notifications with the app closed

1. Open the Hub over HTTPS. On iOS or iPadOS 16.4 or later, add the app to the Home Screen and launch it from there.
2. In the sidebar footer, choose **Bell → Push alerts** or **⋯ → Session push notifications**.
3. Select **Turn on notifications** and allow notifications on this device. Select **Send test notification** and check your device. Repeat on each device you want to notify.

Tap an alert to open its conversation. Regular CLI, API and local LLM chats can alert you about replies, requests for input, failures and interruptions. Keep the Hub PC and server running. Force-stopping the browser, blocking notifications or restricting background activity can prevent delivery.

Alerts show the session name as the title and the agent and status below it. If the name is unavailable, the title shows the agent and a session number or short ID. Automatic names may come from your first message and appear on your lock screen. Rename sensitive sessions before enabling alerts.

The Hub encrypts display names, status information and routing IDs before sending them through the browser's push service. It does not attach message bodies or Hub authentication tokens. Keep the generated signing key and subscriptions in `hub/data/plugins/mobile-web/push.json` private. Reconnect each device if you move servers or change the Hub address.

## Configuration — `hub\config.json` (optional; see `hub\config.example.json`)
| Key | Meaning |
|---|---|
| `lang` | `"en"` or `"ko"` (default: Windows display language) |
| `operator` | `{ "enabled": false }` disables operator; `"agent": "codex"` uses Codex; `"checkEveryMin": 0` disables periodic check |
| `remote` | `"off"` disables listening on Tailscale IP |
| `consoles` | `false` hides non-hub console windows (no Python needed) |
| `codex`, `cursorAgent`, `python` | explicit executable paths when not on `PATH` |
| `calendar` | `todo`, `events`, `googleAccount`, `timeZone` |
| `usageUrl`, `usageDir` | usage dashboard URL / data folder |

## Security
- Anyone holding the hub token can control terminals on this PC — keep `hub\.token`, `hub\url.txt`, and QR links private.
- Binds strictly to `127.0.0.1` and Tailscale CGNAT (`100.64.0.0/10`) with origin / DNS-rebinding checks.
- Usage tokens stay locally in `ai-usage\accounts.json` (git-ignored). Account switching happens only when explicitly triggered by the user.

## Repository Layout
```text
scripts/native-core/ Rust server (hub-server), PTY host (ptyhost), CLI (ccd), usage server, research binaries
desktop/             Tauri Windows desktop launcher and tray integration
hub/                 web UI, browser assets, plugins, i18n, office bundles, legacy reference tests
ai-usage/            AI usage dashboard web assets (served by ai-usage.exe on port 4777)
operator/            operator session instructions & ENVIRONMENT.md
research-harness/    autonomous research hooks, templates, tools
skills/              agent-cli-hub skill + research/review skills
guidance/            CLI prompt blocks installed into ~/.claude/CLAUDE.md and ~/.codex/AGENTS.md
.claude/             impeccable web design critique, audit & anti-pattern detection skills
tray.ps1             Windows system tray monitor (Hub Core status icon)
```

## License
MIT

---

<details>
<summary><b>🇰🇷 한국어 소개 (요약 펼치기)</b></summary>

**Agent CLI Hub**는 Windows PC의 AI 코딩 에이전트(**Antigravity CLI · Claude Code · Codex CLI · Cursor · 셸**)를 웹 대시보드 하나로 통합 관제합니다.

- 🎨 **Crisp Minimal UI & 통합 Hub Core 아이콘**: 라이트/다크 3단 표면 분리, 4열 헤어라인 지표 바, 제로 섀도우 정돈된 카드 위계, 웹·파비콘·Windows 트레이(`tray.ps1`)가 동일한 **Hub Core** 심볼과 실시간 상태 팝오버로 연동됩니다.
- 🗂 **Project 작업 설계 · 칸반 · 작업 흐름(DAG) · 서브 개발 · 토큰 합산**: 목표 기반 AI 태스크 분해, 모델/추론 강도 선택, 드래그 가능한 DAG 의존성 맵, 태스크 내장 서브 개발 채팅, 하위 태스크 누적 토큰의 최상위 롤업 집계를 제공합니다.
- 🗺 **코드 구조(Floorplan) & 보고서 산출물**: 임의 폴더 정적 분석, 핵심 허브 랭킹, **인터랙티브 계층 맵(Blast Radius 연결 강조)**, 보안/구조 점검, Mermaid 포함 마크다운 보고서 미리보기 및 `FLOORPLAN.md` 산출물 자동 핀 저장을 지원합니다.
- 🤖 **AGY · Claude · Codex 통합 & 스마트 `Ctrl+V`**: AGY 대화/쿼터 연동, 터미널·최근 대화 마지막 탭 기억, 터미널 내 텍스트 `Ctrl+V` 붙여넣기 및 로컬 이미지 `^V` 네이티브 붙여넣기를 모두 지원합니다.

자세한 내용은 **[한국어 README](README.ko.md)**를 참고하세요.

</details>
