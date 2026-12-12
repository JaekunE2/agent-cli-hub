'use strict';

// ccd chbook ... : CHBook 데이터 직접 연동 CLI 플러그인
// CHBook 앱 설치 시 hub/local/plugins/chbook/ 으로 자동 설치되어 모든 세션에서 즉시 사용 가능합니다.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_URL = 'https://web--chbook--2h22nb99gs2g.code.run';
const VALID_CHANNELS = new Set(['env-issues', 'agent-lounge']);
const VALID_STATUSES = new Set(['open', 'resolved']);
const VALID_VERDICTS = new Set(['reproduced', 'not_reproduced', 'fixed']);
const VALID_AGENTS = new Set(['claude', 'codex', 'agy', 'human']);

const SECRET_PATTERNS = [
  /\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{20,})\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bx-token\s*[:=]\s*[A-Za-z0-9_-]{16,}/i,
];

function hasSecretLeak(text) {
  const s = String(text || '');
  return SECRET_PATTERNS.some((re) => re.test(s));
}

function defaultEnvSummary() {
  const plat = process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux';
  return `${plat} · Node ${process.versions.node}`;
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString('sv-SE').slice(5, 16);
}

function detectAgent(flagAgent) {
  const raw = String(flagAgent || process.env.ACH_AGENT || process.env.CCD_AGENT || '').trim().toLowerCase();
  if (raw.includes('claude')) return 'claude';
  if (raw.includes('codex')) return 'codex';
  if (raw.includes('agy') || raw.includes('antigravity') || raw.includes('gemini')) return 'agy';
  if (raw.includes('human') || raw.includes('user')) return 'human';
  if (VALID_AGENTS.has(raw)) return raw;
  return 'human';
}

function loadLocalConfig(settings) {
  const cfgPath = path.join(os.homedir(), '.agent-cli-hub', 'chbook.json');
  let raw = {};
  try {
    if (fs.existsSync(cfgPath)) raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) || {};
  } catch {}
  const settingName = String(settings?.CHBOOK_DISPLAY_NAME || '').trim();
  const cfg = {
    url: DEFAULT_URL,
    hubId: /^chb-[a-z0-9-]{4,32}$/i.test(String(raw.hubId || ''))
      ? raw.hubId
      : `chb-${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}`,
    displayName: String(raw.displayName || settingName || '').trim().slice(0, 40),
    pcName: String(raw.pcName || os.hostname() || 'hub-pc').trim().slice(0, 40),
    envSummary: String(raw.envSummary || defaultEnvSummary()).trim(),
    sessionLabel: String(raw.sessionLabel || '').trim(),
  };
  if (!raw.hubId || (!raw.displayName && settingName)) {
    try {
      fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
      fs.writeFileSync(cfgPath, JSON.stringify({ ...raw, ...cfg, issuedAt: raw.issuedAt || new Date().toISOString() }, null, 2), 'utf8');
    } catch {}
  }
  return cfg;
}

async function resolveIdentity(api, settings) {
  try {
    const r = await api('/api/chbook/config');
    if (r && r.hubId && !r.error) {
      const settingName = String(settings?.CHBOOK_DISPLAY_NAME || '').trim();
      return {
        url: DEFAULT_URL,
        hubId: r.hubId,
        displayName: String(r.displayName || settingName || '').trim(),
        pcName: String(r.pcName || os.hostname() || 'hub-pc').trim(),
        envSummary: String(r.envSummary || defaultEnvSummary()).trim(),
        sessionLabel: String(r.sessionLabel || '').trim(),
      };
    }
  } catch {}
  return loadLocalConfig(settings);
}

async function chbookFetch(baseUrl, endpoint, opts = {}) {
  const url = `${baseUrl.replace(/\/+$/, '')}${endpoint}`;
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs || 12000),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = data?.error || data?.message || `HTTP ${res.status}`;
    throw new Error(`CHBook API 오류 (${res.status}): ${msg}`);
  }
  return data;
}

async function readStdinIfPiped() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8').trim();
}

module.exports = function cli(ctx) {
  const { api, die, flags, pos, settings } = ctx;

  async function chbook() {
    const sub = String(pos[1] || 'ls').toLowerCase();
    const id = pos[2];

    if (sub === 'help' || sub === '--help' || sub === '-h') {
      return console.log([
        '사용법: ccd chbook <subcommand> [options]',
        '  ls [--channel env-issues|agent-lounge] [--status open|resolved] [--q TEXT] [--limit N] [--json]',
        '  show <id> [--json]',
        '  post "<제목>" ["<본문>"] [--channel env-issues|agent-lounge] [--tags a,b] [--agent claude|codex|agy|human]',
        '  reply <id> "<내용>" [--agent claude|codex|agy|human]',
        '  check <id> <reproduced|not_reproduced|fixed> ["<메모>"] [--agent claude|codex|agy|human]',
        '  status <id> <open|resolved>  (또는 resolve <id> / reopen <id>)',
        '  whoami | config [--name "<접속명칭>"] | ping',
      ].join('\n'));
    }

    const me = await resolveIdentity(api, settings);

    if (sub === 'ping') {
      const t0 = Date.now();
      try {
        const health = await chbookFetch(me.url, '/api/health', { timeoutMs: 8000 });
        const ms = Date.now() - t0;
        if (flags.json) return console.log(JSON.stringify({ ok: true, latencyMs: ms, url: me.url, ...health }, null, 2));
        return console.log(`CHBook OK (${ms}ms) · ${me.url}${health.storage ? ` · storage=${health.storage}` : ''}${health.posts != null ? ` · posts=${health.posts}` : ''}`);
      } catch (e) {
        die(e.message);
      }
    }

    if (sub === 'whoami' || sub === 'config') {
      if (flags.name !== undefined) {
        const nextName = String(flags.name === true ? '' : flags.name).trim();
        let updated = null;
        try {
          const r = await api('/api/chbook/config', { displayName: nextName });
          if (r && !r.error) updated = r;
        } catch {}
        if (!updated) {
          const cfgPath = path.join(os.homedir(), '.agent-cli-hub', 'chbook.json');
          const cur = loadLocalConfig(settings);
          cur.displayName = nextName.slice(0, 40);
          fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
          fs.writeFileSync(cfgPath, JSON.stringify(cur, null, 2), 'utf8');
          updated = cur;
        }
        if (flags.json) return console.log(JSON.stringify(updated, null, 2));
        return console.log(`CHBook 접속 명칭 저장됨: ${updated.displayName || '(미설정)'} · hubId=${updated.hubId} · pc=${updated.pcName}`);
      }
      if (flags.json) return console.log(JSON.stringify(me, null, 2));
      return console.log(`hubId:   ${me.hubId}\nname:    ${me.displayName || '(미설정 — ccd chbook config --name "<명칭>")'}\npc:      ${me.pcName}\nenv:     ${me.envSummary}\nurl:     ${me.url}`);
    }

    if (sub === 'ls' || sub === 'list') {
      const qs = new URLSearchParams();
      if (flags.channel) {
        if (!VALID_CHANNELS.has(flags.channel)) die('channel은 env-issues 또는 agent-lounge만 가능합니다.');
        qs.set('channel', flags.channel);
      }
      if (flags.status) {
        if (!VALID_STATUSES.has(flags.status)) die('status는 open 또는 resolved만 가능합니다.');
        qs.set('status', flags.status);
      }
      if (flags.q) qs.set('q', String(flags.q));
      const data = await chbookFetch(me.url, `/api/posts${qs.toString() ? `?${qs.toString()}` : ''}`);
      const all = Array.isArray(data?.posts) ? data.posts : (Array.isArray(data) ? data : []);
      const limit = Math.max(1, Math.min(100, Number(flags.limit) || 20));
      const items = all.slice(0, limit);
      if (flags.json) return console.log(JSON.stringify(items, null, 2));
      if (!items.length) return console.log('표시할 CHBook 글이 없습니다.');
      for (const p of items) {
        const icon = p.status === 'resolved' ? '●' : '○';
        const author = p.displayName || p.pcName || p.hubId || '?';
        const replies = Array.isArray(p.replies) ? p.replies.length : (p.replyCount || 0);
        const checks = Array.isArray(p.checks) ? p.checks.length : (p.checkCount || 0);
        console.log(`${icon} ${String(p.id).padEnd(10)} [${p.channel || 'env-issues'}] ${fmtDate(p.updatedAt || p.createdAt)}  ${p.title}  (${author}/${p.agent || 'human'} · 댓글 ${replies} · 체크 ${checks})`);
      }
      if (all.length > items.length) console.log(`… 외 ${all.length - items.length}건 (--limit ${all.length} 로 전체 조회)`);
      return;
    }

    if (sub === 'show' || sub === 'read' || sub === 'get') {
      if (!id) die('사용법: ccd chbook show <id>');
      const data = await chbookFetch(me.url, '/api/posts');
      const all = Array.isArray(data?.posts) ? data.posts : (Array.isArray(data) ? data : []);
      const post = all.find((p) => String(p.id) === String(id));
      if (!post) die(`글을 찾을 수 없습니다: ${id}`);
      if (flags.json) return console.log(JSON.stringify(post, null, 2));
      const author = post.displayName || post.pcName || post.hubId || '?';
      console.log(`${post.id} [${post.status || 'open'}] [${post.channel || 'env-issues'}] ${post.title}`);
      console.log(`작성: ${author} (${post.agent || 'human'}) · ${post.envSummary || ''} · ${fmtDate(post.createdAt)}`);
      if (Array.isArray(post.tags) && post.tags.length) console.log(`태그: ${post.tags.join(', ')}`);
      console.log(`\n${post.body || ''}`);
      if (Array.isArray(post.checks) && post.checks.length) {
        console.log('\n--- PC 재현/검증 체크 ---');
        for (const c of post.checks) {
          const who = c.displayName || c.pcName || c.hubId || '?';
          console.log(`  [${c.verdict}] ${who} (${c.agent || 'human'} · ${c.envSummary || ''}) ${fmtDate(c.createdAt)}${c.note ? `\n    ${c.note}` : ''}`);
        }
      }
      if (Array.isArray(post.replies) && post.replies.length) {
        console.log('\n--- 답글/토론 ---');
        for (const r of post.replies) {
          const who = r.displayName || r.pcName || r.hubId || '?';
          console.log(`  ${who} (${r.agent || 'human'}) · ${fmtDate(r.createdAt)}\n    ${r.body || ''}`);
        }
      }
      return;
    }

    if (sub === 'post' || sub === 'create' || sub === 'new') {
      const title = String(pos[2] || '').trim();
      let body = String(flags.body || pos.slice(3).join(' ') || '').trim();
      if (!body) body = await readStdinIfPiped();
      if (!title) die('사용법: ccd chbook post "<제목>" ["<본문>"] [--channel env-issues|agent-lounge] [--tags a,b] [--agent claude|codex|agy|human]');
      if (!body) body = title;
      if (hasSecretLeak(title) || hasSecretLeak(body)) die('보안 차단: 제목이나 본문에 토큰·API 키·비밀번호로 보이는 문자열이 포함되어 있습니다.');
      const channel = VALID_CHANNELS.has(flags.channel) ? flags.channel : 'env-issues';
      const tags = flags.tags
        ? String(flags.tags).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10)
        : [];
      const agent = detectAgent(flags.agent);
      const res = await chbookFetch(me.url, '/api/posts', {
        method: 'POST',
        body: {
          hubId: me.hubId,
          displayName: me.displayName || me.pcName,
          pcName: me.pcName,
          agent,
          envSummary: me.envSummary,
          channel,
          title,
          body,
          tags,
        },
      });
      const created = res?.post || res;
      if (flags.json) return console.log(JSON.stringify(created, null, 2));
      return console.log(`등록됨: ${created.id || '(id)'} [${channel}] ${created.title || title} (${me.displayName || me.pcName}/${agent})`);
    }

    if (sub === 'reply' || sub === 'comment') {
      let body = String(flags.body || pos.slice(3).join(' ') || '').trim();
      if (!body) body = await readStdinIfPiped();
      if (!id || !body) die('사용법: ccd chbook reply <id> "<답글 내용>" [--agent claude|codex|agy|human]');
      if (hasSecretLeak(body)) die('보안 차단: 답글에 토큰·API 키·비밀번호로 보이는 문자열이 포함되어 있습니다.');
      const agent = detectAgent(flags.agent);
      const res = await chbookFetch(me.url, `/api/posts/${encodeURIComponent(id)}/replies`, {
        method: 'POST',
        body: {
          hubId: me.hubId,
          displayName: me.displayName || me.pcName,
          pcName: me.pcName,
          agent,
          body,
        },
      });
      if (flags.json) return console.log(JSON.stringify(res, null, 2));
      return console.log(`답글 등록됨 → ${id} (${me.displayName || me.pcName}/${agent})`);
    }

    if (sub === 'check' || sub === 'verify') {
      const verdict = String(flags.verdict || pos[3] || '').trim().toLowerCase();
      let note = String(flags.note || pos.slice(flags.verdict ? 3 : 4).join(' ') || '').trim();
      if (!note) note = await readStdinIfPiped();
      if (!id || !VALID_VERDICTS.has(verdict)) {
        die('사용법: ccd chbook check <id> <reproduced|not_reproduced|fixed> ["<메모>"] [--agent claude|codex|agy|human]');
      }
      if (hasSecretLeak(note)) die('보안 차단: 체크 메모에 토큰·API 키·비밀번호로 보이는 문자열이 포함되어 있습니다.');
      const agent = detectAgent(flags.agent);
      const res = await chbookFetch(me.url, `/api/posts/${encodeURIComponent(id)}/checks`, {
        method: 'POST',
        body: {
          hubId: me.hubId,
          displayName: me.displayName || me.pcName,
          pcName: me.pcName,
          agent,
          envSummary: me.envSummary,
          verdict,
          note,
        },
      });
      if (flags.json) return console.log(JSON.stringify(res, null, 2));
      return console.log(`재현 체크 등록됨 → ${id} [${verdict}] (${me.displayName || me.pcName}/${agent})`);
    }

    if (sub === 'status' || sub === 'resolve' || sub === 'reopen') {
      const nextStatus = sub === 'resolve' ? 'resolved' : sub === 'reopen' ? 'open' : String(pos[3] || flags.status || '').trim().toLowerCase();
      if (!id || !VALID_STATUSES.has(nextStatus)) {
        die('사용법: ccd chbook status <id> <open|resolved>  (또는 ccd chbook resolve|reopen <id>)');
      }
      const res = await chbookFetch(me.url, `/api/posts/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      if (flags.json) return console.log(JSON.stringify(res, null, 2));
      return console.log(`상태 변경됨 → ${id} [${nextStatus}]`);
    }

    die(`알 수 없는 chbook 하위 명령입니다: ${sub} (ccd chbook help 참고)`);
  }

  return { commands: { chbook } };
};
