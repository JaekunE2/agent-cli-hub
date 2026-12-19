'use strict';

const fs = require('node:fs');
const path = require('node:path');

const retention = { days: 30, fileMiB: 8, totalMiB: 128, files: 500 };
const lifetime = retention.days * 86400000;
const maxSize = retention.fileMiB * 1048576;
const entry = /^([a-f0-9]{32})-(\d{13})-[a-f0-9]{64}\.[a-z0-9]{1,16}$/;

function privateDir(dir) {
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('Invalid archive directory');
  return dir;
}

// Never delete unknown files or follow links. Reserve space before writing.
function prune(dir, reserve = null, purgeApp = null) {
  if (!fs.existsSync(dir)) return;
  let bytes = reserve ?? 0, count = reserve === null ? 0 : 1;
  const cutoff = Date.now() - lifetime;
  const files = [];
  for (const name of fs.readdirSync(privateDir(dir))) {
    const match = name.match(entry);
    if (!match) continue;
    const file = path.join(dir, name);
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    files.push({ file, size: st.size, time: Number(match[2]), purge: match[1] === purgeApp });
    bytes += st.size;
    count++;
  }
  for (const item of files.sort((a, b) => a.time - b.time)) {
    if (!item.purge && item.time > cutoff && bytes <= retention.totalMiB * 1048576 && count <= retention.files) continue;
    fs.unlinkSync(item.file);
    bytes -= item.size;
    count--;
  }
}

function readBounded(file, size, mtimeMs) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.nlink !== 1 || st.size !== size || size > maxSize ||
      (mtimeMs != null && st.mtimeMs !== mtimeMs)) throw new Error('Invalid output');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const bytes = Buffer.alloc(size);
    const n = fs.readSync(fd, bytes, 0, size, 0);
    const after = fs.fstatSync(fd);
    if (n !== size || st.dev !== after.dev || st.ino !== after.ino ||
        st.ctimeMs !== after.ctimeMs || size !== after.size) throw new Error('Output changed');
    return bytes;
  } finally { fs.closeSync(fd); }
}

module.exports = { retention, lifetime, maxSize, privateDir, prune, readBounded };
