'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

// --numstat -z uses an empty pathname followed by two names for renames.
function attach(files, output) {
  const items = output.split('\0');
  const byPath = new Map(files.map(f => [f.path, f]));
  for (let i = 0; i < items.length; i++) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(items[i]);
    if (!m) continue;
    const name = m[3] || items[i += 2];
    const f = byPath.get(name);
    if (!f || f.status === 'U') continue;
    if (m[1] === '-' || m[2] === '-') f.binary = true;
    else Object.assign(f, { added: Number(m[1]), removed: Number(m[2]) });
  }
}

// Only cache counts for untracked files. Never reuse status, staging or review decisions.
const counts=new Map();
async function newFile(root, file) {
  if (file.path.endsWith('/')) return;
  const full = path.resolve(root, file.path);
  if (path.relative(root, full).startsWith('..'+path.sep)) return;
  const stat = await fs.lstat(full);
  if (!stat.isFile() || stat.size > 512 * 1024) return;
  const key=[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join(':');
  const prior=counts.get(full);
  if (prior?.key===key) return Object.assign(file,prior.value);
  const remember = value => {
    Object.assign(file,value);
    counts.delete(full);
    counts.set(full,{key,value});
    if (counts.size>320) counts.delete(counts.keys().next().value);
  };
  const handle = await fs.open(full, 'r');
  try {
    const data = Buffer.alloc(stat.size + 1);
    const {bytesRead} = await handle.read(data);
    if (bytesRead !== stat.size) return;
    if (data.subarray(0, Math.min(bytesRead, 8000)).includes(0)) {
      remember({binary:true});
      return;
    }
    let added = bytesRead && data[bytesRead-1] !== 10 ? 1 : 0;
    for (let i = 0; i < bytesRead; i++) if (data[i] === 10) added++;
    remember({added,removed:0});
  } finally { await handle.close(); }
}

async function changes(git, run) {
  const tracked = async (files, staged) => {
    if (!files.length) return;
    const args = ['diff','--no-ext-diff','--no-textconv','--numstat','-z'];
    if (staged) args.push('--cached');
    attach(files, await run(git.root, [...args, '--']));
  };
  const fresh = git.untracked.slice(0, 80);
  await Promise.allSettled([tracked(git.staged,true), tracked(git.unstaged,false),
    ...Array.from({length: 4}, async () => {
      while (fresh.length) await newFile(git.root, fresh.pop()).catch(() => {});
    })]);
}

module.exports = {attach, changes};
