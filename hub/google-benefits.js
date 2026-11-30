'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const CACHE_TTL_MS = 5 * 60 * 1000;

function findPythonScriptExe(name) {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', ''] : [''];
  const dirs = [];
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    for (const root of [path.join(appData, 'Python'), path.join(localAppData, 'Programs', 'Python')]) {
      try {
        for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
          if (ent.isDirectory() && /^Python\d+/i.test(ent.name)) dirs.push(path.join(root, ent.name, 'Scripts'));
        }
      } catch {}
    }
  } else {
    dirs.push(path.join(os.homedir(), '.local', 'bin'));
  }
  for (const d of dirs) {
    for (const ext of exts) {
      const cand = path.join(d, name + ext);
      if (fs.existsSync(cand)) return cand;
    }
  }
  return name;
}

function inferTierFromPlan(plan) {
  const s = String(plan || '').toLowerCase();
  if (!s) return { tier: '', monthlyUsd: 0, label: '' };
  if (/ultra.*20|20x/i.test(s)) return { tier: 'ultra20', monthlyUsd: 100, label: plan };
  if (/ultra/i.test(s)) return { tier: 'ultra5', monthlyUsd: 40, label: plan };
  if (/\bpro\b/i.test(s)) return { tier: 'pro', monthlyUsd: 10, label: plan };
  return { tier: '', monthlyUsd: 0, label: plan };
}

function sanitizeEmailKey(email) {
  return String(email || '').trim().toLowerCase().replace(/[^a-z0-9._@+-]/g, '_');
}

function readJsonSafe(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 15000, windowsHide: true, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || ''), code: err?.code ?? 0 });
    });
  });
}

function parseColabUsageText(text) {
  const s = String(text || '');
  const bal = /(?:balance|remaining|compute\s*units?|ccu)\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)/i.exec(s)
    || /([0-9]+(?:\.[0-9]+)?)\s*(?:compute\s*units?|ccu)\b/i.exec(s);
  const rate = /(?:burn\s*rate|consumption\s*rate|rate)\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)/i.exec(s);
  if (!bal) return null;
  return {
    balance: Number(bal[1]),
    burnRate: rate ? Number(rate[1]) : null,
  };
}

function parseGflowCreditsList(text) {
  const map = new Map();
  const raw = String(text || '').trim();
  if (!raw) return map;
  try {
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : (parsed.profiles || parsed.accounts || []);
    for (const row of list) {
      const key = String(row.email || row.profile || row.name || '').trim().toLowerCase();
      const val = Number(row.credits ?? row.balance ?? row.remaining);
      if (key && Number.isFinite(val)) map.set(key, val);
    }
    if (map.size) return map;
  } catch {}
  for (const line of raw.split(/\r?\n/)) {
    const m = /([a-z0-9._%+-]+@[a-z0-9.-]+|[a-z0-9._-]{2,})\s*[:|\t-]\s*([0-9,]+(?:\.[0-9]+)?)\s*(?:credits?|pts?|점)?/i.exec(line);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const val = Number(m[2].replace(/,/g, ''));
    if (key && Number.isFinite(val)) map.set(key, val);
  }
  return map;
}

function parseCcuInfoPayload(raw) {
  const cleaned = String(raw || '').replace(/^\)\]\}'\s*/, '');
  const obj = JSON.parse(cleaned);
  const bal = Number(obj.currentBalance ?? obj.balance ?? obj.computeUnitsBalance);
  const rate = Number(obj.consumptionRateHourly ?? obj.burnRate ?? obj.hourlyRate);
  if (!Number.isFinite(bal)) return null;
  return {
    balance: Math.round(bal * 100) / 100,
    burnRate: Number.isFinite(rate) ? Math.round(rate * 100) / 100 : null,
  };
}

async function exchangeAdcRefreshToken(adcJson, fetcher = fetch) {
  if (!adcJson || !adcJson.client_id || !adcJson.client_secret || !adcJson.refresh_token) return null;
  const res = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: adcJson.client_id,
      client_secret: adcJson.client_secret,
      refresh_token: adcJson.refresh_token,
      grant_type: 'refresh_token',
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.access_token || null;
}

function isValidBqTable(ref) {
  return /^[a-z0-9_.-]+$/i.test(String(ref || '').trim()) && String(ref || '').includes('.');
}

async function queryBigQueryCredits({ accessToken, projectId, bqTable, monthlyUsd }, fetcher = fetch) {
  if (!accessToken || !projectId || !isValidBqTable(bqTable)) return null;
  const safeProj = encodeURIComponent(String(projectId).trim());
  const sql = `SELECT IFNULL(SUM(cost), 0) AS gross_cost, IFNULL(SUM((SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)), 0) AS credit_offset FROM \`${bqTable.trim()}\` WHERE invoice.month = FORMAT_DATE('%Y%m', CURRENT_DATE())`;
  const res = await fetcher(`https://bigquery.googleapis.com/bigquery/v2/projects/${safeProj}/queries`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ query: sql, useLegacySql: false, timeoutMs: 10000 }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`BigQuery HTTP ${res.status}${errTxt ? `: ${errTxt.slice(0, 120)}` : ''}`);
  }
  const data = await res.json();
  const row = data?.rows?.[0]?.f;
  const grossCost = Number(row?.[0]?.v ?? 0);
  const creditOffset = Number(row?.[1]?.v ?? 0);
  const usedUsd = Math.round(Math.abs(creditOffset || grossCost) * 100) / 100;
  const grant = Number(monthlyUsd) || 0;
  const remainingUsd = grant > 0 ? Math.max(0, Math.round((grant - usedUsd) * 100) / 100) : null;
  return {
    source: 'bigquery',
    monthlyUsd: grant,
    usedUsd,
    remainingUsd,
    grossCost: Math.round(grossCost * 100) / 100,
  };
}

function createGoogleBenefitsService({ baseDir, fetcher = fetch, execFn = execFileAsync } = {}) {
  const dataDir = path.join(baseDir || __dirname, 'data');
  const configFile = path.join(dataDir, 'google-benefits.json');
  const profilesDir = path.join(dataDir, 'google-profiles');
  let cache = { at: 0, byEmail: {}, cli: null };
  let inflight = null;

  const readConfig = () => {
    const raw = readJsonSafe(configFile, {});
    return raw && typeof raw === 'object' ? raw : {};
  };

  const getPublicConfig = (email = '') => {
    const cfg = readConfig();
    const maskOne = (em, row = {}) => {
      const adcPath = row.adcPath || path.join(profilesDir, sanitizeEmailKey(em), 'adc.json');
      const colabTokenPath = path.join(profilesDir, sanitizeEmailKey(em), 'colab-token.json');
      return {
        email: em,
        tier: row.tier || '',
        monthlyUsd: Number(row.monthlyUsd) || 0,
        bqProject: row.bqProject || '',
        bqTable: row.bqTable || '',
        gflowProfile: row.gflowProfile || '',
        adcConfigured: fs.existsSync(adcPath),
        colabConnected: fs.existsSync(colabTokenPath) || fs.existsSync(adcPath),
        adcPathHint: path.relative(dataDir, adcPath).replace(/\\/g, '/'),
      };
    };
    if (email) {
      const k = email.trim().toLowerCase();
      return maskOne(k, cfg[k] || {});
    }
    const out = {};
    for (const [k, v] of Object.entries(cfg)) out[k] = maskOne(k, v);
    return out;
  };

  const updateAccountConfig = (email, patch = {}) => {
    const key = String(email || '').trim().toLowerCase();
    if (!key || !key.includes('@')) throw new Error('유효한 Google 계정 이메일이 필요합니다.');
    const cfg = readConfig();
    const prev = cfg[key] || {};
    const tier = typeof patch.tier === 'string' ? patch.tier.trim() : (prev.tier || '');
    const tierDefaultUsd = tier === 'ultra20' ? 100 : tier === 'ultra5' ? 40 : tier === 'pro' ? 10 : 0;
    const monthlyUsd = patch.monthlyUsd !== undefined && patch.monthlyUsd !== ''
      ? Math.max(0, Number(patch.monthlyUsd) || 0)
      : (patch.tier !== undefined ? tierDefaultUsd : (Number(prev.monthlyUsd) || 0));
    const next = {
      ...prev,
      tier,
      monthlyUsd,
      bqProject: typeof patch.bqProject === 'string' ? patch.bqProject.trim() : (prev.bqProject || ''),
      bqTable: typeof patch.bqTable === 'string' ? patch.bqTable.trim() : (prev.bqTable || ''),
      gflowProfile: typeof patch.gflowProfile === 'string' ? patch.gflowProfile.trim() : (prev.gflowProfile || ''),
    };
    if (typeof patch.adcPath === 'string' && patch.adcPath.trim()) {
      const resolved = path.resolve(patch.adcPath.trim());
      if (!fs.existsSync(resolved)) throw new Error('지정한 ADC 자격증명 파일을 찾을 수 없습니다.');
      next.adcPath = resolved;
    }
    cfg[key] = next;
    writeJsonAtomic(configFile, cfg);
    cache.at = 0;
    return getPublicConfig(key);
  };

  const probeCliAvailability = async () => {
    const colabCmd = findPythonScriptExe('colab');
    const gflowCmd = findPythonScriptExe('gflow');
    const [colab, gflow] = await Promise.all([
      execFn(colabCmd, ['--help']),
      execFn(gflowCmd, ['--version']),
    ]);
    return { colab: colab.ok, gflow: gflow.ok, colabCmd, gflowCmd };
  };

  const fetchColabForAccount = async (email, row, accessToken, hasColabCli, colabCmd = 'colab') => {
    if (accessToken) {
      try {
        const res = await fetcher('https://colab.research.google.com/tun/m/ccu-info', {
          headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const parsed = parseCcuInfoPayload(await res.text());
          if (parsed) return { ok: true, source: 'api', ...parsed };
        }
      } catch {}
    }
    const adcPath = row.adcPath || path.join(profilesDir, sanitizeEmailKey(email), 'adc.json');
    if (hasColabCli && fs.existsSync(adcPath)) {
      const r = await execFn(colabCmd, ['--auth=adc', 'usage'], {
        env: { ...process.env, GOOGLE_APPLICATION_CREDENTIALS: adcPath },
      });
      if (r.ok) {
        const parsed = parseColabUsageText(r.stdout + '\n' + r.stderr);
        if (parsed) return { ok: true, source: 'cli', ...parsed };
      }
      return { ok: false, configured: true, error: (r.stderr || r.stdout || 'colab usage 실패').trim().slice(0, 120) };
    }
    return { ok: false, configured: fs.existsSync(adcPath), needsSetup: !fs.existsSync(adcPath) };
  };

  const refresh = async (emails = [], { force = false, plansByEmail = {} } = {}) => {
    const uniq = [...new Set(emails.map((e) => String(e || '').trim().toLowerCase()).filter((e) => e.includes('@')))];
    if (!force && cache.at && Date.now() - cache.at < CACHE_TTL_MS && uniq.every((e) => cache.byEmail[e])) {
      return { ok: true, fetchedAt: cache.at, cli: cache.cli, accounts: cache.byEmail };
    }
    if (inflight && !force) return inflight;
    inflight = (async () => {
      const cfg = readConfig();
      const cli = await probeCliAvailability();
      let gflowMap = new Map();
      if (cli.gflow && uniq.length) {
        const r = await execFn(cli.gflowCmd || 'gflow', ['credits', 'list']);
        if (r.ok) gflowMap = parseGflowCreditsList(r.stdout);
      }
      const byEmail = {};
      await Promise.all(uniq.map(async (email) => {
        const row = cfg[email] || {};
        const detected = inferTierFromPlan(plansByEmail[email] || '');
        const effectiveTier = row.tier || detected.tier || '';
        const effectiveMonthlyUsd = (Number(row.monthlyUsd) || 0) || detected.monthlyUsd || 0;
        const profDir = path.join(profilesDir, sanitizeEmailKey(email));
        const adcPath = row.adcPath || path.join(profDir, 'adc.json');
        const colabTokenPath = path.join(profDir, 'colab-token.json');
        const adcJson = fs.existsSync(adcPath) ? readJsonSafe(adcPath, null) : null;
        const colabTokenJson = fs.existsSync(colabTokenPath) ? readJsonSafe(colabTokenPath, null) : null;
        let adcAccessToken = null;
        if (adcJson) {
          try { adcAccessToken = await exchangeAdcRefreshToken(adcJson, fetcher); } catch {}
        }
        let colabAccessToken = adcAccessToken;
        if (colabTokenJson) {
          try { colabAccessToken = (await exchangeAdcRefreshToken(colabTokenJson, fetcher)) || colabAccessToken; } catch {}
        }
        const colab = await fetchColabForAccount(email, row, colabAccessToken, cli.colab, cli.colabCmd || 'colab');
        const flowKey = String(row.gflowProfile || email).trim().toLowerCase();
        const flowVal = gflowMap.has(flowKey) ? gflowMap.get(flowKey) : gflowMap.get(email.split('@')[0]);
        const flow = Number.isFinite(flowVal)
          ? { ok: true, balance: flowVal }
          : { ok: false, cliInstalled: cli.gflow, needsSetup: true };
        let devCredits = {
          ok: false,
          tier: effectiveTier,
          planLabel: detected.label || '',
          autoDetected: !row.tier && !!detected.tier,
          monthlyUsd: effectiveMonthlyUsd,
          bqConfigured: Boolean(row.bqProject && row.bqTable),
          needsSetup: !(row.bqProject && row.bqTable && adcJson),
        };
        if (adcAccessToken && row.bqProject && row.bqTable) {
          try {
            const bq = await queryBigQueryCredits({
              accessToken: adcAccessToken,
              projectId: row.bqProject,
              bqTable: row.bqTable,
              monthlyUsd: effectiveMonthlyUsd,
            }, fetcher);
            if (bq) devCredits = { ok: true, tier: effectiveTier, planLabel: detected.label || '', autoDetected: !row.tier && !!detected.tier, bqConfigured: true, ...bq };
          } catch (e) {
            devCredits.error = e.message;
          }
        }
        byEmail[email] = {
          email,
          colab,
          flow,
          devCredits,
          config: getPublicConfig(email),
        };
      }));
      cache = { at: Date.now(), byEmail, cli: { colab: cli.colab, gflow: cli.gflow } };
      return { ok: true, fetchedAt: cache.at, cli: cache.cli, accounts: byEmail };
    })().finally(() => { inflight = null; });
    return inflight;
  };

  const INSTALLABLE_TOOLS = {
    colab: { pkg: 'google-colab-cli', label: 'Google Colab CLI' },
    gflow: { pkg: 'gflow-cli', label: 'gflow-cli (Flow)' },
  };

  const installTool = async (tool) => {
    const spec = INSTALLABLE_TOOLS[String(tool || '').trim().toLowerCase()];
    if (!spec) throw new Error('지원하지 않는 도구입니다.');
    const r = await execFn('python', ['-m', 'pip', 'install', '--user', spec.pkg], { timeout: 180000 });
    cache.at = 0;
    const cli = await probeCliAvailability();
    cache.cli = cli;
    if (!r.ok) {
      const detail = (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 220);
      throw new Error(`${spec.label} 설치 실패${detail ? `: ${detail}` : ''}`);
    }
    return { ok: true, tool: String(tool).toLowerCase(), cli };
  };

  const saveAdcJson = (email, rawContent) => {
    const key = String(email || '').trim().toLowerCase();
    if (!key || !key.includes('@')) throw new Error('유효한 Google 계정 이메일이 필요합니다.');
    let parsed;
    try { parsed = typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent; } catch {
      throw new Error('올바른 JSON 형식의 ADC 파일이 아닙니다.');
    }
    if (!parsed || !parsed.client_id || !parsed.refresh_token) {
      throw new Error('ADC 파일에 client_id 및 refresh_token 항목이 필요합니다.');
    }
    const dest = path.join(profilesDir, sanitizeEmailKey(key), 'adc.json');
    writeJsonAtomic(dest, parsed);
    cache.at = 0;
    return getPublicConfig(key);
  };

  const connectTool = async (email, target) => {
    const key = String(email || '').trim().toLowerCase();
    if (!key || !key.includes('@')) throw new Error('유효한 Google 계정 이메일이 필요합니다.');
    const t = String(target || '').trim().toLowerCase();
    if (t === 'gflow') {
      const gflowCmd = findPythonScriptExe('gflow');
      const cfg = readConfig();
      const profile = String(cfg[key]?.gflowProfile || key).trim();
      const r = await execFn(gflowCmd, ['auth', 'login', '--browser', 'chrome', '--profile', profile, '--account', key], { timeout: 180000 });
      cache.at = 0;
      if (!r.ok) {
        const detail = (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 220);
        throw new Error(`Flow 로그인 실패${detail ? `: ${detail}` : ''}`);
      }
      return { ok: true, target: 'gflow', email: key };
    }
    if (t === 'colab') {
      const colabCmd = findPythonScriptExe('colab');
      // Clear single-slot OS keyring token first so Colab CLI opens fresh browser login for this account.
      await execFn('python', ['-c', 'import keyring\ntry:\n keyring.delete_password("google-colab-cli","oauth_token")\nexcept Exception:\n pass'], { timeout: 10000 });
      const r = await execFn(colabCmd, ['usage'], { timeout: 180000 });
      if (!r.ok) {
        const detail = (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 220);
        throw new Error(`Colab 로그인 실패${detail ? `: ${detail}` : ''}`);
      }
      const readTok = await execFn('python', ['-c', 'import keyring, sys\nv = keyring.get_password("google-colab-cli","oauth_token")\nif v: sys.stdout.write(v)'], { timeout: 10000 });
      const tokStr = (readTok.stdout || '').trim();
      if (tokStr) {
        try {
          const parsed = JSON.parse(tokStr);
          if (parsed && parsed.refresh_token) {
            writeJsonAtomic(path.join(profilesDir, sanitizeEmailKey(key), 'colab-token.json'), parsed);
          }
        } catch {}
      }
      cache.at = 0;
      return { ok: true, target: 'colab', email: key };
    }
    throw new Error('지원하지 않는 연결 대상입니다.');
  };

  return {
    getPublicConfig,
    updateAccountConfig,
    saveAdcJson,
    installTool,
    connectTool,
    refresh,
    getFast: () => ({ ok: true, fetchedAt: cache.at, cli: cache.cli, accounts: cache.byEmail }),
  };
}

module.exports = {
  createGoogleBenefitsService,
  parseColabUsageText,
  parseGflowCreditsList,
  parseCcuInfoPayload,
  queryBigQueryCredits,
};
