'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { scanVersion } = require('./version-files');

async function digest(root, file) {
  const absolute = path.join(root, file);
  if (path.relative(absolute, await fs.promises.realpath(absolute)) !== '') throw new Error('스냅샷 파일이 변경되었습니다.');
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(absolute)) hash.update(chunk);
  return hash.digest('hex');
}

async function compareProjectSnapshots(start, finish) {
  const [before, after] = await Promise.all([scanVersion(start), scanVersion(finish)]);
  const changes = [];
  for (const file of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const first = before.get(file), second = after.get(file);
    const had = first && first !== 'dir', has = second && second !== 'dir';
    if (!had && has) changes.push({ path: file, status: 'A' });
    if (had && !has) changes.push({ path: file, status: 'D' });
    if (had && has && (first.split(':')[1] !== second.split(':')[1] || await digest(start, file) !== await digest(finish, file))) {
      changes.push({ path: file, status: 'M' });
    }
  }
  return changes;
}

module.exports = { compareProjectSnapshots };
