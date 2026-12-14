'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function resolveAppDir() {
  const candidates = [
    process.env.PLACE_REVIEW_APP_DIR,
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
        const out = execFileSync(process.env.PLACE_REVIEW_PYTHON || 'python', pyArgs, {
          cwd: APP_DIR,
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
