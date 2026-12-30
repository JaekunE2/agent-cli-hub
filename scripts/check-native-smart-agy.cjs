'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const fixture=require('./native-smart-agy-fixture.cjs'),wait=require('node:timers/promises').setTimeout;
const items=['report','draft','busy','waiting','reply','off'].map(mode=>[mode,randomUUID()]);
const check=async({dir,h,key,post,work})=>{
  const send=async(route,body)=>{
    const res=await h.api(route,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(body)});
    const data=await res.json();assert.equal(res.status,200,data.error||route);return data;
  };
  const log=id=>fixture.file(dir,id)+'/sent';
  const terms=await Promise.all(items.map(async([mode,sessionId])=>{
    await send('chat-progress',{sessionId,enabled:true});
    const t=await post({kind:'agy',account:'__cli__:agy',cwd:work,resume:sessionId,
      launchId:randomUUID(),rememberPreferences:false});
    return {mode,sessionId,t};
  }));
  await wait(500);
  const overview=await (await h.api('overview')).json();
  for(const {mode,t} of terms){
    const errors=work+'/agy-errors-'+t.id+'.log';
    if(fs.existsSync(errors))assert.equal(fs.readFileSync(errors,'utf8'),'');
    const row=overview.terms.find(r=>r.id===t.id);
    assert.equal(row?.exited,null,mode+' '+t.id+' '+row?.exited);
  }
  await Promise.all(terms.map(async({mode,sessionId,t})=>{
    await send('term/send',{id:t.id,expectedStartedAt:t.startedAt,expectedSessionId:sessionId,text:mode,submit:true});
    if(mode==='off')await send('chat-progress',{sessionId,enabled:false});
  }));
  await wait(5700);
  for(const [mode,id] of items){
    assert.ok(fs.existsSync(log(id)),mode+' missing original');
    const sent=fs.readFileSync(log(id),'utf8').trim().split('\n');
    assert.equal(sent.length,mode==='report'?2:1,mode);
    assert.equal(new Set(sent).size,1,mode);
  }
  console.log('PASS AGY live SMART continuation once for report-only, protected draft, busy, approval, reply and disabled');
};
check.seed=({dir,work})=>fixture.seed(dir,work,items);
require('./check-native-session-isolation.cjs')(check);
