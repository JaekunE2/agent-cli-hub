'use strict';
const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { setImmediate: yieldLoop } = require('node:timers/promises');
const { createGzip } = require('node:zlib');

// Keep the same on-disk format without allocating the entire uncompressed cache.
async function* serialize(version, docs) {
  let block = '{"v":' + version + ',"docs":[';
  let separator = '';
  for (const doc of docs) {
    block += separator + JSON.stringify(doc);
    separator = ',';
    if (block.length >= 128 * 1024) {
      yield block;
      block = '';
      await yieldLoop();
    }
  }
  yield block + ']}';
}

module.exports = async function saveCache(file, version, docs, current) {
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    await pipeline(serialize(version, docs), createGzip(), fs.createWriteStream(tmp, { mode: 0o600 }));
    if (current()) fs.renameSync(tmp, file);
  } finally {
    await fs.promises.rm(tmp, { force: true });
  }
};
