'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { readGpuServerStore, mergeGpuServers, isLocalGpuHub } = require('../../gpu-server-store');

function keySshProcess(server) {
  if (server.authMode === 'password') throw new Error('Password SSH needs a Hub connection.');
  const args = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=4',
    ...(server.port ? ['-p', String(server.port)] : []), ...(server.key ? ['-i', server.key] : []), server.ssh];
  return (command, stdio, timeout) => spawn('ssh', [...args, command], { stdio, timeout, windowsHide: true });
}

async function sshProcess(server, { dir, base }) {
  if (server.authMode !== 'password') return keySshProcess(server);
  if (!isLocalGpuHub(base)) throw new Error('Run password-based GPU jobs on the Hub PC.');
  let config = {};
  try { config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch {}
  const match = mergeGpuServers(config, readGpuServerStore(dir)).find(item => item.id === server.id);
  if (!match?.password || match.ssh !== server.ssh || Number(match.port || 22) !== Number(server.port || 22)) {
    throw new Error('The Hub password configuration does not match this GPU server.');
  }
  const at = server.ssh.lastIndexOf('@');
  const user = at < 0 ? '' : server.ssh.slice(0, at);
  const host = server.ssh.slice(at + 1);
  const port = Number(server.port || 22);
  const pins = path.join(dir, 'data', 'gpu-ssh-hosts');
  const py = await require('../../ssh-python')(config);
  return (command, stdio, timeout) => {
    const child = spawn(py, [path.join(__dirname, 'password-ssh.py')], {
      timeout, windowsHide: true, stdio: ['pipe', ...stdio.slice(1)],
    });
    child.stdin.on('error', () => {});
    const header = JSON.stringify({ user, host, port, password: match.password, pins, command }) + '\n';
    if (stdio[0] === 'pipe') child.stdin.write(header);
    else child.stdin.end(header);
    return child;
  };
}

module.exports = { sshProcess, keySshProcess };
