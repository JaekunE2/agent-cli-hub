'use strict';

module.exports = {
  id: 'cursor',
  label: 'Cursor Agent',
  shortLabel: 'Cursor',
  commandNames: ['cursor-agent', 'cursor-agent.exe', 'cursor-agent.cmd'],
  capabilities: {
    resume: false,
    fork: false,
    modelFlag: false,
    effortFlag: false,
    skipPermissions: false,
    bracketedPaste: true,
    usageQuota: false,
  },
  matchCommand(cmd, args = []) {
    const base = String(cmd || '').toLowerCase();
    return base === 'cursor-agent' || base === 'cursor-agent.exe' || base === 'cursor-agent.cmd'
      || (base === 'cmd.exe' && /^cursor-agent(?:\.(?:exe|cmd))?$/i.test(String(args[1] || '')));
  },
  buildModelEffortArgs() { return []; },
  buildLaunchArgs() { return []; },
  formatPaste(text, { nativeSlash = false } = {}) {
    if (nativeSlash) return text;
    return /[\n\t]/.test(text) ? `\x1b[200~${text}\x1b[201~` : text;
  },
};
