'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const code = require('node:fs').readFileSync(require.resolve('../public/chat-work-card.js'),'utf8');
const undo = require('node:vm').runInNewContext(code+'\nreverseWorkPatch');

test('undo multiple edits in reverse order without changing other lines, BOM or CRLF',()=>{
  const patch='@@ -1,2 +1,3 @@\n first\n-old\n+new\n+extra\n@@ -4 +5 @@\n-old2\n+new2\n\n@@ -2 +2 @@\n-new\n+latest';
  const current='\ufefffirst\r\nlatest\r\nextra\r\nother\r\nnew2\r\nlater';
  assert.equal(undo(current,patch),'\ufefffirst\r\nold\r\nother\r\nold2\r\nlater');
  assert.equal(undo(current.replace('new2','manual'),patch),null);
});

test('reject incomplete, displaced, malformed or whole-file changes',()=>{
  const patch='@@ -1 +1 @@\n-old\n+new';
  for(const text of ['later\nnew','old','new\na\r\n','new\n\0','new\n\ufffd'])
    assert.equal(undo(text,patch),null);
  for(const diff of ['@@ -0,0 +1 @@\n+new','@@ -1 +0,0 @@\n-old','@@ -2 +1 @@\n-old\n+new',
    '@@ -1,2 +1 @@\n-old\n+new',patch+'\n+bad','@@ -1 +1 @@\n-old\n+new\n\\ No newline at end of file'])
    assert.equal(undo('new\n',diff),null);
});

test('undo a context-bound removal or insertion and preserve the final line break',()=>{
  assert.equal(undo('first\nlast\n','@@ -1,3 +1,2 @@\n first\n-deleted\n last'),'first\ndeleted\nlast\n');
  assert.equal(undo('x\ny\n','@@ -1,0 +2 @@\n+y'),'x\n');
  assert.equal(undo('x\n','@@ -2 +2 @@\n-old\n+'),null);
  assert.equal(undo('x\n','@@ -1,2 +1,2 @@\n-old\n+x\n '),null);
});
