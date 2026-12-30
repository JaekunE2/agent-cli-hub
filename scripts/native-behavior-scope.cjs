'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,cwd,key,root,input,relay})=>{
  const sid=require('node:crypto').randomUUID();
  const file=path.join(root,'결과.json');
  fs.writeFileSync(file,'[]');
  const files=[file,path.join(root,'title.html'),path.join(root,'sample.png')];
  fs.writeFileSync(files[1],'<h1>Title</h1>');fs.writeFileSync(files[2],'mock');
  fs.writeFileSync(path.join(root,input.path),"require('node:test')('demo',()=>{})");
  fs.writeFileSync(path.join(cwd,'data/apps.json'),JSON.stringify({apps:[{id:'sample',cwd:root},{id:'other',cwd:root}]}));
  const home=path.join(cwd,'.codex/sessions/2026/12/01');
  fs.mkdirSync(home,{recursive:true});
  const msg=(role,text)=>({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}});
  fs.writeFileSync(path.join(home,'rollout-test-'+sid+'.jsonl'),
    [{type:'session_meta',payload:{source:'cli',id:sid,cwd:root}},msg('user','요청'),
    msg('assistant',files.map(f=>'[결과]('+require('node:url').pathToFileURL(f).href+')').join('\n'))].map(x=>JSON.stringify(x)).join('\n')+'\n');
  const api=async(url,b,status=200)=>{
    const r=await h.api(url,b?{method:'POST',headers:{'x-token':key,
      'content-type':'application/json'},body:JSON.stringify(b)}:{});
    const v=await r.json();a.equal(r.status,status,url+' '+r.status+' '+(v.error||''));return v;
  };
  const app='apps/sample/behavior-verification',chat='transcript/behavior-verification';
  await api(app,{...input,appId:'other'},400);
  await api(app,{...input,path:'../works.test.cjs'},400);
  await api(chat,{sid,appId:'sample',...input},400);
  const {run}=await api(app,input);
  a.equal(run.status,'pass');a.equal(run.workspace,undefined);
  a.equal((await api(app,{previousId:run.id})).run.group,run.group);
  a.equal((await api(app)).runs[0].appId,'sample');
  a.equal((await api(app.replace('sample','other'))).runs.length,0);
  await api(chat,{previousId:run.id,sid},404);
  const {run:one}=await api(chat,{...input,sid});
  a.equal(one.status,'pass');
  await require('./native-behavior-scheduled.cjs')({cwd,root,api,chat,sid,input});
  const list=(await api(chat+'?sid='+sid)).runs;
  a.ok(list.length&&list.every(x=>x.sid===sid&&!x.appId&&!x.workspace));
  console.log('PASS app and chat behavior execution, scope separation, repeat and safe history');
  await require('./native-chat-evidence.cjs')({sid,file,api,h,cwd,relay,files});
};
