'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Resolve only files still published by their app. Never substitute its latest output.
function scheduleAppOutputs(runs, { loadStore, loadRuns, getAppFiles }) {
  const outputs = new Map();
  const apps = new Map();
  let store, history;
  for (const run of runs) {
    const appId = run.targetSnapshot?.appId;
    if (!appId || run.status !== 'succeeded') continue;
    if (!apps.has(appId)) {
      store ??= loadStore();
      const app = store.apps.find(a => a.id === appId);
      apps.set(appId, app?.cwd ? { app, files: getAppFiles(app) } : null);
    }
    const source = apps.get(appId);
    if (!source) continue;
    const ref = run.appOutput;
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
    if (!file) continue;
    try {
      const real = fs.realpathSync(file.path);
      const relative = path.relative(fs.realpathSync(source.app.cwd), real);
      if (relative && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)) outputs.set(run.id, real);
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    }
  }
  return outputs;
}
module.exports = { scheduleAppOutputs };
