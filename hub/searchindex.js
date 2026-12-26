// Incremental full-text index over Claude Code transcripts (~/.claude/projects/**/*.jsonl) and
// Codex CLI rollouts (~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl).
// Keeps only user/assistant text + tool-call hints; re-reads only appended bytes.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { TranscriptDocuments, recordFolder, sortRecent } = require('./transcript-documents');
const addAgyWorkspaces = require('./agy-workspaces');

const CACHE_FILE = path.join(__dirname, '.search-cache.json.gz');
const { counters: codexCounters } = require('./codex-token-events');
const CACHE_VER = 11;
const { MAX_LINE, workState, codexEvidence, claudeEvidence, agyEvidence, finishWork } = require('./chat-work-result');
const { progressTranscript } = require('./chat-progress-transcript');
const { unwrapChatPrompt, expandChatPrompt } = require('./project-prompt');
const { fingerprint } = require('./project-history');

function userRecord(text) {
  if (text.length < 24000) return { text };
  const marker = text.match(/\[스케줄 실행 ID: [\w-]+\]\s*$/)?.[0].trim();
  return { text: text.slice(0,24000), promptDigest: fingerprint(text), ...(marker && { scheduleMarker: marker }) };
}

const emptyTokens = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 });
// Empty session counters also start at zero. Preserve explicit zero usage from a provider.
function markReportedZero(tokens, usage) {
  if (!tokens.total && (usage.total_tokens === 0 || (usage.input_tokens === 0 && usage.output_tokens === 0))) tokens.reported = true;
  return tokens;
}
function normalizeTokens(t) {
  if (!t || typeof t !== 'object') return emptyTokens();
  const input = Math.max(0, Number(t.input) || 0);
  const output = Math.max(0, Number(t.output) || 0);
  const cacheRead = Math.max(0, Number(t.cacheRead) || 0);
  const cacheWrite = Math.max(0, Number(t.cacheWrite) || 0);
  const total = Math.max(input + output + cacheRead + cacheWrite, Number(t.total) || 0);
  return { input, output, cacheRead, cacheWrite, total };
}
const {addUsage,observeUsage}=require('./smart-usage');


function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => {
    if (c.type === 'text') return c.text;
    if (c.type === 'tool_use') {
      const inp = c.input || {};
      if (c.name === 'AskUserQuestion' && Array.isArray(inp.questions) && inp.questions.length) {
        return inp.questions.map((q) => {
          const opts = Array.isArray(q.options) ? q.options.map((o) => o.label).filter(Boolean) : [];
          return `❓ ${q.question || q.header || '질문'}${opts.length ? ` [${opts.join(' / ')}]` : ''}`;
        }).join('\n');
      }
      const hint = inp.command || inp.file_path || inp.pattern || inp.description || inp.url || inp.query || '';
      return `⚙ ${c.name}${hint ? ': ' + String(hint).slice(0, 300) : ''}`;
    }
    return null;
  }).filter(Boolean).join('\n');
}
const isNoise = (t) => /^<(command|local-command|system-reminder)/.test(t.trim());

function claudeCommandNote(rawText) {
  const s = String(rawText || '').trim();
  const cmdM = /<command-name>\s*(\/[^\s<]+)\s*<\/command-name>/i.exec(s);
  if (cmdM) {
    const cmd = cmdM[1].trim();
    if (/^\/(model|effort|plan|permissions|fast|mode|status|approvals|reasoning|sandbox)$/i.test(cmd)) {
      const argsM = /<command-args>\s*([\s\S]*?)\s*<\/command-args>/i.exec(s);
      const args = argsM ? argsM[1].trim() : '';
      return `⚙ [터미널 명령] ${cmd}${args ? ` ${args}` : ''}`;
    }
    return null;
  }
  const outM = /<local-command-stdout>\s*([\s\S]*?)\s*<\/local-command-stdout>/i.exec(s);
  if (outM) {
    const out = outM[1].replace(/\s+/g, ' ').trim();
    if (out && out.length <= 400 && !/^Dismissed$/i.test(out)) {
      return `⚙ [터미널 상태] ${out}`;
    }
  }
  return null;
}

function claudeToolResultNote(e) {
  if (!e || e.type !== 'user') return null;
  const ansObj = e.toolUseResult?.answers;
  if (ansObj && typeof ansObj === 'object' && !Array.isArray(ansObj)) {
    const entries = Object.entries(ansObj).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
    if (entries.length) return `✓ 선택/응답: ${entries.join(' | ').slice(0, 1200)}`;
  }
  const content = e.message?.content;
  if (Array.isArray(content)) {
    for (const c of content) {
      if (c?.type === 'tool_result' && typeof c.content === 'string') {
        const txt = c.content.trim();
        if (/^User has answered your questions:/i.test(txt)) {
          return `✓ 선택/응답: ${txt.replace(/^User has answered your questions:\s*/i, '').slice(0, 1200)}`;
        }
      }
    }
  }
  return null;
}

// ---- Codex rollouts ----
const CODEX_ROOT = path.join(process.env.CODEX_HOME || path.join(require('os').homedir(), '.codex'), 'sessions');
const isCodexFile = (f) => /^rollout-.*\.jsonl$/.test(path.basename(f));
// rollout-2026-10-26T14-29-50-<session uuid>.jsonl → the uuid (what `codex resume <id>` takes)
const codexIdOf = (f) => { const m = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i.exec(f); return m ? m[1] : path.basename(f, '.jsonl'); };
// injected context, not something the user typed
const codexNoise = (t) => /^\s*<(environment_context|user_instructions|skills_instructions|permissions|collaboration_mode|turn_aborted|subagent|external_codex_apps_|in-app-browser|system_instruction|tools)/.test(t)
  || /^\s*(# AGENTS\.md|# Files mentioned by the user:|## Referenced ChatGPT conversation:|\[\{"questionItemId":)/i.test(t);
// Bulk automation folders (headless `claude -p` workers such as llm3d-work-slot0..5) hold thousands of
// transcripts; stat-ing them froze the server on 11-18. Same rule as routes-sessions.js recentSessions.
const BULK_TRANSCRIPT_DIR = /-work-slot\d+$/i;
function cleanPromptTitle(raw) {
  let s = String(raw || '').replace(/<external_codex_apps_[^>]*>[\s\S]*?<\/external_codex_apps_[^>]*>/gi, '').trim();
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let skipBlock = false;
  for (const l of lines) {
    if (/^#{1,3}\s*(Referenced ChatGPT|Files mentioned by the user|Context from|Active file|Open files)/i.test(l)) { skipBlock = true; continue; }
    if (skipBlock) {
      if (/^[-*]\s+/.test(l) || /^`[^`]+`$/.test(l) || /^https?:\/\//i.test(l) || /^[A-Za-z]:\\/.test(l) || /^#{1,3}\s+/.test(l) || /^>/.test(l)) continue;
      skipBlock = false;
    }
    if (/^<\/?[a-z_][\w-]*[^>]*>$/i.test(l)) continue;
    return l.slice(0, 160);
  }
  return '';
}
function codexText(content) {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : '';
  return content.map((c) => (c.type === 'input_text' || c.type === 'output_text' || c.type === 'text' ? c.text : null)).filter(Boolean).join('\n');
}
function codexToolCall(type) {
  return type === 'function_call' || type === 'custom_tool_call' || type === 'local_shell_call';
}
/** one rollout line → {cwd?, auto?, msg?: {role, text, ts}, limit?} */
function codexLine(e) {
  const pl = e.payload || {};
  if (e.type === 'session_meta') {
    const srcText = typeof pl.source === 'string' ? pl.source : JSON.stringify(pl.source || '');
    const isSub = !!(pl.source && typeof pl.source === 'object' && pl.source.subagent) || /subagent/i.test(srcText);
    return { cwd: pl.cwd || null, auto: isSub || /exec/i.test(`${pl.originator || ''} ${srcText}`) };
  }
  if (e.type === 'turn_context') {
    const mode = (typeof pl.collaboration_mode === 'object' ? pl.collaboration_mode?.mode : pl.collaboration_mode) || pl.approval_policy || '';
    const effort = pl.effort || pl.reasoning_effort || '';
    const model = pl.model || '';
    return {
      ...(pl.cwd ? { cwd: pl.cwd } : {}),
      ...((model || effort || mode) ? { turnCtx: { model: String(model), effort: String(effort), mode: String(mode) } } : {}),
    };
  }
  if (e.type === 'event_msg' && pl.type === 'token_count' && pl.info?.total_token_usage) {
    const u = pl.info.total_token_usage;
    const [rawIn, cached, cacheWrite, output] = codexCounters(u, pl.info.last_usage_includes_reasoning);
    const input = Math.max(0, rawIn - cached);
    const total = Number(u.total_tokens) || (rawIn + output);
    return { tokens: markReportedZero(normalizeTokens({ input, output, cacheRead: cached, cacheWrite, total }), u) };
  }
  if (e.type === 'event_msg' && pl.type === 'error' && /usage limit|rate limit|429/i.test(pl.message || '')) return { limit: { ts: e.timestamp, text: String(pl.message).slice(0, 200) } };
  if (e.type !== 'response_item') return {};
  if (pl.type === 'message' && (pl.role === 'user' || pl.role === 'assistant')) {
    const text = codexText(pl.content);
    if (!text || (pl.role === 'user' && codexNoise(text))) return {};
    return { msg: { role: pl.role, text, ts: e.timestamp } };
  }
  if (pl.type === 'function_call_output') {
    try {
      const out = typeof pl.output === 'string' ? JSON.parse(pl.output) : pl.output;
      if (out?.answers && typeof out.answers === 'object') {
        const parts = Object.entries(out.answers).map(([k, v]) => {
          const val = Array.isArray(v?.answers) ? v.answers.join(', ') : Array.isArray(v) ? v.join(', ') : (v?.answer ?? v);
          return `${k}: ${typeof val === 'object' ? JSON.stringify(val) : val}`;
        });
        if (parts.length) return { msg: { role: 'user', text: `✓ 선택/응답: ${parts.join(' | ').slice(0, 1200)}`, ts: e.timestamp } };
      }
    } catch {}
    return {};
  }
  if (codexToolCall(pl.type)) {
    const rawArgs = pl.arguments ?? pl.action ?? pl.input ?? '';
    if (pl.name === 'request_user_input') {
      try {
        const a = typeof rawArgs === 'string' ? JSON.parse(rawArgs) : rawArgs;
        if (Array.isArray(a?.questions) && a.questions.length) {
          const qTxt = a.questions.map((q) => {
            const opts = Array.isArray(q.options) ? q.options.map((o) => o.label).filter(Boolean) : [];
            return `❓ ${q.question || q.header || '질문'}${opts.length ? ` [${opts.join(' / ')}]` : ''}`;
          }).join('\n');
          return { msg: { role: 'assistant', text: qTxt, ts: e.timestamp } };
        }
      } catch {}
    }
    let hint = '';
    if (typeof rawArgs === 'string') {
      try {
        const a = JSON.parse(rawArgs);
        hint = [].concat(a.command || a.cmd || a.path || a.query || a.file_path || '').join(' ');
      } catch {
        const cmdM = /(?:cmd|command|path|file_path|query)\s*:\s*"([^"]+)"/.exec(rawArgs);
        hint = cmdM ? cmdM[1] : rawArgs.replace(/\s+/g, ' ').trim();
      }
    } else if (rawArgs && typeof rawArgs === 'object') {
      hint = [].concat(rawArgs.command || rawArgs.cmd || rawArgs.path || rawArgs.query || rawArgs.file_path || '').join(' ');
    }
    return { msg: { role: 'assistant', text: `⚙ ${pl.name || pl.type}${hint ? ': ' + String(hint).slice(0, 300) : ''}`, ts: e.timestamp } };
  }
  return {};
}

// ---- Antigravity transcripts ----
const AGY_ROOT = path.join(require('os').homedir(), '.gemini', 'antigravity', 'brain');
const AGY_ROOTS = ['antigravity', 'antigravity-cli', 'antigravity-ide']
  .map(name => path.join(require('os').homedir(), '.gemini', name, 'brain'));
const isAgyFile = (f) => /[\\/]\.system_generated[\\/]logs[\\/]transcript(?:_full)?\.jsonl$/i.test(f);
const agyIdOf = (f) => path.basename(path.resolve(path.dirname(f), '..', '..'));
const transcriptId = file => isCodexFile(file) ? codexIdOf(file) : isAgyFile(file) ? agyIdOf(file) : path.basename(file, '.jsonl');
function agyUserText(raw) {
  let s = String(raw || '');
  const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(s);
  s = m ? m[1].trim() : s.replace(/<ADDITIONAL_METADATA>[\s\S]*$/i, '').replace(/<USER_SETTINGS_CHANGE>[\s\S]*$/i, '').trim();
  const stripped = s.replace(/@\[[^\]]+\]\s*/g, '').trim();
  return stripped || s.replace(/@\[([^\]]+)\]/g, (_, p) => path.basename(p)).trim();
}
function agySettingsNote(raw) {
  const m = /<USER_SETTINGS_CHANGE>\s*([\s\S]*?)\s*<\/USER_SETTINGS_CHANGE>/i.exec(String(raw || ''));
  if (!m) return null;
  const txt = m[1].replace(/\s+/g, ' ').trim();
  const ch = /changed setting\s+`([^`]+)`\s+from\s+(.+?)\s+to\s+([^.]+)/i.exec(txt);
  if (ch) return `⚙ [설정 변경] ${ch[1]}: ${ch[2]} → ${ch[3]}`;
  return txt ? `⚙ [설정 변경] ${txt.slice(0, 240)}` : null;
}
function agyLine(e) {
  if (e.type === 'USER_INPUT') {
    const raw = String(e.content || '');
    const m = /@\[([A-Za-z]:\\[^\]\r\n]+|\/[^\]\r\n]+)\]/.exec(raw);
    const cwd = m ? m[1].trim() : null;
    const text = agyUserText(raw);
    const settingsNote = agySettingsNote(raw);
    return {
      ...(cwd ? { cwd } : {}),
      ...(text ? { msg: { role: 'user', text, ts: e.created_at } } : {}),
      ...(settingsNote ? { settingsNote } : {}),
    };
  }
  if (e.type === 'PLANNER_RESPONSE') {
    const hasTok = e.input_tokens != null || e.output_tokens != null || e.cache_read_tokens != null;
    const tokStep = hasTok ? {
      key: String(e.step_index ?? e.created_at ?? Math.random()),
      input: Math.max(0, Number(e.input_tokens) || 0),
      output: Math.max(0, Number(e.output_tokens) || 0),
      cacheRead: Math.max(0, Number(e.cache_read_tokens) || 0),
      cacheWrite: Math.max(0, Number(e.cache_write_tokens) || 0),
    } : null;
    const msg = typeof e.content === 'string' && e.content.trim() ? { role: 'assistant', text: e.content.trim(), ts: e.created_at } : null;
    return { ...(msg ? { msg } : {}), ...(tokStep ? { tokStep } : {}) };
  }
  return {};
}

class SearchIndex {
  constructor(root, codexRoot = CODEX_ROOT, agyRoot = AGY_ROOTS) {
    this.root = root;
    this.codexRoot = codexRoot;
    this.agyRoot = agyRoot;
    this.docs = new TranscriptDocuments(); // sessionId -> {file, offset, mtime, cwd, title, firstPrompt, msgs:[{role,text,ts}]}
    this.fileUpdates = new Map();
    this.ready = false;
    this.building = null;
    this.dirty = false;
    this.load();
  }

  load() {
    try {
      const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(CACHE_FILE)).toString('utf8'));
      if (j.v === CACHE_VER) {
        for (const d of j.docs) {
          if (Array.isArray(d.msgs)) {
            // Re-index only legacy transcripts which may contain clipped user input.
            if (d.msgs.some(m => m.role === 'user' && m.text?.length === 24000 && !m.promptDigest) &&
                d.file && fs.existsSync(d.file)) { this.dirty = true; continue; }
            for (const m of d.msgs) {
              if (m?.role === 'user' && typeof m.text === 'string' && m.text.startsWith('Read the entire UTF-8 file at "')) {
                const unwrapped = unwrapChatPrompt(m.text);
                if (unwrapped !== m.text) {
                  Object.assign(m, userRecord(unwrapped));
                  this.dirty = true;
                }
              }
            }
          }
          if (typeof d.firstPrompt === 'string' && d.firstPrompt.startsWith('Read the entire UTF-8 file at "')) {
            const firstUser = d.msgs?.find((m) => m?.role === 'user' && m.text);
            if (firstUser) {
              d.firstPrompt = cleanPromptTitle(firstUser.text);
              this.dirty = true;
            }
          }
          this.docs.set(d.id, d);
        }
      }
    } catch {}
  }

  // The cache only speeds up the next start: write it at most every 5 minutes (force: on shutdown).
  // A forced shutdown snapshot supersedes any pending asynchronous write.
  save(force = false) {
    if (!this.dirty && !(force && this.saving)) return;
    if (!force && (this.saving || Date.now() - (this.savedAt || 0) < 5 * 60e3)) return;
    const docs = [...this.docs.values()];
    this.dirty = false;
    this.savedAt = Date.now();
    if (force) {
      this.saving = null;
      fs.writeFileSync(CACHE_FILE, zlib.gzipSync(JSON.stringify({ v: CACHE_VER, docs })));
      return;
    }
    const ticket = this.saving = {};
    require('./search-cache-save')(CACHE_FILE, CACHE_VER, docs, () => this.saving === ticket)
      .catch(() => { if (this.saving === ticket) this.dirty = true; })
      .finally(() => { if (this.saving === ticket) this.saving = null; });
  }

  watchFiles(onTranscript) {
    const roots = [this.root, this.codexRoot, ...[].concat(this.agyRoot || [])].filter(Boolean);
    const pending = new Set();
    const watches = new Map();
    let timer, lastFlush = -Infinity;
    const flush = async () => {
      timer = null;
      lastFlush = performance.now();
      const batch = [...pending];
      pending.clear();
      const notified = new Set();
      for (const file of batch) {
        const full = isAgyFile(file) && path.join(path.dirname(file), 'transcript_full.jsonl');
        const target = full && fs.existsSync(full) ? full : file;
        try {
          // A watcher event can arrive after a running read has captured its byte limit.
          const reading = this.fileUpdates.get(target);
          if (reading) await reading.catch(() => {});
          await this.updateFile(target);
          const id = transcriptId(target);
          if (!notified.has(id) && this.docs.has(id)) {
            notified.add(id);
            onTranscript?.(id);
          }
        } catch { /* A subsequent change or reconciliation retries this file. */ }
      }
      this.save();
    };
    return () => {
      for (const root of roots) {
        if (watches.has(root)) continue;
        try {
          const watcher = fs.watch(root, { recursive: true, persistent: false }, (_event, name) => {
            if (!name) return;
            const file = path.join(root, name);
            if (root === this.root ? !file.endsWith('.jsonl') || BULK_TRANSCRIPT_DIR.test(name.split(/[\\/]/)[0])
              : root === this.codexRoot ? !isCodexFile(file) : !isAgyFile(file)) return;
            pending.add(file);
            // Flush a fresh burst early, but keep continuous indexing bounded.
            timer ||= setTimeout(flush, Math.max(120, 600 - (performance.now() - lastFlush)));
            timer.unref?.();
          });
          watches.set(root, watcher);
          watcher.on('error', () => { watcher.close(); watches.delete(root); });
        } catch { /* Reconnect on the next reconciliation. */ }
      }
      return () => {
        clearTimeout(timer);
        timer = null;
        pending.clear();
        for (const watcher of watches.values()) watcher.close();
        watches.clear();
      };
    };
  }

  async listFilesAsync(onIncomplete = () => {}) {
    const out = [];
    const check = error => { if (error.code !== 'ENOENT') onIncomplete(); };
    let dirs; try { dirs = await fs.promises.readdir(this.root); } catch (error) { check(error); dirs = []; }
    for (const d of dirs) {
      if (BULK_TRANSCRIPT_DIR.test(d)) continue; // bulk headless workers (thousands of transcripts, slow stat)
      const dir = path.join(this.root, d);
      let ents; try { ents = await fs.promises.readdir(dir); } catch (error) { check(error); continue; }
      for (const f of ents) if (f.endsWith('.jsonl')) out.push(path.join(dir, f));
    }
    const walk = async (dir, depth) => {
      let ents; try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (error) { check(error); return; }
      for (const e of ents) {
        if (e.isDirectory() && depth < 3) await walk(path.join(dir, e.name), depth + 1);
        else if (e.isFile() && isCodexFile(e.name)) out.push(path.join(dir, e.name));
      }
    };
    if (this.codexRoot) await walk(this.codexRoot, 0);
    for (const root of Array.isArray(this.agyRoot) ? this.agyRoot : [this.agyRoot].filter(Boolean)) {
      let adirs; try { adirs = await fs.promises.readdir(root, { withFileTypes: true }); } catch (error) { check(error); adirs = []; }
      for (const e of adirs) {
        if (!e.isDirectory() || !/^[0-9a-f-]{16,}$/i.test(e.name)) continue;
        const logsDir = path.join(root, e.name, '.system_generated', 'logs');
        const fullTf = path.join(logsDir, 'transcript_full.jsonl');
        const tf = path.join(logsDir, 'transcript.jsonl');
        try { await fs.promises.access(fullTf); out.push(fullTf); continue; } catch (error) { check(error); }
        try { await fs.promises.access(tf); out.push(tf); } catch (error) { check(error); }
      }
    }
    return out;
  }

  listFiles() {
    const out = [];
    // a fresh Claude Code install has no projects folder yet
    for (const d of fs.existsSync(this.root) ? fs.readdirSync(this.root) : []) {
      if (BULK_TRANSCRIPT_DIR.test(d)) continue;
      const dir = path.join(this.root, d);
      let ents; try { ents = fs.readdirSync(dir); } catch { continue; }
      for (const f of ents) if (f.endsWith('.jsonl')) out.push(path.join(dir, f));
    }
    return out;
  }

  // Parse bytes [doc.offset, size) of one file, appending complete lines only.
  updateFile(file, options) {
    const pending = this.fileUpdates.get(file);
    if (pending) return options?.workResults || options?.recoverProgress ? pending.then(() => this.updateFile(file, options)) : pending;
    const update = this.readFileUpdate(file, options).finally(() => this.fileUpdates.delete(file));
    this.fileUpdates.set(file, update);
    return update;
  }

  async readFileUpdate(file, { codexAnswers = false, workResults = false, recoverProgress } = {}) {
    const codex = isCodexFile(file);
    const agy = !codex && isAgyFile(file);
    const id = transcriptId(file);
    let st; try { st = await fs.promises.stat(file); } catch { return; }
    let doc = this.docs.get(id);
    // The displayed mtime can come from a message. Compare the original file metadata.
    if (doc?.file === file && (
      (doc.sourceIno && st.ino && doc.sourceIno !== st.ino) ||
      (doc.offset === st.size && (doc.sourceMtime == null ? st.mtimeMs > doc.mtime : st.mtimeMs !== doc.sourceMtime))
    )) doc = null;
    if (codex && recoverProgress===id) doc=null;
    // Upgrade only cached active Codex turns that used a single SMART cursor.
    if (codex && doc?._smart && !doc._smart.ids) doc = null;
    // Re-read only active SMART cursors from AGY builds that required a finish tool.
    if (agy && doc?._smart && doc._smart.agyReply === undefined) doc = null;
    if (codex && codexAnswers && doc && !doc.codexAnswers) doc = null;
    if (workResults && doc && doc.workIndexed !== 2) doc = null;
    const bestMtime = (d, stMs) => {
      for (let i = d.msgs.length - 1; i >= 0; i--) {
        const ts = Date.parse(d.msgs[i]?.ts || '');
        if (Number.isFinite(ts)) return Math.max(stMs, ts);
      }
      return stMs;
    };
    const bestUserAt = (d) => {
      for (let i = d.msgs.length - 1; i >= 0; i--) {
        if (d.msgs[i]?.role !== 'user') continue;
        const ts = Date.parse(d.msgs[i]?.ts || '');
        if (Number.isFinite(ts)) return ts;
      }
      return 0;
    };
    if (doc && doc.file === file && doc.offset === st.size) {
      doc.sourceMtime ??= st.mtimeMs;
      doc.sourceIno ??= st.ino;
      if (doc.lastUserAt === undefined) { doc.lastUserAt = bestUserAt(doc); this.docs.touch?.(doc); this.dirty = true; }
      return;
    }
    if (!doc || doc.file !== file || st.size < doc.offset) {
      doc = { id, file, offset: 0, mtime: 0, cwd: null, title: null, firstPrompt: null, auto: null, msgs: [], tokens: emptyTokens(), _tokMap: {}, agent: codex ? 'codex' : agy ? 'agy' : 'claude', ...(codex ? { codexAnswers: true } : {}) };
      doc.workIndexed = 2;
      this.docs.set(id, doc);
    }
    doc.sourceMtime = st.mtimeMs;
    doc.sourceIno = st.ino;
    if (!doc.tokens) doc.tokens = emptyTokens();
    if (!doc._tokMap) doc._tokMap = {};
    const end = st.size;
    if (end <= doc.offset) return; // empty file (e.g. truncated when the disk was full): nothing to read
    await new Promise((resolve) => {
      const stream = fs.createReadStream(file, { start: doc.offset, end: end - 1 });
      let consumed = doc.offset;
      const smart = progressTranscript(doc,this.onChatProgress);
      const goalBefore=doc._goalProgress;
      const activity=require('./chat-progress-activity');
      let activityChanged=false;
      const {goalEvent,goalTurn,goalActivity}=require('./chat-progress-goal');
      const remember=answer=>{
        if(this.onProjectResult&&answer?.text)
          this.onProjectResult(doc,answer)
            .catch(()=>console.warn('[project-memory] save failed'));
      };
      const pushMsg = (msg) => {
        if (msg.role === 'user') {
          doc.msgs.push({ ...msg, ...userRecord(expandChatPrompt(String(msg.text || ''))) });
          return;
        }
        const text = String(msg.text || '').slice(0, 24000);
        const last = doc.msgs[doc.msgs.length - 1];
        if (last && last.role === 'assistant' && msg.role === 'assistant' && last.text === text) return;
        doc.msgs.push({ ...msg, text });
      };
      const handleCodex = (lineBuf) => {
        // big tool outputs / reasoning blobs are skipped before JSON.parse
        const head = lineBuf.subarray(0, 300).toString('utf8');
        if (/"type":"compacted"/.test(head)) { doc._smartReset = consumed + 1; return; }
        if (!/"type":"(session_meta|turn_context|response_item|event_msg)"/.test(head)) return;
        const isAnswerOut = head.includes('"function_call_output"') && lineBuf.length < 32768 && lineBuf.includes('answers');
        const evidenceOutput = doc._work?.calls.length && lineBuf.length <= MAX_LINE && head.includes('"function_call_output"');
        if (!isAnswerOut && !evidenceOutput && head.includes('"type":"response_item"') && /"type":"(reasoning|function_call_output|custom_tool_call_output)"/.test(head)) return;
        let e; try { e = JSON.parse(lineBuf.toString('utf8')); } catch { return; }
        const p = e.payload || {};
        if (e.type==='event_msg' && p.type) goalEvent(doc,e);
        if (e.type === 'event_msg' && p.type === 'context_compacted') doc._smartReset = consumed + 1;
        if ((e.type === 'turn_context' || p.type === 'task_started') && p.turn_id && p.turn_id !== doc._codexTurn) {
          if (doc._smart?.turn && !doc._smart.waiting) smart.finish('unverified');
          doc._codexTurn = p.turn_id;
          doc._codexAnswer = null;
          doc._codexFinal = false;
          doc._work = workState();
        }
        if (doc._work && lineBuf.length <= MAX_LINE && (!p.turn_id || p.turn_id === doc._codexTurn)) {
          codexEvidence(doc._work, e, { offset: consumed, length: lineBuf.length });
          if(e.type==='response_item' && codexToolCall(p.type)){
            if(doc._smart && activity.record(doc,e.timestamp))activityChanged=true;
            if(doc._goalActive)goalActivity(doc,e);
          }
        }
        if (doc._smart && e.type === 'event_msg' && (!p.turn_id || p.turn_id === doc._codexTurn)) {
          if (['task_complete','turn_complete'].includes(p.type)) smart.finish('done',doc._codexAnswer != null);
          else if (p.type === 'turn_aborted') smart.finish('stopped');
          else if (p.type === 'error' && !p.will_retry) smart.finish('failed');
        }
        if (e.type === 'event_msg' && p.type === 'task_complete' && p.turn_id && p.turn_id === doc._codexTurn && doc._codexAnswer != null) {
          doc.msgs[doc._codexAnswer].codexTurnId = p.turn_id;
          remember(doc.msgs[doc._codexAnswer]);
          const result = finishWork(doc._work, consumed);
          if (result) doc.msgs[doc._codexAnswer].workResult = result;
          doc._codexAnswer = null;
          doc._work = null;
        }
        if (e.type==='session_meta' && !doc.createdAt && typeof p.timestamp==='string') doc.createdAt=p.timestamp;
        const r = codexLine(e);
        if (r.cwd && !doc.cwd) recordFolder(this.docs,doc,r.cwd);
        if (r.turnCtx) {
          if (!doc._lastCtx) {
            doc._lastCtx = r.turnCtx;
          } else {
            const diff = [];
            if (r.turnCtx.model && r.turnCtx.model !== doc._lastCtx.model) {
              if (doc._lastCtx.model) doc._smartReset = consumed + 1;
              diff.push(`모델: ${r.turnCtx.model}`); doc._lastCtx.model = r.turnCtx.model;
            }
            if (r.turnCtx.effort && r.turnCtx.effort !== doc._lastCtx.effort) { diff.push(`추론: ${r.turnCtx.effort}`); doc._lastCtx.effort = r.turnCtx.effort; }
            if (r.turnCtx.mode && r.turnCtx.mode !== doc._lastCtx.mode) { diff.push(`모드: ${r.turnCtx.mode}`); doc._lastCtx.mode = r.turnCtx.mode; }
            if (diff.length) doc.msgs.push({ role: 'assistant', text: `⚙ [설정 변경] ${diff.join(' · ')}`, ts: e.timestamp });
          }
        }
        if (r.auto !== undefined && doc.auto === null) doc.auto = r.auto;
        if (r.limit) doc.limit = r.limit;
        if (r.tokens && r.tokens.total >= (doc.tokens?.total || 0)) {
          const current = doc._smart;
          if (current?.turn && current.turn === doc._codexTurn && (!p.turn_id || p.turn_id === current.turn) &&
              current.ids?.length === 1 && r.tokens.total > doc.tokens.total) {
            const input = r.tokens.input - doc.tokens.input;
            const cached = r.tokens.cacheRead - doc.tokens.cacheRead;
            const output = r.tokens.output - doc.tokens.output;
            const delta = input + cached + output;
            if (Math.min(input,cached,output) >= 0 && delta > 0) {
              const cost = require('./codex-token-estimate').requestCost(doc._lastCtx?.model,input,cached,output);
              addUsage(doc,current.id,delta,cost);
            }
          }
          doc.tokens = r.tokens;
        }
        if (!r.msg) return;
        if (p.type === 'message') {
          if(r.msg.role==='user')goalTurn(doc,r.msg);
          r.msg.text = r.msg.role === 'user' ? smart.user(r.msg.text,r.msg) : smart.assistant(r.msg.text,e.timestamp);
          if(r.msg.role==='user' && doc._smart)activity.start(doc,r.msg);
          if (!r.msg.text.trim()) return;
        }
        if (p.type === 'function_call' && p.name === 'request_user_input') smart.wait();
        if (r.msg.role === 'assistant' && !r.msg.text.startsWith('⚙')) doc.limit = null;
        if (r.msg.role === 'user' && !doc.firstPrompt) {
          const clean = cleanPromptTitle(expandChatPrompt(r.msg.text));
          if (clean && !codexNoise(clean)) doc.firstPrompt = clean;
        }
        const next = doc.msgs.length;
        pushMsg(r.msg);
        if (doc.msgs.length > next && r.msg.role === 'assistant' && p.type === 'message' &&
            (p.phase === 'final_answer' || (!p.phase && !doc._codexFinal))) {
          doc._codexAnswer = next;
          doc._codexFinal = p.phase === 'final_answer';
        }
      };
      const handleAgy = (lineBuf) => {
        // Detect subagent child conversations: step 0 is a SYSTEM_MESSAGE with sender=<parent-id> and no USER_INPUT
        if (!doc.msgs.length && !doc.firstPrompt && lineBuf.includes('"SYSTEM_MESSAGE"') && lineBuf.includes('sender=')) {
          doc.auto = true;
          return;
        }
        // Fast raw-buffer pre-filter: skips large GENERIC / SYSTEM_MESSAGE lines before UTF-8 decode & JSON.parse
        // while preserving support for spaced or late "type" fields.
        if (!lineBuf.includes('USER_INPUT') && !lineBuf.includes('PLANNER_RESPONSE')
          && !(doc._work?.calls.length && lineBuf.length <= MAX_LINE
            && (lineBuf.includes('GENERIC') || lineBuf.includes('SYSTEM_MESSAGE')))) return;
        let e; try { e = JSON.parse(lineBuf.toString('utf8')); } catch { return; }
        const completed = doc._work && lineBuf.length <= MAX_LINE
          && agyEvidence(doc._work, e, { offset: consumed, length: lineBuf.length });
        const r = agyLine(e);
        const requestId = doc._smart?.id;
        if (r.msg?.role === 'user') r.msg.text = smart.user(r.msg.text,r.msg);
        if (e.type === 'PLANNER_RESPONSE' && e.source === 'MODEL') {
          const text = smart.agy(e,r.msg?.text);
          if (text?.trim()) r.msg.text = text;
          else delete r.msg;
        }
        if (e.type === 'PLANNER_RESPONSE' && Array.isArray(e.tool_calls)) {
          const reason = e.tool_calls.find(tool => tool.name === 'finish')?.args?.reason;
          if (typeof reason === 'string') doc._agyWorkReason = smart.assistant(reason).slice(0,4000);
        }
        if (completed) {
          smart.finish('done',doc._agyWorkAnswer != null || !!doc._agyWorkReason?.trim());
          doc.completedReply=String(consumed);
          const result = finishWork(doc._work, consumed);
          if (result) {
            if (doc._agyWorkAnswer == null) {
              pushMsg({ role: 'assistant', text: doc._agyWorkReason || '작업이 완료됐습니다.', ts: e.created_at });
              doc._agyWorkAnswer = doc.msgs.length - 1;
            }
            doc.msgs[doc._agyWorkAnswer].workResult = result;
          }
          doc._work = null;
          remember(doc.msgs[doc._agyWorkAnswer]||{text:doc._agyWorkReason});
          doc._agyWorkReason = '';
          doc._agyWorkAnswer = null;
        }
        if (r.cwd && !doc.cwd) recordFolder(this.docs,doc,r.cwd);
        if (r.tokStep) {
          doc.tokens = markReportedZero(observeUsage(doc,r.tokStep.key,r.tokStep,requestId),e);
        }
        if (r.settingsNote) {
          doc._smartReset = consumed + 1;
          doc.msgs.push({ role: 'assistant', text: r.settingsNote, ts: e.created_at });
        }
        if (!r.msg) return;
        if (r.msg.role === 'user') {
          doc._work = workState();
          doc._agyWorkAnswer = null;
          doc._agyWorkReason = '';
        }
        if (r.msg.role === 'user' && !doc.firstPrompt) doc.firstPrompt = cleanPromptTitle(expandChatPrompt(r.msg.text));
        pushMsg(r.msg);
        if (doc._work && r.msg.role === 'assistant' && doc.msgs.at(-1)?.role === 'assistant') {
          const result = finishWork(doc._work, consumed);
          if (doc._agyWorkAnswer != null && doc.msgs[doc._agyWorkAnswer].workResult?.pending) delete doc.msgs[doc._agyWorkAnswer].workResult;
          doc._agyWorkAnswer = doc.msgs.length - 1;
          if (result) doc.msgs[doc._agyWorkAnswer].workResult = { ...result, pending: true };
        }
      };
      const handle = codex ? handleCodex : agy ? handleAgy : (lineBuf) => {
        // Cheap pre-filter before JSON.parse; tool results / attachments can be MBs.
        // "type" sits near the start of user lines but near the end of assistant lines.
        const head = lineBuf.subarray(0, 400).toString('utf8') + lineBuf.subarray(Math.max(0, lineBuf.length - 600)).toString('utf8');
        const isMsg = head.includes('"type":"user"') || head.includes('"type":"assistant"');
        if (head.includes('"subtype":"compact_boundary"') || head.includes('"isCompactSummary":true')) doc._smartReset = consumed + 1;
        const isTitle = head.includes('"custom-title"') || head.includes('"type":"summary"') || head.includes('"type":"ai-title"');
        if (doc.auto === null) { const m = head.match(/"entrypoint":"([^"]*)"/); if (m) doc.auto = m[1].startsWith('sdk'); }
        if (!isMsg && !isTitle && doc.cwd) return;
        const s = lineBuf.toString('utf8');
        const hasToolAnswer = isMsg && s.includes('"tool_use_id"') && s.length < 32768 && (s.includes('"toolUseResult"') || s.includes('"answers"') || s.includes('User has answered'));
        const isToolResult = isMsg && s.includes('"tool_use_id"');
        if (isToolResult && !hasToolAnswer && (!doc._work?.calls.length || lineBuf.length > MAX_LINE)) { if (!doc.cwd) { const m = s.match(/"cwd":"((?:[^"\\]|\\.)*)"/); if (m) recordFolder(this.docs,doc,JSON.parse(`"${m[1]}"`)); } return; }
        let e; try { e = JSON.parse(s); } catch { return; }
        if (!doc.cwd) recordFolder(this.docs,doc,e.cwd);
        if (e.type === 'custom-title' && e.customTitle) { doc.title = e.customTitle; doc.titleKind = 'custom'; }
        // Claude Code's own session name: used until the user renames it, never over a custom title or summary
        else if (e.type === 'ai-title' && e.aiTitle && (!doc.title || doc.titleKind === 'ai')) { doc.title = e.aiTitle; doc.titleKind = 'ai'; }
        else if (e.type === 'summary' && e.summary && (!doc.title || doc.titleKind === 'ai')) { doc.title = e.summary; doc.titleKind = 'summary'; }
        if ((e.type !== 'user' && e.type !== 'assistant') || e.isMeta || e.isSidechain) return;
        if (doc._work && lineBuf.length <= MAX_LINE) claudeEvidence(doc._work, e, { offset: consumed, length: lineBuf.length });
        if (isToolResult) {
          const ansNote = hasToolAnswer ? claudeToolResultNote(e) : null;
          if (ansNote) doc.msgs.push({ role: 'user', text: ansNote, ts: e.timestamp });
          return;
        }
        if (e.type === 'assistant' && e.message?.usage) {
          const u = e.message.usage;
          const mkey = String(e.message.id || e.uuid || e.timestamp || doc.msgs.length);
          doc.tokens = markReportedZero(observeUsage(doc,mkey,{
            input:u.input_tokens,output:u.output_tokens,
            cacheRead:u.cache_read_input_tokens,cacheWrite:u.cache_creation_input_tokens,
          },doc._smart?.id),u);
        }
        let content = e.message?.content;
        if (doc._smart && e.type === 'assistant' && !e.isApiErrorMessage) {
          if (typeof content === 'string') content = smart.assistant(content);
          else if (Array.isArray(content)) content = content.map(block => {
            if (block.type === 'tool_use' && block.name === 'AskUserQuestion') smart.wait();
            return block.type === 'text' ? {...block,text:smart.assistant(block.text)} : block;
          });
        }
        let text = textOf(content);
        const requestMeta={};
        if (e.type === 'user' && !e.isCompactSummary && !isNoise(text)) text = smart.user(text,requestMeta);
        if (e.type === 'assistant' && doc._smart) {
          if (e.isApiErrorMessage || e.error || e.apiErrorStatus) smart.finish('failed');
          else if (e.message?.stop_reason === 'end_turn') smart.finish('done',!!text.trim());
        }
        // usage-limit state: set by a 429 error turn, cleared by the next real reply
        if (e.type === 'assistant') {
          if (e.error === 'rate_limit' || e.apiErrorStatus === 429) doc.limit = { ts: e.timestamp, text: (text || '').slice(0, 200) };
          else if (!e.isApiErrorMessage && text) doc.limit = null;
        }
        if (!text?.trim()) return;
        if (isNoise(text)) {
          const cmdNote = claudeCommandNote(text);
          if (cmdNote) doc.msgs.push({ role: 'assistant', text: cmdNote, ts: e.timestamp });
          return;
        }
        if (e.type === 'user' && !doc.firstPrompt && !e.isCompactSummary && !text.startsWith('This session is being continued') && !text.startsWith('⚙')) { const c = cleanPromptTitle(expandChatPrompt(text)); if (c && !isNoise(c)) doc.firstPrompt = c; }
        if (e.type === 'user' && !e.isCompactSummary) doc._work = workState();
        pushMsg({ ...requestMeta, role: e.type, text, ts: e.timestamp });
        if (e.type === 'assistant' && e.message?.stop_reason === 'end_turn' && !e.isApiErrorMessage) {
          if(!e.error && !e.apiErrorStatus && text.trim()){
            doc.completedReply=String(consumed);
            remember(doc.msgs.at(-1));
          }
          const result = finishWork(doc._work, consumed);
          if (result) doc.msgs.at(-1).workResult = result;
          doc._work = null;
        }
      };
      stream.on('data', require('./jsonl-lines')(line => {
        handle(line);
        consumed += line.length + 1;
      }));
      if (codex) stream.on('data', () => this.docs.touch?.(doc, false));
      stream.on('end', () => {
        doc.offset = consumed;
        resolve();
        if(activityChanged || goalBefore!==doc._goalProgress) this.onGoalProgress?.(doc.id);
      });
      stream.on('error', resolve);
    });
    const previous = doc.lastUserAt || doc.mtime;
    doc.mtime = bestMtime(doc, st.mtimeMs);
    doc.lastUserAt = bestUserAt(doc);
    this.docs.touch?.(doc, previous !== (doc.lastUserAt || doc.mtime));
    this.dirty = true;
  }

  // Refresh everything (only changed files do work). Concurrent callers share one pass.
  refresh() {
    if (this.building) return this.building;
    this.building = (async () => {
      let complete = true;
      const files = await this.listFilesAsync(() => { complete = false; });
      const live = new Set(files.map(transcriptId));
      if (complete) for (const [id, doc] of this.docs) {
        if (!live.has(id) && !fs.existsSync(doc.file)) { this.docs.delete(id); this.dirty = true; }
      }
      this.progress = { done: 0, total: files.length };
      for (const f of files) { await this.updateFile(f); this.progress.done++; }
      addAgyWorkspaces(Array.isArray(this.agyRoot) ? this.agyRoot : [this.agyRoot].filter(Boolean), this.docs);
      this.ready = true;
      this.save();
    })().finally(() => { this.building = null; });
    return this.building;
  }

  get(id) { return this.docs.get(id); }

  recent(limit = 40, includeAuto = false, agent = '', hidden = new Set(), projectSessions = new Set()) {
    const rows = [];
    const count = Math.trunc(limit) || 0;
    if (!count) return rows;
    for (const d of this.docs.recentOrder || sortRecent(this.docs)) {
      if (hidden.has(d.id) || !d.msgs.length || (!includeAuto && d.auto && !projectSessions.has(d.id))
          || (agent && (d.agent || 'claude') !== agent)) continue;
      rows.push({ sessionId: d.id, agent: d.agent || 'claude', cwd: d.cwd, title: d.title,
        firstPrompt: d.firstPrompt, mtime: d.mtime, lastUserAt: d.lastUserAt || 0, auto: !!d.auto });
      if (rows.length === count) break;
    }
    return count < 0 ? rows.slice(0, count) : rows;
  }

  search(q, { role = 'all', limitSessions = 60, perSession = 6, session = '', after = -1, includeAuto = false, cwd = '', agent = '', hidden = new Set(), since = 0, until = 0, codeOnly = false, regex = false } = {}) {
    const rawQ = String(q || '').trim();
    if (!rawQ) return [];
    let regexObj = null;
    if (regex) {
      if (rawQ.length > 120) {
        const err = new Error('정규식 길이는 120자 이하여야 합니다.');
        err.code = 'INVALID_REGEX';
        throw err;
      }
      try {
        regexObj = new RegExp(rawQ, 'i');
      } catch (cause) {
        const err = new Error('정규식 문법이 올바르지 않습니다.');
        err.code = 'INVALID_REGEX';
        err.cause = cause;
        throw err;
      }
    }
    const terms = regex ? [] : rawQ.toLowerCase().split(/\s+/).filter(Boolean);
    if (!regex && !terms.length) return [];
    const results = [];
    const cwdLow = cwd.toLowerCase();
    // A query that looks like a session id (or its prefix) finds that session itself.
    const idTerms = !regex ? terms.filter((t) => /^[0-9a-f][0-9a-f-]{5,35}$/.test(t)) : [];
    const idHits = [];
    if (idTerms.length && !session) {
      for (const d of this.docs.values()) {
        if (!hidden.has(d.id) && idTerms.some((t) => d.id.startsWith(t))) {
          idHits.push({ sessionId: d.id, agent: d.agent || 'claude', auto: !!d.auto, title: d.title, firstPrompt: d.firstPrompt, cwd: d.cwd, mtime: d.mtime,
            total: d.msgs.length, idMatch: true, hits: d.msgs.slice(-2).map((m, k) => ({ i: Math.max(0, d.msgs.length - 2) + k, role: m.role, ts: m.ts, snippet: snippet(m.text, m.text.toLowerCase(), []) })) });
        }
      }
    }
    const minTs = Number(since) > 0 ? Number(since) : 0;
    const maxTs = Number(until) > 0 ? Number(until) : 0;
    for (const d of this.docs.values()) {
      if ((session && d.id !== session) || hidden.has(d.id) || (d.auto && !includeAuto)) continue;
      if (agent && (d.agent || 'claude') !== agent) continue;
      if (cwdLow && !(d.cwd || '').toLowerCase().includes(cwdLow)) continue;
      if (minTs && (d.mtime || 0) < minTs) continue;
      const meta = `${d.title || ''} ${d.cwd || ''}`.toLowerCase();
      const hits = [];
      let total = 0;
      for (let i = 0; i < d.msgs.length; i++) {
        const m = d.msgs[i];
        if (role === 'user' && m.role !== 'user') continue;
        if (role === 'assistant' && m.role !== 'assistant') continue;
        const msgTs = Number(m.ts || d.mtime || 0);
        if (minTs && msgTs < minTs) continue;
        if (maxTs && msgTs > maxTs) continue;
        if (codeOnly && !String(m.text || '').includes('```')) continue;
        const low = m.text.toLowerCase();
        if (regexObj) {
          if (!regexObj.test(m.text)) continue;
        } else {
          // every term must appear in the message, or in the session title/folder
          if (!terms.every((t) => low.includes(t) || meta.includes(t))) continue;
          if (!terms.some((t) => low.includes(t))) continue;
        }
        total++;
        if (i > after && hits.length < perSession) hits.push({ i, role: m.role, ts: m.ts, snippet: snippet(m.text, low, terms, regexObj) });
      }
      if (total) results.push({ sessionId: d.id, agent: d.agent || 'claude', auto: !!d.auto, title: d.title, firstPrompt: d.firstPrompt, cwd: d.cwd, mtime: d.mtime, total, hits });
    }
    results.sort((a, b) => b.mtime - a.mtime);
    const idSet = new Set(idHits.map((h) => h.sessionId));
    return [...idHits, ...results.filter((r) => !idSet.has(r.sessionId))].slice(0, limitSessions);
  }
}

function snippet(text, low, terms, regexObj = null) {
  let pos = -1;
  if (regexObj) {
    const m = regexObj.exec(text);
    if (m) pos = m.index;
  } else {
    for (const t of terms) { const p = low.indexOf(t); if (p >= 0 && (pos < 0 || p < pos)) pos = p; }
  }
  const a = Math.max(0, pos - 90), b = Math.min(text.length, pos + 190);
  return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ') + (b < text.length ? '…' : '');
}

module.exports = { SearchIndex, textOf, isNoise, claudeCommandNote, claudeToolResultNote, isCodexFile, codexIdOf, codexLine, CODEX_ROOT, isAgyFile, agyIdOf, agyLine, AGY_ROOT, cleanPromptTitle, BULK_TRANSCRIPT_DIR };
