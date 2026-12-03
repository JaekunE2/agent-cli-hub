'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

function pathExe(name) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const root = dir.trim().replace(/^"|"$/g, '');
    if (!path.isAbsolute(root)) continue;
    const file = path.join(root, name);
    try { if (fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return file; } catch {}
  }
  return '';
}

async function systemShell(kind) {
  if (kind === 'cmd') return { cmd: 'cmd.exe', args: [], title: 'cmd' };
  if (kind === 'powershell') return { cmd: 'powershell.exe', args: ['-NoLogo'], title: 'powershell' };
  if (kind === 'pwsh') {
    const cmd = ['C:\\Program Files\\PowerShell\\7\\pwsh.exe', pathExe('pwsh.exe')].find(file => file && fs.existsSync(file));
    if (!cmd) throw new Error('PowerShell 7 실행 파일(pwsh.exe)을 찾을 수 없습니다.');
    return { cmd, args: ['-NoLogo'], title: 'PowerShell 7' };
  }
  if (kind === 'gitbash') {
    const git = pathExe('git.exe');
    const cmd = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe', git && path.join(git, '..', '..', 'bin', 'bash.exe')]
      .find(file => file && fs.existsSync(file));
    if (!cmd) throw new Error('Git Bash 실행 파일을 찾을 수 없습니다.');
    return { cmd, args: ['--login', '-i'], title: 'Git Bash' };
  }
  if (kind === 'ubuntu') {
    const result = await run('wsl.exe', ['--list', '--quiet'], { encoding: 'buffer', windowsHide: true, timeout: 4000 }).catch(() => null);
    const bytes = result?.stdout;
    const text = bytes ? bytes.toString(bytes.includes(0) ? 'utf16le' : 'utf8') : '';
    const names = text.replace(/^\ufeff/, '').split(/\r?\n/).map(line => line.trim());
    const distro = names.find(name => /^Ubuntu$/i.test(name)) || names.find(name => /^Ubuntu-[\d.]+$/i.test(name));
    if (!distro) throw new Error('설치된 Ubuntu WSL 배포판을 찾을 수 없습니다.');
    return { cmd: 'wsl.exe', args: ['--distribution', distro], title: 'Ubuntu (WSL)' };
  }
  return null;
}

module.exports = { systemShell };
