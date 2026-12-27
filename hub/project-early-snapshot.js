'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { fileBytes } = require('./project-check-evidence');
const { paths } = require('./project-ownership');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function snapshot(group, files, inspect) {
  if (!/^[0-9a-f-]{36}$/.test(group.id)) throw new Error('invalid review id');
  const root = await fs.realpath(os.tmpdir());
  const dir = path.resolve(root, 'hub-file-review-' + group.id);
  const names = paths(group.items.map(item => item.file));
  if (path.dirname(dir) !== root || !names.length) throw new Error('invalid review folder');
  const check = async () => {
    for (const name of names) {
      const expected = group.items.find(item => item.file === name).digest;
      const bytes = await fileBytes(dir, name);
      if (!bytes || digest(bytes) !== expected) throw new Error('review copy changed');
    }
  };
  if (files) await fs.mkdir(dir, { mode: 0o700 });
  try {
    if (files) for (const name of names) {
      const filename = path.resolve(dir, name);
      await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
      await fs.writeFile(filename, files.get(name), { flag: 'wx', mode: 0o400 });
    }
    await check();
    const result = await inspect(dir);
    await check();
    return result;
  } finally {
    // Never remove a redirected directory, even after a failed worker.
    if (await fs.realpath(dir).catch(() => null) === dir) {
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 2 });
    }
  }
}

module.exports = { snapshot, digest };
