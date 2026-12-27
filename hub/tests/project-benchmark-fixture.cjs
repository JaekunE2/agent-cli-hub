'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const { completeAutopilotTask, attachProjectEvents } = require('../project-autopilot');

module.exports = (root, slots, grouped, delay, parallelPrep = false, count = 3, experiment) => {
  const cwd = path.join(root, 'repo');
  fs.mkdirSync(cwd);
  const git = require('./project-benchmark-repo.cjs')(cwd);
  const files = experiment?.outputs || ['alpha.txt', 'beta.txt', 'gamma.txt'].slice(0, count);
  const projects = require('../projects')(path.join(root, 'p.json'));
  const groups = grouped ? [files] : experiment?.groups || files.map(f => [f]);
  const tasks = groups.map((writePaths, i) => ({ id: 't' + i, title: 'Task ' + i,
    after: experiment?.needsRegistry && i ? ['t0'] : [],
    writePaths, detail: '', termId: '', stage: 'planned', kind: writePaths.length ? 'dev' : 'review' }));
  const p = projects.save({ name: 'Benchmark', termIds: [], cwd, goal: '', autopilot: true, maxConcurrent: slots, tasks });
  const current = () => projects.list()[0].tasks;
  const verify = (dir, targets) => {
    for (const f of targets) assert.equal(fs.readFileSync(path.join(dir, f), 'utf8'), experiment ? experiment.files.get(f) : f);
  };
  const jobs = [];
  let tests = 0;
  const hub = { projects, terms: new Map(), baseDir: root,
    startProjectTaskById: async (projectId, taskId) => {
      const task = current().find(t => t.id === taskId);
      projects.save(projects.list()[0], { taskRun: { taskId, run: { termId: taskId, startedAt: Date.now() } } });
      projects.markExecution({ projectId, taskId }, taskId, 'writing');
      jobs.push((async () => {
        const prepare = async file => { await wait(delay); return file; };
        const drafts = experiment ? await experiment.run(task.worktreePath, task.writePaths, taskId)
          : parallelPrep && await Promise.all(task.writePaths.map(prepare));
        for (const [i, file] of task.writePaths.entries()) {
          const text = drafts ? drafts[i] : await prepare(file);
          fs.writeFileSync(path.join(task.worktreePath, file), text);
        }
        projects.markExecution({ projectId, taskId }, taskId, 'received');
        return completeAutopilotTask(hub, projectId, taskId);
      })());
      return { id: taskId };
    },
    reviewTask(_, task) {
      verify(task.worktreePath, task.writePaths);
      return { verdict: 'APPROVE', reason: 'File contents match' };
    },
    validateIntegration(dir) { verify(dir, files.filter(f => fs.existsSync(path.join(dir, f)))); tests++; },
  };
  attachProjectEvents(hub);
  return { hub, p, jobs, current, confirm() {
    verify(cwd, files);
    return { tests, commits: Number(git(cwd, 'rev-list', '--count', 'HEAD')) - 1 };
  } };
};
