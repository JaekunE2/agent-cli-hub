'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {waitForTerminalInput,dispatchTerminalPrompt}=require('../term-manager');

for(const agent of ['codex','claude','agy']) test(agent+' redraws after paste even when startup needed a redraw',async t=>{
  let now=50000,screen='';
  t.mock.method(Date,'now',()=>now);
  const term={id:'4',cols:200,rows:32,clients:new Set(),exited:null};
  const writes=[], sizes=[];
  const prefix=agent==='claude'?'❯ ':'› ';
  const hub={
    terms:new Map([[term.id,term]]), agentOf:()=>agent,
    readTerm:()=>[screen], inputReady:()=>!!screen,
    sleep:async ms=>{now+=ms},
    waitFor:async(check,timeout,step)=>{
      for(const end=now+timeout;now<end;now+=step) if(await check())return true;
      return false;
    },
    resizeTerm:(t,cols,rows)=>{
      sizes.push(rows);
      Object.assign(t,{cols,rows,lastResizeAt:now});
      if(rows===32) screen=prefix+(writes.length?'hello':'');
    },
    ptyPost:async(_,op,{data})=>{
      writes.push(data.replace(/^\x1b\[200~|\x1b\[201~$/g,''));
      if(data==='\r')screen='Working (esc to interrupt)';
      return {ok:true};
    },
    claudeStatus:()=>writes.length===2?'busy':'idle',
    codexStatus:()=>writes.length===2?'busy':'idle'
  };
  await waitForTerminalInput(hub,term,5000);
  await dispatchTerminalPrompt(hub,term,'hello',{cli:agent});
  assert.deepEqual(sizes,[31,32,31,32]);
  assert.deepEqual(writes,['hello','\r']);
});
