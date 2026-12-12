'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { assertLocalPath } = require('./structured-local-folders');

function sandboxProfile(folder, memoryMb = 4096) {
  if (!Number.isSafeInteger(memoryMb) || memoryMb < 2048) throw new Error('Sandbox 메모리는 2048 MB 이상이어야 합니다.');
  const tags = [
    '<Networking>Disable</Networking>', '<vGPU>Disable</vGPU>', '<ProtectedClient>Enable</ProtectedClient>',
    '<ClipboardRedirection>Disable</ClipboardRedirection>', '<PrinterRedirection>Disable</PrinterRedirection>',
    '<MemoryInMB>' + memoryMb + '</MemoryInMB>',
    '<AudioInput>Disable</AudioInput>', '<VideoInput>Disable</VideoInput>',
  ];
  if (folder) {
    const escaped = assertLocalPath(folder).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    tags.push('<MappedFolders><MappedFolder><HostFolder>' + escaped + '</HostFolder>' +
      '<SandboxFolder>C:\\HubWorkspace</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder></MappedFolders>');
  }
  return '<Configuration>\r\n  ' + tags.join('\r\n  ') + '\r\n</Configuration>\r\n';
}

function sandboxExecutable(exe) {
  if (process.platform !== 'win32') return undefined;
  const root = process.env.SystemRoot || 'C:\\Windows';
  const paths = ['System32', 'Sysnative'].map(dir => path.join(root, dir, exe));
  const native = paths.find(file => fs.existsSync(file));
  if (native || exe !== 'wsb.exe' || !process.env.LOCALAPPDATA) return native;
  const alias = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', exe);
  try {
    const entry = fs.lstatSync(alias);
    if (entry.isFile() || entry.isSymbolicLink()) return alias;
  } catch {}
  return undefined;
}

function shareableFolder(folder) {
  if (process.platform !== 'win32' || typeof folder !== 'string') return undefined;
  try {
    const real = assertLocalPath(fs.realpathSync(assertLocalPath(folder)));
    if (real.includes('%')) return undefined;
    if (real !== path.parse(real).root && fs.statSync(real).isDirectory()) return real;
  } catch {}
}

function sandboxInfo(chat, settings) {
  const windows = process.platform === 'win32';
  let systemFreeMb = null;
  if (windows) {
    try {
      const stat = fs.statfsSync(process.env.SystemRoot || path.win32.join('C:' + path.win32.sep, 'Windows'));
      systemFreeMb = Math.floor(stat.bavail * stat.bsize / 1048576);
    } catch {}
  }
  return {
    preflight: { osVersion: os.version(), memoryMb: Math.floor(os.totalmem() / 1048576), systemFreeMb },
    windows, build: windows ? Number(os.release().split('.')[2]) || null : null,
    clientDetected: !!sandboxExecutable('WindowsSandbox.exe'), cliDetected: !!sandboxExecutable('wsb.exe'),
    workspace: chat?.cwd,
    host: chat?.agent === 'local' && settings ? { cwd: chat.cwd, fullFolderAccess: chat.fullFolderAccess === true, workspaceDirs: chat.workspaceDirs || [],
      autoApproveCommands: settings.autoApproveCommands && settings.autoApproveDeletes,
      autoApproveDeletes: settings.autoApproveDeletes } : undefined,
  };
}

async function sandboxRebootPending() {
  const reg = sandboxExecutable('reg.exe');
  if (!reg) return false;
  const key = ['HKLM', 'SOFTWARE', 'Microsoft', 'Windows', 'CurrentVersion', 'Component Based Servicing', 'RebootPending'].join(path.win32.sep);
  return new Promise(resolve => execFile(reg, ['query', key], { windowsHide: true, timeout: 2000 }, error => resolve(!error)));
}

module.exports = { sandboxInfo, sandboxProfile, sandboxExecutable, shareableFolder, sandboxRebootPending };
