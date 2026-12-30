'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const date='2026-01-01',name='테스트.wav',rec={date,name};
exports.setup=(dir,config)=>{
  const root=dir+'/test',tr=dir+'/tr',sum=dir+'/sum',day=root+'/'+date;
  config.telegram={secretFile:dir+'/test-marker.json'};
  fs.writeFileSync(dir+'/test-marker.json','{}');
  fs.writeFileSync(dir+'/telegram-bridge.pid','invalid');
  config.callDigest={source:{type:'local',dir:root},transcriptsDir:tr,summariesDir:sum,summary:{via:'none'}};
  for(const d of [day,tr+'/'+date,sum])fs.mkdirSync(d,{recursive:true});
  fs.writeFileSync(day+'/'+name,'mock data');
  fs.writeFileSync(day+'/'+name+'.json',JSON.stringify({callTime:'10:30',counterpart:'fixture',ignored:'never show'}));
  fs.writeFileSync(tr+'/'+date+'/'+name+'.txt','mock transcript');
  fs.writeFileSync(sum+'/'+date+'.md','mock summary');
};
exports.run=async({dir,key,api,base,cmd})=>{
  const get=(op,q={},s=200,body)=>api(body,s,q,{},'calls/'+op);
  const state=(await api(null,200,{},{},'overview')).pluginState;
  a.equal(state.callDigest,true);a.equal(state.telegram.running,false);
  const days=await get('days');
  a.equal(days.days[0].date,date);
  const d=await get('day',{date});
  a.equal(d.recordings.length,1);a.equal(d.recordings[0].meta.counterpart,'fixture');
  a.equal(d.recordings[0].meta.ignored,undefined);a.equal(d.summary,'mock summary');
  a.equal((await get('transcript',{...rec,json:1})).text,'mock transcript');
  await get('day',{date:'2025-02-30'},400);
  await get('transcript',{date,name:'../x.txt'},400);
  await get('run',{date},403,{});
  const upload=async n=>fetch(base+'/api/calls/upload?'+new URLSearchParams({date,name:n}),{
    method:'POST',headers:{'x-token':key},body:'synthetic'
  });
  a.equal((await upload(name)).status,409);
  a.equal(fs.readFileSync(dir+'/test/'+date+'/'+name,'utf8'),'mock data');
  a.equal((await upload('clip.ogg')).status,200);
  a.equal((await upload('config.json')).status,400);
  a.equal((await upload('../escape.wav')).status,400);
  a.equal((await upload('a:b.wav')).status,400);
  a.equal((await upload('NUL.mp3')).status,400);
  a.match(await cmd('calls','show',date),/mock summary/);
  a.equal(await cmd('calls','transcript',date,name),'mock transcript');
  a.equal(JSON.parse(await cmd('calls','ls','--json')).days[0].summary,true);
  console.log('PASS calls days, local upload/duplicates, CLI + side-instance denial, no STT or AI calls');
};
