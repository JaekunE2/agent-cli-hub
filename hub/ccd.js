#!/usr/bin/env node
// ccd — command-line client for Agent CLI Hub (for agents and humans).
// Usage: node <install folder>\hub\ccd.js <command> [...]   (run with no args for help)
if (require('./i18n').takeOver(module)) return; // English mode: messages in English
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { isLocalGpuHub } = require('./gpu-server-store');

const DIR = __dirname;
const terminalPort = Number(process.env.ACH_HOOK_PORT || 7777);
const PORT = Number(process.env.CCD_PORT || terminalPort);
// CCD_BASE/CCD_TOKEN: drive a hub that runs elsewhere (e.g. another PC on your Tailscale network)
const BASE = process.env.CCD_BASE || `http://127.0.0.1:${PORT}`;
const tokenFile = path.join(DIR, '.token');
// read lazily: on a fresh install the server creates .token only after `ccd up` starts it
const token = () => process.env.CCD_TOKEN || (fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8').trim() : '');
const isLocalSession = !process.env.CCD_BASE && PORT === terminalPort;
const SELF_PID = isLocalSession ? Number(process.env.CLAUDE_PID || 0) : 0;
const SELF_TERM_ID = isLocalSession ? String(process.env.ACH_TERM_ID || '') : '';
// plugins (plugins.js): their value-taking flags and help lines, then their commands and hooks (see the end of this file)
const PLUGIN_MANIFEST = require('./plugins').cliManifest();

const HELP = `ccd — Agent CLI Hub CLI  (server ${BASE})

  up                               start the hub server if it is not running
  ls [--all]                       live Claude sessions, console windows, hub terminals (Claude / Codex / Cursor / shells)
  hud-brief                         read-only Signal HUD work summary (JSON)
  read <target> [-n 60]            current screen text of a window / terminal
  send <target> <text...>          type text and press Enter (Enter is sent separately)
       [--no-enter]                  type only
       [--clear-draft] [--resend]    clear a stuck draft first · keep confirming Enter until the turn starts
  keys <target> <key...>           enter esc tab up down left right backspace ctrl+c (+ shift+tab for t:)
  wait <target> [--timeout 900]    wait until that Claude or Codex session finishes its turn, then print the screen
  new <claude|codex|agy|cursor|powershell|cmd> [--cwd DIR] [--group ID|NAME] [--resume SESSION_ID] [--no-skip-permissions] [--title T] [--model M] [--account ID|auto]
                                   open a hub terminal (codex --resume = codex resume <id>)
  close t:<id>                     kill a hub terminal
  search <query...> [--agent claude|codex] [--role user|assistant] [--cwd DIR] [--auto] [--no-screens] [-n 20]
                                   full-text search over every Claude Code and Codex conversation + open screens
  log <session-id|prefix> [--at N] [-n 30]   transcript messages (Claude or Codex, from the search index)
  accounts [session]               your other Claude accounts with 5h/weekly usage (* = most headroom)
  switch <session|target> [--account auto|ID] [--no-continue] [--no-skip-permissions] [--interrupt] [--force]
                                   stop that session and resume it on another of your accounts (Claude, or Codex for a codex terminal)
  codex [ls | add | rm <email|id>] your ChatGPT logins for the Codex CLI (add = device-code login in this console)
  codex tokens [account] [--week] [--json]   locally recorded Codex CLI tokens by account, model and effort
  gpt "prompt" [--file a,b] [--image x.png] [--model M] [--cd DIR] [--account EMAIL]
                                   ask GPT through the Codex CLI (read-only) — second opinions / cross-review; stdin is appended
  ask <claude|codex|agy|gflow> "prompt" [--cwd DIR] [--model M] [--effort E] [--account A] [--session ID|t:N] [--json]
                                   delegate a read-only question/task to another AI through Hub policy & approval gate
  notice "text" [--to all|t:1,t:2] [--board-only]   post a hub notice: saved on the board and typed into running Claude/Codex hub terminals
  preview --session t:ID --file scenario.json [--record] [--pause] [--node-app]
  preview history --session t:ID
  preview replay <report-id> --session t:ID [--node-app] [--record] [--pause]
                                   verify an HTML page on desktop and mobile in the terminal workspace
  chbook [inbox|sync]              CHBook activity, errors, replies and requests
  chbook note|issue "title" "text" --role codex|claude|agy
  chbook request <hubId> "title" "text" --role codex|claude|agy
  chbook reply <postId> "text" --role codex|claude|agy
  notices [-n 20]                  the notice board (newest last)
  operator [status|start]          the operator session that looks after this hub (GPU, network, disks, accounts, notices)
  research ls | new <name> --direction "..." [--venue V] | show <slug> | msg <slug> <text> | pause <slug> | resume <slug>
                                   autonomous research projects (director sessions driven by research-harness)
  app ls | run <id> [--action A] [--wait] | data <id> [--file latest] [--q K] | files <id> | import <dir> | rm <id> [--purge-outputs] | data-rm <id> [--file F | --older-than N]
                                   lightweight hub apps (UI + session-callable tools & data integration)
  apps ls [--all] | search <text> | info <app> | install <app|repo URL|folder> [--set KEY=VALUE ...] | update <app> | remove <app> [--force] [--purge-data] | open <app> [--browser] | sources | source add|rm <x>
                                   App Store: add-on apps for this hub from registries and app repositories
  schedule ls | add --name N --project P (--every M | --cron E [--tz TZ]) --prompt "..." [--cli codex|claude|agy] [--account ID] [--version V] [--task ID] [--model M] | rm <id|name> | pause <id|name> | resume <id|name> | run <id|name> | runs <id|name>
                                   manage scheduled CLI runs (add/remove/run/pause/resume by id or name)
                                   other targets: --cwd DIR, --session ID, --app APP --action ACTION
  calendar ls [--date YYYY-MM-DD] | add "title" --date YYYY-MM-DD [--time HH:MM] [--end HH:MM] [--note TEXT] | task "title" --date YYYY-MM-DD [--tags tag1,tag2]
                                   list Hub calendar items, add an event, or add a todo.md task
  gpu [ls]                         GPUs (memory/util/procs) + lease queue
  gpu plan --mem 12G --est 90m     when a job of that size would start / finish on each GPU
  gpu run [--mem 20G | --exclusive] [--gpu 0] [--label L] [--est 90m] [--ram 40G] -- <command>
                                   wait in the queue, run with CUDA_VISIBLE_DEVICES set, auto-release on exit
                                   (--est lets smaller jobs be backfilled; --ram also reserves system RAM)
  gpu request [--mem 20G | --exclusive] [--gpu 0] [--label L] [--wait]  /  gpu wait <id>  /  gpu release <id>
  gpu est <ticket> <90m|HH:MM>     set/adjust the estimate of a waiting or running job
  gpu on|off <local:N>             allow / stop granting a GPU (running jobs are not touched)
  reload [--modules gpu,research,calendar]  apply updated modules without a restart (terminals stay open)
  artifact add <path> [--title T] [--session ID|t:N]   pin a result file as a session output
  artifact ls [--all] [--session ID|t:N]              show session outputs
  convert list [files...]          F_Converter tools and CLI usage (JSON)
  files find [name] [--cwd DIR] [--json]   find files in a Hub workspace
  harness status [--json] | sync           inspect or sync Hub-managed resources
  usage [--force]                  AI account usage (Claude 5h/weekly %, Codex, Cursor, ...) from the usage dashboard
  url                              print the browser URL

<target>: t:<id> hub terminal · c:<pid> console window (any pid in it) ·
          a session-id prefix, a session name (claude-xx), or part of a window title.
Add --json to ls/read/search/log for machine-readable output.`;

// ---------- args ----------
const argv = process.argv.slice(2);
if (argv[0] === 'convert') return require('./ccd-convert')(argv.slice(1));
const flags = {};
const pos = [];
let rest = []; // everything after a bare "--" (the command for `ccd gpu run`)
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--') { rest = argv.slice(i + 1); break; }
  if (a === '-n') flags.n = Number(argv[++i]);
  else if (a.startsWith('--')) {
    const k = a.slice(2);
    if (['to', 'cwd', 'resume', 'title', 'role', 'at', 'timeout', 'account', 'direction', 'venue', 'gpu', 'mem', 'ram', 'label', 'est', 'modules', 'model', 'session', 'sync', 'fetch', 'sync-exclude', 'file', 'system', 'url', 'image', 'env', 'cd', 'to', 'in', 'msg', 'rename', 'max', 'runtime', 'drive', 'stage', 'node', 'server', 'exclude', 'via', 'root', 'steps', 'name', 'project', 'version', 'task', 'every', 'cron', 'tz', 'prompt', 'overlap', 'misfire', 'effort', 'ref', 'limit', 'action', 'dir', 'q', 'older-than', 'cli', 'date', 'time', 'end', 'note', 'tags', 'set', 'group', 'app'].includes(k) || PLUGIN_MANIFEST.valueFlags.includes(k)) flags[k] = argv[++i];
    else flags[k] = true;
  } else pos.push(a);
}
const die = (msg, code = 1) => { console.error(msg); process.exit(code); };
// the AI usage dashboard's folder (accounts.json: Claude tokens, Codex logins …), same rule as server.js
const usageDir = () => {
  let c = {}; try { c = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8')); } catch {}
  const localDir = path.resolve(DIR, '..', 'ai-usage');
  return process.env.CCD_USAGE_DIR || (c.usageDir && path.resolve(DIR, c.usageDir)) || (fs.existsSync(localDir) ? localDir : path.join(require('os').homedir(), 'ai-usage-dashboard'));
};

// ---------- http ----------
// Network hiccups (server restarting, keep-alive socket closed under us) used to throw
// "TypeError: fetch failed" and kill long waits like `gpu run` silently. Retry instead:
// GETs always; POSTs only when the request certainly never reached the server.
const RETRY_MS = () => (['run', 'wait'].includes(pos[1]) && pos[0] === 'gpu') || (pos[0] === 'gpu' && flags.wait) ? 300_000 : 20_000;
const NOT_SENT = /ECONNREFUSED|ECONNRESET|UND_ERR_SOCKET|other side closed|EPIPE|ENOTFOUND/;
async function api(p, body, method, signal) {
  const hudRead = pos[0] === 'hud-brief' && method === 'GET' && body === undefined;
  const until = Date.now() + RETRY_MS();
  let r, delay = 500;
  for (;;) {
    try {
      r = await fetch(BASE + p, {
        signal,
        method: method || (body ? 'POST' : 'GET'),
        headers: { 'x-token': token(), 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      break;
    } catch (e) {
      if (hudRead) throw e; // The HUD owns its shorter, shared read deadline.
      const why = `${e.message} ${e.cause?.code || ''} ${e.cause?.message || ''}`;
      if (signal?.aborted || (body && (p === '/api/chbook/activity' || p === '/api/preview' || !NOT_SENT.test(why))) || Date.now() > until) throw e;
      await new Promise((res) => setTimeout(res, delay));
      delay = Math.min(delay * 2, 5000);
    }
  }
  const j = await r.json().catch(() => ({}));
  if (hudRead && !r.ok && r.status !== 401)
    throw Object.assign(new Error('HUD read failed'), {status:r.status});
  if (r.status === 401) die('dashboard rejected the token (.token mismatch)');
  return j;
}
async function alive() {
  try { const r = await fetch(BASE + '/api/overview', { headers: { 'x-token': token() } }); return r.ok || r.status === 401; } catch { return false; }
}
async function ensureUp(start) {
  if (await alive()) return true;
  if (!start) die(`dashboard is not running on ${BASE}. Start it: node "${path.join(DIR, 'ccd.js')}" up`);
  const log = fs.openSync(path.join(DIR, 'server.log'), 'a');
  // --use-system-ca: trust the Windows certificate store too (networks that re-sign TLS with their own root
  // would otherwise break Google Calendar sync with SELF_SIGNED_CERT_IN_CHAIN)
  try {
    spawn(process.execPath, ['--use-system-ca', path.join(DIR, 'server.js')], { cwd: DIR, detached: true, windowsHide: true, stdio: ['ignore', log, log] }).unref();
  } finally { fs.closeSync(log); }
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 500)); if (await alive()) return true; }
  die('server did not come up; see server.log');
}

// ---------- model ----------
async function overview() {
  const o = await api('/api/overview');
  const selfCon = SELF_PID ? o.consoles.find((c) => c.pids.includes(SELF_PID)) : null;
  const selfTerm = o.terms.find((t) => String(t.id) === SELF_TERM_ID && t.exited === null)
    || (selfCon && selfCon.managed ? o.terms.find((t) => t.pid && selfCon.pids.includes(t.pid)) : null);
  // the terminal's own Windows console title is fresher than the title captured from its output stream
  for (const t of o.terms) { const c = t.pid && o.consoles.find((x) => x.managed && x.pids.includes(t.pid)); if (c) t.conTitle = c.title; }
  return { ...o, selfCon, selfTerm };
}
const conOfPid = (o, pid) => o.consoles.find((c) => c.pids.includes(pid));
const sessOfCon = (o, c) => c && o.live.find((s) => c.pids.includes(s.pid));
const termOfCon = (o, c) => c && o.terms.find((t) => t.pid && c.pids.includes(t.pid));
function termLabel(t) {
  const ct = cleanTitle(t.conTitle);
  let lt = ct && !/^[A-Za-z]:\\/.test(ct) &&!/^(claude code|claude|windows powershell|powershell|cmd)$/i.test(ct) ? ct : cleanTitle(t.liveTitle);
  if (/^[A-Za-z]:\\/.test(lt)) lt = path.basename(lt).replace(/\.exe$/i, '');
  const generic = !lt || /^(claude code|claude)$/i.test(lt);
  return (!generic && lt) || t.sessionName || lt || t.title;
}
const cleanTitle = (s) => String(s || '').replace(/^[^\p{L}\p{N}]+\s*/u, '');

// Resolve a target string to {kind:'term', id} or {kind:'console', pid}, plus its live session.
function resolve(o, target) {
  if (!target) die('missing <target>');
  let m;
  if ((m = /^t:?(\d+)$/.exec(target))) {
    const t = o.terms.find((x) => x.id === m[1]);
    if (!t) die(`no dashboard terminal ${target}`);
    const c = t.pid && conOfPid(o, t.pid);
    return { kind: 'term', id: t.id, session: sessOfCon(o, c), label: `t:${t.id} ${termLabel(t)}` };
  }
  if ((m = /^c?:?(\d+)$/.exec(target))) {
    const c = conOfPid(o, Number(m[1]));
    if (!c) die(`no console window contains pid ${m[1]}`);
    return fromConsole(o, c);
  }
  const low = target.toLowerCase();
  const managed = o.terms.filter((t) => t.exited === null && t.sessionId?.toLowerCase().startsWith(low));
  const matched = managed.filter((t) => t.sessionId.toLowerCase() === low);
  const candidates = matched.length ? matched : managed;
  if (candidates.length > 1) die(`ambiguous session "${target}": use a terminal ID (t:N)`);
  if (candidates.length === 1) return resolve(o, `t:${candidates[0].id}`);
  const s = o.live.find((x) => x.sessionId.startsWith(low) || (x.name || '').toLowerCase() === low);
  if (s) {
    const c = conOfPid(o, s.pid);
    if (!c) die(`session ${s.sessionId.slice(0, 8)} has no console window (maybe headless / other host)`);
    return fromConsole(o, c);
  }
  const byTitle = o.consoles.filter((c) => c.visible && c.title.toLowerCase().includes(low));
  if (byTitle.length === 1) return fromConsole(o, byTitle[0]);
  if (byTitle.length > 1) die(`"${target}" matches ${byTitle.length} windows: ${byTitle.map((c) => `c:${c.id} ${cleanTitle(c.title)}`).join(' | ')}`);
  die(`no target matches "${target}" (see: ccd ls)`);
}
function fromConsole(o, c) {
  const t = c.managed && termOfCon(o, c);
  if (t) return { kind: 'term', id: t.id, session: sessOfCon(o, c), label: `t:${t.id} ${termLabel(t)}` };
  return { kind: 'console', pid: c.id, session: sessOfCon(o, c), label: `c:${c.id} ${cleanTitle(c.title)}` };
}
function isSelf(o, r) {
  return (r.kind === 'console' && o.selfCon && o.selfCon.id === r.pid) || (r.kind === 'term' && o.selfTerm && o.selfTerm.id === r.id);
}

async function readTarget(r, n) {
  const d = r.kind === 'term'
    ? await api(`/api/term/read?id=${r.id}&lines=${n * 4 + 40}`)
    : await api(`/api/console/read?pid=${r.pid}`);
  if (!d.ok) die(`read failed: ${d.error}`);
  // TUIs pad the screen with blank rows; collapse runs so -n counts real content
  const lines = [];
  for (const l of d.lines) if (l.trim() || (lines.length && lines[lines.length - 1].trim())) lines.push(l.trimEnd());
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.slice(-n);
}

// Accept a conversation ID, its prefix, or a target with a known conversation.
async function sessionIdOf(arg) {
  if (!arg) die('missing session (id prefix or <target>)');
  const o = await overview();
  const matches = (items) => [...new Set(items.map(s => s.sessionId).filter(id => id?.toLowerCase().startsWith(arg.toLowerCase())))];
  const byId = (ids) => {
    const exact = ids.find(id => id.toLowerCase() === arg.toLowerCase());
    if (exact) return exact;
    if (ids.length > 1) die(`ambiguous session "${arg}": use the full session ID`);
    return ids[0];
  };
  const live = byId(matches([...o.live, ...o.terms]));
  if (live) return live;
  if (/^[0-9a-f-]{8,}$/i.test(arg)) {
    const rec = byId(matches((await api('/api/recent?n=300&auto=1')).sessions || []));
    if (rec) return rec;
  }
  const r = resolve(o, arg);
  const sid = r.kind === 'term' ? o.terms.find(t => t.id === r.id)?.sessionId : r.session?.sessionId;
  if (!sid) die(`${r.label} has no conversation ID yet`);
  return sid;
}

// Screens where typed text would be taken as an answer rather than a prompt.
function pendingPrompt(screen) {
  if (/trust this folder|Do you trust/i.test(screen)) return 'folder-trust prompt';
  if (/Do you want to (proceed|make this edit|create|allow)|❯\s*1\.\s*Yes/i.test(screen)) return 'permission prompt';
  return null;
}

const ago = (ms) => {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  return s < 60 ? `${Math.floor(s)}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};

// ---------- commands ----------
const cmds = {
  async up() { await ensureUp(true); console.log(`dashboard up: ${fs.readFileSync(path.join(DIR, 'url.txt'), 'utf8').trim()}`); },
  async restart() {
    const o = await api('/api/overview');
    const running = o.terms.filter((t) => t.exited === null);
    const g0 = await api('/api/restart-guard').catch(() => ({}));
    if (g0.blockers?.length) die(g0.error);
    const survives = !!g0.note; // terminals live in the pty host → a restart does not touch them
    if (running.length && !flags.force && !survives) die(`restart would kill ${running.length} dashboard terminal(s): ${running.map((t) => `t:${t.id} ${t.title}`).join(', ')}\nre-run with --force if that is OK`);
    // never take running GPU jobs down with the terminals (older servers lack this endpoint)
    const guard = await api('/api/restart-guard').catch(() => ({}));
    if (guard.atRisk?.length && !flags['kill-gpu-jobs']) die(`restart would kill GPU job(s) running inside dashboard terminals: ${guard.atRisk.map((x) => `${x.label} (${x.by || x.id})`).join(', ')}
wait for them to finish (or pause the research project first); --kill-gpu-jobs overrides only with the user's explicit OK`);
    const result = await api('/api/shutdown', {});
    if (result.ok !== true) die(result.error || '서버가 재시작 요청을 수락하지 않았습니다.');
    for (let i = 0; i < 20 && (await alive()); i++) await new Promise((r) => setTimeout(r, 300));
    await ensureUp(true);
    console.log('dashboard restarted');
  },
  async ask() {
    const agent = String(pos[1] || '').toLowerCase();
    if (!['claude', 'codex', 'agy', 'gflow'].includes(agent)) {
      die('usage: ccd ask <claude|codex|agy|gflow> "prompt" [--cwd DIR] [--model M] [--effort E] [--account A] [--session ID|t:N] [--json]');
    }
    let question = pos.slice(2).join(' ').trim();
    if (!process.stdin.isTTY) {
      const chunks = [];
      for await (const c of process.stdin) chunks.push(c);
      const extra = Buffer.concat(chunks).toString('utf8').trim();
      if (extra) question = [question, extra].filter(Boolean).join('\n\n');
    }
    if (!question) die('usage: ccd ask <claude|codex|agy|gflow> "prompt"');
    const sessArg = String(flags.session || '').trim();
    const termId = /^t:(\d+)$/.test(sessArg) ? sessArg.slice(2) : SELF_TERM_ID;
    const sessionId = sessArg && !/^t:\d+$/.test(sessArg) ? sessArg : '';
    const depth = Number(process.env.HUB_SIDECHAT_DEPTH || 0) || 0;
    const caller = (SELF_TERM_ID || flags.ai || depth > 0) ? 'ai' : 'user';
    const r = await api('/api/transcript/sidechat', {
      agent,
      question,
      cwd: path.resolve(String(flags.cwd || flags.cd || '.')),
      model: String(flags.model || ''),
      effort: String(flags.effort || ''),
      account: String(flags.account || ''),
      termId,
      sessionId,
      caller,
      depth,
      allowReadTools: true,
      stream: false,
      callId: `dc-ask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    if (r?.ok === false || r?.error) die(r.error || 'AI 호출에 실패했습니다.');
    if (flags.json) return console.log(JSON.stringify(r, null, 2));
    console.log(String(r.reply || '').trim());
  },
  async gpt() {
    let cfg = {};
    try { cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8')).gpt || {}; } catch {}
    const CA = require('./codex-accounts');
    const exe = CA.codexExe(cfg.codex);
    let prompt = pos.slice(1).join(' ');
    if (flags.file) for (const f of String(flags.file).split(',')) prompt += `\n\n--- ${f.trim()} ---\n${fs.readFileSync(f.trim(), 'utf8')}`;
    if (!process.stdin.isTTY) { const chunks = []; for await (const c of process.stdin) chunks.push(c); const s = Buffer.concat(chunks).toString('utf8'); if (s.trim()) prompt += `\n\n${s}`; }
    if (!prompt.trim()) die('usage: ccd gpt "prompt" [--file a,b] [--image x.png] [--model M] [--cd DIR] [--account EMAIL]   (stdin is appended; read-only)');
    let acc = { main: true, label: 'this PC' };
    if (flags.account) {
      const w = String(flags.account).toLowerCase();
      acc = CA.accounts(usageDir()).find((a) => [a.id, a.email, a.label].some((x) => String(x || '').toLowerCase() === w));
      if (!acc) die(`no Codex login "${flags.account}" (ccd codex ls)`);
    }
    const out = path.join(require('os').tmpdir(), `ccd-gpt-${process.pid}.txt`);
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--color', 'never', '-s', 'read-only', '-C', path.resolve(String(flags.cd || '.')), '-o', out,
      ...(flags.model || cfg.model ? ['-m', String(flags.model || cfg.model)] : []),
      ...(flags.image ? String(flags.image).split(',').flatMap((f) => ['-i', f.trim()]) : []), '-'];
    let errText = '', answer = '';
    const code = await new Promise((res) => {
      const c = spawn(exe, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true, env: { ...process.env, ...CA.envFor(acc) } });
      c.stderr.on('data', (d) => { errText += d; if (flags.verbose) process.stderr.write(d); });
      c.on('error', (e) => { console.error(`codex not found (${exe}): ${e.message} — install the Codex CLI (npm i -g @openai/codex) or set config.json "gpt": {"codex": "<path>"}`); res(127); });
      c.stdin.end(prompt);
      c.on('exit', (x) => res(x ?? 1));
    });
    try { answer = fs.readFileSync(out, 'utf8'); fs.unlinkSync(out); } catch {}
    if (answer.trim()) console.log(answer.trim());
    if (CA.LIMIT_RE.test(errText) && !answer.trim()) die(`this ChatGPT login is at its usage limit: ${(errText.split('\n').find((l) => /limit|quota|429|try again/i.test(l)) || '').trim().slice(0, 200)}`);
    if (code !== 0) die(`codex exited ${code}${answer ? '' : ` (${(errText.trim().split('\n').pop() || 'not logged in? run: codex login').slice(0, 200)} — --verbose for details)`}`);
  },
  // Your ChatGPT logins for the Codex CLI (codex-accounts.js). A codex terminal can continue the same
  // conversation on another of them ("다른 계정" button / ccd switch); nothing switches by itself.
  async codex() {
    const CA = require('./codex-accounts');
    const sub = pos[1] || 'ls';
    let gcfg = {}; try { gcfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8')).gpt || {}; } catch {}
    const exe = CA.codexExe(gcfg.codex);
    if (sub === 'ls') {
      const list = CA.accounts(usageDir());
      const u = await api('/api/usage').catch(() => null);
      const r = u?.accounts ? CA.rank(list, u) : list;
      console.log('Codex (ChatGPT) accounts — best first (5h% / weekly% used)');
      for (const a of r) console.log(`  ${a.usable ? '✓' : a.limited ? '✗ limit' : '?'}`.padEnd(10) + `${(a.email || a.label).padEnd(34)} 5h ${a.fiveH ?? '-'}  wk ${a.weekly ?? '-'}${a.main ? '  (이 PC 기본 로그인 ~/.codex)' : `  ${a.home}`}${a.error ? `  ! ${a.error}` : ''}`);
      return console.log('\nadd another: ccd codex add   (device code: log in on any browser/phone with the other account)');
    }
    if (sub === 'tokens') {
      const ledger = require('./codex-token-ledger');
      const options = { account: flags.account || pos[2], week: !!flags.week };
      if (flags.watch) {
        const stop = await ledger.watchCodexTokens({ usageDir: usageDir(), getUsage: () => api('/api/usage?force=1') });
        if (stop) console.log('Watching Codex CLI turn completions.');
        return;
      }
      if (options.week) options.usage = await api('/api/usage').catch(() => null);
      const report = await ledger.readTokens(options);
      if (flags.json) return console.log(JSON.stringify(report));
      for (const period of report.periods || []) {
        const date = ts => new Date(ts).toLocaleString();
        console.log(`${period.account} | 한도 주기 ${date(period.startAt)} → ${date(period.resetAt)}`);
      }
      if (!report.groups.length && !report.estimates?.length) return console.log('저장된 Codex CLI 토큰 기록이 없습니다.');
      console.log(`Codex CLI · 이 PC · ${options.week ? '최근 한도 초기화 이후' : '저장된 전체'} · ${report.collectedAt}`);
      const n = value => value.toLocaleString('en-US');
      for (const g of report.groups) {
        console.log(`${g.account || '계정 미확인'} | ${g.model || '?'} / ${g.effort || '?'} | 합계 ${n(g.total_tokens)} | 캐시 입력 ${n(g.cached_input_tokens)} | 비캐시 입력 ${n(g.uncached_input_tokens)} | 출력 ${n(g.output_tokens)} (추론 ${n(g.reasoning_output_tokens)})`);
      }
      for (const o of report.observations) {
        console.log(`${o.account} | 계정 사용률 변화 · 관측 | ${n(o.from)}% → ${n(o.to)}% (+${Number(o.changePoints.toFixed(1))}%p)`);
      }
      for (const e of report.estimates || []) {
        if (e.costUsd == null) continue;
        console.log(`${e.account} | ${'API 환산액 추정'} $${e.costUsd.toFixed(2)}`);
        if (e.scope === 'hub-collected-cli' && e.percent != null) {
          const observed = e.observedLocalPercent != null;
          const value = observed ? e.observedLocalPercent : e.percent;
          const capped = observed ? e.observedCappedByAccount : e.cappedByAccount;
          console.log(`Hub 수집분 사용률 추정 ${capped ? '≤' : ''}${value.toFixed(1)}%${capped ? ' (추정 상한)' : ''} · 주간 기준액 $${e.basisUsd.toFixed(2)}`);
        }
      }
      return;
    }
    if (sub === 'add') {
      console.log('새 ChatGPT 계정으로 Codex 로그인 — 아래에 나오는 주소를 아무 브라우저(폰 가능)에서 열고 코드를 넣은 뒤, 추가할 계정으로 로그인하세요.\n');
      let r;
      try { r = CA.loginNew(exe); } catch (e) { die(`로그인 실패: ${e.message}`); }
      const list = CA.accounts(usageDir());
      if (list.some((a) => (a.email || '').toLowerCase() === r.email.toLowerCase() && a.authPath.toLowerCase() !== r.authPath.toLowerCase()))
        console.log(`\n${r.email}는 이미 등록된 계정과 같습니다 (같은 한도를 씀). 로그인 정보만 ${r.home}에 저장했습니다.`);
      else if (!list.some((a) => a.authPath.toLowerCase() === r.authPath.toLowerCase())) {
        const x = await api('/api/usage/accounts', { account: { type: 'codex', label: r.email, authPath: r.authPath, refresh: true } });
        if (x.error) die(`로그인은 됐지만 사용량 대시보드 등록 실패: ${x.error}`);
      }
      console.log(`\n✓ ${r.email} 추가됨 (${r.home}). codex 터미널의 '다른 계정' 버튼이나 ccd switch, ccd gpt --account로 쓸 수 있습니다.`);
      return;
    }
    if (sub === 'rm') {
      const w = String(pos[2] || '').toLowerCase();
      const a = CA.accounts(usageDir()).find((x) => [x.id, x.email, x.label].some((v) => String(v || '').toLowerCase() === w));
      if (!a) die('usage: ccd codex rm <email|id>   (ccd codex ls)');
      if (a.main) die('이 PC 기본 로그인(~/.codex)은 여기서 지우지 않습니다');
      const x = await api('/api/usage/accounts', { action: 'delete', id: a.id });
      if (x.error) die(x.error);
      console.log(`removed ${a.email || a.label} from the list (login folder kept: ${a.home})`);
      return;
    }
    die('usage: ccd codex [ls | add | rm <email|id> | tokens [account] [--week] [--json]]');
  },
  async dot() {
    const sub = String(pos[1] || 'status').toLowerCase();
    if (sub === 'status') {
      const r = await api('/api/dots/status');
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`ChatGPT Dots: ${r.progress?.done}/${r.progress?.total} (${r.progress?.percent}%)`);
      for (const a of r.accounts || []) console.log(`  ${a.isDefault ? '*' : ' '} ${a.label} (${a.hasAuth ? 'logged-in' : 'login needed'})`);
      return;
    }
    if (sub === 'list' || sub === 'ls') {
      const r = await api('/api/dots/list', {});
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      if (!r.ok) die(r.error || 'Dot list failed');
      for (const d of r.dots || []) console.log(`${d.name} [${d.status}] ${d.preview ? '— ' + d.preview.slice(0, 80) : ''}`);
      return;
    }
    if (sub === 'read' || sub === 'messages') {
      const limit = Number(flags.n || 10);
      const dotQuery = String(flags.dot || pos[2] || '').trim();
      let dotId = '';
      if (dotQuery) {
        const listRes = await api('/api/dots/list', {});
        const found = (listRes.dots || []).find((d) =>
          d.id === dotQuery || String(d.name || '').toLowerCase() === dotQuery.toLowerCase());
        if (!found) die(`Dot not found: ${dotQuery}`);
        dotId = found.id;
      }
      const r = await api('/api/dots/messages', { ...(dotId ? { dotId } : {}), limit });
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      if (!r.ok) die(r.error || 'Dot messages read failed');
      console.log(`== ChatGPT Dot: ${r.name || r.dotId || 'default'} ==`);
      for (const m of r.messages || []) {
        const who = m.from === 'dot' ? (r.name || 'Dot') : 'You';
        const txt = String(m.text || '').replace(/\n*\[Hub (?:세션 자동 연동 안내|현재 열린 세션 목록)\][\s\S]*$/m, '').trim();
        console.log(`\n[${who}] ${m.createdAt || ''}\n${txt}`);
      }
      return;
    }
    if (sub === 'send' || sub === 'ask') {
      const message = pos.slice(2).join(' ').trim();
      if (!message) die(`usage: ccd dot ${sub} "작업 지시 내용" [--session t:<id>] [--reply-back]`);
      const termRaw = String(flags.session || flags.term || '').replace(/^t:/i, '');
      const replyBack = sub === 'ask' || !!flags['reply-back'];
      if (termRaw && flags.handoff) {
        const r = await api('/api/dots/handoff-session', { termId: termRaw, note: message, replyBack: true });
        if (!r.ok) die(r.error || 'Dot handoff failed');
        console.log(`sent to ChatGPT Dot (reply will relay back to t:${termRaw})`);
        return;
      }
      const r = await api('/api/dots/send', { message, ...(termRaw && replyBack ? { replyTermId: termRaw } : {}) });
      if (!r.ok) die(r.error || 'Dot send failed');
      console.log(termRaw && replyBack ? `sent to ChatGPT Dot (reply will relay back to t:${termRaw})` : 'sent to ChatGPT Dot');
      return;
    }
    if (sub === 'sessions') {
      if (flags.mode !== undefined || flags.cwd !== undefined) {
        const r = await api('/api/dots/sessions/mode', {
          ...(flags.mode !== undefined ? { mode: flags.mode } : {}),
          ...(flags.cwd !== undefined ? { cwd: flags.cwd } : {}),
        });
        if (!r.ok) die(r.error || 'Dot sessions update failed');
        if (flags.json) return console.log(JSON.stringify(r, null, 2));
        return console.log(`Dot sessions: ${r.mode}, cwd=${r.cwd}`);
      }
      const r = await api('/api/dots/sessions');
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`Dot sessions: ${r.mode} (off | ask | on), cwd=${r.cwd}`);
      for (const g of r.grants || []) console.log(`  ${g.term.padEnd(6)} ${g.by === 'dot' ? `opened by Dot (${g.req || '-'})` : 'shared by user'}${g.title ? ` · ${g.title}` : ''}`);
      for (const q of (r.reqs || []).slice(-10)) console.log(`  ${q.id.padEnd(5)} ${q.status.padEnd(8)} ${q.term || ''} ${q.title}`);
      return;
    }
    if (sub === 'share' || sub === 'unshare') {
      const target = pos[2] || (SELF_TERM_ID ? `t:${SELF_TERM_ID}` : '');
      if (!target) die(`usage: ccd dot ${sub} <t:N>`);
      const r = await api('/api/dots/sessions/share', { term: target, on: sub === 'share' });
      if (!r.ok) die(r.error || 'Dot share failed');
      return console.log(`Dot shared sessions: ${(r.grants || []).map((g) => g.term).join(', ') || '(none)'}`);
    }
    if (sub === 'allow' || sub === 'deny') {
      const rid = pos[2];
      if (!rid) die(`usage: ccd dot ${sub} <D1>`);
      const r = await api('/api/dots/sessions/decide', { id: rid, ok: sub === 'allow' });
      if (!r.ok) die(r.error || 'Dot decide failed');
      return console.log(`${r.request.id} → ${r.request.status}${r.request.term ? ` (${r.request.term})` : ''}`);
    }
    if (sub === 'guide') {
      const r = await api('/api/dots/guide');
      return console.log(r.guide || '');
    }
    die('usage: ccd dot [status | list | send "메시지" | ask "메시지" --session t:<id> | sessions [--mode off|ask|on] | share|unshare t:<id> | allow|deny <D1> | guide]');
  },
  async notebook() {
    const nbBase = process.env.GEMINI_NOTEBOOK_URL || `http://127.0.0.1:${process.env.GEMINI_NOTEBOOK_PORT || 4788}`;
    const nbApi = async (p, body = null, method = null) => {
      const m = method || (body !== null ? 'POST' : 'GET');
      let res;
      try {
        res = await fetch(`${nbBase}${p}`, {
          method: m,
          headers: { 'Content-Type': 'application/json' },
          ...(body !== null ? { body: JSON.stringify(body) } : {}),
        });
      } catch (e) {
        die(`Gemini Notebook 앱(${nbBase})에 연결할 수 없습니다. Hub Apps에서 Gemini Notebook을 먼저 시작하세요.`);
      }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.ok === false) die(j.error || `HTTP ${res.status}`);
      return j;
    };
    const sub = String(pos[1] || 'ls').toLowerCase();
    if (sub === 'ls' || sub === 'list') {
      const r = await nbApi('/api/notebooks');
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      for (const n of r.notebooks || []) {
        const id = String(n.name || '').replace(/^notebooks\//, '');
        console.log(`${id}  ${n.displayName || '(제목 없음)'}`);
      }
      return;
    }
    if (sub === 'create' || sub === 'new') {
      const displayName = pos.slice(2).join(' ').trim();
      if (!displayName) die('usage: ccd notebook create "<노트북 이름>"');
      const r = await nbApi('/api/notebooks', { displayName });
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      const id = String(r.notebook?.name || '').replace(/^notebooks\//, '');
      console.log(`created notebook: ${id} (${r.notebook?.displayName || displayName})`);
      return;
    }
    if (sub === 'add' || sub === 'upload') {
      const nbId = pos[2];
      if (!nbId) die('usage: ccd notebook add <노트북ID> --url <URL> | --text "<내용>" | --file <파일경로> [--title "<제목>"]');
      const title = String(flags.title || '').trim();
      if (flags.file) {
        const fp = path.resolve(String(flags.file));
        if (!fs.existsSync(fp)) die(`파일을 찾을 수 없습니다: ${fp}`);
        const ext = path.extname(fp).toLowerCase();
        const mimeMap = { '.pdf': 'application/pdf', '.md': 'text/markdown', '.txt': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
        const content = fs.readFileSync(fp).toString('base64');
        const r = await nbApi(`/api/notebooks/${encodeURIComponent(nbId)}/upload`, {
          displayName: title || path.basename(fp),
          mimeType: mimeMap[ext] || 'application/octet-stream',
          content,
        });
        if (flags.json) return console.log(JSON.stringify(r, null, 2));
        console.log(`uploaded file to ${nbId}: ${title || path.basename(fp)}`);
        return;
      }
      const urlVal = String(flags.url || (pos[3] && /^https?:\/\//i.test(pos[3]) ? pos[3] : '')).trim();
      const textVal = String(flags.text || (!urlVal ? pos.slice(3).join(' ') : '')).trim();
      if (!urlVal && !textVal) die('usage: ccd notebook add <노트북ID> --url <URL> | --text "<내용>" | --file <파일>');
      const r = await nbApi(`/api/notebooks/${encodeURIComponent(nbId)}/sources`, urlVal
        ? { kind: 'web', url: urlVal, displayName: title }
        : { kind: 'text', content: textVal, displayName: title });
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`added source to ${nbId}`);
      return;
    }
    if (sub === 'generate' || sub === 'gen') {
      const nbId = pos[2], type = String(pos[3] || '').toLowerCase();
      if (!nbId || !type) die('usage: ccd notebook gen <노트북ID> <audio|report|quiz|flashcards|slide-deck|mind-map|infographic|data-table|video> ["지시"] [--format ...] [--length ...] [--difficulty ...] [--language ko]');
      const instructions = pos.slice(4).join(' ').trim();
      const options = {};
      for (const k of ['format', 'length', 'difficulty', 'quantity', 'orientation', 'detail', 'style', 'language']) {
        if (flags[k]) options[k] = String(flags[k]);
      }
      if (!options.language) options.language = 'ko';
      const r = await nbApi(`/api/notebooks/${encodeURIComponent(nbId)}/generate`, { type, instructions, options });
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`requested ${type} generation for notebook ${nbId}`);
      return;
    }
    if (sub === 'note') {
      const nbId = pos[2], content = pos.slice(3).join(' ').trim();
      if (!nbId || !content) die('usage: ccd notebook note <노트북ID> "<노트 내용>" [--title "<제목>"]');
      const r = await nbApi(`/api/notebooks/${encodeURIComponent(nbId)}/notes`, { title: String(flags.title || ''), content });
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`saved note to notebook ${nbId}`);
      return;
    }
    if (sub === 'ask') {
      const nbId = pos[2], question = pos.slice(3).join(' ').trim();
      if (!nbId || !question) die('usage: ccd notebook ask <노트북ID> "<질문>" [--save-note]');
      const r = await nbApi(`/api/notebooks/${encodeURIComponent(nbId)}/ask`, { question, saveAsNote: !!flags['save-note'] });
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(r.answer?.answer || r.answer?.text || r.answer?.raw || JSON.stringify(r.answer || {}));
      return;
    }
    if (sub === 'artifacts' || sub === 'studio') {
      const nbId = pos[2];
      if (!nbId) die('usage: ccd notebook artifacts <노트북ID>');
      const r = await nbApi(`/api/notebooks/${encodeURIComponent(nbId)}/studio`);
      if (flags.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`Artifacts (${(r.artifacts || []).length}):`);
      for (const a of r.artifacts || []) console.log(`  - [${a.type || a.artifact_type}] ${a.title || a.id} (${a.status || a.state || 'READY'})`);
      console.log(`Notes (${(r.notes || []).length}):`);
      for (const n of r.notes || []) console.log(`  - ${n.title || '(제목 없음)'}`);
      return;
    }
    die('usage: ccd notebook [ls | create "<이름>" | add <ID> --url|--text|--file | gen <ID> <type> | note <ID> "<내용>" | ask <ID> "<질문>" | artifacts <ID>]');
  },
  async nb() { return commands.notebook(); },
  async notice() {
    const text = pos.slice(1).join(' ').trim();
    if (!text) die('usage: ccd notice "text" [--to all|t:1,t:2] [--board-only]');
    const r = await api('/api/notice', { text, to: flags.to || 'all', boardOnly: !!flags['board-only'], fromPid: SELF_PID || process.ppid });
    if (r.error) die(r.error);
    console.log(`notice saved${r.sent.length ? ` and sent to ${r.sent.join(', ')}` : ' (board only)'}`);
  },
  async preview() { return require('./ccd-preview')(api,pos,flags,SELF_TERM_ID); },
  async chbook() {
    const [, action = 'inbox', a, b, c] = pos;
    const args = { request:{target:a,title:b,text:c}, note:{title:a,text:b}, issue:{title:a,text:b}, reply:{postId:a,text:b}, sync:{} };
    if (action !== 'inbox' && !Object.hasOwn(args, action)) die('chbook inbox|sync|note|issue|reply|request');
    const result = await api('/api/chbook/activity', action === 'inbox' ? undefined : { action, agent:flags.role, ...args[action] });
    if (result.error) die(result.error);
    if (action === 'inbox' || action === 'sync') console.log(JSON.stringify({
      issues:result.issues.filter(row => row.unread || !row.recoveredAt), inbox:result.inbox.filter(row => row.unread),
    },null,2));
    else console.log('CHBook: OK');
  },
  async notices() {
    const r = await api(`/api/notices?n=${flags.n || 20}`);
    console.log(r.notices.length ? r.notices.join('\n') : '(no notices)');
  },
  async operator() {
    const sub = pos[1] || 'status';
    if (sub === 'start') { const r = await api('/api/operator', {}); if (r.error) die(r.error); return console.log(`operator: t:${r.term.id}`); }
    const r = await api('/api/operator');
    console.log(r.term ? `operator running: t:${r.term.id} (${r.dir})` : `operator not running${r.enabled ? '' : ' (disabled in config)'} — start: ccd operator start`);
  },
  async usage() {
    const u = await api('/api/usage' + (flags.force ? '?force=1' : ''));
    if (flags.json) return console.log(JSON.stringify(u));
    if (!u.available) die(u.error);
    const until = (iso) => { const s = (new Date(iso) - Date.now()) / 1000; if (!(s > 0)) return ''; const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h >= 24 ? `${Math.floor(h / 24)}d${h % 24}h` : `${h}h${m}m`; };
    const out = [`AI usage (from ai-usage-dashboard) @ ${u.generatedAt}${u.stale ? ' STALE' : ''}`];
    for (const a of u.accounts) {
      out.push(`\n${a.label}${a.plan ? ' [' + a.plan + ']' : ''}${a.live ? ' (this PC)' : ''}${a.ok ? '' : '  ERROR ' + (a.error || '')}`);
      for (const m of a.meters || []) out.push(`  ${String(m.usedPercent == null ? "-" : Math.round(m.usedPercent)).padStart(3)}%  ${m.name}${m.resetsAt ? '  resets in ' + until(m.resetsAt) : ''}${m.detail ? '  ' + m.detail : ''}`);
      for (const n of a.notes || []) out.push(`  - ${n}`);
    }
    console.log(out.join('\n'));
  },
  async accounts() {
    const id = pos[1] ? await sessionIdOf(pos[1]) : '';
    const r = await api(`/api/switch/candidates?id=${encodeURIComponent(id)}`);
    if (flags.json) return console.log(JSON.stringify(r));
    console.log('switchable Claude accounts (5h% / weekly%, headroom = tighter limit)');
    for (const c of r.candidates) console.log(`  ${c.best ? '*' : ' '} ${c.id.padEnd(36)} ${String(c.fiveH ?? '?').padStart(3)}% / ${String(c.weekly ?? '?').padStart(3)}%  headroom ${c.score}  ${c.label}${c.current ? '  (current)' : ''}${c.usable ? '' : '  (unusable)'}`);
    console.log('  * = picked by --account auto');
  },

  async switch() {
    const id = await sessionIdOf(pos[1]);
    const o = await overview();
    const self = o.live.find((s) => s.pid === SELF_PID);
    if (self && self.sessionId === id) die('refusing to switch your own session');
    let r = await api('/api/switch', { sessionId: id, account: flags.account || 'auto', cont: !flags['no-continue'], skip: !flags['no-skip-permissions'], interrupt: !!flags.interrupt, force: !!flags.force });
    if (!r.ok) die(r.busy ? 'session is busy; re-run with --interrupt to Esc it first (ask the user)'
      : r.stuck ? 'the old claude ignored /exit; re-run with --force to kill that claude process (ask the user)' : r.error);
    console.log(`resumed ${id.slice(0, 8)} as t:${r.term.id} on ${r.account.label} (5h ${r.account.fiveH}% / wk ${r.account.weekly}%)${r.stopped ? `; stopped ${r.stopped}` : ''}`);
  },
  async research() {
    const sub = pos[1] || 'ls', slug = pos[2];
    if (sub === 'ls') {
      const r = await api('/api/research');
      if (flags.json) return console.log(JSON.stringify(r));
      if (!r.projects.length) return console.log(`(no research projects under ${r.root})`);
      for (const p of r.projects) console.log(`${p.slug.padEnd(28)} ${String(p.status).padEnd(8)} ${String(p.phase).padEnd(14)} ${p.director ? (p.director.term ? 't:' + p.director.term : 'c:' + p.director.console) : '-'}  next: ${p.next_action || ''}${p.wake_at ? '  wake ' + p.wake_at : ''}${p.blocked_reason ? '  BLOCKED: ' + p.blocked_reason : ''}`);
      return;
    }
    if (sub === 'new') {
      if (!slug || !flags.direction) die('usage: ccd research new <name> --direction "..." [--venue "..."]');
      const r = await api('/api/research/new', { name: slug, direction: flags.direction, venue: flags.venue || '' });
      if (r.error) die(r.error);
      return console.log(`created ${r.dir}; director t:${r.term.id}`);
    }
    if (!slug) die('missing <slug>');
    if (sub === 'show') {
      const d = await api(`/api/research/detail?slug=${encodeURIComponent(slug)}`);
      if (d.error) die(d.error);
      if (flags.json) return console.log(JSON.stringify(d));
      return console.log(`${d.name} [${d.status}] ${d.phase} · next: ${d.next_action}\n\n== REPORT ==\n${d.report}\n\n== QUESTIONS ==\n${d.questions}\n\n== JOURNAL (tail) ==\n${d.journal}`);
    }
    if (sub === 'pause' || sub === 'resume') { const r = await api('/api/research/control', { slug, action: sub }); return console.log(r.ok ? `${sub}d ${slug}` : r.error); }
    if (sub === 'msg') {
      const r = await api('/api/research/msg', { slug, text: pos.slice(3).join(' ') });
      return console.log(r.ok ? (r.delivered ? 'delivered to director' : 'queued in INBOX.md') : r.error);
    }
    die('research subcommands: ls | new | show | msg | pause | resume');
  },
  async gpu() {
    const sub = pos[1] || 'ls';
    if (sub === 'fetch') {
      if (!pos[2]) die('usage: ccd gpu fetch <ticket>');
      const retry = PLUGIN.hooks.gpuFetch?.[0];
      if (!retry) die('The remote-gpu plugin is required to retrieve results.');
      return retry(pos[2]);
    }
    const fmtMB = (m) => (m >= 1024 ? `${(m / 1024).toFixed(1)}G` : `${m}M`);
    const who = (t) => t.requester?.title || (t.requester?.term ? `t:${t.requester.term}` : t.requester?.pid ? `pid ${t.requester.pid}` : '?');
    if (sub === 'ls') {
      const q = await api('/api/gpu');
      if (flags.json) return console.log(JSON.stringify(q));
      const out = [];
      if (q.error) out.push(`! ${q.error}`);
      if (q.ram) out.push(`system RAM ${fmtMB(q.ram.totalMB - q.ram.freeMB)}/${fmtMB(q.ram.totalMB)} used (free ${fmtMB(q.ram.freeMB)}) · --ram reserved ${fmtMB(q.ram.reservedMB)}, not yet allocated ${fmtMB(q.ram.outstandingMB)}`);
      for (const v of q.servers || []) out.push(`server ${v.id.padEnd(6)} ${v.enabled ? 'ON ' : 'OFF'}  ${v.reachable == null ? 'checking…' : v.reachable ? 'reachable' : 'UNREACHABLE'}  ${v.name}${v.canLaunch === false ? ' (monitoring only)' : ''}`);
      for (const g of q.gpus) out.push(`${g.enabled === false ? '[OFF] ' : ''}${g.key.padEnd(9)} ${g.name}  mem ${fmtMB(g.usedMB)}/${fmtMB(g.totalMB)} (free ~${fmtMB(Math.max(0, g.totalMB - g.usedMB))})  util ${g.util}%${Number.isFinite(g.tempC) ? `  ${g.tempC}°C${Number.isFinite(g.cpuC) ? ` (CPU ${g.cpuC}°C)` : ''}` : ''}${Number.isFinite(g.cpuPct) ? `  CPU ${g.cpuPct}% (${g.cpuCores}c, load ${g.cpuLoad})` : ''}${Number.isFinite(g.ramTotalMB) && !g.unified ? `  RAM ${fmtMB(g.ramUsedMB)}/${fmtMB(g.ramTotalMB)}` : ''}${g.hot ? `  🔥HOT: 새 작업 보류 (${g.hotReason})` : ''}  leased ${fmtMB(g.leasedMB)}${g.exclusive ? ' EXCLUSIVE' : ''}${g.procs?.length ? '  procs: ' + g.procs.map((p) => `${p.name}(${p.pid})`).join(', ') : ''}`);
      out.push(`ACTIVE (${q.active.length})`);
      for (const t of q.active) {
        const gpu = q.gpus.find(g => g.key === t.gpu);
        const device = gpu ? `${t.gpu} (${gpu.name})` : t.gpu;
        const mem = t.jobVramMB == null ? '?' : fmtMB(t.jobVramMB);
        const reserved = t.exclusive ? 'exclusive' : t.memMB ? fmtMB(t.memMB) : '?';
        out.push(`  ${t.id}  ${device}  VRAM ${mem} used / ${reserved} reserved${t.ramMB ? ` ram ${fmtMB(t.ramMB)}${q.ramUse?.[t.id] != null ? ` (uses ${fmtMB(q.ramUse[t.id])})` : ''}` : ''}${t.adopted ? ' [auto]' : ''}${t.backfilled ? ' [backfill]' : ''}  ${t.label || ''}  by ${who(t)}  since ${new Date(t.grantedAt).toLocaleString()}${t.expectedEnd ? `  ETA ${new Date(t.expectedEnd).toLocaleTimeString()}${t.estSource === 'learned' ? ' (learned)' : ''}` : '  ETA ?'}`);
      }
      out.push(`WAITING (${q.waiting.length}) — one line per GPU`);
      for (const [k, ln] of Object.entries(q.lanes || {})) if (ln.waiting.length) out.push(`  ${k}: ${ln.waiting.length} waiting${ln.headStart ? `, next start ~${new Date(ln.headStart).toLocaleTimeString()}` : ''}`);
      for (const t of q.waiting) out.push(`  #${t.position} ${t.id}  ${t.gpu}  ${t.exclusive ? 'exclusive' : fmtMB(t.memMB)}${t.ramMB ? ` ram ${fmtMB(t.ramMB)}` : ''}  ${t.label || ''}  by ${who(t)}  waited ${Math.round(t.waitedMs / 60000)}m${t.expectedStart ? `  → expected start ${new Date(t.expectedStart).toLocaleTimeString()}` : ''}`);
      return console.log(out.join('\n'));
    }
    const request = async (heartbeat, holderPid) => {
      const t = await api('/api/gpu/request', { gpu: flags.gpu || 'any', mem: flags.mem, ram: flags.ram, exclusive: !!flags.exclusive, label: flags.label || rest.join(' ').slice(0, 60), estMin: flags.est, holderPid, sessionPid: SELF_PID || null, termId: SELF_TERM_ID || null, heartbeat, passwordSsh: isLocalGpuHub(BASE), cwd: process.cwd() });
      if (t.error) die(t.error);
      return t;
    };
    const waitGrant = async (id, quiet) => {
      const limit = flags.timeout ? Number(flags.timeout) * 1000 : Infinity, t0 = Date.now();
      let last = null;
      for (;;) {
        const t = await api(`/api/gpu/ticket?id=${id}`);
        if (t.status === 'granted') return t;
        if (t.status !== 'waiting') die(`ticket ${id} ended: ${t.status} (${t.endReason || ''})`);
        if (!quiet && t.position !== last) {
          console.error(`[gpu] ${id} waiting · position ${t.position} in its GPU's line${t.expectedStart ? ` · expected start ${new Date(t.expectedStart).toLocaleTimeString()}` : ''}`);
          // first time: say if another GPU would start a job like this sooner (moving needs a re-submit)
          if (last === null) {
            const r = await api(`/api/gpu/plan?${new URLSearchParams({ mem: String(t.memMB || 0) + 'M', ...(t.estMin ? { est: String(t.estMin) } : {}) })}`).catch(() => null);
            const mine = (t.lanes || []);
            const alt = (r?.gpus || []).filter((g) => !g.why && !mine.includes(g.key) && g.start && g.start - r.now < 60_000);
            if (alt.length) console.error(`[gpu]   free now elsewhere: ${alt.map((g) => `${g.how} (${g.name.replace(/NVIDIA |GeForce /g, '')}, env: ${g.envs.join('/') || '-'})`).join(' · ')} — only if your job runs there (ccd gpu plan)`);
          }
          last = t.position;
        }
        if (Date.now() - t0 > limit) die(`timeout waiting for ${id} (still queued; cancel with: ccd gpu release ${id})`);
        await new Promise((r) => setTimeout(r, 3000));
      }
    };
    if (sub === 'request') {
      // lease lives as long as the calling Claude session (or this shell's parent) unless released
      const t = await request(false, SELF_PID || process.ppid);
      console.log(`${t.id} ${t.status}${t.position ? ' · position ' + t.position : ''}`);
      if (!flags.wait) return;
      const g = await waitGrant(t.id);
      return console.log(`granted ${g.id} on ${g.gpu} → set CUDA_VISIBLE_DEVICES=${g.gpuIndex}; release with: ccd gpu release ${g.id}`);
    }
    if (sub === 'plan') {
      // pick a GPU BEFORE preparing the run: start/end per GPU for a job of this size
      const qs = new URLSearchParams({ ...(flags.mem ? { mem: flags.mem } : {}), ...(flags.ram ? { ram: flags.ram } : {}), ...(flags.est ? { est: flags.est } : {}), ...(flags.exclusive ? { exclusive: '1' } : {}) });
      const r = await api(`/api/gpu/plan?${qs}`);
      if (flags.json) return console.log(JSON.stringify(r));
      const tm = (x) => (x ? (x - r.now < 60_000 ? 'now' : new Date(x).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : '?');
      const out = [`GPU plan for --mem ${flags.mem || '?'}${flags.ram ? ` --ram ${flags.ram}` : ''} --est ${flags.est || '?'} (earliest finish first)`];
      for (const g of r.gpus) {
        out.push(`  ${g.why ? '✗' : '•'} ${g.how.padEnd(16)} ${g.name.replace(/NVIDIA |GeForce /g, '')} @ ${g.server} · speed ${g.speed}`
          + (g.why ? `  — ${g.why}` : `  · ${g.ahead} waiting · start ${tm(g.start)}${g.end ? ` · finish ~${tm(g.end)}` : ''}`));
        out.push(`      env: ${g.envs.join(', ') || '(none configured)'}${g.note ? ` · ${g.note}` : ''}`);
      }
      out.push('then: ccd gpu run [--gpu N] --mem .. --est .. -- <command>');
      return console.log(out.join('\n'));
    }
    if (sub === 'est') {
      const [id, v] = [pos[2], pos[3]];
      if (!id || !v) die('usage: ccd gpu est <ticket> <90m|2h|1h30m|HH:MM(end time)>');
      const r = await api('/api/gpu/est', /^\d{1,2}:\d{2}$/.test(v) ? { id, until: v } : { id, est: v });
      return console.log(r.ok ? `${r.id}: estimate ${r.estMin} min` : r.error);
    }
    if (sub === 'on' || sub === 'off') {
      if (!pos[2]) die('usage: ccd gpu on|off <local:0 | server-id>');
      const r = await api('/api/gpu/toggle', { key: pos[2], enabled: sub === 'on' });
      return console.log(r.ok ? `${r.key} → ${r.enabled ? 'ON' : 'OFF'}` : r.error);
    }
    if (sub === 'wait') { const g = await waitGrant(pos[2]); return console.log(`granted ${g.id} on ${g.gpu} (CUDA_VISIBLE_DEVICES=${g.gpuIndex})`); }
    if (sub === 'release' || sub === 'cancel') {
      const r = await api('/api/gpu/release', { id: pos[2] });
      return console.log(r.ok ? `${pos[2]} → ${r.status}` : r.error);
    }
    if (sub === 'run') {
      if (!rest.length) die('usage: ccd gpu run [--mem 20G | --exclusive] [--gpu 0] [--label L] -- <command ...>');
      if (!flags.exclusive && !/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)\s*[gm]?(?:i?b)?$/i.test(String(flags.mem || '').trim())) die('[gpu] specify peak VRAM with --mem 8G, or use --exclusive');
      if (!flags.exclusive && !(parseFloat(flags.mem) > 0)) die('[gpu] --mem must be greater than zero');
      for (const h of PLUGIN.hooks.gpuRunCheck || []) await h(); // plugins may adjust placement or refuse the job
      const t = await request(true, process.pid);
      const g = t.status === 'granted' ? t : await waitGrant(t.id);
      console.error(`[gpu] ${g.id} granted on ${g.gpu} → CUDA_VISIBLE_DEVICES=${g.gpuIndex}`);
      const { spawn } = require('child_process');
      const host = g.gpu.split(':')[0];
      let child;
      let tailTimer = null;
      if (host === 'local') {
        // Detached (no console): closing the terminal this wrapper lives in — e.g. a dashboard
        // restart — must not kill the GPU job. Output goes to a log file that we tail to stdout;
        // if this wrapper dies the job keeps running and keeps writing there.
        const logDir = path.join(DIR, 'gpu-logs');
        fs.mkdirSync(logDir, { recursive: true });
        const logFile = path.join(logDir, `${g.id}.log`);
        // Launched by WMI, outside this process tree (see lib-localjob.js): a torn-down session shell,
        // closed terminal or dashboard restart can't take the job with it.
        const LJ = require('./lib-localjob');
        const exitFile = logFile + '.exit';
        try { fs.unlinkSync(exitFile); } catch {}
        fs.appendFileSync(logFile, '');
        const cmdFile = path.join(logDir, `${g.id}.cmd`);
        LJ.writeJobCmd({ file: cmdFile, rest, cwd: process.cwd(), env: { ...process.env, CUDA_VISIBLE_DEVICES: String(g.gpuIndex), CCD_GPU_TICKET: g.id, PYTHONUNBUFFERED: '1' }, logFile, exitFile });
        let jobPid;
        try { jobPid = LJ.launchViaWmi(cmdFile, process.cwd()); } catch (e) {
          await api('/api/gpu/release', { id: g.id, exitCode: 1, reason: '작업 시작 실패' }).catch(() => {});
          die(`[gpu] could not start the job: ${e.message}`);
        }
        console.error(`[gpu] job log: ${logFile}  (pid ${jobPid}, independent of this shell — keeps running if this session/terminal closes)`);
        let pos = 0;
        const pump = () => {
          try {
            const size = fs.statSync(logFile).size;
            if (size > pos) { const b = Buffer.alloc(size - pos); const h = fs.openSync(logFile, 'r'); fs.readSync(h, b, 0, b.length, pos); fs.closeSync(h); pos = size; process.stdout.write(b); }
          } catch {}
        };
        tailTimer = setInterval(pump, 1000);
        // a child-like handle for the code below: 'exit' when the job's cmd.exe is gone
        const { EventEmitter } = require('events');
        child = new EventEmitter();
        child.pid = jobPid;
        child.kill = () => { try { require('child_process').execFileSync('taskkill', ['/PID', String(jobPid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch {} };
        const watch = setInterval(() => {
          if (LJ.alive(jobPid)) return;
          clearInterval(watch);
          setTimeout(() => {
            pump();
            let code = 1;
            try { const x = fs.readFileSync(exitFile, 'utf8').trim(); code = /^-?\d+$/.test(x) ? Number(x) : 1; } catch {}
            child.emit('exit', code, null);
          }, 500);
        }, 2000);
        api('/api/gpu/heartbeat', { id: g.id, childPid: jobPid, log: logFile, detached: true }).catch(() => {});
      } else {
        const remote = PLUGIN.hooks.gpuRunRemote?.[0]; // a plugin that runs jobs on a configured server
        if (remote) return remote(g, host);
        die(`[gpu] ${g.gpu} is not a GPU on this PC`);
      }
      const hb = setInterval(() => api('/api/gpu/heartbeat', { id: g.id, childPid: child.pid }).catch(() => {}), 30000);
      const finish = async (code) => {
        clearInterval(hb); if (tailTimer) clearInterval(tailTimer);
        await api('/api/gpu/release', { id: g.id, exitCode: code, reason: `작업 종료 (exit ${code})` }).catch(() => {});
        process.exit(code);
      };
      child.on('exit', (code, sig) => finish(code ?? (sig ? 1 : 0)));
      process.on('SIGINT', () => { try { child.kill(); } catch {} });
      return new Promise(() => {}); // stay alive until the child exits
    }
    die('gpu subcommands: ls | plan | request | wait | release | est | on | off | run | fetch');
  },
  async reload() {
    const r = await api('/api/admin/reload', { modules: flags.modules ? String(flags.modules).split(',') : undefined });
    console.log(r.ok ? `reloaded: ${r.reloaded.join(', ') || '(nothing)'} — terminals untouched` : r.error || 'reload not supported by this server (needs one restart first)');
  },
  async artifact() {
    const sub = pos[1] || 'ls';
    const o = await overview();
    const self = o.live.find((x) => x.pid === SELF_PID);
    const namedTerm = /^t:(\d+)$/.exec(String(flags.session || ''));
    const term = namedTerm ? o.terms.find(t => t.id === namedTerm[1]) : !flags.session ? o.selfTerm : null;
    if (namedTerm && !term) die(`no dashboard terminal ${flags.session}`);
    const sid = term?.sessionId || (flags.session && !term ? await sessionIdOf(flags.session) : self?.sessionId) || '';
    const target = { session: sid, ...(term ? { term: term.id } : {}) };
    if (!sid && !term) die('no session: use a Hub terminal or pass --session <id|t:N>');
    if (sub === 'add') {
      const file = pos.slice(2).join(' ');
      if (!file) die('usage: ccd artifact add <path> [--title T] [--session S]');
      const r = await api('/api/artifacts/add', { ...target, path: path.resolve(file), title: flags.title });
      if (!r.ok) die(r.error || 'could not register the output');
      return console.log(`pinned as output of ${sid ? sid.slice(0, 8) : `t:${term.id}`}: ${r.path}`);
    }
    if (sub === 'ls') {
      const r = await api(`/api/artifacts?${new URLSearchParams(target)}`);
      if (r.error) die(r.error);
      const items = flags.all ? r.items : r.items.filter((x) => x.main);
      if (flags.json) return console.log(JSON.stringify(items));
      return console.log(items.map((x) => `${x.source === 'pinned' ? '*' : ' '} ${x.kind.padEnd(8)} ${x.path}`).join('\n') || '(none)');
    }
    if (sub === 'hide') {  // unpin + hide (also hides files auto-detected from the conversation)
      const files = pos.slice(2);
      if (!files.length) die('usage: ccd artifact hide <path> [<path> ...] [--session S]');
      for (const f of files) {
        const r = await api('/api/artifacts/hide', { ...target, path: path.resolve(f) });
        console.log(r.ok ? `hidden: ${path.resolve(f)}` : r.error);
      }
      return;
    }
    die('artifact subcommands: ls [--all] | add <path> [--title T] | hide <path...>');
  },
  async files() {
    if (pos[1] !== 'find') die('usage: ccd files find [name] [--cwd DIR] [--json]');
    const r = await api(`/api/code/find?${new URLSearchParams({ cwd: flags.cwd || process.cwd(), q: pos.slice(2).join(' ') })}`);
    if (!r.ok) die(r.error || 'file search failed');
    console.log(flags.json ? JSON.stringify(r) : r.files.join('\n') || '(none)');
  },
  async harness() {
    const sub = pos[1] || 'status';
    if (sub === 'sync') {
      const r = await api('/api/vault/sync', { bundled: true });
      if (!r.ok) die(r.error || 'harness sync failed');
      return console.log(JSON.stringify(r.report));
    }
    if (sub !== 'status') die('usage: ccd harness status [--json] | sync');
    const r = await api('/api/vault');
    if (r.error) die(r.error);
    const st = { vaultDir: r.vaultDir, autoLoad: r.autoLoad, skills: r.skills?.length || 0, lastSyncAt: r.lastSyncAt };
    console.log(flags.json ? JSON.stringify(st) : `${st.vaultDir}\nAuto-load: ${st.autoLoad ? 'on' : 'off'} · ${st.skills} skills`);
  },
  async url() { console.log(fs.readFileSync(path.join(DIR, 'url.txt'), 'utf8').trim()); },

  async 'hud-brief'() {
    const read = (p, signal) => api(p, undefined, 'GET', signal);
    console.log(JSON.stringify(await require('./hud-brief').readLocal(read)));
  },
  async ls() {
    const o = await overview();
    if (flags.json) return console.log(JSON.stringify(o, null, 1));
    const out = [];
    out.push('LIVE CLAUDE SESSIONS');
    for (const s of o.live.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))) {
      const c = conOfPid(o, s.pid);
      // Claude desktop-app sessions run headless (hidden console titled with the exe path)
      const desk = s.entrypoint === 'claude-desktop';
      const where = desk ? 'desktop' : c ? (c.managed ? `t:${termOfCon(o, c)?.id ?? '?'}` : `c:${c.id}`) : 'no-window';
      const self = SELF_PID === s.pid ? '  <- YOU' : '';
      const lim = s.limit ? `  LIMIT: ${s.limit.text}` : '';
      out.push(`  ${where.padEnd(9)} ${String(s.status || '-').padEnd(5)} ${s.sessionId.slice(0, 8)} ${(desk ? s.name : c ? (c.managed && termOfCon(o, c) ? termLabel(termOfCon(o, c)) : cleanTitle(c.title)) : s.name) || ''}  [${s.cwd}] ${ago(s.updatedAt)}${self}${lim}`);
    }
    out.push('CONSOLE WINDOWS' + (flags.all ? ' (incl. hidden)' : ''));
    const deskPids = new Set(o.live.filter((x) => x.entrypoint === 'claude-desktop').map((x) => x.pid));
    for (const c of o.consoles.filter((c) => (flags.all || c.visible) && !c.managed && !c.pids.some((p) => deskPids.has(p)))) {
      const self = o.selfCon?.id === c.id ? '  <- YOU' : '';
      out.push(`  c:${String(c.id).padEnd(7)} ${cleanTitle(c.title)}  (${c.procs.map((p) => p.name.replace(/\.exe$/, '')).join(' > ')})${sessOfCon(o, c) ? ' [claude]' : ''}${self}`);
    }
    out.push('DASHBOARD TERMINALS');
    for (const t of o.terms) out.push(`  t:${t.id.padEnd(7)} ${termLabel(t)}  [${t.cwd}] ${t.exited === null ? 'running' : 'exited ' + t.exited}${o.selfTerm?.id === t.id ? '  <- YOU' : ''}`);
    if (!o.terms.length) out.push('  (none)');
    console.log(out.join('\n'));
  },

  async read() {
    const o = await overview();
    const r = resolve(o, pos[1]);
    const lines = await readTarget(r, flags.n || 60);
    if (flags.json) return console.log(JSON.stringify({ target: r, lines }));
    console.log(`== ${r.label}${r.session ? ` · claude ${r.session.status || ''}` : ''}\n` + lines.join('\n'));
  },

  async send() {
    const o = await overview();
    const r = resolve(o, pos[1]);
    if (isSelf(o, r)) die('refusing to type into your own session');
    const text = pos.slice(2).join(' ');
    if (!text && flags['no-enter']) die('nothing to send');
    const screen = (await readTarget(r, 25)).join('\n');
    const prompt = pendingPrompt(screen);
    if (prompt && !flags.force) die(`${r.label} is showing a ${prompt} — typing now would answer it.\n` +
      `Read it (ccd read ${pos[1]}) and answer with ccd keys, or re-run with --force.\n\n${screen.split('\n').slice(-12).join('\n')}`);
    const submit = !flags['no-enter'];
    // --clear-draft: wipe any leftover unsubmitted text in the composer first (so a stuck draft doesn't block us)
    // --resend: keep confirming the Enter if the first one didn't register (text landed but the turn never started)
    const target = r.kind === 'term' && o.terms.find(t => t.id === r.id);
    const managed = target && (target.agent || target.codex || target.claude || target.agy);
    const wait = managed && submit && text.trim() && !flags.immediate && !flags.force;
    const queue = wait && (target.codex || target.agent === 'codex')
      && !flags['clear-draft'] && !flags.resend && !text.trimStart().startsWith('/');
    const extra = r.kind === 'term'
      ? { ...(text && submit && { deliveryId: require('node:crypto').randomUUID() }),
          ...(target?.startedAt && { expectedStartedAt: target.startedAt }),
          ...(wait && { waitForReady: true }), ...(queue && { queueIfBusy: true }),
          clearDraft: !!flags['clear-draft'], resendIfMissing: !!flags.resend, ...(flags.immediate ? { immediate: true } : {}) }
      : {};
    const d = r.kind === 'term'
      ? await api('/api/term/send', text ? { id: r.id, text, submit, ...extra } : { id: r.id, keys: ['enter'] })
      : await api('/api/console/send', text ? { pid: r.pid, text, submit } : { pid: r.pid, keys: ['enter'] });
    if (!d.ok) die(`send failed: ${d.error}`);
    if (d.queued) return console.log(`queued for ${r.label} (${d.queueState || 'queued'}; not yet submitted)`);
    console.log(`sent to ${r.label}${submit ? ' (+Enter)' : ''}`);
  },

  async keys() {
    const o = await overview();
    const r = resolve(o, pos[1]);
    if (isSelf(o, r)) die('refusing to type into your own session');
    const keys = pos.slice(2);
    if (!keys.length) die('no keys given');
    const d = r.kind === 'term' ? await api('/api/term/send', { id: r.id, keys }) : await api('/api/console/send', { pid: r.pid, keys });
    if (!d.ok) die(`keys failed: ${d.error}`);
    console.log(`keys ${keys.join(' ')} -> ${r.label}`);
  },

  async wait() {
    const timeout = Number(flags.timeout || 900) * 1000;
    const t0 = Date.now();
    let o = await overview();
    let r = resolve(o, pos[1]);
    const cliTerm = () => r.kind === 'term' && o.terms.find(t => String(t.id) === String(r.id) && (t.agent || t.codex || t.claude || t.agy));
    const status = () => {
      const t = cliTerm();
      return t?.queuedChatState || t?.status || (r.session && o.live.find(s => s.sessionId === r.session.sessionId)?.status);
    };
    let sawBusy = false;
    for (;;) {
      o = await overview();
      try { r = resolve(o, pos[1]); } catch {}
      const st = status();
      if (st === 'not-sent' || st === 'uncertain') die(`${r.label} delivery ${st}; check the queue before resending`);
      const waiting = st === 'queued' || st === 'submitting';
      if (waiting && (cliTerm().needsInput || cliTerm().startupBlock)) die(`${r.label} is waiting for input; check the terminal before resending`);
      if (st === 'busy') sawBusy = true;
      const elapsed = Date.now() - t0;
      const agent = r.session || cliTerm();
      if (agent && !waiting && st !== 'busy' && (sawBusy || elapsed > 8000)) break;
      if (!agent && elapsed > 20000) die(`${r.label} is not a Claude or Codex session (nothing to wait for)`);
      if (elapsed > timeout) { console.log(`timeout after ${timeout / 1000}s (still ${st})`); break; }
      await new Promise((res) => setTimeout(res, 1500));
    }
    const lines = await readTarget(r, flags.n || 40);
    console.log(`== ${r.label} · ${status() || 'unknown'} after ${Math.round((Date.now() - t0) / 1000)}s\n` + lines.join('\n'));
  },

  async new() {
    const kind = pos[1] || 'claude';
    if (!['claude', 'codex', 'agy', 'cursor', 'powershell', 'cmd'].includes(kind)) die('kind must be claude, codex (GPT), agy, cursor, powershell or cmd');
    let group;
    if (flags.group) {
      if (flags.resume) die('--group is for a fresh session; omit --resume');
      const result = await api('/api/session-groups');
      const groups = result.sessionGroups?.groups || [];
      const matched = groups.filter(g => g.id === flags.group || g.name === flags.group);
      if (matched.length !== 1) die(matched.length ? 'ambiguous group name; use its ID' : 'session group not found');
      group = matched[0];
    }
    // --account ID | auto (the Claude account with the most headroom, as in ccd accounts / ccd switch)
    let account = flags.account && flags.account !== true ? String(flags.account) : '';
    if (account === 'auto') {
      if (kind !== 'claude') die('--account auto is for claude sessions');
      const c = (await api('/api/switch/candidates?id=')).candidates || [];
      const best = c.find((x) => x.best && x.usable !== false);
      account = best && best.id !== 'default' ? best.id : '';
    }
    const t = await api('/api/term/new', { kind, cwd: flags.cwd || process.cwd(), resume: flags.resume, skipPermissions: !flags['no-skip-permissions'], title: flags.title, model: flags.model, parentTermId: flags.parent || process.env.ACH_HUB_PARENT_TERM, ...(account ? { account } : {}) });
    if (t.error || t.id == null) die(`new ${kind} failed: ${t.error || JSON.stringify(t).slice(0, 300)}`);
    if (group) {
      const keys = [`term:${t.id}`, ...(t.sessionId && !t.existing ? [`sid:${t.sessionId}`] : [])];
      const assigned = await api('/api/session-groups', { action: 'assign', keys, groupId: group.id });
      if (!assigned.ok) console.error(`t:${t.id} opened; group assignment failed: ${assigned.error || 'unknown error'}`);
    }
    if (flags.json) return console.log(JSON.stringify(t));
    console.log(`t:${t.id}  ${t.title}  [${t.cwd}]`);
    if (kind === 'codex') {
      // codex is ready when its composer is up ("› …" / "send" hint) or it asks for a decision (trust, update, login)
      const r = { kind: 'term', id: t.id, label: `t:${t.id}` };
      for (let i = 0; i < 40; i++) {
        await new Promise((res) => setTimeout(res, 500));
        const screen = (await readTarget(r, 40)).join('\n');
        if (/Do you trust|Allow Codex|Sign in with ChatGPT|Update available|press enter to continue/i.test(screen)) return console.log(`READY-BLOCKED: codex is asking something. Ask the user, then answer with ccd keys t:${t.id} ...\n\n${screen.split('\n').slice(-14).join('\n')}`);
        if (/^\s*›|⏎ send|to send|for shortcuts/m.test(screen) && i > 2) return console.log('READY: input box is up');
      }
      return console.log('not sure it is ready yet — check with ccd read t:' + t.id);
    }
    if (kind !== 'claude') return;
    // wait until claude has drawn its input box (or stopped at a prompt)
    const r = { kind: 'term', id: t.id, label: `t:${t.id}` };
    for (let i = 0; i < 40; i++) {
      await new Promise((res) => setTimeout(res, 500));
      const screen = (await readTarget(r, 40)).join('\n');
      const p = pendingPrompt(screen);
      if (p) return console.log(`READY-BLOCKED: ${p} is showing. Do not send a prompt yet; ask the user, then answer with ccd keys t:${t.id} ...\n\n${screen.split('\n').slice(-14).join('\n')}`);
      if (/^\s*>\s*$|^\s*❯\s|\? for shortcuts|bypass permissions|auto mode|accept edits/m.test(screen) && i > 2) return console.log('READY: input box is up');
    }
    console.log('not sure it is ready yet — check with ccd read t:' + t.id);
  },

  async close() {
    const m = /^t:?(\d+)$/.exec(pos[1] || '');
    if (!m) die('close takes t:<id> (only dashboard terminals can be closed)');
    await api('/api/term/close', { id: m[1] });
    console.log(`closed t:${m[1]}`);
  },

  async search() {
    const q = pos.slice(1).join(' ');
    if (!q) die('search needs a query');
    const qs = new URLSearchParams({ q, role: flags.role || 'all', cwd: flags.cwd || '', agent: flags.agent || '', auto: flags.auto ? '1' : '0', screens: flags['no-screens'] ? '0' : '1' });
    const d = await api('/api/search?' + qs);
    if (flags.json) return console.log(JSON.stringify(d));
    const out = [`${d.sessions.length} sessions, ${d.screens.length} windows (${d.ms}ms)${d.ready ? '' : ' — index still building, partial'}`];
    for (const c of d.screens) {
      out.push(`\n[window c:${c.id}] ${cleanTitle(c.title)}`);
      for (const h of c.hits) out.push(`    ${h.text}`);
    }
    for (const s of d.sessions.slice(0, flags.n || 20)) {
      out.push(`\n[${s.sessionId}]${s.agent === 'codex' ? ' (codex)' : ''} ${(s.title || s.firstPrompt || '').slice(0, 80)}  [${s.cwd}] ${ago(s.mtime)} · ${s.total} hits${s.auto ? ' · sdk' : ''}`);
      for (const h of s.hits) out.push(`  @${h.i} ${h.role === 'user' ? 'U' : 'A'}: ${h.snippet}`);
    }
    console.log(out.join('\n'));
  },

  async log() {
    let id = pos[1];
    if (!id) die('log needs a session id (or prefix)');
    if (id.length < 36) {
      const o = await api('/api/overview');
      const live = o.live.find((s) => s.sessionId.startsWith(id));
      const rec = live ? null : (await api('/api/recent?n=200&auto=1')).sessions.find((s) => s.sessionId.startsWith(id));
      id = live?.sessionId || rec?.sessionId || id;
    }
    const at = flags.at !== undefined ? Number(flags.at) : -1;
    const d = await api(`/api/transcript?id=${encodeURIComponent(id)}${at >= 0 ? '&at=' + at : ''}`);
    if (!d.messages?.length) die(d.error || 'no messages');
    let msgs = d.messages.map((m, k) => ({ ...m, i: (d.base || 0) + k }));
    const n = flags.n || 30;
    if (at >= 0) { const k = msgs.findIndex((m) => m.i === at); msgs = msgs.slice(Math.max(0, k - Math.floor(n / 2)), Math.max(0, k - Math.floor(n / 2)) + n); }
    else msgs = msgs.slice(-n);
    if (flags.json) return console.log(JSON.stringify({ sessionId: id, title: d.title, cwd: d.cwd, total: d.total, messages: msgs }));
    console.log(`== ${id} ${d.title || ''} [${d.cwd || ''}] ${d.total ?? ''} msgs`);
    for (const m of msgs) console.log(`\n@${m.i} ${m.role === 'user' ? 'USER' : d.agent === 'codex' ? 'CODEX' : 'CLAUDE'}${m.ts ? ' ' + m.ts : ''}${m.i === at ? '  <==' : ''}\n${m.text}`);
  },

  async app() {
    const sub = pos[1] || 'ls';
    if (sub === 'ls') {
      const d = await api('/api/apps');
      if (flags.json) return console.log(JSON.stringify(d));
      if (!d.apps?.length) return console.log('no apps registered');
      for (const a of d.apps) {
        console.log(`${a.id}  [${a.status}]  ${a.name}  (${a.type})  views=${a.counts?.views || 0} data=${a.counts?.data || 0}  cwd=${a.cwd}`);
      }
      return;
    }
    if (sub === 'import') {
      const dir = pos[2] || flags.dir || process.cwd();
      const d = await api('/api/apps/import', { dir });
      return console.log(`imported ${d.app.id} (${d.app.name})`);
    }
    const id = pos[2];
    if (!id) die('app <run|data|files|rm|data-rm> requires <id>');
    if (sub === 'files') {
      const d = await api(`/api/apps/${encodeURIComponent(id)}/files`);
      if (flags.json) return console.log(JSON.stringify(d));
      console.log('Views:', (d.views || []).map((f) => f.path).join('\n') || '(none)');
      console.log('Data:', (d.data || []).map((f) => f.path).join('\n') || '(none)');
      return;
    }
    if (sub === 'data') {
      const qs = new URLSearchParams({
        file: flags.file || 'latest',
        ...(flags.q ? { q: flags.q } : {}),
        ...(flags.limit ? { limit: String(flags.limit) } : {}),
      });
      const d = await api(`/api/apps/${encodeURIComponent(id)}/data?${qs}`);
      return console.log(JSON.stringify(d, null, 2));
    }
    if (sub === 'run') {
      const d = await api(`/api/apps/${encodeURIComponent(id)}/run`, { actionId: flags.action || undefined });
      if (!flags.wait) return console.log(JSON.stringify(d.run, null, 2));
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const runs = await api(`/api/apps/${encodeURIComponent(id)}/runs`);
        const cur = (runs.runs || []).find((x) => x.runId === d.run.runId);
        if (cur && cur.status !== 'running') return console.log(JSON.stringify(cur, null, 2));
      }
      die('app run timed out waiting');
    }
    if (sub === 'rm') {
      const d = await api(`/api/apps/${encodeURIComponent(id)}?purgeOutputs=${flags['purge-outputs'] ? 'true' : 'false'}`, null, 'DELETE');
      return console.log(JSON.stringify(d));
    }
    if (sub === 'data-rm') {
      const qs = flags.file
        ? `file=${encodeURIComponent(flags.file)}`
        : `olderThanDays=${encodeURIComponent(flags['older-than'] || 30)}`;
      const d = await api(`/api/apps/${encodeURIComponent(id)}/data?${qs}`, null, 'DELETE');
      return console.log(JSON.stringify(d));
    }
    die(`unknown app subcommand: ${sub}`);
  },

  // ccd apps: the App Store from the terminal (same API as the store view; apps are add-ons for this hub)
  //   ls [--all] | search <text> | info <app> | install <app|repo URL|folder> [--set KEY=VALUE ...] | update <app>
  //   | remove <app> [--force] | open <app> | sources | source add|rm <owner|repo|registry URL|folder>
  async apps() {
    const sub = pos[1] || 'ls';
    const sets = {};
    process.argv.forEach((a, i) => { if (a === '--set' && process.argv[i + 1]) { const kv = process.argv[i + 1]; const k = kv.indexOf('='); if (k > 0) sets[kv.slice(0, k)] = kv.slice(k + 1); } });
    const store = async () => { const d = await api('/api/apps-store'); if (d.error) die(d.error); return d; };
    const installed = async () => ((await api('/api/apps')).apps || []).filter((a) => a.storeSource);
    const norm = (s) => String(s || '').toLowerCase();
    const pick = (list, q, keyOf) => {
      const n = norm(q);
      const hits = list.filter((x) => keyOf(x).some((k) => norm(k) === n));
      const loose = hits.length ? hits : list.filter((x) => keyOf(x).some((k) => norm(k).includes(n)));
      if (loose.length === 1) return loose[0];
      if (!loose.length) return null;
      die(`"${q}" matches ${loose.length}: ${loose.map((x) => keyOf(x)[0]).join(', ')}`);
    };
    const entryKeys = (e) => [e.name, e.key, e.repo, e.installedId];
    const preview = async (key) => { const d = await api('/api/apps-store/package', { key }); if (d.error) die(d.error); return d.package; };
    const line = (e) => `${e.compatible === false ? '✗' : e.installed ? '●' : '○'} ${e.name.padEnd(24)} ${(e.category || '').padEnd(10)} ${e.installed ? `installed ${e.installed}` : e.version || ''}  ${e.repo}${e.unmet?.length ? `  [${e.unmet.join(', ')}]` : ''}`;
    if (sub === 'ls') {
      const mine = await installed();
      if (flags.json) return console.log(JSON.stringify(mine));
      for (const a of mine) console.log(`${a.id}  ${a.name}  ${a.storeSource.version}  [${a.status}]  ${a.storeSource.repo}${a.pluginState ? `  plugin ${a.pluginState.id}${a.pluginState.installed ? '' : ' (missing)'}` : ''}`);
      if (!mine.length) console.log('no store apps installed (ccd apps search, ccd apps install <app>)');
      if (flags.all) { console.log(''); for (const e of (await store()).entries) console.log(line(e)); }
      return;
    }
    if (sub === 'search') {
      const q = norm(pos.slice(2).join(' '));
      const d = await store();
      const hits = d.entries.filter((e) => [e.name, e.tagline, e.description, e.category, e.author, ...(e.tags || [])].some((x) => norm(x).includes(q)));
      if (flags.json) return console.log(JSON.stringify(hits));
      for (const e of hits) console.log(line(e));
      if (d.unavailable?.length) console.log(`(could not read: ${d.unavailable.join(', ')})`);
      return;
    }
    if (sub === 'sources') { const d = await store(); for (const s of d.sources) console.log(s.owner || s.repo || s.url || s.path); return; }
    if (sub === 'source') {
      const what = pos[2], value = pos.slice(3).join(' ');
      if (!['add', 'rm'].includes(what) || !value) die('usage: ccd apps source add|rm <owner | owner/repo | registry URL | folder>');
      const d = await api('/api/apps-store/source', { source: value }, what === 'add' ? 'POST' : 'DELETE');
      if (d.error) die(d.error);
      return console.log(`${what === 'add' ? 'added' : 'removed'} ${value}`);
    }
    const q = pos.slice(2).join(' ') || die(`usage: ccd apps ${sub} <app>`);
    if (sub === 'info') {
      const e = pick((await store()).entries, q, entryKeys) || die(`no store app "${q}"`);
      const p = await preview(e.key);
      if (flags.json) return console.log(JSON.stringify({ entry: e, package: p }));
      console.log(`${p.name} ${p.version}${p.author ? ` by ${p.author}` : ''}\n  source  ${p.repo}${p.commit ? `  commit ${p.commit.slice(0, 12)}${p.dirty ? ' (uncommitted changes)' : ''}` : ''}\n  sha256  ${p.digest.slice(7)}`);
      if (p.unmet?.length) console.log(`  CANNOT INSTALL: ${p.unmet.join(', ')}`);
      console.log(`  ${p.description}`);
      const i = p.installs || {};
      if (i.scripts?.length) console.log(`  scripts: ${i.scripts.join(', ')}`);
      for (const c of i.commands || []) console.log(`  action  ${c.label}: ${c.cmd}`);
      if (i.plugin) console.log(`  hub plugin ${i.plugin.id}: ${[...i.plugin.routes, ...i.plugin.provides.map((x) => `provides ${x}`)].join('; ')}`);
      for (const s of p.settings || []) console.log(`  setting ${s.key}${s.required ? ' (required)' : ''} = ${s.default || ''}   ${s.label}`);
      return;
    }
    if (sub === 'install' || sub === 'update') {
      let d = await store();
      let e = pick(d.entries, q, entryKeys);
      if (!e && sub === 'install' && /^(https:\/\/|[A-Za-z]:[\\/]|file:\/\/|[\w.-]+\/[\w.-]+$)/.test(q)) {
        const added = await api('/api/apps-store/source', { source: q });   // a repo / registry / folder: add it as a source first
        if (added.error) die(added.error);
        d = await store();
        e = pick(d.entries, q, entryKeys) || (d.entries.length === 1 ? d.entries[0] : null);
      }
      if (!e) die(`no store app "${q}" (ccd apps search)`);
      if (sub === 'update' && !e.installedId) die(`${e.name} is not installed`);
      if (sub === 'install' && e.installedId) die(`${e.name} is already installed (${e.installedId}); use ccd apps update`);
      const p = await preview(e.key);
      if (p.unmet?.length) die(`cannot install ${p.name}: ${p.unmet.join(', ')}`);
      if (sub === 'update' && p.installedDigest === p.digest) return console.log(`${p.name} is up to date (${p.version})`);
      const missing = (p.settings || []).filter((s) => s.required && !s.default && !(s.key in sets) && !(p.currentSettings && p.currentSettings[s.key]));
      if (missing.length) die(`required settings: ${missing.map((s) => `--set ${s.key}=<${s.label}>`).join(' ')}`);
      console.log(`${sub === 'update' ? 'updating' : 'installing'} ${p.name} ${p.version} from ${p.repo}${p.commit ? ` @ ${p.commit.slice(0, 12)}` : ''}`);
      const r = await api('/api/apps-store/package', { key: e.key, digest: p.digest, settings: { ...(p.currentSettings || {}), ...sets }, update: sub === 'update' });
      if (r.error) die(r.error);
      console.log(`${r.package.id} ${r.package.version}${r.package.setupRun ? ' — setup.ps1 running (ccd app ls / the Apps view)' : ''}${r.package.restartRequired ? '\nits hub plugin loads after a hub restart: ccd restart' : ''}${r.package.keepFailed?.length ? `\nnot carried over: ${r.package.keepFailed.join(', ')}` : ''}`);
      return;
    }
    const a = pick(await installed(), q, (x) => [x.name, x.id, x.storeSource.repo]) || die(`no installed store app "${q}" (ccd apps ls)`);
    if (sub === 'remove') {
      const qs = new URLSearchParams({ ...(flags.force ? { force: '1' } : {}), ...(flags['purge-data'] ? { purgeData: '1' } : {}) }).toString();
      const r = await api(`/api/apps/${encodeURIComponent(a.id)}${qs ? `?${qs}` : ''}`, null, 'DELETE');
      if (r.error) die(`${r.error}${r.output ? `\n${r.output}` : ''}`);
      return console.log(`removed ${a.name}${r.removedPlugin ? ` and its hub plugin ${r.removedPlugin} (restart the hub)` : ''}${r.purgedData ? '; its data folder too' : ''}`);
    }
    if (sub === 'open') {
      const proxied = a.type === 'url' ? `${BASE}/app-${a.id}/${token()}/` : null;
      console.log(proxied || `${BASE}/?t=${token()}&open=apps:${encodeURIComponent(a.id)}`);
      if (flags.browser) spawn(process.platform === 'win32' ? 'explorer.exe' : 'xdg-open', [proxied || `${BASE}/?t=${token()}&open=apps:${encodeURIComponent(a.id)}`], { detached: true, stdio: 'ignore' }).unref();
      return;
    }
    die('usage: ccd apps ls [--all] | search <text> | info <app> | install <app|repo|folder> [--set K=V ...] | update <app> | remove <app> [--force] | open <app> | sources | source add|rm <x>');
  },

  async schedule() {
    const sub = pos[1] || 'ls';
    const resolveSchedule = async (ref) => {
      if (!ref) die('schedule requires <id|name>');
      const d = await api('/api/schedules');
      if (d.error) die(d.error);
      const items = d.items || [];
      const exact = items.find((x) => x.id === ref || x.name === ref);
      if (exact) return exact;
      const pref = items.filter((x) => x.id.startsWith(ref) || x.name.toLowerCase().includes(ref.toLowerCase()));
      if (pref.length === 1) return pref[0];
      if (pref.length > 1) die(`ambiguous schedule "${ref}": ${pref.map((x) => `${x.id} (${x.name})`).join(', ')}`);
      die(`schedule not found: ${ref}`);
    };
    if (sub === 'ls') {
      const d = await api('/api/schedules');
      if (d.error) die(d.error);
      if (flags.json) return console.log(JSON.stringify(d));
      if (!d.items?.length) return console.log('no schedules');
      for (const s of d.items) {
        const trig = s.trigger?.kind === 'interval' ? `every ${s.trigger.everyMinutes}m` : `${s.trigger?.expression || ''} (${s.trigger?.timeZone || ''})`;
        const t = s.target || {};
        let target = `${t.cli || 'codex'}/${t.cwd || '-'}`;
        if (t.appId) target = `app/${t.appId}/${t.actionId}`;
        else if (t.sessionId) target = `session/${t.sessionId}`;
        else if (t.projectId) target = `${t.cli || 'codex'}/${t.projectId}/${t.version}`;
        console.log(`${s.id}  [${s.state}]  rev:${s.revision}  ${s.name}  (${trig})  next=${s.nextRunAt || '-'}  target=${target}`);
      }
      return;
    }
    if (sub === 'add' || sub === 'create') {
      const name = flags.name || pos[2];
      const prompt = flags.prompt;
      const projRef = flags.project;
      if (!name || (flags.app ? !flags.action : !prompt)) die('usage: ccd schedule add --name NAME [--project ID | --cwd DIR | --session ID | --app APP --action ACTION] (--every MIN | --cron EXPR) [--prompt TEXT]');
      if ([flags.project, flags.cwd, flags.session, flags.app].filter(Boolean).length > 1) die('choose one schedule target');
      if (!flags.every && !flags.cron) die('schedule add requires --every <minutes> or --cron "<expr>"');
      let target;
      if (flags.app) target = { appId: flags.app, actionId: flags.action };
      else if (flags.session) target = { sessionId: await sessionIdOf(flags.session) };
      else if (projRef) {
        const pRes = await api('/api/projects');
        const projList = Array.isArray(pRes) ? pRes : (pRes.projects || pRes.items || []);
        const proj = projList.find((p) => p.id === projRef || p.name === projRef) || projList.find((p) => p.id.startsWith(projRef));
        const projectId = proj ? proj.id : projRef;
        const vers = Array.isArray(proj?.versions) ? proj.versions : [];
        const lastVer = vers.at(-1);
        const version = flags.version || proj?.currentVersion || (typeof lastVer === 'string' ? lastVer : lastVer?.number || lastVer?.id) || 'v1';
        target = { projectId, version };
      } else {
        target = { cwd: flags.cwd || process.cwd() };
      }
      const trigger = flags.every
        ? { kind: 'interval', everyMinutes: Number(flags.every) }
        : { kind: 'cron', expression: flags.cron, timeZone: flags.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul' };
      if (!flags.app) Object.assign(target, {
        ...(flags.cli ? { cli: flags.cli } : {}),
        ...(flags.account ? { accountId: flags.account } : {}),
        ...(flags.task ? { taskId: flags.task } : {}),
        ...(flags.model ? { model: flags.model } : {}),
        ...(flags.effort ? { effort: flags.effort } : {}),
        ...(flags.ref ? { referenceDirs: String(flags.ref).split(',').map((s) => s.trim()).filter(Boolean) } : {}),
      });
      const body = {
        name,
        ...(flags.app ? {} : { prompt }),
        trigger,
        target,
        ...(flags.overlap ? { overlap: flags.overlap } : {}),
        ...(flags.misfire ? { misfire: flags.misfire } : {}),
        ...(flags.timeout ? { timeoutSec: Number(flags.timeout) } : {}),
      };
      const r = await api('/api/schedules', body, 'POST');
      if (r.error) die(`${r.error}${r.code ? ` (${r.code})` : ''}`);
      if (flags.json) return console.log(JSON.stringify(r));
      const it = r.item || r;
      return console.log(`added ${it.id} (${it.name}) next=${it.nextRunAt || '-'}`);
    }
    if (sub === 'rm' || sub === 'del' || sub === 'delete' || sub === 'archive') {
      const it = await resolveSchedule(pos[2]);
      const r = await api(`/api/schedules/${encodeURIComponent(it.id)}`, { revision: it.revision }, 'DELETE');
      if (r.error) die(`${r.error}${r.code ? ` (${r.code})` : ''}`);
      if (flags.json) return console.log(JSON.stringify(r));
      return console.log(`removed ${it.id} (${it.name})`);
    }
    if (sub === 'pause' || sub === 'resume') {
      const it = await resolveSchedule(pos[2]);
      const r = await api(`/api/schedules/${encodeURIComponent(it.id)}/${sub}`, { revision: it.revision }, 'POST');
      if (r.error) die(`${r.error}${r.code ? ` (${r.code})` : ''}`);
      if (flags.json) return console.log(JSON.stringify(r));
      const out = r.item || r;
      return console.log(`${sub}d ${out.id} (${out.name}) state=${out.state}`);
    }
    if (sub === 'run') {
      const it = await resolveSchedule(pos[2]);
      const requestId = require('crypto').randomUUID();
      const r = await api(`/api/schedules/${encodeURIComponent(it.id)}/run`, { revision: it.revision, requestId }, 'POST');
      if (r.error) die(`${r.error}${r.code ? ` (${r.code})` : ''}`);
      if (flags.json) return console.log(JSON.stringify(r));
      return console.log(`started run ${r.run?.id || ''} status=${r.run?.status || ''}`);
    }
    if (sub === 'runs') {
      const it = await resolveSchedule(pos[2]);
      const limit = Number(flags.n || flags.limit || 20);
      const r = await api(`/api/schedules/${encodeURIComponent(it.id)}/runs?limit=${limit}`);
      if (r.error) die(r.error);
      if (flags.json) return console.log(JSON.stringify(r));
      if (!r.items?.length) return console.log('no runs');
      for (const run of r.items) {
        console.log(`${run.id}  [${run.status}]  ${run.createdAt}  dur=${run.durationMs ?? '-'}ms  ${run.reason || ''}`);
      }
      return;
    }
    die(`unknown schedule subcommand: ${sub}`);
  },
  schedules() { return cmds.schedule(); },
  async calendar() {
    const sub = pos[1] || 'ls';
    const date = flags.date;
    if (date !== undefined) {
      const parsed = new Date(date + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
        die('Enter --date as YYYY-MM-DD.');
      }
    }
    if (sub === 'ls') {
      const result = await api('/api/calendar');
      if (result.error) die(result.error);
      const items = (result.items || []).filter(item => !date || item.date === date);
      if (flags.json) console.log(JSON.stringify(items));
      else for (const item of items) console.log([item.date, item.time, item.title].filter(Boolean).join('  '));
      return;
    }
    if (!['add', 'task'].includes(sub)) die('Use ccd calendar ls, add, or task.');
    const title = (flags.title || pos.slice(2).join(' ')).trim();
    if (!title || !date || /[\r\n]/.test(title)) die('A single-line title and --date are required.');
    const { time, end, note } = flags;
    if ([time, end].some(clock => clock && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock))) die('Enter --time and --end as HH:MM.');
    const tags = (flags.tags || '').split(/[,\s]+/).map(tag => tag.replace(/^#/, '')).filter(Boolean);
    if (tags.some(tag => !/^[\p{L}\p{N}_-]+$/u.test(tag))) die('Use letters, digits, underscores, or hyphens in tags.');
    const r = sub === 'task' ? await api('/api/calendar/task/add', { title, date, tags })
      : await api('/api/calendar/event', { event: { title, date, time, end, note } });
    if (!r.ok) die(r.error || 'Calendar registration failed.');
    console.log(flags.json ? JSON.stringify(r) : `${date}  ${title}`);
  },
};

const PLUGIN = require('./plugins').loadCli({ api, die, flags, pos, rest, DIR, BASE, PORT, token, usageDir, readTarget, overview, resolve, sessionIdOf, ago, termLabel, SELF_PID, coreCommands: Object.keys(cmds) });
if (PLUGIN.refused.length && flags.verbose) console.error(`plugins: ${PLUGIN.refused.join('; ')}`);
Object.assign(cmds, PLUGIN.commands);
const FULL_HELP = PLUGIN_MANIFEST.help.length ? HELP.replace('\n<target>:', `\n${PLUGIN_MANIFEST.help.join('\n')}\n\n<target>:`) : HELP;

(async () => {
  const c = pos[0];
  if (!c || c === 'help' || flags.help) return console.log(FULL_HELP);
  if (!cmds[c]) die(`unknown command ${c}

${FULL_HELP}`);
  const savedCodexTokens = c === 'codex' && pos[1] === 'tokens' && !flags.watch;
  if (c !== 'url' && c !== 'hud-brief' && !savedCodexTokens) await ensureUp(c === 'up' || c === 'restart');
  await cmds[c]();
})().catch((e) => die(String(e.stack || e)));
