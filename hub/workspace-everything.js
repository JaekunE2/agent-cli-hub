'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { normalizeRoot, assertInsideRoot, SKIP_DIRS } = require('./code-workspace');
const { findFiles } = require('./code-workspace-file-search');
const { writeJsonAtomic } = require('./vault-formats');

function workspaceEverything(file, run = promisify(execFile)) {
  const settings = () => {
    try { return { executable: JSON.parse(fs.readFileSync(file, 'utf8')).executable || '' }; }
    catch { return { executable: '' }; }
  };
  const execute = (exe, args, signal) => run(exe, args, { signal, windowsHide: true, timeout: 2500, maxBuffer: 96 * 1024, encoding: 'utf8' });
  async function save(value) {
    if (typeof value !== 'string') throw new Error('Invalid Everything executable');
    let executable = value.trim();
    if (executable) {
      if (!path.isAbsolute(executable) || /^[/\\]{2}/.test(executable) || !/^es\.exe$/i.test(path.basename(executable)) || !fs.statSync(executable, { throwIfNoEntry: false })?.isFile()) {
        throw new Error('Choose the full local path to es.exe.');
      }
      executable = fs.realpathSync(executable);
      if (/^[/\\]{2}/.test(executable) || !/^es\.exe$/i.test(path.basename(executable))) throw new Error('Choose the full local path to es.exe.');
      const probe = await execute(executable, ['-get-everything-version']).catch(() => null);
      if (!/^\d+\.\d+(?:\.\d+){0,2}$/.test(probe?.stdout.trim() || '')) throw new Error('Could not connect to Everything. Check that the desktop client is running.');
    }
    writeJsonAtomic(file, { executable });
    return { executable };
  }
  async function find(cwd, query, signal, useEverything) {
    const q = query.trim().slice(0, 160);
    const root = normalizeRoot(cwd);
    const { executable } = settings();
    if (useEverything && executable && q && !/[\x00-\x1f"|<>:*?]/.test(q)) {
      try {
        const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-es-'));
        const output = path.join(temp, 'files.txt');
        let text;
        try {
          await execute(executable, ['-path', root, '/a-d', '-full-path', '-n', '60', '-utf8-bom', '-export-txt', output, '-search', q], signal);
          text = fs.readFileSync(output, 'utf8');
        } finally {
          if (fs.existsSync(output)) fs.unlinkSync(output);
          fs.rmdirSync(temp);
        }
        const files = new Set();
        const needle = q.toLowerCase();
        for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
          if (!path.isAbsolute(line) || !path.basename(line).toLowerCase().includes(needle)) continue;
          try {
            const { rel, full } = assertInsideRoot(root, line);
            if (!rel || rel.split('/').some(part => SKIP_DIRS.has(part.toLowerCase())) || !fs.statSync(full, { throwIfNoEntry: false })?.isFile()) continue;
            files.add(rel);
            if (files.size === 12) break;
          } catch {}
        }
        if (files.size) return { files: [...files], engine: 'everything' };
      } catch { signal?.throwIfAborted(); }
    }
    return { files: await findFiles(root, q, signal), engine: 'workspace' };
  }
  return { settings, save, find };
}

module.exports = { workspaceEverything };
