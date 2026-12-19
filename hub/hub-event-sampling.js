'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);

function watchHubEvents({ events, overview, gpu, recent, notify, push }) {
  const previous = new Map();
  const git = new Map();
  const update = (type, value) => {
    const next = JSON.stringify(value);
    if (previous.get(type) !== next) events.publish(type, {});
    previous.set(type, next);
  };
  let sampling = false;
  let lastSlow = 0;
  setInterval(async () => {
    if (sampling) return;
    if (!events.hasClients() && !notify.enabled) return push?.observe();
    sampling = true;
    try {
      const snapshot = await overview();
      push?.observe(snapshot.terms);
      update('overview', snapshot);
      const gpuState = gpu();
      update('gpu', gpuState);
      notify.sample(snapshot, gpuState);
      if (!events.hasClients() || Date.now() - lastSlow < 8000) return;
      lastSlow = Date.now();
      update('recent', recent());
      await Promise.all([...git].map(async ([cwd, old]) => {
        try {
          const { stdout } = await exec('git', ['-C', cwd, 'status', '--porcelain=v2', '--branch', '--untracked-files=normal'], {
            windowsHide: true, timeout: 2500, maxBuffer: 512 * 1024,
          });
          if (!git.has(cwd)) return;
          if (old != null && old !== stdout) events.publish('git', { cwd });
          git.set(cwd, stdout);
        } catch {}
      }));
    } catch (error) {
      if (!previous.has('sampling-error')) console.error('Hub event sampling failed:', error.code || error.name);
      previous.set('sampling-error', true);
    } finally { sampling = false; }
  }, 2500).unref();
  return (cwd) => {
    if (!cwd) return;
    const old = git.get(cwd);
    git.delete(cwd);
    git.set(cwd, old);
    if (git.size > 8) git.delete(git.keys().next().value);
  };
}

module.exports = { watchHubEvents };
