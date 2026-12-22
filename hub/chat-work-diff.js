'use strict';

const fs = require('fs/promises');
const { MAX_LINE } = require('./chat-work-result');

const { patchOf } = require('./chat-work-patch');

async function chatWorkDiff(doc, entry) {
  const file = await fs.open(doc.file, 'r');
  const patches = [];
  try {
    for (const { offset, length, id, diff, start } of entry.refs) {
      if (!diff) continue;
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 1 || length > MAX_LINE) continue;
      const buffer = Buffer.alloc(length);
      if ((await file.read(buffer, 0, length, offset)).bytesRead !== length) continue;
      try {
        const patch = patchOf(JSON.parse(buffer.toString('utf8')), doc.agent, entry.path, id, start);
        if (patch) patches.push(patch);
      } catch {}
    }
  } finally { await file.close(); }
  const patch = patches.join('\n\n');
  return { patch: patch.slice(0, 48000), partial: !!entry.partial || patches.length !== entry.refs.length || patch.length > 48000 };
}

module.exports = { chatWorkDiff };
