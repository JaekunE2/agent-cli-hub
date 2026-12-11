'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const context = vm.createContext({ esc, md: text => `<p>${esc(text)}</p>`, document: { addEventListener() {} } });
for (const file of ['structured-message-display.js', 'structured-chat-ui.js', 'schedule-history.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public', file), 'utf8'), context);
}

test('scheduled prompts collapse without changing Unicode or exposing HTML', () => {
  const text = '한글 요청 🧪 <img src=x onerror=alert(1)>';
  const html = context.structuredMessageText({ role: 'user', origin: 'schedule', text });
  assert.match(html, /<details class="structured-schedule-message"><summary>/);
  assert.doesNotMatch(html, / open|<img/);
  assert.match(html, /한글 요청 🧪/);
  assert.doesNotMatch(context.structuredMessageText({ role: 'user', text }), /<details|손상/);
  assert.match(context.structuredMessageText({ text: '?? '.repeat(9) }), /문자 손상 의심/);
  assert.doesNotMatch(context.structuredMessageText({ text: '정말??' }), /문자 손상/);
});

test('actual failures remain visible above collapsed, escaped error details', () => {
  const html = context.structuredToolHistory([{ name: 'apply_patch', outcome: 'failed', reason: 'arguments', detail: '\x1b[31m<broken>' }, { name: 'read_file', outcome: 'done' }]);
  assert.match(html, /도구 실패 1건/);
  assert.match(html, /나머지 도구 호출 1건 · 완료 1건/);
  assert.match(html, /<code>apply_patch<\/code>[\s\S]*?<details><summary>오류 상세<\/summary>/);
  assert.ok(html.indexOf('apply_patch') < html.indexOf('structured-tool-history'));
  assert.ok(html.indexOf('read_file') > html.indexOf('structured-tool-history'));
  assert.doesNotMatch(html, /\x1b|<broken>/);
  assert.match(context.scheduleRunBadge({ status: 'succeeded' }), /실행 완료/);
});
