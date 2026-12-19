'use strict';

module.exports = {
  id: 'codex',
  label: 'Codex CLI',
  shortLabel: 'Codex',
  commandNames: ['codex', 'codex.exe', 'codex.cmd'],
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
    return base === 'codex' || base === 'codex.exe' || base === 'codex.cmd'
      || (base === 'wsl.exe' && args.includes('codex'))
      || (base === 'cmd.exe' && /^codex(?:\.(?:exe|cmd))?$/i.test(String(args[1] || '')));
  },
  buildModelEffortArgs(model, effort) {
    const out = [];
    if (model) out.push('-m', model);
    if (effort) out.push('-c', `model_reasoning_effort="${effort}"`);
    return out;
  },
  buildLaunchArgs({ resume, skipPermissions = true, model, effort } = {}) {
    const args = [];
    if (skipPermissions) args.push('--dangerously-bypass-approvals-and-sandbox');
    args.push(...this.buildModelEffortArgs(model, effort));
    if (resume) args.push('resume', resume);
    return args;
  },
  formatPaste(text, { nativeSlash = false } = {}) {
    return nativeSlash ? text : `\x1b[200~${text}\x1b[201~`;
  },
};
