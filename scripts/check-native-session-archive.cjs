'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'archive-local-'));
const key=require('node:crypto').randomUUID();
async function run(){
  const fixture=require('./native-history-data.cjs')(dir);
  const {cli,id}=fixture,sid=id(1);
  fs.writeFileSync(dir+'/.token',key);
  const old=new Date(Date.now()-15*86400000);
  fs.utimesSync(cli,old,old);
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  try{
    const api=async(route,b,status=200,extra={})=>{
      const r=await h.api(route,{method:b?'POST':'GET',headers:{'x-token':key,
        'content-type':'application/json',...extra},body:b?JSON.stringify(b):undefined});
      const row=await r.json();
      a.equal(r.status,status,route+' '+(b?.action||'')+' '+(row.error||''));
      if(route==='session/backup'&&status===200)a.match(r.headers.get('cache-control'),/no-store/);
      return row;
    };
    const archive=(action,id)=>api('session/archive',action?{action,id}:null);
    const name='검증 제목';
    await api('transcript/title',{id:sid,title:name});
    a.equal((await api('transcript?id='+sid)).title,name);
    a.equal((await archive()).eligibleCount,1);
    a.equal((await archive('bulk')).count,1);
    a.equal((await archive()).sessions.find(v=>v.sessionId===sid).title,name);
    a.ok(!(await api('recent')).sessions.some(v=>v.sessionId===sid));
    await archive('restore',sid);
    a.ok((await api('recent')).sessions.some(v=>v.sessionId===sid));
    await archive('archive',sid);
    console.log('PASS renamed session, archive eligibility, bulk archive and restore');
    await require('./native-session-backup.cjs')({api,dir,cli,sid,id});
    await require('./native-session-ondelete.cjs')({api,dir,id});
    a.equal((await api('overview')).terms.length,0);
    console.log('PASS no PTY created by archive, preview or deletion');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
