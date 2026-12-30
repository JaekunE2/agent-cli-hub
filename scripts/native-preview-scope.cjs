'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
module.exports=()=>require('./native-schedule-terminal.cjs')(async({cwd,preview,pty})=>{
  const dir=fs.realpathSync(cwd),{id:term,startedAt}=(await pty('/info')).terms[0];
  const target={term,startedAt},sid='sample';
  const call=async(body,status=200)=>{
    const r=await preview(body);
    a.equal(r.status,status,body.op);
    return r.json();
  };
  const setup=()=>call({op:'setup',...target,suggest:true});
  const file=dir+'/.hub-preview.json';
  fs.writeFileSync(dir+'/app.cjs','throw Error("not executed")');
  fs.writeFileSync(dir+'/package.json','{}');
  fs.writeFileSync(dir+'/package-lock.json','{}');
  a.deepEqual((await setup()).plan,{entry:'app.cjs',dynamic:true,prepare:true});
  fs.mkdirSync(dir+'/node_modules');
  fs.writeFileSync(file,'\ufeff'+JSON.stringify({entry:'www/page.html',env:{APP_MODE:'private-value'}}));
  const plan=await setup();
  a.deepEqual(plan.plan,{entry:'www/page.html',dynamic:false,prepare:false});
  a(!JSON.stringify(plan).includes('private-value'));
  for(const value of [{entry:'../x.js'},{env:{PATH:'bad'}},{env:{APP_F:'a\nb'}},{run:'foo'}]){
    fs.writeFileSync(file,JSON.stringify(value));
    await call({op:'setup',...target,suggest:true},400);
  }
  const base=dir+'/data/preview-history/';
  fs.mkdirSync(base,{recursive:true});
  for(const [id,time,s] of [[term,String(startedAt),null],['','',sid]]){
    const hash=createHash('sha256').update(JSON.stringify([dir,id,time,s,null,null,null])).digest('hex');
    fs.writeFileSync(base+hash+'.json',JSON.stringify([{id:randomUUID(),at:s?200:100}]));
  }
  for(const scope of [target,{sid}]){
    a.deepEqual((await call({op:'history',...scope})).reports.map(r=>r.at),[200,100]);
  }
  await call({op:'history',term,startedAt:startedAt-1},404);
  await call({op:'history',...target,linkedSid:'other'},404);
  console.log('PASS preview config, private environment, session and legacy keys, stale ownership');
});
