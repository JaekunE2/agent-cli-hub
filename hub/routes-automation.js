'use strict';

const path = require('node:path');
const { createSessionChains } = require('./session-chains');
const { draftPlaybookFromSession, savePlaybookSkill } = require('./playbook-extractor');
const { createExternalTriggers } = require('./external-triggers');

function readRawBody(req, maxBytes = 512 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (d) => {
      total += d.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('payload too large'));
        return;
      }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function createAutomationRoutes({ hub, baseDir, send, body, authed, local }) {
  const dataDir = baseDir ? path.join(baseDir, 'data') : '';

  const spawnAgentSession = async ({ agent = 'codex', cwd, title = '', prompt = '' }) => {
    if (!hub?.createTerm) throw new Error('터미널 생성 기능이 준비되지 않았습니다.');
    const ag = ['claude', 'codex', 'agy'].includes(agent) ? agent : 'codex';
    let cmd = 'claude.exe';
    let args = ['--dangerously-skip-permissions'];
    if (ag === 'codex' && typeof hub.codexLaunch === 'function') {
      ({ cmd, args } = hub.codexLaunch(['--dangerously-bypass-approvals-and-sandbox']));
    } else if (ag === 'agy' && typeof hub.agyExe === 'function') {
      cmd = hub.agyExe();
      args = ['--dangerously-skip-permissions'];
    }
    const term = hub.createTerm({ cwd, cmd, args, title: title || `${ag} auto` });
    const spawned = await term.spawnResult;
    if (!spawned || spawned.error) throw new Error('자동화 세션을 시작하지 못했습니다.');
    if (prompt && typeof hub.sendSessionPrompt === 'function') {
      setTimeout(() => { hub.sendSessionPrompt(term.id, prompt).catch(() => {}); }, 2500).unref?.();
    }
    return { termId: String(term.id) };
  };

  const chains = createSessionChains(
    hub,
    dataDir ? path.join(dataDir, 'session-chains.json') : '',
    {
      spawnTarget: async ({ agent, cwd, title }) => (await spawnAgentSession({ agent, cwd, title })).termId,
    },
  );
  const triggers = createExternalTriggers(
    dataDir ? path.join(dataDir, 'external-triggers.json') : '',
    { launchSession: spawnAgentSession },
  );

  // Periodic non-blocking ticks (unref so process exits cleanly)
  if (dataDir) {
    setInterval(() => { chains.tick().catch(() => {}); }, 5000).unref?.();
  }

  async function handleWebhook(p, req, res) {
    const m = /^\/api\/triggers\/webhook\/([a-zA-Z0-9_-]{6,40})$/.exec(p);
    if (!m || req.method !== 'POST') return false;
    try {
      const rawBuf = await readRawBody(req);
      const out = await triggers.handleWebhook({ ruleId: m[1], rawBodyBuf: rawBuf, headers: req.headers });
      send(res, out.status, out.body);
    } catch (err) {
      send(res, 400, { ok: false, error: err.message || 'webhook error' });
    }
    return true;
  }

  async function handle(p, url, req, res) {
    if (!p.startsWith('/api/chains') && !p.startsWith('/api/playbook/') && !p.startsWith('/api/triggers/')) {
      return false;
    }
    if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }

    try {
      // --- Session Chains ---
      if (p === '/api/chains' && req.method === 'GET') {
        send(res, 200, { ok: true, chains: chains.listChains() });
        return true;
      }
      if (p === '/api/chains' && req.method === 'POST') {
        const b = await body(req);
        const record = chains.addChain(b);
        send(res, 200, { ok: true, chain: record });
        return true;
      }
      if (p === '/api/chains' && req.method === 'DELETE') {
        const id = String(url.searchParams.get('id') || '').trim();
        const mode = url.searchParams.get('mode') || 'cancel';
        const ok = mode === 'remove' ? chains.removeChain(id) : chains.cancelChain(id);
        send(res, ok ? 200 : 404, { ok });
        return true;
      }

      // --- Playbook / Skill Extractor ---
      if (p === '/api/playbook/draft' && req.method === 'POST') {
        const b = await body(req);
        const sessionKey = String(b?.session || '').trim();
        let payload = { title: b?.name || 'session-playbook', messages: [] };
        if (sessionKey && hub._shareRoutes?.collectSessionPayload) {
          payload = await hub._shareRoutes.collectSessionPayload(sessionKey, { includeDiff: false, maskPaths: true });
        } else if (Array.isArray(b?.messages)) {
          payload.messages = b.messages;
        }
        send(res, 200, draftPlaybookFromSession(payload, { name: b?.name, description: b?.description }));
        return true;
      }
      if (p === '/api/playbook/save' && req.method === 'POST') {
        if (!local(req)) { send(res, 403, { ok: false, error: '플레이북 저장은 로컬 PC에서 실행하세요.' }); return true; }
        const b = await body(req);
        const vaultDir = hub?.getVaultDir?.() || (baseDir ? path.join(baseDir, '..', 'vault') : '');
        const saved = savePlaybookSkill({ slug: b?.slug, content: b?.content, vaultDir });
        send(res, 200, saved);
        return true;
      }

      // --- External Triggers ---
      if (p === '/api/triggers/rules' && req.method === 'GET') {
        send(res, 200, { ok: true, rules: triggers.listRules() });
        return true;
      }
      if (p === '/api/triggers/rules' && req.method === 'POST') {
        if (!local(req)) { send(res, 403, { ok: false, error: '트리거 규칙 생성은 로컬 PC에서 실행하세요.' }); return true; }
        const b = await body(req);
        const created = triggers.addRule(b);
        send(res, 200, { ok: true, ...created });
        return true;
      }
      if (p === '/api/triggers/rules' && req.method === 'DELETE') {
        const id = String(url.searchParams.get('id') || '').trim();
        const ok = triggers.removeRule(id);
        send(res, ok ? 200 : 404, { ok });
        return true;
      }
      if (p === '/api/triggers/logs' && req.method === 'GET') {
        send(res, 200, { ok: true, logs: triggers.listLogs() });
        return true;
      }
      if (p === '/api/triggers/test' && req.method === 'POST') {
        const b = await body(req);
        const rawBuf = Buffer.from(JSON.stringify(b?.payload || { title: 'Test Event', text: b?.text || 'dry-run test' }), 'utf8');
        const out = await triggers.handleWebhook({ ruleId: String(b?.ruleId || ''), rawBodyBuf: rawBuf, headers: {}, dryRun: true });
        send(res, out.status, out.body);
        return true;
      }
    } catch (err) {
      send(res, 400, { ok: false, error: err.message || String(err) });
      return true;
    }
    return false;
  }

  return { chains, triggers, handleWebhook, handle };
}

module.exports = { createAutomationRoutes };
