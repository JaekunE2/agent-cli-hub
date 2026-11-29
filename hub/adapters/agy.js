'use strict';

const AGY_MODEL_MAP = {
  'gemini-3-pro': 'gemini-3.1-pro',
  'gemini-3.1-pro-high': 'gemini-3.1-pro',
  'gemini-3.1-pro-low': 'gemini-3.1-pro',
};

function resolveAgyModelEffort(model, effort) {
  let m = String(model || '').trim();
  let ef = String(effort || '').trim();
  if (m === 'gemini-3.1-pro-high') { m = 'gemini-3.1-pro'; if (!ef) ef = 'high'; }
  else if (m === 'gemini-3.1-pro-low') { m = 'gemini-3.1-pro'; if (!ef) ef = 'low'; }
  else if (AGY_MODEL_MAP[m]) { m = AGY_MODEL_MAP[m]; }
  return { model: m, effort: ef };
}

module.exports = {
  id: 'agy',
  label: 'Antigravity CLI',
  shortLabel: 'AGY',
  commandNames: ['agy', 'agy.exe', 'agy.cmd'],
  capabilities: {
    resume: true,
    fork: false,
    modelFlag: true,
    effortFlag: true,
    skipPermissions: true,
    bracketedPaste: true,
    usageQuota: true,
  },
  matchCommand(cmd, args = []) {
    const base = String(cmd || '').toLowerCase();
    return base === 'agy' || base === 'agy.exe' || base === 'agy.cmd'
      || (base === 'cmd.exe' && /^agy(?:\.(?:exe|cmd))?$/i.test(String(args[1] || '')));
  },
  buildModelEffortArgs(model, effort) {
    const resolved = resolveAgyModelEffort(model, effort);
    const out = [];
    if (resolved.model) out.push('--model', resolved.model);
    if (resolved.effort) out.push('--effort', resolved.effort);
    return out;
  },
  buildLaunchArgs({ resume, skipPermissions = true, model, effort } = {}) {
    const args = [];
    if (resume) args.push('--conversation', resume);
    if (skipPermissions) args.push('--dangerously-skip-permissions');
    args.push(...this.buildModelEffortArgs(model, effort));
    return args;
  },
  formatPaste(text, { nativeSlash = false } = {}) {
    if (nativeSlash) return text;
    return (text.length > 80 || /[\n\t]/.test(text)) ? `\x1b[200~${text}\x1b[201~` : text;
  },
};
