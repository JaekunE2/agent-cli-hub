'use strict';

// A redraw during paste can already mark the terminal busy. Require both the
// submitted row and a new progress indicator above the now empty composer.
const progress = /^[ \t]*[◦•][ \t]+Working[ \t]*\((?:\d+[hms][ \t]*)+•[ \t]*esc to interrupt\)[ \t]*$/im;
const prompt = /^[ \t]*[›»❯][ \t]+/;
const compact = s => s.replace(/\s+/g, '');

module.exports = function codexStarted(screen, before, text) {
  if (progress.test(before)) return false;
  const rows = screen.split('\n');
  const composer = rows.findLastIndex(row => prompt.test(row));
  const spinner = rows.findLastIndex(row => progress.test(row));
  if (spinner < 1 || spinner >= composer) return false;
  const previous = rows.slice(0, spinner);
  const start = previous.findLastIndex(row => prompt.test(row));
  if (start < 0) return false;
  const end = previous.findIndex((row, i) => i > start && /^\s*[•◦└]/.test(row));
  const echoed = previous.slice(start, end < 0 ? undefined : end).join('\n').replace(prompt, '');
  return compact(echoed) === compact(text);
};
