'use strict';
const { safeText } = require('./project-api-evidence');
const marker = /^(<{7}|\|{7}|={7}|>{7})(?: [^\r\n]*)?(?:\r?\n|$)/gm;
const invalid = () => { throw new Error('충돌 구간과 해결 결과를 확인하세요.'); };

function sections(name, text, input) {
  const result = [];
  let open, divider, base;
  for (const match of text.matchAll(marker)) {
    const part = { at: match.index, end: match.index + match[0].length };
    switch (match[1][0]) {
      case '<':
        if (open) invalid();
        open = part;
        break;
      case '|':
        if (!open || base || divider) invalid();
        base = part;
        break;
      case '=':
        if (!open || divider) invalid();
        divider = part;
        break;
      case '>': {
        if (!open || !divider) invalid();
        const id = input.length + 1;
        input.push({ id, file: name, ours: text.slice(open.end, (base || divider).at),
          ...(base && { base: text.slice(base.end, divider.at) }), theirs: text.slice(divider.end, part.at) });
        result.push({ id, start: open.at, end: part.end,
          eol: text[open.end - 2] === '\r' ? '\r\n' : '\n', newline: text[part.end - 1] === '\n' });
        open = divider = base = null;
      }
    }
  }
  if (!result.length || open) invalid();
  return result;
}

function resolveText(input, files, response) {
  const rows = response?.resolutions;
  if (!Array.isArray(rows) || rows.length !== input.length || Object.keys(response).length !== 1) invalid();
  return files.map(({ text, parts }) => {
    for (const { id, start, end, eol, newline } of [...parts].reverse()) {
      const row = rows.find(x => x?.id === id);
      const body = row?.text;
      if (typeof body !== 'string' || !body.trim() || body.length > 80000 || /\0|\r(?!\n)/.test(body)
        || /^(?:<{7}|\|{7}|={7}|>{7})/m.test(body) || !safeText(body)
        || Object.keys(row).some(k => k !== 'text' && k !== 'id')) invalid();
      const replacement = body.replace(/\r?\n/g, eol);
      text = text.slice(0, start) + replacement + (newline && !replacement.endsWith('\n') ? eol : '') + text.slice(end);
    }
    return Buffer.from(text);
  });
}

module.exports = { sections, resolveText };
