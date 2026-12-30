'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{createHash}=require('node:crypto');
module.exports=async({cwd,req,host,key})=>{
  const payload={id:'test-visible',name:'기존 앱',type:'script',cwd,env:{x:'fixture-owner'},
    settings:[],actions:[{command:'fixture-owner'}]};
  fs.writeFileSync(cwd+'/data/apps.json',JSON.stringify({apps:[payload]}));
  const {apps}=await req('/api/apps');
  a.equal(apps[0].name,payload.name);
  a(!apps[0].cwd&&!apps[0].env&&!apps[0].actions);
  a.equal((await req('/api/apps/test-visible')).app.id,payload.id);
  await req('/api/apps/test-visible/run',{},403);
  a((await req('/api/schedules')).capabilities.readOnly);
  a.equal((await req('/api/usage')).available,false);
  const metrics='/api/session-groups/metrics';
  const sample=await req(metrics);
  a(sample.ok&&sample.totalRamBytes>0&&!sample.canRemoveDriver);
  const local=await (await host.api(metrics.slice(5))).json();
  a.equal(local.at,sample.at);
  a.equal(local.canRemoveDriver,true);
  a(Array.isArray(local.summary.orphanDrivers));
  a.equal(typeof local.summary.orphanPlaywrightProcs,'number');
  a.equal(typeof local.summary.orphanPlaywrightRamBytes,'number');
  await req('/api/session-groups/orphan-driver',{pid:1,born:1},403);
  const badOrphan=await host.api('session-groups/orphan-driver',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify({pid:1,born:1})});
  a.equal(badOrphan.status,409);
  for(const field of ['topProcs','netListenPorts','remoteHosts']){
    a(Array.isArray(local.byGroup.__other__[field]));
    a(!Object.hasOwn(sample.byGroup.__other__,field));
  }
  const config={mode:'off',defaults:{after:'agy'},accounts:{codex:'fixture-owner'}};
  const save=await host.api('delegation/config',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(config)});
  a.equal(save.status,200);
  const next=(await req('/api/delegation/state')).config;
  a(next.mode==='off'&&next.defaults.after==='agy'&&!next.accounts.codex);
  await req('/api/delegation/config',{mode:'auto'},403);
  const raw='**공유 작업** #test @due(2027-01-10)';
  const id='todo:'+createHash('sha1').update(raw).digest('hex').slice(0,12);
  const file=cwd+'/data/todo.md';
  fs.writeFileSync(file,'## 📋 대기\r\n- [ ] '+raw+'\r\n');
  const cal='/api/calendar';
  a.equal((await req(cal)).items[0].id,id);
  await req(cal+'/task',{id,done:true},403,'readonly');
  await req(cal+'/task',{id,done:true});
  a.equal(fs.readFileSync(file,'utf8'),'## 📋 대기\r\n- [x] '+raw+'\r\n');
  await req(cal+'/task',{id:'stale',done:false},409);
  await require('./native-surface-events.cjs')({host,req,cal});
  console.log('PASS apps, scoped metrics, schedules, delegation, usage and local calendar');
};
