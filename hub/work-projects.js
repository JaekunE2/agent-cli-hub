'use strict';

module.exports = function workProjects(hub, add) {
  const hidden = hub.projects.hidden();
  for (const project of hub.projects.list()) {
    const info = { kind:'projects', id:project.id, title:project.name };
    const versions = project.versions || [];
    // Older projects can have cards but no recorded launch attempts.
    if (project.updatedAt && !versions.some(v=>v.createdAt===project.updatedAt)) {
      add({ ...info, at:project.updatedAt, state:'projectUpdated' });
    }
    const tasks = new Map(project.tasks.map(t => [t.id,t]));
    for (const attempt of hub.projects.attempts(project.id)) {
      const task = tasks.get(attempt.taskId);
      if (!task) continue;
      const state = attempt.failedLaunch || attempt.exitCode ? 'failed'
        : attempt.apiState || (attempt.exitCode === 0 ? 'exited' : 'record');
      add({ at:attempt.endedAt || attempt.startedAt, kind:'projects', id:project.id, task:task.id,
        version:task.version, title:project.name, action:task.title, agent:attempt.agent, state });
    }
    for (const v of versions) {
      const version = { ...info, version:v.number, action:'v' + v.number };
      add({ ...version, at:v.createdAt, state:'versionCreated' });
      try {
        const at = require('./project-release').deployment(hub.baseDir, project, v);
        if (at) add({ ...version, at, state:'deployed' });
      } catch {
        // The release panel reports read errors. Do not lose other projects' history.
      }
    }
  }
  for (const row of hub.artifacts.pinned()) {
    if (hidden.has(row.id)) continue;
    add({ ...row, kind:'recent', result:true, state:'pinned' });
  }
};
