'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./phase-fixture.cjs')(dir=>{
  const data=require('./memory-fixture.cjs')(dir);
  fs.writeFileSync(dir+'/data/shared-library.json','{"recall":false}');
  return data;
},ctx=>require('./memory-terminal.cjs')(ctx,async({send,run,sessionId})=>{
  await run('save',{text:'루프 전략은 기각하기로 했습니다. 이유는 비용입니다.'});
  await run('search',{query:'루프 전략'});
  a.doesNotMatch(await send('루프 전략 A'),/Hub memory/);
  await run('auto',{enabled:true});
  a.match(await send('루프 전략 B'),/기각된 결정.*비용/);
  await run('save',{text:'루프 전략은 다시 채택하기로 결정했습니다.'});
  a.match(await send('루프 전략 C'),/변경된 결정.*현재.*다시 채택.*과거.*비용/);
  a.doesNotMatch(await send('/루프 전략'),/Hub memory/);
  await run('auto',{sessionId,mode:'off'});
  a.doesNotMatch(await send('루프 전략 D'),/Hub memory/);
  console.log('PASS native PTY auto off/on, rejection, reversal, slash and session-off');
})).catch(e=>{console.error(e);process.exitCode=1});
