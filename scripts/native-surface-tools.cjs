'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({host,cwd,id,req,key,get})=>{
  const board=cwd+'/.agent-cli-hub/chbook.json';
  fs.writeFileSync(board,JSON.stringify({url:'https://example.test/board',hubId:'chb-ui-test',
    pcName:'fixture-owner',envSummary:'fixture-owner',displayName:'local',secret:'fixture-owner'}));
  const cfg=await req('/api/chbook/config');
  a.equal(cfg.hubId,'chb-ui-test');a.equal(new URL(cfg.launchUrl).origin,'https://example.test');
  a.ok(!JSON.stringify(cfg).includes('fixture-owner'));
  await req('/api/chbook/config',null,403,'readonly');
  await req('/api/chbook/activity',null,403);
  await req('/api/chbook/config',{url:''},403);
  const dir=cwd+'/.research/paper/research/';
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(dir+'state.json','\ufeff'+JSON.stringify({project:'기존 연구',phase:'P3',status:'active'}));
  fs.writeFileSync(dir+'QUESTIONS.md','## 질문1\n본문\n## 질문2');
  fs.writeFileSync(dir+'PAUSE','');
  const {projects:[paper]}=await (await host.api('research')).json();
  a(paper.slug==='paper'&&paper.status==='paused'&&paper.questions===2);
  await req('/api/research',null,403);
  const gpu='/api/gpu';
  fs.writeFileSync(cwd+'/gpu-queue-'+host.port+'.json',JSON.stringify({tickets:[
    {id:1,status:'granted',gpu:'local:0',memMB:200,ramMB:300,transfer:{src:cwd},requester:'fixture-owner'},
    {id:2,status:'waiting',gpu:'local:0'},{id:3,status:'done',endedAt:100}]}));
  const st=await req(gpu);
  a(st.readOnly&&st.ram.reservedMB===300&&st.history[0].id===3&&st.waiting[0].id===2);
  a.equal(st.active[0].id,1);
  if(st.gpus.length)a(st.gpus.some(g=>g.key==='local:0'&&g.leasedMB===200));
  a.equal((await (await host.api('gpu')).json()).active[0].requester,'fixture-owner');
  await req(gpu,null,403,'readonly');
  a.equal((await req('/api/converter-kit?op=status')).filee,false);
  await req('/api/converter-kit?op=targets&ext=../foo',null,400);
  await req('/api/converter-kit?op=jelly',null,403);
  for(const name of ['sw.js','plugins/mobile-web/push-worker.js','plugins/mobile-web/push-device.js']){
    const r=await get('/'+name);
    a(r.status===200&&r.body.length>100);
  }
  for(const name of ['server.js','push-store.js','push-wire.js','push-service.js']){
    a.equal((await get('/plugins/mobile-web/'+name)).status,404);
  }
  await require('./native-mobile-api.cjs')({host,cwd,get,key,req});
  await require('./native-preview-history.cjs')({host,cwd,id,key,randomUUID});
  console.log('PASS scoped GPU snapshot, legacy research state, worker imports and converter access');
};
