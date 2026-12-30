'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
module.exports=async({dir,key,h,work,wait,overview,restart})=>{
  a.ok(dir.includes('native-launch-'));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\n"'+process.execPath+'" scheduled.cjs\r\n');
  fs.writeFileSync(work+'/scheduled.cjs',`
    const fs=require('node:fs');
    process.stdin.setRawMode(true);
    process.stdin.on('data',b=>{fs.appendFileSync('delivered',b);console.log('received')});
    console.log('›');
    setInterval(()=>{if(fs.existsSync('mock-complete'))process.exit(0)},80);
    setTimeout(()=>process.exit(1),30000);`);
  const post=async(route,b)=>h.api('schedules'+route,{method:'POST',
    headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(b)});
  const spec={name:'folder',target:{cwd:work},trigger:{kind:'interval',everyMinutes:15},prompt:'folder-task',activate:true};
  const available=(await (await h.api('schedules')).json()).capabilities;
  a.ok(available.cli.some(s=>s.id==='codex'&&s.available));
  a.equal(available.liveSessionsOnly,false);
  a.equal(available.activateOnSave,true);
  a.equal(available.cli.find(v=>v.id==='claude').referenceMode,'add-dir');
  await require('./check-schedule-socket.cjs')(dir,h,key,{keep:true});
  await require('./native-schedule-capabilities.cjs')({dir,h,post,spec,work});
  const saved=await post('',spec);
  a.equal(saved.status,201);
  const id=(await saved.json()).item.id;
  const run={requestId:randomUUID(),revision:1};
  const send=()=>post('/'+id+'/run',run);
  a.deepEqual((await Promise.all([send(),send()])).map(r=>r.status).sort(),[200,201]);
  const log=()=>fs.existsSync(work+'/delivered')?fs.readFileSync(work+'/delivered','utf8'):'';
  await wait(()=>log().includes('folder-task'));
  const [term]=(await overview()).terms;
  a.equal(term.cwd,work);
  h=await restart();
  a.equal((await send()).status,200);
  a.equal((await overview()).terms.length,1);
  a.equal(log().split('folder-task').length,2);
  const raw=()=>JSON.parse(fs.readFileSync(dir+'/data/schedules.json')).runs;
  a.equal(raw().length,1);
  a.equal(raw()[0].termId,term.id);
  a.equal((await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',headers:{'x-token':key},
    body:JSON.stringify({id:term.id,meta:{turnEndedAt:Date.now()}})})).status,200);
  await wait(()=>raw()[0].status==='succeeded');
  a.equal((await post('/'+id+'/pause',{revision:1})).status,200);
  a.equal((await post('/'+id+'/resume',{revision:2})).status,200);
  console.log('PASS native scheduled CLI from folder, one prompt after restart, activation and pause');
};

