'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hubDir = process.env.HUB_DIR || path.resolve(__dirname, '..', '..', '..', 'hub');
const root = path.resolve(process.env.DOTS_RELAY_ROOT || path.join(os.homedir(), '.agent-cli-hub', 'apps', 'dots-relay'));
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
const hubBase = (process.env.HUB_BASE_URL || process.env.CCD_BASE || 'http://127.0.0.1:' + (Number(process.env.CCD_PORT)||7777)).replace(/\/+$/, '');

function readHubToken() {
  const token = process.env.HUB_TOKEN || process.env.CCD_TOKEN;
  if (token) return token.trim();
  const candidates = [
    path.join(hubDir, '.token'),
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
