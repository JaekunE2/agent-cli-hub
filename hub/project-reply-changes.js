'use strict';

const active = new WeakMap();
const requestPattern = /^[a-f0-9]{32}$/;
const cardReplyOrigin = ({ projectId, taskId }) => `card-reply:${encodeURIComponent(projectId)}:${encodeURIComponent(taskId)}:`;

async function beginReplyChanges(hub, cwd, requestId, termId = '') {
  const git = hub.gitCheckpoints;
  if (!git || !cwd) return null;
  let record;
  try {
    const root = await git.resolveRepoRoot(cwd);
    const pending = active.get(hub) || new Map();
    active.set(hub, pending);
    const runs = pending.get(root) || new Set();
    pending.set(root, runs);
    record = { valid: !runs.size, release() {
      if (!runs.delete(record)) return;
      if (!runs.size) pending.delete(root);
    } };
    for (const other of runs) other.valid = false;
    runs.add(record);
    const capture = phase => git.createCheckpoint(cwd, {
      label: `Card reply ${requestId} (${phase})`, source: 'card-reply', termId, distinct: true,
    });
    const { checkpoint } = await capture('before');
    record.finish = async () => {
      try {
        if (!record.valid) return null;
        const after = await capture('after');
        return record.valid && after.root === root ? { before: checkpoint.id, after: after.checkpoint.id } : null;
      } catch (error) {
        console.warn('Hub card reply checkpoint after:', requestId, error.code || error.message);
        return null;
      } finally { record.release(); }
    };
    return record;
  } catch (error) {
    record?.release();
    console.warn('Hub card reply checkpoint before:', requestId, error.code || error.message);
    return null;
  }
}

module.exports = { beginReplyChanges, cardReplyOrigin, requestPattern };
