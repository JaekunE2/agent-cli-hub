'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
module.exports=async({dir,work,h,key,terms,wait,post,one,multi,ide,bad,auto,root,file})=>{
  const api=async route=>{
    const r=await h.api(route);
    a.equal(r.status,200);
    return r.json();
  };
  await require('./native-lifecycle-agy-service.cjs').test({dir,key,h,api});
  const view=(id,q='')=>api('transcript?id='+id+q);
  await require('./native-lifecycle-agy-jobs.cjs').check(dir,one,auto,root,api);
  await require('./native-lifecycle-job-events.cjs').check(dir,api);
  const first=await view(one);
  const quota=require('./native-lifecycle-agy-quota.cjs');
  await quota.check(dir,api,one);
  a.equal(first.title,'작업 폴더');a.equal(first.cwd,work);
  a.equal((await view(ide)).ideOnly,true);
  const ambiguous=await view(multi);
  a.deepEqual(ambiguous.observedDirs,[work,dir]);
  a.equal(ambiguous.cwd,'');a.equal((await view(bad)).cwd,'');
  const rows=(await api('recent?agent=agy')).sessions;
  a.ok(rows.some(r=>r.sessionId===ide&&r.ideOnly));
  a.ok(!rows.some(r=>r.sessionId===auto));
  const db=new DatabaseSync(file(dir));
  try{db.prepare('UPDATE conversation_summaries SET title=? WHERE conversation_id=?').run('갱신된 폴더',one)}
  finally{db.close()}
  const snapshot=fs.readFileSync(file(dir));
  a.equal((await view(one,'&ifTag='+first.etag)).title,'갱신된 폴더');
  const resume=(id,status=200)=>post('new',{kind:'agy',account:'__cli__:agy',resume:id,launchId:randomUUID(),cwd:dir,rememberPreferences:false},status);
  for(const id of [ide,multi,bad,auto])await resume(id,409);
  a.equal((await terms()).length,0);
  const choose=async(primaryCwd,revision)=>{
    const r=await h.api('sessions/'+encodeURIComponent('session:agy:'+multi)+'/folders',{
      method:'PUT',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({primaryCwd,referenceDirs:[],revision})
    });
    a.equal(r.status,200);
  };
  await choose(require('node:path').dirname(dir),0);
  a.equal((await view(multi)).cwd,'');
  await resume(multi,409);
  await choose(work,1);
  a.equal((await view(multi)).cwd,work);
  a.deepEqual((await view(multi)).observedDirs,[work,dir]);
  const missing=await post('new',{kind:'codex',resume:randomUUID(),recoverMissingSource:true,
    recoverFollowUp:'never delivered',cwd:dir,launchId:randomUUID(),rememberPreferences:false},409);
  a.equal(missing.code,'MISSING_SOURCE');a.equal(missing.delivery,'not-sent');
  a.match(missing.error,/원래 CLI 계정/);a.equal((await terms()).length,0);
  a.equal(fs.existsSync(dir+'/data/project-prompts'),false);
  // A cached display state cannot authorize a missing CLI store or block its restoration.
  const record=root(dir)+'/conversations/'+one+'.db';
  const original=fs.readFileSync(record);
  a.ok(!(await view(one)).ideOnly);
  fs.unlinkSync(record);
  await resume(one,409);
  a.equal(fs.existsSync(work+'/reopen.log'),false);
  a.equal((await view(one)).ideOnly,true);
  fs.writeFileSync(record,original,{flag:'wx'});
  const started=await resume(one);
  a.ok(!(await view(one)).ideOnly);
  a.equal((await resume(one)).id,started.id);
  a.equal((await post('new',{kind:'agy',account:'agy-cli',resume:one,launchId:randomUUID()})).id,started.id);
  await quota.check(dir,api,one,true);
  await wait(()=>fs.existsSync(work+'/reopen.log'));
  a.equal(fs.readFileSync(work+'/reopen.log','utf8').trim(),started.id+' --conversation '+one);
  a.equal((await terms()).length,1);
  a.deepEqual(fs.readFileSync(file(dir)),snapshot);
  a.equal(fs.readdirSync(root(dir)+'/conversations').length,4);
  await require('./native-lifecycle-agy-bind.cjs')({dir,work,post,terms,wait,root,file});
  console.log('PASS AGY workspace ownership, IDE-only, ambiguous roots, refresh and same conversation');
};
