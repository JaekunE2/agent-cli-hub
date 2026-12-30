'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID,randomBytes}=require('node:crypto'),delay=require('node:timers/promises').setTimeout;
module.exports=async({h,dir,key,write})=>{
  const ids=[randomUUID(),randomUUID()],folder=path.join(dir,'external');
  const target=path.join(folder,'Hub Session Backups');
  fs.mkdirSync(folder);
  write('data/session-archive.json',ids);
  const row=JSON.stringify({type:'attachment',padding:randomBytes(96*1024).toString('base64')})+'\n';
  const source=id=>'.codex/sessions/rollout-'+id+'.jsonl';
  for(const id of ids){
    write(source(id),JSON.stringify({type:'session_meta',payload:{id,cwd:dir}})+'\n');
    const fd=fs.openSync(path.join(dir,source(id)),'a');
    try{for(let i=0;i<80;i++)fs.writeSync(fd,row)}finally{fs.closeSync(fd)}
  }
  const api=async(action,fields={})=>{
    const r=await h.api('session/backup',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({action,...fields})});
    return {status:r.status,body:await r.json()};
  };
  const config={folder,onDelete:false};
  a.equal((await api('save',config)).status,200);
  const pending=ids.map(id=>api('copy',{id}));
  let observed=false;
  for(let i=0;i<800;i++){
    if(fs.readdirSync(target).filter(name=>!name.endsWith('.gz')).length===2){observed=true;break}
    await delay(5);
  }
  const [duplicate,list,save]=await Promise.all([api('copy',{id:ids[0]}),api('list'),api('save',config)]);
  const results=await Promise.all(pending);
  a.deepEqual(results.map(r=>r.status),[200,200]);
  a.ok(observed,'Two separate sessions should compress concurrently');
  a.equal(duplicate.status,409);
  a.equal(save.status,409);
  a.equal(list.status,200);
  a.ok(list.body.every(entry=>entry.name.endsWith('.jsonl.gz')));
  const final=(await api('list')).body;
  a.deepEqual(final.map(t=>t.id).sort(),[...ids].sort());
  a.equal(fs.readdirSync(target).length,2);
  for(const id of ids)a.ok(fs.statSync(path.join(dir,source(id))).size>0);
  a.equal((await (await h.api('overview')).json()).terms.length,0);
  console.log('PASS concurrent compression, verified-only list, settings exclusion and same-ID guard');
};
