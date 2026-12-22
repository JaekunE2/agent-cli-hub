'use strict';
// Model backends of the phone agent. Each one is  ask({ system, user, image, schema, signal }) → { text, tokens }
// (image = JPEG Buffer or null, text = the model's JSON). A new backend = one more entry in KINDS.
//
// Settings: "agent" inside the pickle "android" settings (data/plugins/pickle/override.json, else config.json "pickle"):
//   { "backend": "local", "backends": { "local":  { "kind": "ollama", "url": "http://127.0.0.1:11435", "model": "qwen3.8:27b" },
//                                       "codex":  { "kind": "codex", "model": "…", "effort": "low" },
//                                       "openai": { "kind": "openai", "url": "https://api.openai.com/v1", "model": "…", "keyEnv": "OPENAI_API_KEY" } } }
// Without it: "local" uses config.json "llm" ("local-fast" = the same with llm.fastModel as textModel: about 3x quicker on lists, a little less sure), "codex" uses config.json "gpt" and this PC's ChatGPT login. API keys come
// from the environment variable named in keyEnv and are never written down here.
// textModel (ollama) = a faster model for the steps that need no picture (element list, web text); model reads the screenshots.
// external:true = the screen (text or picture) leaves this network.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

// strict structured outputs want every property listed as required: optional ones become nullable
const strict = (s) => ({ ...s, additionalProperties: false, required: Object.keys(s.properties),
  properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, s.required.includes(k) ? v
    : { ...v, type: [v.type, 'null'], ...(v.enum ? { enum: [...v.enum, null] } : {}) }])) });

const httpError = async (r) => new Error(`HTTP ${r.status} ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)}`);

const KINDS = {
  ollama: { external: false, async ask(c, { system, user, image, schema, signal }) {
    const r = await fetch(`${c.url.replace(/\/+$/, '')}/api/chat`, { method: 'POST', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: image ? c.model : c.textModel || c.model, stream: false, think: false, format: schema, options: { temperature: 0, num_predict: 400 },
        // picture first, in its own message: inside one message Ollama puts the text ahead of it, which GUI models point worse with
        messages: [{ role: 'system', content: system }, ...(image ? [{ role: 'user', content: '', images: [image.toString('base64')] }] : []), { role: 'user', content: user }] }) });
    if (!r.ok) throw await httpError(r);
    const j = await r.json();
    return { text: j.message?.content || '', tokens: { in: j.prompt_eval_count || 0, out: j.eval_count || 0 } };
  } },
  openai: { external: true, async ask(c, { system, user, image, schema, signal }) {
    const key = process.env[c.keyEnv || 'OPENAI_API_KEY'];
    if (!key) throw new Error(`환경변수 ${c.keyEnv || 'OPENAI_API_KEY'} 가 없습니다`);
    const r = await fetch(`${(c.url || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`, { method: 'POST', signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: c.model, response_format: { type: 'json_schema', json_schema: { name: 'phone_action', strict: true, schema: strict(schema) } },
        messages: [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text: user },
          ...(image ? [{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } }] : [])] }] }) });
    if (!r.ok) throw await httpError(r);
    const j = await r.json();
    return { text: j.choices?.[0]?.message?.content || '', tokens: { in: j.usage?.prompt_tokens || 0, out: j.usage?.completion_tokens || 0 } };
  } },
  // The Codex CLI with this PC's ChatGPT login, as in `ccd gpt`. Text on the phone's screen is untrusted, so the model
  // gets no tools at all here: it could otherwise be talked into reading files and typing them into the phone.
  codex: { external: true, async ask(c, { system, user, image, schema, signal }) {
    const CA = require('../../codex-accounts');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-agent-'));
    try {
      const f = (n) => path.join(dir, n);
      fs.writeFileSync(f('schema.json'), JSON.stringify(strict(schema)));
      if (image) fs.writeFileSync(f('screen.jpg'), image);
      const off = ['shell_tool', 'unified_exec', 'apps', 'plugins', 'hooks', 'multi_agent', 'browser_use', 'computer_use', 'in_app_browser', 'image_generation', 'view_image'];
      const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--color', 'never', '-s', 'read-only', '-C', dir,
        ...off.flatMap((x) => ['--disable', x]), '-c', 'web_search="disabled"', '-c', `model_reasoning_effort="${/^\w+$/.test(c.effort || '') ? c.effort : 'low'}"`,
        '--output-schema', f('schema.json'), '-o', f('out.json'), ...(c.model ? ['-m', c.model] : []), ...(image ? ['-i', f('screen.jpg')] : []), '-'];
      let err = '';
      const code = await new Promise((ok, bad) => {
        const p = spawn(CA.codexExe(c.exe), args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true, signal, env: { ...process.env, ...CA.envFor({ main: true }) } });
        p.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
        p.stdin.on('error', () => {});
        p.on('error', bad); p.on('close', ok);
        p.stdin.end(`${system}\n\n${user}`);
      });
      const text = fs.existsSync(f('out.json')) ? fs.readFileSync(f('out.json'), 'utf8') : '';
      if (!text.trim()) throw new Error(CA.LIMIT_RE.test(err) ? 'ChatGPT 사용 한도에 걸렸습니다' : `codex 종료 코드 ${code}: ${err.trim().split('\n').pop()?.slice(0, 200) || ''}`);
      const m = /tokens used\D*([\d,]+)/i.exec(err);
      return { text, tokens: { in: m ? Number(m[1].replace(/,/g, '')) : 0, out: 0 } };
    } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
  } },
};

function backends(agentCfg = {}, hubCfg = {}) {
  const out = {};
  if (hubCfg.llm?.url) out.local = { kind: 'ollama', url: hubCfg.llm.url, model: hubCfg.llm.visionModel || hubCfg.llm.model };
  if (out.local && hubCfg.llm.fastModel) out['local-fast'] = { ...out.local, textModel: hubCfg.llm.fastModel };
  out.codex = { kind: 'codex', model: hubCfg.gpt?.model || '', exe: hubCfg.gpt?.codex };
  for (const [name, b] of Object.entries(agentCfg.backends || {})) if (b && KINDS[b.kind || out[name]?.kind]) out[name] = { ...out[name], ...b };
  const def = out[agentCfg.backend] ? agentCfg.backend : out.local ? 'local' : 'codex';
  return { list: out, def };
}

function openBackend(set, name, model) {
  const id = name || set.def, c = set.list[id];
  if (!c) throw Object.assign(new Error(`없는 백엔드: ${id} (${Object.keys(set.list).join(', ')})`), { code: 400 });
  if (model && !/^[\w.:/-]{1,80}$/.test(model)) throw Object.assign(new Error('model 이름이 잘못되었습니다'), { code: 400 });
  const cfg = model ? { ...c, model, textModel: '' } : c;
  return { id, model: cfg.model || '(기본)', ...(cfg.textModel ? { textModel: cfg.textModel } : {}), external: KINDS[c.kind].external, ask: (q) => KINDS[c.kind].ask(cfg, q) };
}

module.exports = { backends, openBackend, strict, KINDS };
