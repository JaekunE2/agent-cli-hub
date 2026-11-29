'use strict';
const { readEvents } = require('./subagent-files');
const { decode, toolName } = require('./subagent-events');
const sessions = new Map();

function agyBackgroundTasks(file, sessionId) {
  if (!file || !sessionId) return [];
  let state = sessions.get(file);
  if (!state || state.sessionId !== sessionId) {
    if (sessions.size >= 128 && !sessions.has(file)) sessions.delete(sessions.keys().next().value);
    state = { sessionId, cursor: {}, tasks: new Map(), commands: new Map() };
    sessions.set(file, state);
  }
  const { tasks, commands } = state;
  readEvents(file, state.cursor, event => {
    const { type, id, ts } = event;
    if (type === 'call' && toolName(event.tool) === 'run_command') {
      const command = decode(event.input?.CommandLine);
      if (typeof command === 'string') commands.set(command.trim(), {
        daemon: decode(event.input?.IsDaemon) === true,
        name: decode(event.input?.toolSummary),
      });
      if (commands.size > 100) commands.delete(commands.keys().next().value);
    }
    if (type === 'agy-tasks-stopped') for (const task of tasks.values()) {
      if (task.status === 'running') Object.assign(task, { status: 'stopped', finishedAt: ts });
    }
    if (typeof id !== 'string' || !id.startsWith(sessionId + '/task-')) return;
    const key = 'agy-task:' + id.split('/').at(-1);
    if (type === 'agy-task-start' && !tasks.has(key)) {
      const command = commands.get(event.command);
      tasks.set(key, {
        id: key, agent: 'agy', tool: 'run_command', name: command?.name || id.split('/').at(-1),
        description: '', status: 'running', startedAt: ts, finishedAt: null, daemon: Boolean(command?.daemon),
      });
    }
    if (type === 'agy-task-end' && tasks.has(key)) {
      const failed = event.failed || /Command exited with code (?!0\b)-?\d+|^Command (?:was killed|timed out)/im.test(event.text);
      Object.assign(tasks.get(key), { status: failed ? 'stopped' : 'done', finishedAt: ts, lastMessage: event.text.slice(0, 12_000) });
    }
  }, 2_000_000, false, { fastScan: true });
  if (tasks.size > 100) for (const [id, task] of tasks) {
    if (task.status !== 'running') tasks.delete(id);
    if (tasks.size <= 100) break;
  }
  return [...tasks.values()];
}
module.exports = { agyBackgroundTasks };
