'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({host,base,cwd,dir,file,pty,code,id,term,owner,run})=>{
  const other='713';
  const get=async(op,q,status=200)=>{
    const r=await host.api('session/'+op+'?'+new URLSearchParams({cwd,...q}));
    a.equal(r.status,status,op);
    return r.json();
  };
  const sum=await get('git-summary',{diff:'1'});
  a(sum.isGit&&sum.insertions===3&&sum.deletions===1&&sum.diffText.includes('+three'));
  await get('impact',{cwd:base},403);
  await get('impact',{file:'../x'},400);
  await require('./native-git-impact.cjs')(dir,get);
  await pty('/spawn',{id:other,cmd:process.execPath,args:['-e',code],cwd:dir,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    meta:{agent:'claude',sessionId:id(2),status:'idle',cwd:dir}});
  const peer=async()=> (await pty('/info')).terms.find(t=>t.id===other);
  const {startedAt}=await peer();
  const ready=async()=> (await pty('/buf?id='+other)).buf.includes('sample-git-ready');
  try{
    for(let i=0;i<160&&!await ready();i++)await new Promise(r=>setTimeout(r,40));
    a.ok(await ready(),'sample Git peer started');
    fs.mkdirSync(base+'/data/hooks',{recursive:true});
    for(const [k,n,d] of [[term,1,cwd],[other,2,dir]]){
      const event={ts:Date.now(),termId:k,status:'done',sessionId:id(n),cwd:d,tool:'Edit',target:path.join(dir,file)};
      const rows=[event,event,{...event,status:'error',target:path.join(dir,'other')},
        {...event,target:path.join(dir,'sample.json'),ts:Date.now()-20*60000},
        {...event,target:path.join(dir,'related.spec.cjs'),sessionId:id(4)}];
      fs.writeFileSync(base+'/data/hooks/term-'+k+'.jsonl',rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
    }
    const v=await get('edit-overlaps',{context:1});
    a.equal(v.sessions.length,2);
    a.deepEqual(v.overlaps.map(r=>r.path),[file]);
    a.equal(v.overlaps[0].agents.length,2);
    const targets=async()=>await (await host.api('git/target?'+new URLSearchParams(owner))).json();
    const seen=await targets();
    a.equal(seen.startRoot,dir);
    a.equal(seen.repos.length,1);
    a.deepEqual(seen.repos[0].files,[file]); // Terminal hooks before its generation are stale.
    a.ok(!JSON.stringify(seen).includes('related.spec.cjs'));
    const sibling=path.join(base,'recent-repository');
    fs.mkdirSync(path.join(sibling,'.git'),{recursive:true});
    const item={ts:Date.now(),termId:term,status:'done',sessionId:id(1),cwd,tool:'Write'};
    const history={...item,ts:item.ts-1200000,termId:undefined,target:path.join(dir,'sample.json')};
    fs.writeFileSync(base+'/data/hooks/sid-'+id(1)+'.jsonl',JSON.stringify(history)+'\n');
    const entries=['first.txt','first.txt','.hub-worktrees/skip.txt'].map(name=>({...item,target:path.join(sibling,name)}));
    fs.appendFileSync(base+'/data/hooks/term-'+term+'.jsonl',entries.map(r=>JSON.stringify(r)).join('\n')+'\n');
    const mixed=await targets();
    a.equal(mixed.cwd,cwd);
    a.equal(mixed.repos.length,2);
    a.deepEqual(mixed.repos.find(x=>x.root===dir).files.sort(),[file,'sample.json'].sort());
    a.deepEqual(mixed.repos.find(x=>x.root===sibling).files,['first.txt']);
    console.log('PASS Git edit candidates never switch folders or disclose unrelated records');
    console.log('PASS Git context, active peers, exclusion of stale, failed and unrelated changes');
    await run({id:term,cwd,startedAt:owner.startedAt,exited:null});
  }finally{
    const t=await peer();
    if(t?.exited===null&&t.startedAt===startedAt&&await ready()){
      await pty('/write',{id:other,data:'!'});
      for(let i=0;i<100&&(await peer())?.exited===null;i++)await new Promise(r=>setTimeout(r,30));
    }
  }
};
