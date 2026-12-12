'use strict';

const fs = require('node:fs');

function contextPosition(original, expected, start, eof, rel) {
  const end = original.length - expected.length;
  for (const normalize of [line => line, line => line.trimEnd(), line => line.trim()]) {
    const context = expected.map(normalize);
    let found = -1;
    for (let i = eof ? end : start; i >= start && i <= end; i++) {
      if (!context.every((line, n) => normalize(original[i + n]) === line)) continue;
      if (found !== -1) throw patchError('Patch context is ambiguous: ' + rel + '. Include more surrounding lines.');
      found = i;
    }
    if (found !== -1) return found;
  }
  throw patchError('Patch context did not match: ' + rel + '. Read the current file and regenerate this hunk.');
}

const patchError = message => Object.assign(new Error(message), { code: 'TOOL_ARGUMENTS' });

function codexToGit(patch, checked) {
  const lines = patch.trimEnd().split(/\r?\n/);
  const error = message => { throw patchError(message); };
  if (lines.shift() !== '*** Begin Patch' || lines.pop() !== '*** End Patch') error('Expected a complete Begin Patch / End Patch block');
  const output = [];
  let cursor = 0;
  const header = /^\*\*\* (Add|Update) File: (.+)$/;
  while (cursor < lines.length) {
    const match = header.exec(lines[cursor++]);
    if (!match) error('Use Add File or Update File here. Use delete_path for whole-file deletion.');
    const { full, rel } = checked(match[2]);
    const patchLines = [];
    while (cursor < lines.length && !header.test(lines[cursor])) patchLines.push(lines[cursor++]);
    output.push('diff --git a/' + rel + ' b/' + rel);
    if (match[1] === 'Add') {
      if (!patchLines.length || patchLines.some(line => !line.startsWith('+'))) error('Add File requires + at the start of every content line, including blank lines. Retry with + prefixes or use write_file to supply the complete new file.');
      output.push('new file mode 100644', '--- /dev/null', '+++ b/' + rel, '@@ -0,0 +1,' + patchLines.length + ' @@', ...patchLines);
      continue;
    }
    const text = fs.readFileSync(full, 'utf8');
    const finalNewline = text.endsWith('\n');
    const original = text === '' ? [] : text.split('\n');
    if (finalNewline) original.pop();
    const normalized = original.map(line => line.replace(/\r$/, ''));
    const crlf = text.includes('\r\n');
    const hunks = [];
    let hunk;
    // A headerless replacement is unambiguous when every line is tagged and
    // the old and new lines are explicit. It still goes through context matching.
    if (!patchLines.some(line => line.startsWith('@@')) && patchLines.every(line => /^[ +\-]/.test(line)) &&
      patchLines.some(line => line.startsWith('-')) && patchLines.some(line => line.startsWith('+'))) patchLines.unshift('@@');
    for (const line of patchLines) {
      if (line.startsWith('@@')) { hunk = { anchor: line.slice(2).trim(), lines: [] }; hunks.push(hunk); }
      else if (line === '*** End of File' && hunk) hunk.eof = true;
      else if (hunk && (line === '' || /^[ +\-]/.test(line))) hunk.lines.push(line || ' ');
      else error('Each Update File hunk needs @@, a space before context, - before old text, and + before new text. Read the current file and retry with those markers or use edit_file for an exact replacement.');
    }
    if (!hunks.length) error('Update File needs at least one hunk');
    output.push('--- a/' + rel, '+++ b/' + rel);
    let start = 0, shift = 0;
    for (const block of hunks) {
      const old = block.lines.filter(line => !line.startsWith('+')).map(line => line.slice(1));
      const added = block.lines.filter(line => !line.startsWith('-')).length;
      if (!old.length && original.length) error('Include existing context for an insertion');
      if (!block.lines.some(line => /^[+-]/.test(line))) error('Patch hunk has no changes');
      if (block.anchor) start = contextPosition(normalized, [block.anchor], start, false, rel);
      const at = old.length ? contextPosition(normalized, old, start, block.eof, rel) : 0;
      output.push(`@@ -${at + (old.length ? 1 : 0)},${old.length} +${at + shift + (added ? 1 : 0)},${added} @@`);
      let oldLine = at, newLines = added;
      for (const line of block.lines) {
        const tag = line[0];
        const oldEnd = tag !== '+' && oldLine === original.length - 1;
        if (tag !== '-') newLines--;
        const newEnd = tag !== '-' && at + old.length === original.length && newLines === 0;
        const value = tag === '+' ? line.slice(1) + (crlf && (!newEnd || finalNewline) ? '\r' : '') : original[oldLine++];
        const marker = '\\ No newline at end of file';
        if (tag === ' ' && !finalNewline && oldEnd !== newEnd) {
          output.push('-' + value);
          if (oldEnd) output.push(marker);
          output.push('+' + value.replace(/\r$/, '') + (crlf && !newEnd ? '\r' : ''));
          if (newEnd) output.push(marker);
        } else {
          output.push(tag + value);
          if (!finalNewline && text && (oldEnd || newEnd)) output.push(marker);
        }
      }
      shift += added - old.length;
      start = at + old.length;
    }
  }
  return output.join('\n') + '\n';
}
module.exports = { codexToGit };
