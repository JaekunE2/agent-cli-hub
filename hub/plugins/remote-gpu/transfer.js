'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { q, nodeSpawn } = require('./delta-stage');
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const RETENTION_MS = 24 * 60 * 60 * 1000;

function safeResult(dir) {
  return typeof dir === 'string' && dir.length <= 512
    && dir.split('/').every(part => part && !/[<>:"\\|?*\x00-\x1f\x7f]/.test(part) && !/[. ]$/.test(part)
      && !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(part));
}

function ownedWorkdir(id, workdir) {
  return /^g\d+-[a-f0-9]{4}$/.test(id) && workdir.startsWith('/')
    && !workdir.split('/').some(part => part === '.' || part === '..')
    && workdir.endsWith('/.ccd-transfer/' + id);
}

function exit(child) {
  return new Promise(resolve => {
    child.on('error', () => resolve(null));
    child.on('close', resolve);
  });
}

function transport(ssh, slurm, node, command, stdio, timeout) {
  if (!node) return ssh(command, stdio, timeout);
  return nodeSpawn({ remoteSpawn: ssh, slurm }, node, command, stdio, timeout);
}

async function fetchResults(ssh, slurm, plan, say = console.error) {
  const errors = [];
  for (const dir of plan.dirs) {
    say(`[gpu] fetch ${plan.workdir}/${dir} → ${path.join(plan.dest, dir)}`);
    let staged;
    try {
      staged = await fs.mkdtemp(path.join(plan.dest, '.ccd-fetch-'));
      const down = transport(ssh, slurm, plan.node, `cd ${q(plan.workdir)} && tar -czf - -- ${q(dir)}`, ['ignore', 'pipe', 'ignore'], 3600000);
      const local = spawn(TAR, ['-xzf', '-', '-C', staged], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'], timeout: 3600000 });
      local.stdin.on('error', () => {});
      down.stdout.pipe(local.stdin);
      const [remoteCode, localCode] = await Promise.all([exit(down), exit(local)]);
      if (remoteCode !== 0 || localCode !== 0) throw new Error(`SSH/tar ${remoteCode ?? '?'} / ${localCode ?? '?'}`);
      const target = path.join(plan.dest, dir);
      await fs.cp(path.join(staged, dir), target, { recursive: true, verbatimSymlinks: true });
    } catch (error) {
      errors.push(`${dir}: ${error.message}`);
    } finally {
      if (staged) await fs.rm(staged, { recursive: true, force: true }).catch(() => {});
    }
  }
  return errors.join('; ');
}

async function cleanup(ssh, slurm, id, plan) {
  if (!plan.temporary || !ownedWorkdir(id, plan.workdir)) throw new Error('Invalid managed transfer directory');
  const target = q(plan.workdir);
  const command = `[ ! -L ${target} ] || exit 1; [ -e ${target} ] || exit 0; `
    + `[ "$(cat ${target}/.ccd-owner 2>/dev/null)" = ${q(id)} ] && rm -rf -- ${target} && [ ! -e ${target} ]`;
  const child = transport(ssh, slurm, plan.node, command, ['ignore', 'ignore', 'ignore'], 120000);
  if (await exit(child) !== 0) throw new Error('Remote temporary directory could not be removed');
}

module.exports = { fetchResults, cleanup, safeResult, ownedWorkdir, RETENTION_MS };
