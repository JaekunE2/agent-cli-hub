# Agent CLI Hub

**Run Codex CLI, Claude Code, Cursor Agent, Antigravity CLI and shells in one Windows workspace.** See which agent owns each task, why a task is waiting and which changes need review. Save a decision with the project so the next session can pick it up.

[Download for Windows x64](https://github.com/JaekunE2/agent-cli-hub/releases/download/v1.1.0/Agent-CLI-Hub-Setup.exe) · [1.1.0 release notes and checksums](https://github.com/JaekunE2/agent-cli-hub/releases/tag/v1.1.0) · [한국어](README.ko.md)

![A Kanban board with Codex and Claude Code running two search tasks, two cards waiting for other tasks to finish editing, and separate review and merge columns](docs/images/v1.1.0/board-en.png)

## Open your first session

Use Windows 10 or 11 with the WebView2 Runtime. Install and sign in to the agent CLIs you want to use. To explore the workspace without an agent account, open a PowerShell or Command Prompt session.

1. Download `Agent-CLI-Hub-Setup.exe` and `SHA256SUMS.txt` from the [release page](https://github.com/JaekunE2/agent-cli-hub/releases/tag/v1.1.0).
2. In your download folder, run the command below and compare the result with the installer entry. **This Windows build is unsigned.** If the values differ, stop before running the installer.
3. Run the installer and open **Agent CLI Hub**.
4. Select **＋** beside **Work sessions**, choose an agent and select its working folder. For a first task, ask the agent to explain how to run the project.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Agent-CLI-Hub-Setup.exe
```

**Upgrading in place?** Save your work and back up the installation’s `hub` data first. Finish active sessions, then exit Hub fully from the tray before installing. Closing the window leaves Hub running. **Ready for manual installation** means Hub verified the local download. Run the setup file to finish updating.

A fresh installation offers a side-by-side mode on ports `17777` and `17779`. The regular instance uses `7777` and `7779`. To reopen a separate test installation, run `.\agent-cli-hub.exe --side` from its folder. The two installations keep separate data.

## Pick up where you left off

| Goal | Where to start |
| --- | --- |
| Find an earlier answer | Press **Ctrl+K** to search chats, or open **Chat tools → Recent work recap**. |
| Split work between agents | In a project, use **Plan** to set tasks and dependencies. Open **Kanban** to set the parallel task limit and check why a task is waiting. |
| Review a result | Open a task card or **Artifacts**, then check the affected files in **Git Status**. |
| Hand a decision to another session | Choose **Save & resume project memory** on a message. Manage automatic capture in **Settings → General Settings → Project Memory Repository**. |
| Check deadlines | Select a date in **Events**. Review imported schedules before you enable them. |
| Keep a compact view nearby | Open the mini Hub and notes from the Windows tray. |

For example, set **Parallel task limit** to `2` to have one agent work on autocomplete while another adds a search cache. If both tasks need to edit the same file, set a dependency so one finishes first.

## Wikis and project memory

Open a **Group wiki** from the group menu or a **Project wiki** from the project’s **More** menu. In the editor, type `/` to insert a table, checklist, table of contents or page link. To restore a revision, load it from **Version history** into the editor and save. JSON exports include attachment links. Back up the files separately.

![A group wiki with nested pages, a table of contents, a release checklist, a review assignments table and related pages](docs/images/v1.1.0/wiki-en.png)

Project memory follows the working folder. Other Hub users with access to that folder may read saved entries. Open **Chat tools → Shared LLM wiki** for documents used across projects. Automatic references and summaries can send excerpts to the selected AI provider. Keep keys and passwords out of these records.

## Use the CLI

Run these commands in the installation folder to list sessions, find a conversation and inspect the shared GPU queue.

```powershell
.\runtime\ccd.exe ls
.\runtime\ccd.exe search "release checklist"
.\runtime\ccd.exe gpu
```

## Phone access and alerts

Follow the [mobile guide](docs/MOBILE_APP.md) to connect a trusted device. Session access can allow commands to run on your PC. Keep connection links and QR codes private. For local access only, set `remote` to `"off"` in `hub/config.json`.

Over HTTPS, open **Session push notifications** in the sidebar and enable notifications on each device. Session names can appear on the lock screen. Leave the Hub PC and server running to receive alerts.

## Run from source

Rust powers the HTTP server, terminal host and CLI. Tauri hosts the desktop window. Browser JavaScript renders the interface. The packaged Hub runs without Node.js.

For development, install Git, the Rust MSVC toolchain, Visual Studio C++ Build Tools and Node.js 24.4 or later. The source launcher uses the same default ports as the installed app. Run only one regular instance at a time. Start with a **fresh clone**. Running `npm ci` in a worktree with shared `node_modules` can remove another checkout’s dependencies.

```powershell
git clone --branch v1.1.0 https://github.com/JaekunE2/agent-cli-hub.git
Set-Location agent-cli-hub
npm ci --prefix hub
npm run office:setup --prefix hub
node scripts/browser-vendor.cjs
.\scripts\build-fast.ps1 -Target native
.\start.bat
```

[Local builds and recovery (Korean)](docs/local-build.md) · [UI checks (Korean)](docs/workplan/UI_ACTIONS.md) · [Validation scope (Korean)](docs/workplan/VERIFY_LIMITS.md) · [MIT license](LICENSE)
