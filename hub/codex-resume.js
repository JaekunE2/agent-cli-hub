'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { inferCodexHomeFromFile } = require('./conversation-branches');

const MISSING_SOURCE = 'CODEX_SOURCE_MISSING';
const MISSING_SOURCE_MESSAGE = 'Codex 분기의 원본 대화 파일을 찾을 수 없어 세션을 다시 열지 못했습니다.';

function codexResumeSessionId(term) {
  const args = term?.meta?.args || term?.args || [];
  const i = args.indexOf('resume');
  const id = i < 0 ? '' : args[i + 1];
  return /^[\da-f-]{8,64}$/i.test(id || '') ? id : '';
}

function missingCodexSourceOnScreen(screen) {
  return /Error:Failedtoresumesessionfrom.*invalidpaginatedhistorylineagefor[0-9a-f-]+:missingsourcerollout/i.test(screen.replace(/\s/g, ''));
}

async function missingCodexSource(file) {
  const home = inferCodexHomeFromFile(file);
  if (!home || !/\.jsonl$/i.test(file)) return false;
  try {
    const fd = await fs.open(file, 'r');
    let meta;
    try {
      const buffer = Buffer.alloc(256 * 1024);
      const { bytesRead } = await fd.read(buffer);
      const end = buffer.indexOf(10);
      if (end < 0 || end >= bytesRead) return false;
      const head = JSON.parse(buffer.toString('utf8', 0, end));
      if (head.type !== 'session_meta') return false;
      meta = head.payload;
    } finally { await fd.close(); }
    const id = meta?.history_base?.thread_id;
    if (meta?.history_mode !== 'paginated' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id || '')) return false;
    const suffix = `-${id.toLowerCase()}.jsonl`;
    for (const root of ['sessions', 'archived_sessions']) {
      const entries = await fs.readdir(path.join(home, root), { recursive: true, withFileTypes: true })
        .catch(error => { if (error.code !== 'ENOENT') throw error; return []; });
      if (entries.some(e => e.isFile() && [suffix, suffix + '.zst'].some(ending => e.name.toLowerCase().endsWith(ending)))) return false;
    }
    return true;
  } catch {
    return false;
  }
}

module.exports = { MISSING_SOURCE, MISSING_SOURCE_MESSAGE, codexResumeSessionId, missingCodexSourceOnScreen, missingCodexSource };
