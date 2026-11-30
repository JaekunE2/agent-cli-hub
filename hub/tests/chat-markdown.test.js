'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ctx = vm.createContext({ esc: s => s.replace(/</g, '&lt;') });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/chat-ui.js'), 'utf8'), ctx);

test('numbered server summaries retain their numbering across nested bullets', () => {
  const html = ctx.md([
    '1. Local PC', '   - CPU', '   - RAM', '',
    '2. Server A', '   - Disk', '   *Mount note*', '   - GPU',
    '3. Server B', '   - CPU', '', '4. Server C', '', '5. Server D', '', 'Summary',
  ].join('\n'));
  assert.equal(html.replaceAll('\n', ''), '<div class="md"><ol>' +
    '<li>Local PC<ul><li>CPU</li><li>RAM</li></ul></li>' +
    '<li>Server A<ul><li>Disk</li></ul><p><i>Mount note</i></p><ul><li>GPU</li></ul></li>' +
    '<li>Server B<ul><li>CPU</li></ul></li><li>Server C</li><li>Server D</li>' +
    '</ol><p>Summary</p></div>');
});

test('numbered lists support a custom start and Markdown auto-numbering', () => {
  const html = ctx.md('7. First\n1. Second\n   - [x] Complete');
  assert.match(html, /<ol start="7">\s*<li>First\s*<\/li>\s*<li>Second\s*<ul>\s*<li>☑ Complete/);
});
