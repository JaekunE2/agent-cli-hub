'use strict';

const fs = require('fs');
const path = require('path');

const BUILTIN_ADAPTERS = [
  require('./claude'),
  require('./codex'),
  require('./agy'),
  require('./cursor'),
];

const MODEL_RE = /^[a-zA-Z0-9._:/-]+$/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

const registry = new Map();

function normalizeAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object' || !adapter.id || typeof adapter.id !== 'string') {
    throw new Error('CLI adapter must define a string id');
  }
  const id = adapter.id.trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,32}$/.test(id)) {
    throw new Error(`Invalid CLI adapter id: ${adapter.id}`);
  }
  return {
    id,
    label: String(adapter.label || id),
    shortLabel: String(adapter.shortLabel || adapter.label || id),
    commandNames: Array.isArray(adapter.commandNames) ? adapter.commandNames.map((s) => String(s).toLowerCase()) : [id],
    capabilities: {
      resume: false,
      fork: false,
      modelFlag: false,
      effortFlag: false,
      skipPermissions: false,
      bracketedPaste: true,
      usageQuota: false,
      ...(adapter.capabilities || {}),
    },
    matchCommand: typeof adapter.matchCommand === 'function'
      ? adapter.matchCommand.bind(adapter)
      : (cmd) => {
          const base = path.basename(String(cmd || '')).toLowerCase();
          return (adapter.commandNames || [id]).some((n) => String(n).toLowerCase() === base);
        },
    buildModelEffortArgs: typeof adapter.buildModelEffortArgs === 'function'
      ? adapter.buildModelEffortArgs.bind(adapter)
      : () => [],
    buildLaunchArgs: typeof adapter.buildLaunchArgs === 'function'
      ? adapter.buildLaunchArgs.bind(adapter)
      : () => [],
    formatPaste: typeof adapter.formatPaste === 'function'
      ? adapter.formatPaste.bind(adapter)
      : (text, { nativeSlash = false } = {}) => (!nativeSlash && /[\n\t]/.test(text) ? `\x1b[200~${text}\x1b[201~` : text),
    builtin: !!adapter.builtin,
  };
}

function registerAdapter(adapter) {
  const norm = normalizeAdapter(adapter);
  registry.set(norm.id, norm);
  return norm;
}

function unregisterAdapter(id) {
  return registry.delete(String(id || '').toLowerCase());
}

for (const a of BUILTIN_ADAPTERS) {
  registerAdapter({ ...a, builtin: true });
}

function loadLocalAdapters(dir = path.join(__dirname, '..', 'local', 'adapters')) {
  const loaded = [];
  if (!fs.existsSync(dir)) return loaded;
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.js')) continue;
    const full = path.join(dir, name);
    try {
      delete require.cache[require.resolve(full)];
      const mod = require(full);
      const reg = registerAdapter({ ...mod, builtin: false });
      loaded.push(reg.id);
    } catch (e) {
      console.error(`[adapters] failed to load ${name}:`, e.message);
    }
  }
  return loaded;
}

function getAdapter(id) {
  return registry.get(String(id || '').trim().toLowerCase()) || null;
}

function listAdapters() {
  return [...registry.values()].map((a) => ({
    id: a.id,
    label: a.label,
    shortLabel: a.shortLabel,
    commandNames: a.commandNames,
    capabilities: a.capabilities,
    builtin: a.builtin,
  }));
}

function detectAdapterFromCommand(cmd, args = []) {
  const base = path.basename(String(cmd || '')).toLowerCase();
  for (const a of registry.values()) {
    try {
      if (a.matchCommand(base, args)) return a;
    } catch {}
  }
  return null;
}

function buildModelEffortArgs(agentId, model, effort) {
  const m = String(model || '').trim();
  const ef = String(effort || '').trim();
  const safeM = m && MODEL_RE.test(m) ? m : '';
  const safeE = ef && EFFORTS.includes(ef) ? ef : '';
  const adapter = getAdapter(agentId);
  if (!adapter) return [];
  return adapter.buildModelEffortArgs(safeM, safeE);
}

function formatPastePayload(agentId, text, opts = {}) {
  const adapter = getAdapter(agentId);
  if (!adapter) {
    return !opts.nativeSlash && /[\n\t]/.test(text) ? `\x1b[200~${text}\x1b[201~` : text;
  }
  return adapter.formatPaste(text, opts);
}

loadLocalAdapters();

module.exports = {
  registerAdapter,
  unregisterAdapter,
  loadLocalAdapters,
  getAdapter,
  listAdapters,
  detectAdapterFromCommand,
  buildModelEffortArgs,
  formatPastePayload,
};
