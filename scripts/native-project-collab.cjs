'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({h,cwd,key,file})=>{
  const task=id=>({id,title:'card '+id,stage:'planned',after:[],writePaths:['src/'+id]});
  const p={id:'sample',name:'보드',cwd,termIds:[],agent:'codex',revision:3,tasks:[task('a'),task('b'),{...task('c'),writePaths:['src/a']},{...task('d'),writePaths:['src/a/test.js']}]};
  const [alice,bob,eve]=['a','b','c'].map(()=>require('node:crypto').randomUUID());
  const links={sample:{ids:[alice,bob],tasks:{[alice]:'a',[bob]:'b'},agents:{[alice]:'codex',[bob]:'claude'}},
    other:{ids:[eve],tasks:{[eve]:'a'}}};
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify({projects:[p,{...p,id:'other'}],links}),{flag:'wx'});
  const url='projects/sample/collab';
  const api=async(s='',body,status=200,method=body?'POST':'GET')=>{
    const r=await h.api(url+s,{method,headers:{'x-token':key,'content-type':'application/json'},
      body:body?JSON.stringify(body):undefined});
    const v=await r.json();a.equal(r.status,status,method+' '+s+' '+(v.error||r.status));return v;
  };
  const from={sessionId:alice},to={sessionId:bob};
  a.equal((await api()).members.length,2);
  a.equal((await api('/collaborators?file=src%2Fa%2Fmain')).items[0].sessionId,alice);
  await api('/members',{sessionId:eve},403);
  await api('/members',{...to,role:'review',capabilities:{autoDeliver:false}});
  const send={from,to,body:'검토 요청',expectedRecipientSessionId:bob,idempotencyKey:'retry'};
  await api('/questions',{...send,expectedRecipientSessionId:eve},409);
  const q=(await api('/questions',send)).message;
  a.equal(q.status,'manual_ack');a.equal(q.delivery.autoTypedToTerminal,false);
  a.equal((await api('/questions',send)).message.id,q.id);
  await api('/questions',{...send,body:'차이'},409);
  await api('/questions/'+q.id+'/ack',from,403);
  await api('/questions/'+q.id+'/ack',to);
  await require('./native-project-collab-flow.cjs')({api,from,to,q,send});
  await require('./native-project-cas.cjs')({api,cwd,from,to});
  if(process.argv.includes('--ccd')){
    const cli=path.resolve('dist/native-target/'+(process.env.HUB_NATIVE_DEV==='1'?'debug':'release')+'/ccd.exe');
    const env={...process.env,CCD_TOKEN:key,CCD_BASE:'http://127.0.0.1:'+h.port,HOME:cwd,USERPROFILE:cwd};
    const call=(op,...args)=>require('node:child_process').spawnSync(cli,
      ['collab',op,'c','--session',alice,'--project','sample','--json',...args],
      {cwd,env,encoding:'utf8',windowsHide:true,timeout:8000});
    a.equal(call('release','--rev','1').status,1);
    a.equal((await api()).taskBoard.tasks.c.owner,alice);
    a.equal(call('release').status,0);
    a.equal((await api()).taskBoard.tasks.c.owner,null);
    a.equal(call('claim').status,0);
    a.equal((await api()).taskBoard.tasks.c.owner,alice);
    console.log('PASS ccd.exe CAS snapshot, stale override and release');
  }
  console.log('PASS project isolation, inbox, actor, claim, acknowledgement, subscription, dialogue and graph');
};
