'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dispatchTerminalPrompt, waitForTerminalInput } = require('../term-manager');
const ready = '› Ask Codex to do anything';
const working = '◦ Working (4s • esc to interrupt)';
const hooks = ['Hooks need review', '3 hooks are new or changed.',
  '› 1. Review hooks', '  2. Trust all and continue',
  "  3. Continue without trusting (hooks won't run)", 'enter confirm · esc skip'];

test('fresh Codex composer before delayed hook review is not ready', async t => {
  let now = 30000, confirmed = 0;
  t.mock.method(Date, 'now', () => now);
  const term = { id: '1', startedAt: now-1600, lastInputAt: now-1600, exited: null, meta:{trustStartupHooks:true} };
  await waitForTerminalInput({
    terms:new Map([[term.id, term]]), agentOf:()=>'codex',
    readTerm:()=>now>=30750 && !confirmed ? hooks : [ready],
    confirmTerminalStartup:async ()=>{ confirmed++; },
    waitFor:async check=>{
      for (;now<35000;now+=250) if(await check()) return true;
      return false;
    },
  },term);
  assert.equal(confirmed,1);
  assert.ok(now>=32000);
});

test('Codex busy while pasting needs fresh progress and the correct submitted row',async () => {
  const text = '이 계정으로 계속';
  for (const [before, echo, after, accepted] of [
    ['', '이 계정으\n  로 계속\n\n• Hook failed\n  └ hook exited with code 1',working,true],
    [working, text, working,false], ['', '다른 지시',working,false],
    ['', text,'• Hook failed',false], ['',text,'설명 '+working,false]
  ]) {
    let lines = [before, ready];
    const term = {id:'1',exited:null};
    const send = dispatchTerminalPrompt({
      readTerm:()=>lines, codexStatus:()=>'busy', waitFor:fn=>fn(),sleep:async()=>{},
      ptyPost:async (_id,_path,{data})=>{
        lines = data === '\r' ? ['› '+echo,after,ready] : [before,'› '+text];
        return {ok:true};
      }
    },term,text,{cli:'codex',repeatSubmit:false});
    if(accepted) assert.equal(await send,true);
    else await assert.rejects(send,{delivery:'unconfirmed'});
  }
});
