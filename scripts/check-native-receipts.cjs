'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
require('./native-viewer-fixture.cjs')(async({cwd,api,hub,post})=>{
  const id='35',sessionId='shared-session',file=path.join(cwd,'data/term-seen.json');
  const t=await api('/spawn',{id,cmd:process.execPath,cwd,env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    args:['-e',"process.stdin.once('data',()=>process.exit(0));setTimeout(()=>process.exit(0),15000)"],
    meta:{agent:'codex',sessionId}});
  const ctrl=new AbortController();
  const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(8000)]);
  try{
    const feed=await hub('events',{signal});
    const stream=feed.body.getReader(),decoder=new TextDecoder();
    let buffer='';
    async function next(name){
      while(!buffer.includes('\n\n')){
        const {value,done}=await stream.read();
        assert(!done);
        buffer+=decoder.decode(value,{stream:true});
      }
      const [entry,...rest]=buffer.split('\n\n');
      buffer=rest.join('\n\n');
      assert(entry.startsWith('event: '+name+'\ndata: '),entry);
      return JSON.parse(entry.split('data: ')[1]);
    }
    await next('ready');
    const startedAt=t.startedAt,doneAt=startedAt+2,item={id,sessionId,startedAt,doneAt};
    await api('/meta',{id,meta:{status:'idle',lastInputAt:startedAt+1,turnEndedAt:doneAt}});
    assert.deepEqual(await next('overview'),{});
    const read=async()=> (await (await hub('overview')).json()).terms[0];
    assert((await read()).unreadDone);
    assert.equal((await post('term/seen',{...item,doneAt:doneAt-1})).status,409);
    assert(!fs.existsSync(file));
    const auto={id,sessionId,startedAt,at:doneAt-1};
    assert.equal((await post('term/seen',{...auto,startedAt:startedAt-1})).status,409);
    assert.equal((await post('term/seen',{...auto,sessionId:'other-session'})).status,409);
    assert.equal((await post('term/seen',auto)).status,200);
    assert.equal((await next('term-seen')).at,auto.at);
    assert((await read()).unreadDone);
    assert.equal((await post('term/seen',{items:[item]})).status,200);
    assert.equal((await next('term-seen')).items[0].at,doneAt);
    assert(!(await read()).unreadDone);
    await post('term/seen',item);
    await post('term/unread',item);
    assert.equal((await next('term-seen')).manual,doneAt);
    assert((await read()).manualUnread);
    await post('term/seen',{sessionId});
    assert.equal((await next('term-seen')).sessionId,sessionId);
    assert(!(await read()).unreadDone);
    await post('ui-prefs',{theme:'dark'});
    assert.equal((await next('ui-prefs')).prefs.theme,'dark');
    console.log('Native session read, unread, conflicts and SSE passed');
  }finally{
    ctrl.abort();
    await api('/write',{id,data:'end\r'});
    for(const f of [file,path.join(cwd,'data/ui-prefs.json')])if(fs.existsSync(f))fs.unlinkSync(f);
  }
});
