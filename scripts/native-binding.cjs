'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,key,h,work,post,wait,overview})=>{
  const cli='native-binding-cli.cjs';
  fs.copyFileSync(path.join(__dirname,cli),path.join(work,cli));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\n"'+process.execPath+'" "'+cli+'" 2> %ACH_TERM_ID%.err\r\n');
  const launch=()=>post('new',{kind:'codex',cwd:work});
  const [t,u,v,g]=await Promise.all([launch(),launch(),launch(),launch()]);
  const file=(term,ext)=>path.join(work,term.id+'.'+ext);
  await wait(()=>[t,u,v,g].every(term=>{
    const err=file(term,'err');
    if(fs.existsSync(err)&&fs.statSync(err).size)throw Error('Mock CLI exited');
    return fs.existsSync(file(term,'ready'));
  }));
  const toggle=async(term,status)=>{
    const body=JSON.stringify({termId:term.id,startedAt:term.startedAt,enabled:true});
    const res=await h.api('chat-progress',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body});
    a.equal(res.status,status);
    return res.json();
  };
  await toggle({...t,startedAt:t.startedAt-1},409);
  a.ok((await toggle(t,200)).enabled);
  a.ok((await toggle(g,200)).enabled);
  const provisional='pty:'+t.id+':'+t.startedAt;
  const oldId='e'.repeat(24);
  const hash=require('node:crypto').createHash('sha256').update(provisional).digest('hex');
  fs.mkdirSync(dir+'/data/chat-progress',{recursive:true});
  fs.writeFileSync(dir+'/data/chat-progress/'+hash+'.json',JSON.stringify({
    key:provisional,termId:String(t.id),enabled:true,recent:[{requestId:oldId,agent:'codex',channel:'terminal',
      startedAt:1,endedAt:2,status:'done',history:[],percent:100}]}));
  const change=async(route,body,status=200)=>{
    const r=await h.api(route,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
    a.equal(r.status,status,route);
    return r.json();
  };
  const alias='term:'+t.id;
  const {group}=await change('session-groups',{action:'create',keys:[alias],name:'first'});
  await change('favorites',{key:alias,on:true});
  await change('transcript/title',{id:alias,title:'시작한 세션'});
  const send=(term,text,opts={})=>post('send',{id:term.id,expectedStartedAt:term.startedAt,submit:true,text,...opts});
  await Promise.all([send(t,'first'),send(u,'second'),send(v,'ambiguous'),send(g,'/goal first goal',{nativeSlash:true})]);
  const queued=await send(t,'later',{queueIfBusy:true,defer:true});
  a.ok(queued.queued);
  await wait(()=>[t,u,v,g].every(term=>fs.existsSync(file(term,'result'))));
  const read=term=>JSON.parse(fs.readFileSync(file(term,'result'),'utf8'));
  const first=read(t),second=read(u);
  a.ok(first.tag);a.equal(second.tag,undefined);
  const find=async term=>(await overview()).terms.find(x=>x.id===term.id);
  await wait(async()=>!!(await find(t)).sessionId&&!!(await find(u)).sessionId&&!!(await find(g)).sessionId);
  a.equal((await find(t)).sessionId,first.sid);
  await wait(async()=>(await overview()).sessionGroups.assignments['sid:'+first.sid]===group.id);
  a.equal((await overview()).sessionGroups.assignments[alias],undefined);
  await change('recent/hide',{id:first.sid},409);
  a.equal((await find(t)).customTitle,'시작한 세션');
  a.equal((await (await h.api('transcript?id='+first.sid)).json()).title,'시작한 세션');
  a.deepEqual((await overview()).favs,['sid:'+first.sid]);
  a.deepEqual((await change('favorites',{key:alias,on:false})).favs,[]);
  const next=await change('session-groups',{action:'assign',key:'sid:'+first.sid,groupId:''});
  a.equal(next.sessionGroups.assignments[alias],undefined);
  console.log('PASS unbound session group and pin follow first chat without duplicates');
  a.equal((await find(u)).sessionId,second.sid);
  a.equal((await find(v)).sessionId,undefined);
  const items=await (await h.api('term/chat-queue?term='+t.id+'&expectedStartedAt='+t.startedAt+'&expectedSessionId='+first.sid)).json();
  a.equal(items.items[0].text,'later');
  a.ok(items.items[0].editable);
  const progress=await (await h.api('chat-progress?termId='+t.id+'&startedAt='+t.startedAt)).json();
  a.equal(progress.currentId,first.tag);
  const status=async query=>(await h.api('chat-progress?termId='+t.id+'&sessionId='+first.sid+'&'+query)).json();
  a.equal((await status('expectedStartedAt='+t.startedAt)).currentId,first.tag);
  for(const query of ['expectedStartedAt=1','startedAt=1','startedAt='+t.startedAt+'&expectedStartedAt=1',
      'expectedStartedAt='+t.startedAt+'&startedAt=1']){
    a.deepEqual(await status(query),{available:false});
  }
  a.equal(progress.recent[0].percent,37);
  a.equal(progress.recent.filter(r=>r.requestId===oldId).length,1);
  a.ok(!JSON.stringify(progress).includes(provisional));
  a.equal((await post('new',{kind:'codex',resume:first.sid})).id,t.id);
  a.equal((await overview()).terms.length,4);
  a.equal((await find(g)).sessionId,read(g).sid);
  const goal=await (await h.api('chat-progress?sessionId='+read(g).sid)).json();
  a.equal(goal.recent[0].iteration,1);
  await require('./native-binding-app.cjs')({dir,key,h,work,wait,overview});
  console.log('PASS first SMART chat, /goal, queue handoff and same-folder isolation');
};
