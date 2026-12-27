'use strict';

// Match the visible option, never the default button on an arbitrary confirmation.
function startupChoice(screen, block, trust) {
  const rows = screen.trimEnd().split('\n').slice(-20)
    .map(row => row.trim().replace(/^[│┃║╎]\s*|\s*[│┃║╎]$/g, '').trim()).filter(Boolean);
  const text = rows.join(' ');
  // A previous menu may still be above an active command approval or a login prompt.
  if (rows.some(row => /^(?:Would you like to |Do you want to )(?:run|execute|make|create|proceed|delete|edit)\b|^(?:Sign in with|Login with|Select an authentication method)\b/i.test(row))) return '';
  let target;
  if (trust && block === 'folder-trust') {
    target = /^(?:Yes,?\s+(?:I trust (?:this|the) (?:folder|directory|workspace|project|files)\b|proceed\b|continue\b)|Trust (?:this (?:folder|workspace|directory)|and continue)\b|예[,，]?\s*신뢰)/i;
  } else if (trust && block === 'permission' && /^(?:Do you want to )?allow Codex to work in this (?:folder|workspace)\?/im.test(rows.join('\n'))) {
    target = /^Yes,?\s+(?:allow|continue)\b/i;
  } else if (block === 'confirmation') {
    if (/Restart with these settings/i.test(text)) target = /^Run without daemon this time\b/i;
    else if (/\bUpdate available\b/i.test(text)) target = /^(?:Skip(?: for now| until next version)?|Not now|Later)$/i;
    else if (/\bKeep current model\b/i.test(text)) target = /^Keep current model\b/i;
    else if (trust && /(?:Claude Code running in Bypass Permissions mode|In Bypass Permissions mode, Claude Code will not ask)/i.test(text)) target = /^Yes, I accept\b/i;
    else if (/Choose the text style.*terminal/i.test(text)) target = /^(?:Dark|Light) mode\b/i;
  }
  if (!target) return '';
  const option = /^(?:No(?:,|$)|아니요(?:,|$)|Back to Agent Command Center|Open restricted|Open existing task|Restart with these settings|Switch to |Update now)/i;
  const choices = rows.map(line => /^([›❯>▶]\s*)?(?:(\d+)[.)]\s*)?(.+)$/.exec(line))
    .filter(m => m && (m[1] || m[2] || (!/[?？]$/.test(m[3]) && target.test(m[3])) || option.test(m[3])));
  const selected = choices.findLastIndex(m => m[1]);
  if (selected < 0 || choices.filter(m => m[1]).length !== 1) return '';
  if (target.test(choices[selected][3])) return '\r';
  const index = choices.findIndex(m => target.test(m[3]));
  if (index < 0) return '';
  const numbered = choices[selected][2] && choices[index][2];
  if (!numbered && (!option.test(choices[selected][3]) || choices.some(m => m[2]))) return '';
  const delta = numbered ? Number(choices[index][2]) - Number(choices[selected][2]) : index - selected;
  if (!delta || Math.abs(delta) > 6 || delta !== index - selected) return '';
  return (delta < 0 ? '\x1b[A' : '\x1b[B').repeat(Math.abs(delta)) + '\r';
}

module.exports = { startupChoice };
