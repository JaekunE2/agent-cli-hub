'use strict';

// The regular watcher still repairs missed events (including a server restart).
function executionEvents(hub, { start, complete, busy, launching, check }) {
  const seen = new WeakMap();
  const pending = new Set();
  const flush = new Map();
  const deferred = new Set();
  const schedule = (key, work) => {
    if (pending.has(key)) return;
    pending.add(key);
    setImmediate(async () => {
      pending.delete(key);
      try { await work(); }
      catch (e) { console.error('[project-events]', e.code || e.name); }
    });
  };
  function release(id) {
    schedule('start:' + id, () => {
      if (launching.has(id)) return deferred.add(id);
      return start(hub, id);
    });
  }
  return {
    release,
    transcript(id) {
      if (!id || hub.index?.get(id)?.agent !== 'codex') return;
      schedule('transcript:' + id, async () => {
        const jobs = await check(hub, id);
        await Promise.all(jobs.map(job => job.promise));
      });
    },
    launched(id) { if (deferred.delete(id)) release(id); },
    parents(id) {
      schedule('parents:' + id, () => {
        const project = hub.projects.list().find(p => p.id === id);
        if (project) return Promise.all(require('./project-dependencies').rollups(project)
          .map(parent => complete(hub, id, parent.id)));
      });
    },
    merge(id, taskId, delay = 0) {
      if (delay > 0) {
        if (!flush.has(id)) flush.set(id, setTimeout(() => {
          flush.delete(id);
          this.merge(id, taskId);
        }, delay).unref());
        return;
      }
      schedule('merge:' + id, () => complete(hub, id, taskId, { retryMerge: true, autoMerge: true }));
    },
    input(done) { seen.get(done)?.(); },
    watch(id, taskId, run) {
      const done = hub.structuredChat?.wait?.(run.apiChatId);
      if (!done?.then || seen.has(done)) return;
      const settle = () => schedule('api:' + run.apiAttemptId, () => {
        const active = hub.structuredChat.wait(run.apiChatId);
        if (busy(id + ':' + taskId) || (active && active !== done)) return;
        const project = hub.projects.list().find(p => p.id === id);
        const task = project?.tasks.find(t => t.id === taskId);
        if (!task || task.stage !== 'doing' || task.reviewPaused || task.lastRun?.apiAttemptId !== run.apiAttemptId
          || task.lastRun.apiChatId !== run.apiChatId) return;
        return require('./project-api-task').settleProjectApiTask(hub, project, task, complete);
      });
      seen.set(done, settle);
      done.then(settle, settle);
    },
  };
}

module.exports = { executionEvents };
