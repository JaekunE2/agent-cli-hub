const fs = require('fs');
const os = require('os');
const path = require('path');

function hasAgyCliConversation(id, homeDir = os.homedir()) {
  if (!id || !/^[0-9a-f-]+$/i.test(String(id))) return false;
  const dir = path.join(homeDir, '.gemini', 'antigravity-cli', 'conversations');
  return fs.existsSync(path.join(dir, `${id}.db`)) || fs.existsSync(path.join(dir, `${id}.pb`));
}

// This is a display hint only. Launch and resume check the exact conversation again.
async function markAgyIdeOnly(rows, homeDir = os.homedir()) {
  const pending = rows.filter(row => row.agent === 'agy' && !row.structured);
  if (!pending.length) return;
  let has = id => hasAgyCliConversation(id, homeDir);
  if (pending.length > 2) {
    const normalize = process.platform === 'win32' ? name => name.toLowerCase() : name => name;
    try {
      const files = await fs.promises.readdir(path.join(homeDir, '.gemini', 'antigravity-cli', 'conversations'));
      const ids = new Set();
      for (const file of files) {
        const match = /^([a-fA-F0-9-]+)\.(?:pb|db)$/.exec(normalize(file));
        if (match) ids.add(match[1]);
      }
      has = id => ids.has(normalize(String(id)));
    } catch (err) {
      // A directory can be searchable without granting permission to list it.
      if (err.code === 'ENOENT') has = () => false;
    }
  }
  for (const row of pending) if (!has(row.sessionId)) row.ideOnly = true;
}

function sessionFromLog(text, pid) {
  const idPattern = /\b(?:Created|Streaming|Full redraw completed.*?for|Sending user message to)\s+conversation\s+([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/i;
  for (const line of text.trimEnd().split('\n').reverse()) {
    if (pid && Number(/^[A-Z]\d{4}\s+\S+\s+(\d+)\s/.exec(line)?.[1]) !== pid) continue;
    const id = idPattern.exec(line)?.[1];
    if (id) return id;
  }
  return null;
}

function readSession(file, pid) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const bytes = Buffer.alloc(Math.min(size, 256 * 1024));
    const count = fs.readSync(fd, bytes, 0, bytes.length, size - bytes.length);
    return sessionFromLog(bytes.toString('utf8', 0, count), pid);
  } catch { return null; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}
const AGY_BUSY_RE = /esc to (?:cancel|interrupt)|ctrl\+c to (?:cancel|interrupt|stop)|[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]|(?:thinking|working|running|generating)(?:\.\.\.|…)/i;
const AGY_COMMAND_PROGRESS_RE = /^[ \t]*[\u2801-\u28ff][ \t]+Running command(?:\.\.\.|…)(?:[ \t]+\d+\S*)?[ \t]*$/im;
const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

function stripAnsi(s) {
  return String(s || '').replace(ANSI_RE, '');
}

function agyStatusFromScreen(screen, { exited = null, background = false, lastOutputAt = 0, lastResizeAt = 0, spawnedAt = 0, now = Date.now() } = {}) {
  if (exited !== null) return 'exited';
  const raw = stripAnsi(screen);
  const tail = raw.split(/\r?\n/).slice(-8).join('\n');
  const hasCancel = /esc to (?:cancel|interrupt)|ctrl\+c to (?:cancel|interrupt|stop)/i.test(tail);
  const hasPrompt = /^\s*>\s*$/m.test(tail);
  if (background || AGY_COMMAND_PROGRESS_RE.test(tail)) return 'busy';
  if (hasPrompt && !hasCancel) return 'idle';
  if (AGY_BUSY_RE.test(raw)) return 'busy';
  // Expiring the startup/resize window must not turn the same old output into new activity.
  const streaming = lastOutputAt && lastOutputAt - (spawnedAt || 0) > 3500 &&
    (!lastResizeAt || lastOutputAt - lastResizeAt >= 2500);
  if (streaming && now - lastOutputAt < 1800) return 'busy';
  return 'idle';
}

module.exports = { readSession, sessionFromLog, agyStatusFromScreen, stripAnsi, hasAgyCliConversation, markAgyIdeOnly };
