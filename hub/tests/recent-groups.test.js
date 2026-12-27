'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {SearchIndex}=require('../searchindex');
const {createSessionRoutes}=require('../routes-sessions');

function fixture(){
  const index=new class extends SearchIndex {load(){} save(){}}(__dirname,null,[]);
  const put=(id,mtime,more)=>index.docs.set(id,{id,agent:'codex',mtime,msgs:[{role:'user',text:'test'}],...more});
  index.ready=true;
  let calls=0;
  const groups={assignments:{}};
  const routes=createSessionRoutes({
    config:{},index,terms:new Map(),loadSessionGroups:()=>groups,
    projects:{hidden:()=>new Set(['hidden']),sessionOwners:()=>new Map([['owned',{projectId:'p'}]])},
    structuredChat:{nativeIds:()=>new Set(['native']),list:()=>[]},
    conversationBranches:{resolveLinks(){},linkedSessionIds:()=>new Set(['parent']),getTitle(){},
      baseTitle:(_,v)=>v,branchMetaFor(){calls++}}
  });
  async function list(q=''){
    const url=new URL('/api/recent?n=2'+q,'http://localhost');
    let rows;
    await routes.handleSessionRoutes(url.pathname,url,{method:'GET',headers:{}},{},null,
      (_,code,data)=>{assert.equal(code,200);rows=data.sessions.map(r=>r.sessionId)},()=>true);
    return rows;
  }
  return {put,index,list,groups,calls:()=>calls};
}

test('old group members stay reachable with branch, provider, ownership and visibility rules',async()=>{
  const {put,list,groups,calls}=fixture();
  for(let n=1;n<=920;n++)put(String(n),n);
  for(const id of ['hidden','empty','auto','owned','native','other','parent','probe','1']){
    groups.assignments['sid:'+id]='g';
    put(id,0,{auto:['auto','owned','parent'].includes(id),agent:id==='other'?'claude':'codex',
      ...(id==='empty'&&{msgs:[]}),...(id==='probe'&&{firstPrompt:'Reply exactly HUB-ABCD without tools.'})});
  }
  assert.deepEqual((await list('&agent=codex')).sort(),['1','919','920','owned']);
  assert.ok(calls()<=6);
  assert.deepEqual((await list('&branches=1')).sort(),['1','919','920','other','owned','parent']);
});

test('a new, updated or removed record takes effect even within the response cache lifetime',async()=>{
  const {put,index,list}=fixture();
  put('a',1);
  assert.deepEqual(await list(),['a']);
  put('b',2);
  assert.deepEqual(await list(),['b','a']);
  const doc=index.get('a');
  doc.lastUserAt=3;
  index.docs.touch(doc);
  assert.deepEqual(await list(),['a','b']);
  index.docs.delete('a');
  assert.deepEqual(await list(),['b']);
  index.docs.clear();
  assert.deepEqual(await list(),[]);
});
