'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const title=require('../plugins/mobile-web/push-title');

test('only safe session labels reach the lock screen',()=>{
  const hub={index:new Map([['sid',{firstPrompt:'private\nrest'}]])};
  const name=t=>title(hub,'term:7',{sessionId:'sid',...t});
  assert.equal(name({operator:true,customTitle:'personal'}),'관제 세션');
  assert.equal(name({customTitle:'내 이름',liveTitle:'다른 이름'}),'내 이름');
  assert.equal(name({liveTitle:'✳ 앱 검증 [Hub SMART xyz] private'}),'앱 검증');
  assert.equal(name({liveTitle:'✳ Claude Code',title:'⭐ 결과 확인 ⇄ test'}),'결과 확인');
  assert.equal(name({sessionName:'private'}),'');
  assert.equal(name({title:'테스트\nprivate'}),'테스트');
  assert.equal(name({title:'단계\u202e표시'}),'단계 표시');
  assert.equal(name({title:'🚀'.repeat(100)}),'🚀'.repeat(79)+'…');
  for(const value of ['D:\\개인\\메모','/home/user','✳ /경로/파일','\\\\host\\share',
    'see ../file','https://hub.example','secret=demo','sk-'+'x'.repeat(24),
    'cmd.exe','codex resume abc','claude --resume test','⭐ aabbccdd','✳ Codex',
    '[[HUB_PROGRESS|id|1|internal]]','<environment_context>']){
    assert.equal(name({liveTitle:value}),'');
  }
});
