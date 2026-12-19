'use strict';

function isCodexGoalCommand(text) {
  return typeof text === 'string' && !/[\r\n\t]/.test(text) && /^\/goal(?: +.*)?$/i.test(text);
}

function codexGoalContext(text) {
  const body = /^<codex_internal_context source="user_goal">\s*([\s\S]*?)\s*<\/codex_internal_context>$/.exec(String(text || '').trim())?.[1];
  if (body == null) return null;
  const objective = /^User set the goal: (.+)$/m.exec(body)?.[1];
  if (objective) {
    try {
      const value = JSON.parse(objective);
      if (typeof value === 'string' && value.trim()) return { command: `/goal ${value}` };
    } catch {}
    return {};
  }
  if (/^User cleared the goal\.$/m.test(body)) return { command: '/goal clear' };
  if (/^User set goal status: "paused"\.$/m.test(body)) return { command: '/goal pause' };
  if (/^User set goal status: "active"\.$/m.test(body)) return { command: '/goal resume' };
  return {};
}

module.exports = { isCodexGoalCommand, codexGoalContext };
