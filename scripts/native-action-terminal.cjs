'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({api,app,cwd,run,done,write,h,key,pause})=>{
  const addr='http://127.0.0.1:'+h.id.ptyPort,id='test-cli',sid='test-sid';
  const host=async(path,body)=>{
    const r=await fetch(addr+'/'+path,{method:body?'POST':'GET',headers:{'x-token':key},body:JSON.stringify(body)});
    a.equal(r.status,200);return r.json();
  };
  app.actions=[{kind:'agent',id:'ask',prompt:'ONLY-APP-TEST'},
    {kind:'pipeline',id:'build',cmd:'echo ok > out\\new.html',prompt:'review {{latestViewFile}}'}];
  app.session.pinnedSessionId='not-a-session';
  write();
  await api('/session/open',{},409);
  await api('/run',{actionId:'ask'},409);
  app.session.pinnedSessionId=sid;write();
  const meta={appId:app.id,sessionId:sid,agent:'codex',cwd,status:'idle'};
  const code="const fs=require('node:fs');process.stdin.setRawMode(true);process.stdin.on('data',b=>{fs.appendFileSync('input.log',b);if(b.includes('END-TEST'))process.exit()});fs.writeFileSync('ready','yes');setTimeout(()=>process.exit(),7000)";
  await host('spawn',{id,cmd:process.execPath,args:['-e',code],cwd,meta});
  const log=()=>fs.existsSync(cwd+'/input.log')?fs.readFileSync(cwd+'/input.log','utf8'):'';
  const wait=async test=>{for(let i=0;i<120;i++){if(await test())return;await pause(25)}throw Error('Fixture PTY timeout')};
  const idle=()=>host('meta',{id,meta:{turnEndedAt:Date.now()+1}});
  try{
    await wait(()=>fs.existsSync(cwd+'/ready'));
    a.equal((await api('/session/open',{})).existing,true);
    a.equal((await api()).app.linkedSession.actionTermId,id);
    await api('/send-to-chat',{termId:'other'},409);
    a.equal((await done(await run('ask'))).status,'ok');
    await wait(()=>log().includes('ONLY-APP-TEST'));
    await api('/run',{actionId:'ask'},409);
    await idle();
    const pipeline=await done(await run('build'));
    a.equal(pipeline.status,'ok');a.equal(pipeline.pinnedCount,1);
    await wait(()=>log().includes('new.html'));
    await require('./native-action-artifacts.cjs')({h,key,sid,cwd});
    await idle();
    const again=await api('/send-to-chat',{file:'new.html',prompt:'REPEAT-PIN'});
    a.equal(again.pinned,true);
    await wait(()=>log().includes('REPEAT-PIN'));
    await idle();
    const sent=await api('/send-to-chat',{file:'sample.html',prompt:'END-TEST'});
    a.equal(sent.delivered,true);a.equal(sent.pinned,true);
    a.equal((await (await h.api('artifacts?session='+sid)).json()).items.length,2);
    await wait(()=>log().includes('END-TEST'));
    a.equal(log().split('ONLY-APP-TEST').length,2);
    console.log('PASS pinned session reuse, single delivery, busy rejection, pipeline and file handoff');
  }finally{
    for(let i=0;i<180;i++){if(!(await host('info')).terms.some(t=>t.exited===null))break;await pause(50)}
  }
};
