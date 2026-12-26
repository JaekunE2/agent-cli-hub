'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

test('project wiki is private to the project, lazy, durable and guards stale writes',async t=>{
  const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'project-wiki-'));
  t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
  const hub={baseDir,projects:{getProject:id=>['a','b'].includes(id)?{id}:null}};
  const open=()=>require('../routes-sessions').createSessionRoutes(hub);
  let routes=open();
  async function call(input,id='a',auth=true,query=''){
    const url=new URL('/api/project-wiki?id='+id+query,'http://localhost');
    let result;
    await routes.handleSessionRoutes(url.pathname,url,{method:input?'POST':'GET'},null,
      async()=>input,(_,status,data)=>{result={status,...data}},()=>auth);
    return result;
  }
  assert.equal((await call(null,'a',false)).status,401);
  assert.equal((await call(null,'unknown')).status,404);
  assert.equal((await call()).pages.length,1);
  assert.equal(fs.existsSync(path.join(baseDir,'data','project-wiki')),false);
  const input={action:'save',parent:'home',title:'Plan',body:'draft'};
  const page=(await call(input)).pages[1];
  const save={...page,action:'save',body:'final'};
  assert.equal((await call(save)).status,200);
  assert.equal((await call(save)).status,409);
  assert.equal((await call(null,'b')).pages.length,1);
  assert.equal((await call(save,'b')).status,404);
  routes=open();
  assert.equal((await call()).pages[1].body,'final');
  assert.equal((await call(null,'a',true,'&history='+page.id)).versions[0].body,'draft');
  assert.ok(!JSON.stringify(await call(null,'a',true,'&view=index')).includes('final'));
  require('../project-wiki').remove(baseDir,'a');
  assert.equal((await call()).pages.length,1);
});
