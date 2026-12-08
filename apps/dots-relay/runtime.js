'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '../..');
const root = path.join(os.homedir(), '.agent-cli-hub', 'apps', 'dots-relay');
const stateFile = path.join(root, 'state.json');
const controlFile = path.join(root, 'control.token');

const port = Number(process.env.DOTS_RELAY_PORT || 4789) || 4789;
const clampMaxTurns = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1) return 50;
  return Math.min(200, Math.floor(n));
};
const defaultMaxTurns = clampMaxTurns(process.env.DOTS_PICKLE_MAX_TURNS || 50);
const pollIntervalMs = Math.max(1500, Math.min(60_000, Number(process.env.DOTS_POLL_INTERVAL_MS || 4000) || 4000));
const hubBase = (process.env.HUB_BASE_URL || 'http://127.0.0.1:7777').replace(/\/+$/, '');

function readHubToken() {
  if (process.env.HUB_TOKEN) return String(process.env.HUB_TOKEN).trim();
  const candidates = [
    path.join(repoRoot, 'hub', '.token'),
    path.join(os.homedir(), '.agent-cli-hub', '.token'),
  ];
  for (const fp of candidates) {
    try {
      const tok = fs.readFileSync(fp, 'utf8').trim();
      if (tok) return tok;
    } catch {}
  }
  return '';
}

module.exports = {
  root,
  stateFile,
  controlFile,
  port,
  defaultMaxTurns,
  pollIntervalMs,
  hubBase,
  clampMaxTurns,
  readHubToken,
};
