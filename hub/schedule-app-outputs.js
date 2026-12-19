'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { lookup } = require('./schedule-app-archive');
const { appFailure } = require('./schedule-app-failure');

function verifiedPath(app, file) {
  try {
    const st = fs.lstatSync(file.path);
    const root = fs.realpathSync.native(app.cwd);
    const real = fs.realpathSync.native(file.path);
    const relative = path.relative(root, real);
    return st.isFile() && st.nlink === 1 && st.size === file.size && st.mtimeMs === file.mtimeMs &&
      relative && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative) &&
      !path.relative(path.resolve(root, path.relative(app.cwd, file.path)), real) && real;
  } catch { return false; }
}

function scheduleAppOutputs(runs, { loadStore, loadRuns, getAppFiles, archiveDir, published }) {
  const outputs = new Map();
  outputs.details = new Map();
  const apps = new Map();
  let store, history;
  for (const run of runs) {
    const appId = run.targetSnapshot?.appId;
    if (!appId) continue;
    if (run.reason === 'APP_FAILED' && !run.errorSummary) {
      history ??= loadRuns();
      const old = history[appId]?.find(r => r.runId === run.id && r.actionId === run.targetSnapshot.actionId && r.status === 'error');
      if (old) outputs.details.set(run.id, { errorSummary: appFailure(old) });
    }
    if (run.status !== 'succeeded') continue;
    if (!apps.has(appId)) {
      store ??= loadStore();
      const app = store.apps.find(a => a.id === appId);
      apps.set(appId, app?.cwd ? { app } : null);
    }
    const source = apps.get(appId);
    const ref = run.appOutput;
    if (ref) outputs.details.set(run.id, { status: 'unavailable' });
    if (!source) continue;
    if (ref?.archive) {
      try {
        if (!source.app.actions?.some(a => a.id === run.targetSnapshot.actionId) || !published(source.app, ref)) continue;
        if (typeof ref.archive === 'object') {
          const { file, ...details } = lookup(archiveDir, source.app, run);
          outputs.details.set(run.id, details);
          if (file) outputs.set(run.id, file);
          continue;
        }
      } catch { continue; }
    }
    source.files ??= getAppFiles(source.app);
    let file;
    if (ref) {
      file = [...source.files.views, ...source.files.data].find(f =>
        f.path === ref.path && f.size === ref.size && f.mtimeMs === ref.mtimeMs);
    } else {
      history ??= loadRuns();
      const old = history[appId]?.find(r => r.runId === run.id && r.status === 'ok');
      if (!old?.outputView) continue;
      file = source.files.views.find(f => f.name === old.outputView &&
        f.mtimeMs >= Date.parse(old.startedAt) && Math.floor(f.mtimeMs) <= Date.parse(old.finishedAt));
    }
    const real = file && verifiedPath(source.app, file);
    if (!real) continue;
    outputs.set(run.id, real);
    outputs.details.set(run.id, { status: 'live', skipped: ['oversize','failed'].includes(ref?.archive) ? ref.archive : undefined });
  }
  return outputs;
}
module.exports = { scheduleAppOutputs, verifiedPath };
