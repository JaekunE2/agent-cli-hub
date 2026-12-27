'use strict';
const fs=require('node:fs'),path=require('node:path');
const test=require('node:test'),assert=require('node:assert/strict');
const {createWorkspacePrefs}=require('../routes-workspace-prefs');

function fixture(t){
 const baseDir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-prefs-'));
 t.after(()=>fs.rmSync(baseDir,{recursive:true,force:true}));
 const events=[];
 const api=createWorkspacePrefs({baseDir,hub:{publishEvent:(_,e)=>events.push(e.prefs)}});
 async function save(data){
  let result;
  await api.handle('/api/ui-prefs',null,{method:'POST'},null,async()=>data,
    (_,status,body)=>{result={status,...body}});
  return result;
 }
 return {events,save,baseDir,read:api.loadUiPrefs};
}

test('unchanged UI choices skip the write and notification, distinct changes have ordered revisions',async t=>{
 const {events,save,read}=fixture(t);
 t.mock.method(Date,'now',()=>100);
 const patch={vfx:'subtle',sideStaleGroupDays:{group:7},dormantHours:4};
 const a=await save(patch);
 assert.equal(a.status,200);
 assert.deepEqual(await save(patch),a);
 assert.deepEqual(await save({vfx:'bad',dormantHours:0}),a);
 const b=await save({dormantHours:5});
 assert.ok(b.prefs.updatedAt>a.prefs.updatedAt);
 assert.deepEqual(events,[a.prefs,b.prefs]);
 assert.deepEqual(read(),b.prefs);
});

test('locked preferences never replace or publish the last saved settings',async t=>{
 const {events,baseDir,save,read}=fixture(t);
 const before=await save({theme:'dark'});
 const rename=fs.renameSync;
 const lock=t.mock.method(fs,'renameSync',(from,to)=>{
  if(to.startsWith(baseDir+path.sep))throw Object.assign(Error('busy'),{code:'EBUSY'});
  return rename(from,to);
 });
 const failure=await save({theme:'light'});
 assert.equal(failure.status,503);
 assert.equal(failure.ok,false);
 assert.deepEqual(events,[before.prefs]);
 assert.deepEqual(read(),before.prefs);
 const disk=()=>createWorkspacePrefs({baseDir}).loadUiPrefs();
 assert.deepEqual(disk(),before.prefs);
 assert.deepEqual(fs.readdirSync(path.join(baseDir,'data')),['ui-prefs.json']);
 lock.mock.restore();
 assert.equal((await save({theme:'light'})).status,200);
 assert.equal(disk().theme,'light');
 assert.equal(events.length,2);
});
