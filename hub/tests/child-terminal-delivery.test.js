'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSessionRoutes}=require('../routes-sessions');
const {PTY_KEYS}=require('../immediate-send');

for(const agent of ['codex','claude'])test(agent+' child waits for headless redraw before first submit', async t=>{
  let now=100000,ready=false;
  t.mock.method(Date,'now',()=>now);
  const term={id:'4',exited:null,cols:200,rows:32,clients:new Set(),startedAt:now,
    lastInputAt:now,meta:{parentTermId:'1',spawnedAt:now}};
  const writes=[],sizes=[];
  const write=data=>{
    assert(ready);
    writes.push(data.replace(/^\x1b\[200~|\x1b\[201~$/g,''));
    return {ok:true};
  };
  term.proc={write};
  const status=()=>writes.length>1?'busy':'idle';
  const prefix=agent==='claude'?'❯ ':'› ';
  const hub={
    PTY_KEYS,terms:new Map([[term.id,term]]),agentOf:()=>agent,isCodexTerm:()=>agent==='codex',
    inputReady:()=>ready,
    readTerm:()=>!ready?[]:writes.length===1?[prefix+'hello']:writes.length?[prefix,'Esc to interrupt']:[prefix],
    resizeTerm:(term,cols,rows)=>{
      sizes.push(rows);
      Object.assign(term,{cols,rows,lastResizeAt:now});
      ready=sizes.length===2;
    },
    touchUserInput(){},claudeStatus:status,codexStatus:status,
    sleep:async ms=>{now+=ms},
    waitFor:async(check,timeout=5000)=>{
      for(let end=now+timeout;now<=end;now+=250)if(await check())return true;
      return false;
    },
    ptyPost:async(_,op,{data})=>write(data)
  };
  const {handleSessionRoutes}=createSessionRoutes(hub);
  let result;
  await handleSessionRoutes('/api/term/send',null,{method:'POST'},null,
    async()=>({id:term.id,text:'hello',submit:true}),(_,code,data)=>{result=data},()=>true);
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(sizes,[31,32]);
  assert.deepEqual(writes,['hello',PTY_KEYS.enter]);
  assert.equal(term.clients.size,0);
});
