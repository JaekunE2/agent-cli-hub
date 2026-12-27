'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function findApp() {
  const hub = findHubDir();
  if (!hub) return;
  try {
    const owner = path.join(__dirname, '.store-app');
    const id = fs.existsSync(owner) ? fs.readFileSync(owner, 'utf8').trim() : '';
    const { apps } = JSON.parse(fs.readFileSync(path.join(hub, 'data', 'apps.json'), 'utf8'));
    return apps.find(a => (!id || a.id === id) &&
      (a.id === 'place-review' || a.storeSource?.manifestId === 'place-review'));
  } catch {}
}

const app = findApp();

function resolveAppDir() {
  const candidates = [
    process.env.PLACE_REVIEW_APP_DIR,
    app?.cwd,
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '..', '..', '..', '..', 'apps', 'place-review'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'scripts', 'place_browser.py'))) return dir;
  }
  return path.resolve(__dirname, '..');
}

const APP_DIR = resolveAppDir();
const SCRIPT = path.join(APP_DIR, 'scripts', 'place_browser.py');
const VALID_CMDS = new Set([
  'status', 'seed-login', 'snapshot', 'upload-receipt', 'upload-photos',
  'select-tags', 'fill-review', 'submit', 'view-review', 'run-flow',
]);

function pushFlag(args, name, value) {
  if (value === undefined || value === null || value === false || value === '') return;
  if (value === true) { args.push(`--${name}`); return; }
  args.push(`--${name}`, String(value));
}

function buildPythonArgs(cmd, pos, flags) {
  const args = ['-X', 'utf8', SCRIPT, cmd];
  const rest = pos.slice(2);
  if (cmd === 'seed-login') {
    pushFlag(args, 'timeout', flags.timeout);
    pushFlag(args, 'out', flags.out);
    return args;
  }
  pushFlag(args, 'url', flags.url);
  pushFlag(args, 'out', flags.out);
  if (flags.headed) args.push('--headed');

  if (cmd === 'upload-receipt') {
    const receipt = flags.receipt || rest[0];
    if (receipt) args.push('--receipt', path.resolve(String(receipt)));
    pushFlag(args, 'visit-date', flags['visit-date']);
    pushFlag(args, 'visit-time', flags['visit-time']);
  } else if (cmd === 'upload-photos') {
    const photos = flags.photos ? String(flags.photos).split(',').map((s) => s.trim()).filter(Boolean) : rest;
    if (photos.length) args.push('--photos', ...photos.map((p) => path.resolve(p)));
  } else if (cmd === 'select-tags') {
    pushFlag(args, 'tags', flags.tags || rest.join(','));
  } else if (cmd === 'fill-review') {
    pushFlag(args, 'text', flags.text || rest.join(' '));
  } else if (cmd === 'view-review') {
    pushFlag(args, 'place', flags.place || rest.join(' '));
  } else if (cmd === 'run-flow') {
    if (flags.receipt) args.push('--receipt', path.resolve(String(flags.receipt)));
    pushFlag(args, 'visit-date', flags['visit-date']);
    pushFlag(args, 'visit-time', flags['visit-time']);
    pushFlag(args, 'rating', flags.rating);
    if (flags.photos) {
      const photos = String(flags.photos).split(',').map((s) => s.trim()).filter(Boolean);
      if (photos.length) args.push('--photos', ...photos.map((p) => path.resolve(p)));
    }
    pushFlag(args, 'tags', flags.tags);
    pushFlag(args, 'text', flags.text);
    if (flags.submit) args.push('--submit');
  }
  return args;
}

function findHubDir() {
  if (process.env.HUB_DIR && fs.existsSync(path.join(process.env.HUB_DIR, 'data', 'apps.json'))) {
    return process.env.HUB_DIR;
  }
  let cur = __dirname;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(cur, 'data', 'apps.json'))) return cur;
    const subHub = path.join(cur, 'hub');
    if (fs.existsSync(path.join(subHub, 'data', 'apps.json'))) return subHub;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

function loadAppEnv() {
  const env = {};
  const hubDir = findHubDir();
  if (!hubDir) return env;
  if (!app) return env;
  try {
    for (const s of app.settings || []) {
      if (s?.key && s.default !== undefined && s.default !== null) {
        env[s.key] = String(s.default);
      }
    }
    const secretsDir = path.join(hubDir, 'secrets');
    for (const ref of app.secretRefs || []) {
      const safeName = String(ref || '').replace(/[^a-zA-Z0-9_.-]/g, '');
      if (!safeName) continue;
      const p = path.join(secretsDir, safeName);
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        env[safeName.toUpperCase().replace(/[^A-Z0-9_]/g, '_')] = fs.readFileSync(p, 'utf8').trim();
      }
    }
    if (app.env && typeof app.env === 'object') {
      for (const [k, v] of Object.entries(app.env)) {
        if (v !== undefined && v !== null) env[k] = String(v);
      }
    }
  } catch {}
  return env;
}

module.exports = ({ die, pos, flags, BASE }) => ({
  commands: {
    async 'place-review'() {
      const cmd = pos[1] || 'status';
      if (!VALID_CMDS.has(cmd)) {
        die(`Usage: ccd place-review <${[...VALID_CMDS].join('|')}> [options]`);
      }
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(BASE).hostname)) {
        die('플레이스 리뷰 제어는 앱이 설치된 Hub PC에서 실행하세요.');
      }
      const pyArgs = buildPythonArgs(cmd, pos, flags);
      try {
        const fallback = process.platform === 'win32' && process.env.LOCALAPPDATA &&
          path.join(process.env.LOCALAPPDATA, 'Programs', 'Python', 'Python312', 'python.exe');
        const python = process.env.PLACE_REVIEW_PYTHON || process.env.CCD_PYTHON ||
          (fallback && fs.existsSync(fallback) ? fallback : 'python');
        const out = execFileSync(python, pyArgs, {
          cwd: APP_DIR,
          env: { ...loadAppEnv(), ...process.env },
          encoding: 'utf8',
          timeout: cmd === 'seed-login' ? 300000 : 120000,
          windowsHide: cmd !== 'seed-login' && !flags.headed,
        });
        console.log(out.trim());
      } catch (err) {
        const msg = (err.stdout || err.stderr || err.message || '').trim();
        die(msg || `place-review ${cmd} failed`);
      }
    },
  },
});
