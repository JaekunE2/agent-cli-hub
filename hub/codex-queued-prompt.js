'use strict';

function queuedCount(screen, text) {
  const lines = screen.split('\n');
  const start = lines.findLastIndex(line => /^\s*(?:[•·]\s*)?(?:Queued follow-up inputs|Messages to be submitted (?:at end of turn|after next tool call))\b/i.test(line));
  const end = lines.findLastIndex(line => /^\s*[›»❯>](?:\s|$)/.test(line));
  const messages = [];
  for (const line of start !== -1 && end > start ? lines.slice(start + 1, end) : []) {
    if (!line.trim()) continue;
    if (/^\s*[•·↳]/.test(line) || !messages.length) messages.push(line.replace(/^\s*[•·↳]\s*/, ''));
    else messages[messages.length - 1] += '\n' + line;
  }
  for (const line of lines) if (/^\s*queued:\s*/i.test(line)) messages.push(line.replace(/^\s*queued:\s*/i, ''));
  const normalize = value => value.replace(/\s+/g, ' ').trim();
  return messages.filter(message => normalize(message) === normalize(text)).length;
}

module.exports = (screen, baseline, text) => queuedCount(screen, text) > queuedCount(baseline, text);
