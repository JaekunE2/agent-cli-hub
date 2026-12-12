'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runProjectAutopilot, checkAutopilotCompletions, completeAutopilotTask } = require('../project-autopilot');

module.exports = async function fixture(t) {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-overlap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'repo');
  fs.mkdirSync(cwd);
  require('./project-benchmark-repo.cjs')(cwd);
  const projects = require('../projects')(path.join(root, 'p.json'));
  const taskId = 'one';
  const p = projects.save({ name: 'p', cwd, goal: '', termIds: [], autopilot: true, earlyChecks: true, tasks: [
    { id: taskId, title: 'implement', detail: '', termId: '', stage: 'planned', after: [],
      writePaths: ['src/a.js', 'b.js', 'doc.txt'], checks: ['[src/a.js] A', '[b.js] B', 'combined check'] },
  ] });
  const hub = { baseDir: root, projects, terms: new Map(), startProjectTaskById: async () => ({ id: 'term' }),
    validateIntegration: async () => {} };
  const task = () => projects.list()[0].tasks[0];
  await runProjectAutopilot(hub, p.id);
  projects.save(projects.list()[0], { taskRun: { taskId, run: { agent: 'codex', termId: 'term', startedAt: Date.now() - 60000 } } });
  projects.markExecution({ projectId: p.id, taskId }, 'term', 'writing');
  const tree = task().worktreePath;
  fs.mkdirSync(path.join(tree, 'src'));
  function put(file, body = 'first') {
    const name = path.join(tree, file);
    fs.writeFileSync(name, body);
    const at = new Date(Date.now() - 5000);
    fs.utimesSync(name, at, at);
  }
  const poll = async () => Promise.all((await checkAutopilotCompletions(hub)).map(j => j.promise));
  return { hub, task, tree, projects, put, poll, finish: () => completeAutopilotTask(hub, p.id, taskId) };
};
