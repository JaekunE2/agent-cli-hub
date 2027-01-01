'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,cwd,from,to})=>{
  const flags=path.join(cwd,'data','local-llm-settings.json');
  a.equal((await api()).taskBoard,undefined);
  fs.writeFileSync(flags,JSON.stringify({casOverlapGuard:true}),{flag:'wx'});
  const read=async()=>(await api()).taskBoard;
  const board=await read();
  const expect=(taskId,s=board)=>({expectedRevision:s.tasks[taskId].revision,projectRevision:s.projectRevision});
  a.ok(board.tasks.a.overlap);
  a.ok(board.tasks.c.overlap);
  const open={...from,...expect('a')};
  a.equal((await api('/tasks/a/claim',from,409)).code,'STALE_CLAIM');
  await api('/tasks/a/claim',{...open,projectRevision:1},409);
  await api('/tasks/a/claim',open);
  const after=await read();
  a.equal(after.tasks.a.owner,from.sessionId);
  a.equal(after.tasks.a.revision,board.tasks.a.revision+1);
  await api('/tasks/a/release',open,409);
  for(const id of ['c','d']){
    a.equal(after.tasks[id].blocked,true);
    a.equal((await api('/tasks/'+id+'/claim',{...to,...expect(id)},409)).code,'WRITE_SCOPE_CONFLICT');
  }
  const request={from,to,taskId:'a',body:'확인',purpose:'delegate'};
  for(const name of ['.env.local','../private.txt']){
    const bad=await api('/questions',{...request,contextRefs:[{path:name}]},409);
    a.equal(bad.code,'SENSITIVE_HANDOFF');a.ok(!JSON.stringify(bad).includes(name));
  }
  const first=await api('/claim-next',to);
  a.equal(first.claim.taskId,'b');
  a.equal((await api('/claim-next',to)).claim.id,first.claim.id);
  await api('/tasks/a/release',{...from,...expect('a',after)});
  await api('/tasks/a/claim',open,409);
  const fresh=await read();
  a.equal(fresh.tasks.a.owner,null);
  await api('/tasks/c/claim',{...from,...expect('c',fresh)});
  console.log('PASS opt-in claim revisions, stale release, overlapping scopes, handoff risk and atomic next');
};
