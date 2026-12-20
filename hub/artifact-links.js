'use strict';
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

// Additional formats are accepted only for new files linked by the assistant.
// Never turn a link into an unrestricted filesystem lookup.
function linkedOutputs(text, cwd) {
  const files = [];
  const roots = [path.join(os.homedir(), 'Downloads')];
  if (cwd && path.resolve(cwd) !== os.homedir() && path.resolve(cwd) !== path.parse(cwd).root) roots.push(cwd);
  for (const m of String(text || '').matchAll(/\]\(\s*<?((?:[^()<>\r\n]|\([^()\r\n]*\))+)>?\)/g)) {
    let dest = m[1].replace(/^file:\/\/\//i, '').replace(/[?#].*$/, '');
    try { dest = decodeURIComponent(dest); } catch {}
    if (!dest || /[\x00-\x1f]|^[\\/]{2}|:(?![\\/])|^[a-z]+:\/\//i.test(dest)) continue;
    if (!path.isAbsolute(dest) && !cwd) continue;
    const file = path.resolve(cwd || '.', dest);
    const root = roots.find(dir => {
      const rel = path.relative(dir, file);
      return rel && !path.isAbsolute(rel) && !rel.split(path.sep).some(part => part.startsWith('.'));
    });
    if (!root || /(?:^|[\\/])(?:node_modules|project-prompts|credentials|secrets?|id_rsa|id_ed25519)(?:[.\\/]|$)|\.(?:key|pem|pfx|p12|env|kdbx)$/i.test(file)) continue;
    files.push(file);
  }
  return files;
}

async function validOutput(file, stat, since, until, known) {
  if (!stat?.isFile()) return false;
  if (!known.test(file) && (!since || stat.birthtimeMs < since - 5000 || stat.birthtimeMs > until + 30000)) return false;
  try { return path.relative(file, await fs.promises.realpath(file)) === ''; }
  catch { return false; }
}

module.exports = { linkedOutputs, validOutput };
