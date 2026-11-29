'use strict';

module.exports = {
  id: 'claude',
  label: 'Claude Code',
  shortLabel: 'Claude',
  commandNames: ['claude', 'claude.exe', 'claude.cmd'],
  capabilities: {
    resume: true,
    fork: true,
    modelFlag: true,
    effortFlag: true,
    skipPermissions: true,
    bracketedPaste: true,
    usageQuota: true,
  },
  matchCommand(cmd, args = []) {
    const base = String(cmd || '').toLowerCase();
    return base === 'claude' || base === 'claude.exe' || base === 'claude.cmd'
      || (base === 'cmd.exe' && /^claude(?:\.(?:exe|cmd))?$/i.test(String(args[1] || '')));
  },
  buildModelEffortArgs(model, effort) {
    const out = [];
    if (model) out.push('--model', model);
    if (effort) out.push('--effort', effort);
    return out;
  },
  buildLaunchArgs({ resume, fork, skipPermissions = true, model, effort } = {}) {
    const args = [];
    if (resume) args.push('--resume', resume);
    if (fork) args.push('--fork-session');
    if (skipPermissions) args.push('--dangerously-skip-permissions');
    args.push(...this.buildModelEffortArgs(model, effort));
    return args;
  },
  formatPaste(text, { nativeSlash = false } = {}) {
    if (nativeSlash) return text;
    return (text.length > 80 || /[\n\t]/.test(text)) ? `\x1b[200~${text}\x1b[201~` : text;
  },
};
