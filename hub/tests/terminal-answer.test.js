'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fragment}=require('../terminal-answer');
test('terminal answer excludes the composer, earlier turns, tools and SMART instructions',()=>{
  assert.equal(fragment(['› question','• 안녕','  하세요','◦ Working','› private draft'],'codex'),'안녕\n하세요');
  assert.equal(fragment(['● 답변','  둘째 줄','❯ draft'],'claude'),'답변\n둘째 줄');
  for(const lines of [
    ['• Ran git status','  └ hidden'],
    ['• 작업','    ▸ internal'],
    ['• Working (3s • esc to interrupt)'],
    ['• [[HUB_PROGRESS|123'],
    ['• earlier','› next','◦ working','› draft'],
    ['● Bash(cmd)','  ⎿ stdout']
  ]) assert.equal(fragment(lines,lines[0].startsWith('●')?'claude':'codex'),'');
});
