'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');

module.exports=async(dir,run,host,reopen)=>{
  const git=(...args)=>run(dir,args),file=name=>path.join(dir,name);
  const old=git('rev-parse','HEAD');
  const local=fs.readFileSync(file('dirty.txt'),'utf8');
  const version=file('VERSION');
  const original=fs.readFileSync(version);
  fs.writeFileSync(version,'9.2.0\n');
  git('add','VERSION');
  const next=git('commit-tree',git('write-tree'),'-p',old,'-m','fixture');
  git('-c','tag.gpgsign=false','tag','v9.2.0',next);
  fs.writeFileSync(version,original);
  git('add','VERSION');
  git('remote','set-url','origin',dir);
  a.equal(path.resolve(git('remote','get-url','origin')),path.resolve(dir));
  const state=file('data/hub-update.json'),read=()=>JSON.parse(fs.readFileSync(state));
  const samples={
    'session-groups.json':'{"groups":[]}\n','data/fixture-session.jsonl':'{"type":"message","text":"보존"}\n',
    'data/fixture-prefs.json':'{"theme":"light"}\n'
  };
  for(const [name,value] of Object.entries(samples))fs.writeFileSync(file(name),value);
  samples['config.json']=fs.readFileSync(file('config.json'),'utf8');

  const cases=require('./native-update-interruptions.cjs');
  await cases.before({git,host,file,old});

  // Capture the actual durable checkpoint, then restart from that boundary.
  let checkpoint;
  const watch=setInterval(()=>{
    try{const v=read();if(v.pendingUpdate?.applied===next)checkpoint=v}catch{}
  },15);
  let r;
  try{
    r=await host.api('system/update/apply',{method:'POST',body:JSON.stringify({stash:true,tag:'v9.2.0'})});
  }finally{clearInterval(watch)}
  a.equal(r.status,200);
  a.equal(git('rev-parse','HEAD'),next);
  a.equal(checkpoint?.pendingUpdate.commit,old);
  a.ok(!fs.existsSync(file('dirty.txt')));
  await cases.replay({git,file,state,read,checkpoint,old,next,reopen});
  a.equal(git('rev-parse','HEAD'),old);
  a.equal(fs.readFileSync(file('dirty.txt'),'utf8'),local);
  a.equal(read().pendingUpdate,null);
  for(const [name,value] of Object.entries(samples))a.equal(fs.readFileSync(file(name),'utf8'),value,name);
  console.log('PASS restart from pending update, prior commit, local draft, sessions, groups and settings preserved');
};
