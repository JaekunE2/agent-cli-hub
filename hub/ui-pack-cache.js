'use strict';
const fs = require('node:fs').promises;
const path = require('node:path');
const { createHmac, timingSafeEqual, randomUUID } = require('node:crypto');
const gunzip = require('node:util').promisify(require('node:zlib').gunzip);

// Keep just one derived file per kind. Authenticate before decompressing executable content.
module.exports = function packCache(dir, key) {
  return function entry(kind, source, options, version) {
    const file = path.join(dir, kind + '.pack');
    const stamp = createHmac('sha256', key)
      .update(JSON.stringify([version, options])).update(source).digest();
    const sign = gzip => createHmac('sha256', stamp).update(gzip).digest();
    return {
      async read() {
        try {
          const data = await fs.readFile(file);
          if (data.length <= 32) return;
          const gz = data.subarray(32);
          if (!timingSafeEqual(sign(gz), data.subarray(0, 32))) return;
          return { buf: await gunzip(gz), gz };
        } catch { /* A missing or unreadable cache is a normal cold start. */ }
      },
      async save(gz, current = () => true) {
        const tmp = file + '.' + randomUUID() + '.tmp';
        try {
          await fs.mkdir(dir, {recursive:true, mode:0o700});
          await fs.writeFile(tmp, Buffer.concat([sign(gz), gz]), {flag:'wx', mode:0o600});
          if (current()) await fs.rename(tmp, file);
          else await fs.unlink(tmp);
        } catch {
          await fs.unlink(tmp).catch(() => {});
        }
      }
    };
  };
};
