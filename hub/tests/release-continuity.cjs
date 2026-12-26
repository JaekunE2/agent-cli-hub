'use strict';
const assert=require('node:assert/strict');
(async()=>{
  const f=await require('./side-hub-process.cjs')();
  try{
    const first=await f.boot();
    assert.ok(first.features?.projectPlanApproval && first.features?.sharedReadReceipts);
    assert.ok(first.uiRevision && first.groupRevision);
    const endpoint='overview?groups='+first.groupRevision;
    assert.equal((await f.api(endpoint)).sessionGroups,undefined);
    const {group}=await f.api('session-groups',{action:'create',name:'Fixture'});
    assert.ok((await f.api(endpoint)).sessionGroups.groups.some(g=>g.id===group.id));
    const path='session-groups/note?id='+group.id;
    await f.api(path,{noteAt:0,note:'test wiki'});
    await f.stop();
    const next=await f.boot();
    assert.equal(next.services.ptyHost.pid,first.services.ptyHost.pid);
    assert.equal((await f.api(path)).note,'test wiki');
    console.log('PASS clean server, UI release, group delta, wiki and PTY continuity');
  }finally{await f.close()}
})();
