'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { fileBytes } = require('./project-check-evidence');
const { paths } = require('./project-ownership');
const { safeName, safeText } = require('./project-api-evidence');
const { sections, resolveText } = require('./project-conflict-sections');

const changed = () => { throw new Error('충돌 파일이 변경되어 통합을 중지했습니다.'); };
const unsupported = () => { throw new Error('자동으로 해결할 수 없는 파일입니다. 충돌 상태를 확인하세요.'); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function read(cwd, names) {
  if (!names.length || paths(names).length !== names.length) unsupported();
  const files = [], input = [];
  for (const name of names) {
    if (!safeName(name) || !safeText(name)) unsupported();
    const bytes = await fileBytes(cwd, name);
    if (!bytes || bytes.includes(0)) unsupported();
    const text = bytes.toString('utf8');
    if (!bytes.equals(Buffer.from(text)) || /-----BEGIN [^-]*PRIVATE KEY-----/.test(text)) unsupported();
    files.push({ name, text, digest: hash(bytes), parts: sections(name, text, input) });
  }
  const raw = JSON.stringify(input);
  if (input.length > 64 || raw.length > 80000 || input.some(h => ![h.ours, h.base || '', h.theirs].every(safeText))) unsupported();
  return { input, files, stamp: hash(JSON.stringify(files.map(f => [f.name, f.digest]))) };
}

async function verify(cwd, names, expected) {
  for (const [i, name] of names.entries()) {
    const actual = await fileBytes(cwd, name);
    if (!actual || hash(actual) !== expected?.[i]) changed();
  }
}

async function apply(cwd, { names, stamp }, response) {
  const state = await read(cwd, names);
  if (state.stamp !== stamp) changed();
  const results = resolveText(state.input, state.files, response);
  for (const [i, bytes] of results.entries()) {
    const file = path.resolve(cwd, names[i]);
    const mode = (await fs.lstat(file)).mode & 0o777;
    const temp = file + '.' + randomUUID();
    await fs.writeFile(temp, bytes, { mode, flag: 'wx' });
    try {
      await verify(cwd, [names[i]], [state.files[i].digest]);
      await fs.rename(temp, file);
    } finally { await fs.rm(temp, { force: true }); }
  }
  return { hashes: results.map(hash) };
}

module.exports = { read, apply, verify };
