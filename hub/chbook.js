'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_CHBOOK_URL = 'https://web--chbook--2h22nb99gs2g.code.run';

function generateLocalHubId() {
  return `chb-${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}`;
}

function defaultEnvSummary() {
  const plat = process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'macOS' : 'Linux';
  return `${plat} · Node ${process.versions.node}`;
}

function createCHBookManager({ dir }) {
  // Store CHBook identity in user home (~/.agent-cli-hub/chbook.json) so reinstalling
  // or resetting the Hub workspace never changes the issued hubId or displayName.
  const persistentDir = path.join(os.homedir(), '.agent-cli-hub');
  const dataFile = path.join(persistentDir, 'chbook.json');
  const legacyFile = path.join(dir, 'data', 'chbook.json');

  function readRaw() {
    try {
      if (fs.existsSync(dataFile)) return JSON.parse(fs.readFileSync(dataFile, 'utf8')) || {};
    } catch {}
    try {
      if (fs.existsSync(legacyFile)) {
        const legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8')) || {};
        if (legacy.hubId) {
          fs.mkdirSync(persistentDir, { recursive: true });
          fs.writeFileSync(dataFile, JSON.stringify(legacy, null, 2), 'utf8');
        }
        return legacy;
      }
    } catch {}
    return {};
  }

  function writeRaw(cfg) {
    fs.mkdirSync(persistentDir, { recursive: true });
    fs.writeFileSync(dataFile, JSON.stringify(cfg, null, 2), 'utf8');
  }

  function buildLaunchUrl(cfg) {
    const base = String(cfg.url || '').trim().replace(/\/+$/, '');
    if (!base) return '';
    try {
      const u = new URL(base);
      if (cfg.hubId) u.searchParams.set('hubId', cfg.hubId);
      if (cfg.displayName) u.searchParams.set('name', cfg.displayName);
      if (cfg.envSummary) u.searchParams.set('env', cfg.envSummary);
      return u.toString();
    } catch {
      return '';
    }
  }

  async function syncWithRemote(cfg) {
    const base = String(cfg.url || '').trim().replace(/\/+$/, '');
    if (!base) return { synced: false, cfg };
    try {
      const res = await fetch(`${base}/api/identity/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hubId: cfg.hubId || undefined,
          displayName: cfg.displayName,
          sessionLabel: cfg.sessionLabel,
          pcName: cfg.pcName,
          agent: 'human',
          envSummary: cfg.envSummary,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { synced: false, error: `HTTP ${res.status}`, cfg };
      const data = await res.json();
      if (data?.identity?.hubId) {
        cfg.hubId = data.identity.hubId;
        cfg.syncedAt = new Date().toISOString();
        writeRaw(cfg);
        return { synced: true, cfg };
      }
      return { synced: false, cfg };
    } catch (e) {
      return { synced: false, error: e.message, cfg };
    }
  }

  async function ensureIssued({ syncRemote = false } = {}) {
    const raw = readRaw();
    const pcName = String(raw.pcName || os.hostname() || 'hub-pc').trim().slice(0, 40);
    let changed = false;
    if (!raw.hubId || !/^chb-[a-z0-9-]{4,32}$/i.test(String(raw.hubId))) {
      raw.hubId = generateLocalHubId();
      raw.issuedAt = new Date().toISOString();
      changed = true;
    }
    if (!raw.pcName) { raw.pcName = pcName; changed = true; }
    if (typeof raw.displayName !== 'string') { raw.displayName = ''; changed = true; }
    if (!raw.envSummary) { raw.envSummary = defaultEnvSummary(); changed = true; }
    if (typeof raw.sessionLabel !== 'string') { raw.sessionLabel = ''; changed = true; }
    if (raw.url !== DEFAULT_CHBOOK_URL) { raw.url = DEFAULT_CHBOOK_URL; changed = true; }
    if (changed) writeRaw(raw);

    let syncResult = { synced: false, cfg: raw };
    if (syncRemote && raw.url) syncResult = await syncWithRemote(raw);
    return { ...syncResult.cfg, launchUrl: buildLaunchUrl(syncResult.cfg), synced: syncResult.synced, syncError: syncResult.error || null };
  }

  async function saveConfig(patch = {}) {
    const cur = await ensureIssued({ syncRemote: false });
    const next = {
      hubId: cur.hubId,
      issuedAt: cur.issuedAt || new Date().toISOString(),
      url: DEFAULT_CHBOOK_URL,
      displayName: patch.displayName !== undefined ? String(patch.displayName || '').trim().slice(0, 40) : cur.displayName,
      sessionLabel: patch.sessionLabel !== undefined ? String(patch.sessionLabel || '').trim().slice(0, 40) : cur.sessionLabel,
      pcName: cur.pcName,
      envSummary: cur.envSummary,
      syncedAt: cur.syncedAt || null,
    };
    writeRaw(next);
    const sync = next.url ? await syncWithRemote(next) : { synced: false, cfg: next };
    return { ...sync.cfg, launchUrl: buildLaunchUrl(sync.cfg), synced: sync.synced, syncError: sync.error || null };
  }

  async function reissueId() {
    const cur = await ensureIssued({ syncRemote: false });
    const next = {
      ...cur,
      hubId: generateLocalHubId(),
      issuedAt: new Date().toISOString(),
      syncedAt: null,
    };
    delete next.launchUrl;
    delete next.synced;
    delete next.syncError;
    writeRaw(next);
    const sync = next.url ? await syncWithRemote(next) : { synced: false, cfg: next };
    return { ...sync.cfg, launchUrl: buildLaunchUrl(sync.cfg), synced: sync.synced, syncError: sync.error || null };
  }

  async function ping() {
    const t0 = Date.now();
    try {
      const res = await fetch(`${DEFAULT_CHBOOK_URL}/api/health`, { signal: AbortSignal.timeout(6000) });
      const latencyMs = Date.now() - t0;
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok && !!body.ok, status: res.status, latencyMs, url: DEFAULT_CHBOOK_URL, posts: body.posts ?? null };
    } catch (e) {
      return { ok: false, status: 0, latencyMs: Date.now() - t0, url: DEFAULT_CHBOOK_URL, error: e.message };
    }
  }

  return { ensureIssued, saveConfig, reissueId, buildLaunchUrl, ping };
}

module.exports = { createCHBookManager, DEFAULT_CHBOOK_URL };
