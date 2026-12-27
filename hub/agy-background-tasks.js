'use strict';
const { readEvents } = require('./subagent-files');
const { decode, toolName } = require('./subagent-events');
const sessions = new Map();

function agyBackgroundTasks(file, sessionId) {
  if (!file || !sessionId) return [];
  let state = sessions.get(file);
  if (!state || state.sessionId !== sessionId) {
    if (sessions.size >= 128 && !sessions.has(file)) sessions.delete(sessions.keys().next().value);
    state = { sessionId, cursor: {}, tasks: new Map(), commands: new Map(), lastTool: '' };
    sessions.set(file, state);
  }
  const { tasks, commands } = state;
  readEvents(file, state.cursor, event => {
    const { type, id, ts } = event;
    if (type === 'call') {
      const tname = toolName(event.tool);
      state.lastTool = tname;
      if (tname === 'run_command' || tname === 'schedule') {
        const command = tname === 'schedule'
          ? decode(event.input?.Prompt)
          : decode(event.input?.CommandLine);
        const meta = {
          tool: tname,
          daemon: tname === 'schedule' || decode(event.input?.IsDaemon) === true,
          name: decode(event.input?.toolSummary) || (tname === 'schedule' ? 'schedule' : ''),
        };
        if (typeof command === 'string') commands.set(command.trim(), meta);
        if (Number.isSafeInteger(event.step)) commands.set(event.step, meta);
        while (commands.size > 200) commands.delete(commands.keys().next().value);
      }
    }
    if (type === 'agy-tasks-stopped') for (const task of tasks.values()) {
      if (task.status === 'running') Object.assign(task, { status: 'stopped', finishedAt: ts });
    }
    if (typeof id !== 'string' || !id.startsWith(sessionId + '/task-')) return;
    const key = 'agy-task:' + id.split('/').at(-1);
    if (type === 'agy-task-start' && !tasks.has(key)) {
      const command = commands.get(event.step) || commands.get(event.command);
      const isScheduleTask = command?.tool === 'schedule' || (!command && !event.command && state.lastTool === 'schedule');
      tasks.set(key, {
        id: key, agent: 'agy', tool: isScheduleTask ? 'schedule' : 'run_command', name: command?.name || id.split('/').at(-1),
        description: '', status: 'running', startedAt: ts, finishedAt: null, daemon: isScheduleTask || Boolean(command?.daemon),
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
