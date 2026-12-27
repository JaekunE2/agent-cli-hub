'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { redactSecrets } = require('./ai-delegation');

const execFileAsync = promisify(execFile);

const EXTRA_SECRET_PATTERNS = [
  [/-----BEGIN [A-Z0-9 ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]+PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]'],
  [/\bsk-ant-[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_KEY]'],
  [/\bAIza[0-9A-Za-z_-]{30,45}\b/g, '[REDACTED_KEY]'],
  [/\bgh[opusr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_GH_TOKEN]'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_GH_TOKEN]'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, '[REDACTED_SLACK_TOKEN]'],
];

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function sanitizeShareText(text, { extraSecrets = [], maskPaths = true } = {}) {
  let out = redactSecrets(String(text ?? ''));
  for (const [re, rep] of EXTRA_SECRET_PATTERNS) out = out.replace(re, rep);
  for (const secret of extraSecrets) {
    if (typeof secret === 'string' && secret.length >= 12) {
      out = out.split(secret).join('[REDACTED_HUB_TOKEN]');
    }
  }
  if (maskPaths) {
    const home = os.homedir();
    if (home && home.length > 3) {
      out = out.split(home).join('~');
      out = out.split(home.replace(/\\/g, '/')).join('~');
    }
    out = out.replace(/[A-Za-z]:\\Users\\[^\\/:*?"<>|\s]+/g, '~');
    out = out.replace(/\/Users\/[^/\s]+/g, '~');
    out = out.replace(/\/home\/[^/\s]+/g, '~');
  }
  return out;
}

function sanitizePayload(raw, opts = {}) {
  const messages = Array.isArray(raw?.messages)
    ? raw.messages
      .filter((m) => m && ['user', 'assistant', 'system'].includes(String(m.role || '').toLowerCase()) && String(m.text || '').trim())
      .slice(-200)
      .map((m) => ({
        role: String(m.role).toLowerCase(),
        text: sanitizeShareText(String(m.text).slice(0, 24_000), opts),
        ...(m.ts ? { ts: Number(m.ts) || null } : {}),
      }))
    : [];
  const diffRaw = raw?.diff ? String(raw.diff).slice(0, 60_000) : '';
  const diffStatRaw = raw?.diffStat ? String(raw.diffStat).slice(0, 8_000) : '';
  return {
    version: 1,
    title: sanitizeShareText(String(raw?.title || '공유된 세션').slice(0, 140), opts),
    agent: String(raw?.agent || '').slice(0, 32),
    messageCount: messages.length,
    createdAt: Number(raw?.createdAt) || Date.now(),
    updatedAt: Number(raw?.updatedAt) || Date.now(),
    sanitized: true,
    messages,
    ...(diffStatRaw ? { diffStat: sanitizeShareText(diffStatRaw, opts) } : {}),
    ...(diffRaw ? { diff: sanitizeShareText(diffRaw, opts) } : {}),
  };
}

function renderInlineMarkdown(escaped) {
  let s = escaped;
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return s;
}

function renderLiteMarkdown(text) {
  const raw = String(text || '');
  const parts = raw.split(/```/);
  let html = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      const nl = parts[i].indexOf('\n');
      const lang = nl >= 0 && /^[a-zA-Z0-9_+-]{1,20}$/.test(parts[i].slice(0, nl).trim()) ? parts[i].slice(0, nl).trim() : '';
      const code = nl >= 0 && lang ? parts[i].slice(nl + 1) : parts[i];
      html += `<pre class="code"><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`;
    } else {
      const lines = escapeHtml(parts[i]).split('\n');
      html += lines.map((line) => renderInlineMarkdown(line)).join('<br>');
    }
  }
  return html;
}

function renderShareHtml(payload) {
  const p = payload;
  const tsText = (ts) => {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('ko-KR'); } catch { return ''; }
  };
  const msgHtml = p.messages.map((m) => {
    const roleLabel = m.role === 'user' ? '사용자' : m.role === 'assistant' ? (p.agent ? p.agent.toUpperCase() : 'AI') : '시스템';
    return `<article class="msg msg-${escapeHtml(m.role)}">
      <div class="msg-hd"><span class="role">${escapeHtml(roleLabel)}</span><span class="ts">${escapeHtml(tsText(m.ts))}</span></div>
      <div class="msg-bd">${renderLiteMarkdown(m.text)}</div>
    </article>`;
  }).join('\n');

  const diffHtml = p.diff || p.diffStat
    ? `<details class="diff-sec">
      <summary>Git 변경 내역 포함</summary>
      ${p.diffStat ? `<pre class="diff-stat">${escapeHtml(p.diffStat)}</pre>` : ''}
      ${p.diff ? `<pre class="diff-pre">${escapeHtml(p.diff)}</pre>` : ''}
    </details>`
    : '';

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(p.title)} — Agent CLI Hub Snapshot</title>
<style>
:root{--bg:#0f1117;--card:#171a23;--line:#262b3a;--tx:#e8ecf4;--sub:#9aa4b8;--acc:#5b8cff;--user:#1e2638;--ok:#34d399}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:24px 16px 48px}
header{border-bottom:1px solid var(--line);padding-bottom:16px;margin-bottom:20px}
h1{font-size:20px;margin:0 0 8px;word-break:break-word}
.meta{display:flex;gap:8px;flex-wrap:wrap;color:var(--sub);font-size:12px;align-items:center}
.badge{padding:2px 8px;border-radius:999px;background:#1e2433;border:1px solid var(--line);color:var(--tx)}
.badge.ok{border-color:rgba(52,211,153,.4);color:var(--ok)}
.msg{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:12px}
.msg-user{background:var(--user);border-color:#2d3a57}
.msg-hd{display:flex;justify-content:space-between;font-size:12px;color:var(--sub);margin-bottom:6px}
.role{font-weight:600;color:var(--tx)}
.msg-bd{word-break:break-word;overflow-wrap:anywhere}
.msg-bd a{color:var(--acc)}
.msg-bd code{background:#0b0d13;padding:1px 5px;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12.5px}
pre.code,pre.diff-pre,pre.diff-stat{background:#0b0d13;border:1px solid var(--line);border-radius:8px;padding:10px 12px;overflow:auto;font:12.5px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;margin:8px 0}
pre.code code{background:transparent;padding:0}
.diff-sec{margin-top:20px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}
.diff-sec summary{cursor:pointer;font-weight:600}
footer{margin-top:28px;color:var(--sub);font-size:12px;text-align:center}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>${escapeHtml(p.title)}</h1>
    <div class="meta">
      ${p.agent ? `<span class="badge">${escapeHtml(p.agent.toUpperCase())}</span>` : ''}
      <span class="badge ok">시크릿 자동 마스킹 적용됨</span>
      <span>메시지 ${p.messageCount}개</span>
      <span>생성 ${escapeHtml(tsText(p.updatedAt))}</span>
    </div>
  </header>
  <main>${msgHtml || '<p class="meta">표시할 메시지가 없습니다.</p>'}</main>
  ${diffHtml}
  <footer>Agent CLI Hub · 오프라인 스냅샷 (외부 전송·인바운드 노출 없음)</footer>
</div>
</body>
</html>`;
}

function renderShareMarkdown(payload) {
  const p = payload;
  const lines = [
    `# ${p.title}`,
    '',
    `> Agent CLI Hub 공유 스냅샷 · ${p.agent ? `에이전트: ${p.agent.toUpperCase()} · ` : ''}메시지 ${p.messageCount}개 · 시크릿 자동 마스킹 적용됨`,
    '',
  ];
  for (const m of p.messages) {
    const roleLabel = m.role === 'user' ? '사용자' : m.role === 'assistant' ? (p.agent ? p.agent.toUpperCase() : 'AI') : '시스템';
    lines.push(`### ${roleLabel}`, '', m.text, '');
  }
  if (p.diffStat || p.diff) {
    lines.push('---', '', '## Git 변경 내역', '');
    if (p.diffStat) lines.push('```', p.diffStat, '```', '');
    if (p.diff) lines.push('```diff', p.diff, '```', '');
  }
  return lines.join('\n');
}

function createShareStore(storeFile) {
  function load() {
    if (!storeFile) return { shares: [] };
    try {
      const parsed = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
      return parsed && Array.isArray(parsed.shares) ? parsed : { shares: [] };
    } catch { return { shares: [] }; }
  }
  function save(data) {
    if (!storeFile) return;
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    const tmp = `${storeFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, storeFile);
  }
  function list(sessionKey = '') {
    const all = load().shares;
    return sessionKey ? all.filter((s) => s.sessionKey === sessionKey) : all;
  }
  function get(shareId) {
    return load().shares.find((s) => s.id === shareId) || null;
  }
  function upsert(record) {
    const data = load();
    data.shares = [record, ...data.shares.filter((s) => s.id !== record.id)].slice(0, 100);
    save(data);
    return record;
  }
  function remove(shareId) {
    const data = load();
    const before = data.shares.length;
    data.shares = data.shares.filter((s) => s.id !== shareId);
    if (data.shares.length !== before) save(data);
    return data.shares.length !== before;
  }
  return { load, save, list, get, upsert, remove };
}

function extractGistId(url) {
  const m = String(url || '').match(/gist\.github\.com\/(?:[^/\s]+\/)?([a-f0-9]{16,40})/i);
  return m ? m[1] : '';
}

function createSessionShareService({ storeFile, run = execFileAsync } = {}) {
  const store = createShareStore(storeFile);

  async function withTempFile(name, content, fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-share-'));
    const file = path.join(dir, name);
    try {
      fs.writeFileSync(file, content, { encoding: 'utf8', mode: 0o600 });
      return await fn(file);
    } finally {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  }

  async function ghExec(args) {
    return run('gh', args, {
      windowsHide: true,
      timeout: 30_000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
    });
  }

  async function publishGist({ sessionKey = '', payload, desc = '' }) {
    const md = renderShareMarkdown(payload);
    const description = String(desc || payload.title || 'Agent CLI Hub session').slice(0, 180);
    const url = await withTempFile('session.md', md, async (file) => {
      // NEVER pass --public: always create a secret (unlisted) gist.
      const { stdout } = await ghExec(['gist', 'create', '--desc', description, file]);
      return String(stdout || '').trim().split(/\r?\n/).find((l) => /^https:\/\//.test(l.trim()))?.trim() || '';
    });
    const gistId = extractGistId(url);
    if (!url || !gistId) throw new Error('Secret Gist URL을 확인하지 못했습니다.');
    const record = {
      id: `gist-${crypto.randomBytes(6).toString('hex')}`,
      kind: 'gist',
      sessionKey,
      title: payload.title,
      gistId,
      url,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    store.upsert(record);
    return record;
  }

  async function updateGist(shareId, payload) {
    const rec = store.get(shareId);
    if (!rec || rec.kind !== 'gist' || !rec.gistId) throw new Error('공유 Gist 기록을 찾을 수 없습니다.');
    const md = renderShareMarkdown(payload);
    await withTempFile('session.md', md, async (file) => {
      await ghExec(['gist', 'edit', rec.gistId, '-a', file]);
    });
    const next = { ...rec, title: payload.title, updatedAt: Date.now() };
    store.upsert(next);
    return next;
  }

  async function deleteGist(shareId) {
    const rec = store.get(shareId);
    if (!rec || rec.kind !== 'gist' || !rec.gistId) throw new Error('공유 Gist 기록을 찾을 수 없습니다.');
    await ghExec(['gist', 'delete', rec.gistId, '--yes']);
    store.remove(shareId);
    return { ok: true, id: shareId, gistId: rec.gistId };
  }

  return {
    store,
    sanitizeShareText,
    sanitizePayload,
    renderShareHtml,
    renderShareMarkdown,
    publishGist,
    updateGist,
    deleteGist,
  };
}

module.exports = {
  createSessionShareService,
  createShareStore,
  sanitizeShareText,
  sanitizePayload,
  renderShareHtml,
  renderShareMarkdown,
  extractGistId,
};
