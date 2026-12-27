'use strict';
const prefix = '[[HUB_PROGRESS|';

// Consume assistant text only. Hold a possible marker, never a whole ordinary response.
function progressStream(id, report) {
  let pending = '', plain = false, fence = '';
  function consume(part, end) {
    if (plain) {
      plain = !end;
      return part;
    }
    pending += part;
    const line = pending.trimStart();
    const match = /^(`{3,}|~{3,})/.exec(line);
    if (match) {
      if (!fence) fence = match[0];
      else if (line.startsWith(fence) && !line.slice(fence.length).trim()) fence = '';
    } else if (!end && pending.length < 2048 && (/^(`{0,2}|~{1,2})$/.test(line)
      || (!fence && (prefix.startsWith(line) || line.startsWith(prefix))))) return '';
    const raw = pending;
    pending = '';
    plain = !end;
    if (!fence && end && line.startsWith(prefix)) {
      const row = /^\[\[HUB_PROGRESS\|([a-f0-9]{24})\|(\?|0|[1-9]\d?|100)\|([^\r\n]{1,300}?)\]\]$/.exec(line.trimEnd());
      const valid = row && row[3].trim() && !/[\x00-\x1f\x7f]/.test(row[3]);
      // An automatic continuation may repeat an expired tag. Never credit a different turn.
      if (Array.isArray(id) && !id.length) return valid ? '' : raw;
      if (valid && (Array.isArray(id) ? id.includes(row[1]) : row[1] === id)) {
        report(row[2] === '?' ? null : Number(row[2]), row[3].trim(), row[1]);
      }
      if (/^\[\[HUB_PROGRESS\|[a-f0-9]{24}\|/.test(line)) return '';
    }
    return raw;
  }
  function write(text) {
    if (!id || !text) return text;
    let from = 0, out = '', to;
    while ((to = text.indexOf('\n', from)) >= 0) {
      out += consume(text.slice(from, to+1), true);
      from = to+1;
    }
    return out + (from < text.length ? consume(text.slice(from), false) : '');
  }
  return { write, end: () => consume('',true) };
}

function splitReports(text, id, report) {
  if (!id || !text?.includes(prefix)) return text;
  const parser = progressStream(id, report);
  return parser.write(text) + parser.end();
}

module.exports = { progressStream, splitReports };
