'use strict';

const AGY_FAMILY_EFFORTS = {
  'gemini-4-neon': ['low', 'medium', 'high', 'xhigh'],
  'gemini-4-carbon': ['low', 'medium', 'high'],
  'gemini-4-hydrogen': ['low', 'medium', 'high', 'xhigh'],
  'gemini-4-argon': ['low', 'medium', 'high'],
  'gemini-3.8-flash': ['low', 'medium', 'high'],
  'claude-opus-5-5': ['low', 'medium', 'high'],
  'claude-sonnet-5-5': ['low', 'medium', 'high'],
  'gpt-oss-120b': ['medium'],
};

const AGY_LEGACY_MAP = {
  'gemini-3-pro': 'gemini-3.1-pro',
  'gemini-3.1-pro-high': 'gemini-3.1-pro',
  'gemini-3.1-pro-low': 'gemini-3.1-pro',
};

function resolveAgyModelEffort(model, effort) {
  let safeM = String(model || '').trim();
  const safeE = String(effort || '').trim();
  if (!safeM) return { model: '', effort: safeE === 'max' ? 'xhigh' : safeE };
  if (/^gemini-pro-orchestrator(?:-|$)/i.test(safeM)) return { model: safeM, effort: '' };
  if (safeM === 'gemini-3.1-pro-high') return { model: 'gemini-3.1-pro', effort: safeE || 'high' };
  if (safeM === 'gemini-3.1-pro-low') return { model: 'gemini-3.1-pro', effort: safeE || 'low' };
  if (AGY_LEGACY_MAP[safeM]) return { model: AGY_LEGACY_MAP[safeM], effort: safeE };

  const m = /^(.+)-(low|medium|high|xhigh|max)$/i.exec(safeM);
  const family = (m ? m[1] : safeM).toLowerCase();
  const suffix = m ? m[2].toLowerCase() : '';
  const allowed = AGY_FAMILY_EFFORTS[family];
  let targetE = (safeE === 'max' ? 'xhigh' : safeE) || suffix;
  if (allowed) {
    if (!targetE || !allowed.includes(targetE)) {
      targetE = (suffix && allowed.includes(suffix)) ? suffix : allowed[allowed.length - 1];
    }
    return { model: `${family}-${targetE}`, effort: targetE };
  }
  if (m) {
    const eff = targetE || suffix;
    return { model: `${m[1]}-${eff}`, effort: eff };
  }
  return { model: safeM, effort: safeE };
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
