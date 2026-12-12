'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

// Check the bytes under review even when no individual assertion names the file.
// Never read linked targets outside the assigned worktree.
async function scopeDigest(cwd, files) {
  const root = await fs.promises.realpath(cwd);
  const hash = createHash('sha256');
  for (const name of [...files].sort()) {
    const file = path.resolve(root, name);
    const relative = path.relative(root, file);
    if (!relative || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error();
    hash.update(JSON.stringify(name));
    let stat;
    try {
      stat = await fs.promises.lstat(file);
      const parent = path.dirname(file);
      if (path.relative(parent, await fs.promises.realpath(parent))) throw new Error();
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      hash.update('deleted');
      continue;
    }
    hash.update(String(stat.mode));
    if (stat.isSymbolicLink()) {
      hash.update(JSON.stringify(await fs.promises.readlink(file)));
      continue;
    }
    if (!stat.isFile()) throw new Error();
    const content = createHash('sha256');
    for await (const part of fs.createReadStream(file)) content.update(part);
    hash.update(content.digest());
  }
  return hash.digest('hex');
}

module.exports = { scopeDigest };
