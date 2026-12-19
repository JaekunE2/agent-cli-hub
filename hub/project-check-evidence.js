'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const hash = value => createHash('sha256').update(value).digest('hex');

async function fileBytes(root, file) {
  const absolute = path.resolve(root, file);
  const rel = path.relative(root, absolute);
  if (!rel || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return;
  const st = await fs.lstat(absolute);
  if (!st.isFile() || st.nlink !== 1 || st.size > 2_000_000 || path.relative(absolute, await fs.realpath(absolute))) return;
  const handle = await fs.open(absolute, 'r');
  try {
    const opened = await handle.stat();
    if (st.ino !== opened.ino || st.dev !== opened.dev || st.size !== opened.size) return;
    const bytes = await handle.readFile();
    if (bytes.length === st.size) return bytes;
  } finally { await handle.close(); }
}

const scopedFile = s => /^\[([^\]]+)\]\s+\S/.exec(s)?.[1];

// A scoped claim is only about that exact file. Runtime and integration outcomes always run again.
async function fingerprints(hub, project, task, target, cwd, git, capture) {
  const files = new Set(task.checks?.map(scopedFile)
    .filter(file => file && task.writePaths?.includes(file) && (!capture || capture.has(file))));
  if (!files.size) return {};
  const head = await git(cwd, ['rev-parse', '--verify', 'HEAD']);
  if (!head.ok) return {};
  const deps = (task.prerequisites || task.after)?.map(id => {
    const t = project.tasks.find(t => t.id === id);
    return [id, t?.stage, t?.lastRun?.startedAt, t?.lastOutput, t?.reviewNote];
  });
  const context = hash(JSON.stringify([1, cwd, head.stdout.trim(), task.startBase, task.version, project.name,
    task.title, task.detail, task.checks, task.writePaths, deps, target, hub.projectHarness?.get?.(),
    hub.projectRefs?.promptBlock?.(project.id, task.version), process.version, process.platform, process.arch]));
  const pairs = await Promise.all([...files].map(async file => {
    const bytes = await fileBytes(cwd, file).catch(() => null);
    if (bytes) capture?.set(file, bytes);
    return [file, bytes ? hash(context + file + hash(bytes)) : null];
  }));
  return Object.fromEntries(pairs);
}

function checkInputs(items, fingerprints, previous) {
  for (const item of items) {
    const file = scopedFile(item.text);
    if (!file || !Object.hasOwn(fingerprints, file) || !fingerprints[file]) continue;
    item.file = file;
    item.fingerprint = hash(fingerprints[file] + item.text);
    const proof = previous?.find(p => p.id === item.id && p.fingerprint === item.fingerprint);
    if (proof?.reason) Object.assign(item, { verdict: 'APPROVE', reason: proof.reason, reused: true });
  }
}

module.exports = { fingerprints, checkInputs, fileBytes, scopedFile };
