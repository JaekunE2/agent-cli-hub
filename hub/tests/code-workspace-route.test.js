'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createProjectRoutes}=require('../routes-projects');

test('editor API protects simultaneous saves, restores and recreation of a deleted file',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'editor-api-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const hub={baseDir:dir,config:{},projects:{list:()=>[]}};
  const {handleProjectRoutes}=createProjectRoutes(hub);
  const file={cwd:dir,path:'test.txt'},full=path.join(dir,file.path);
  fs.writeFileSync(full,'before');
  const call=async (name,body,version)=>{
    const u=new URL('http://test/api/code/'+name+'?'+new URLSearchParams(file));
    if (version) u.searchParams.set('version',version);
    let out;
    await handleProjectRoutes(u.pathname,u,{method:body?'POST':'GET'},null,async()=>({...file,...body}),
      (_,code,data)=>{out={code,...data}},()=>true);
    return out;
  };
  const {hash}=await call('file');
  const first=Promise.withResolvers(),ready=Promise.withResolvers();
  let paused=true;
  hub.gitCheckpoints.createCheckpoint=async()=>{
    if(!paused)return;
    paused=false;ready.resolve();await first.promise;
  };
  const late=call('file',{content:'late',expectedHash:hash});
  await ready.promise;
  const now=await call('file',{content:'early',expectedHash:hash});
  first.resolve();
  const stale=await late;
  assert.equal(now.code,200);
  assert.equal(stale.code,409);
  assert.equal(stale.currentHash,now.hash);
  const {ids}=await call('history');
  assert.equal(ids.length,1);
  assert.equal((await call('history',null,ids[0])).content,'before');
  const restore=await call('operation',{action:'restore',id:ids.at(-1),expectedHash:hash});
  assert.equal(restore.code,409);
  assert.equal(fs.readFileSync(full,'utf8'),'early');

  fs.unlinkSync(full);
  const deleted=await call('file',{expectedHash:now.hash,content:'new'});
  assert.equal(deleted.code,409);
  assert.equal(deleted.missing,true);
  const create={expectedMissing:true,content:'new'};
  assert.equal((await call('file',create)).code,200);
  assert.equal((await call('file',create)).code,409);
  assert.equal(fs.readFileSync(full,'utf8'),'new');
});
