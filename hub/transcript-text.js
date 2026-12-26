'use strict';

module.exports = function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => {
    if (c.type === 'text') return c.text;
    if (c.type === 'tool_use') {
      const inp = c.input || {};
      const hint = inp.command || inp.file_path || inp.pattern || inp.description || inp.url || '';
      return `⚙ ${c.name}${hint ? ': ' + String(hint).slice(0, 160) : ''}`;
    }
    return null;
  }).filter(Boolean).join('\n');
};
