'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('wiki migrates notes, isolates groups, protects hierarchy and survives metadata writes',async t=>{
  const baseDir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'hub-wiki-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir};
  Object.assign(hub,require('../term-manager').createTermManager(hub));
  const routes=require('../routes-sessions').createSessionRoutes(hub);
  hub.saveSessionGroups({groups:[{id:'a',name:'A',note:'old',noteAt:10},{id:'b',name:'B'}]});
  const call=async(input,id='a',auth=true)=>{
    const url=new URL('/api/session-groups/wiki?id='+id,'http://localhost');
    let result;
    await routes.handleSessionRoutes(url.pathname,url,{method:input?'POST':'GET'},null,
      async()=>input,(_,status,data)=>{result={status,...data}},()=>auth);
    return result;
  };
  assert.equal((await call(null,'a',false)).status,401);
  assert.equal((await call(null,'invalid')).status,404);
  assert.equal((await call()).pages[0].body,'old');
  const add={action:'save',title:'Plan',parent:'home',body:'private'};
  const created=await call(add);
  assert.equal(created.status,200);
  const page=created.pages[1];
  assert.equal((await call(add)).status,409);
  assert.equal((await call({...add,body:'x'.repeat(20001)})).status,400);
  const child=(await call({...add,title:'Next',parent:page.id})).pages[2];
  assert.equal((await call({...page,action:'save',parent:child.id})).status,400);
  assert.equal((await call({...page,action:'delete'})).status,409);
  assert.equal((await call({...page,action:'save',updatedAt:0})).status,409);
  assert.equal((await call({...page,action:'delete'},'b')).status,404);
  const metadata=hub.loadSessionGroups();
  assert.ok(!JSON.stringify(metadata).includes('private'));
  hub.saveSessionGroups(metadata);
  assert.equal((await call()).pages[2].parent,page.id);
  assert.equal((await call(null,'b')).pages.length,1);
  assert.equal((await call({...child,action:'save',parent:'home'})).status,200);
  assert.equal((await call({...page,action:'delete'})).status,200);
  assert.equal((await call()).pages[1].title,'Next');
});
